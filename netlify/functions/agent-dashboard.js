/* ============================================================
   POST /.netlify/functions/agent-dashboard
   Header: Authorization: Bearer <supabase access token>

   Returns different data shapes depending on the caller's role --
   see getAuthenticatedAgent() in _lib/agent-auth.js for how the
   caller's identity is established server-side.
   ============================================================ */

const { getAgentsClient } = require("./_supabase");
const { getAuthenticatedAgent } = require("./_lib/agent-auth");
const { classifyAll, thisMonth, totalsByState } = require("./_lib/payout");
const { moneyFor, fromGHS, payAmount, saleAmount } = require("./_lib/agent-money");

// A marketer's own sales, earnings from each of the 5 levels below them, and
// their team by level. Used for marketers and for the master, who is a marketer too.
async function marketerData(jobsDb, agent) {
  const { data: commissions } = await jobsDb
    .from("sales_attributions")
    .select("*")
    .eq("agent_id", agent.id)
    .order("created_at", { ascending: false });
  // payout_state: paid | ready | held | expired (the monthly GH₵100 sales rule, _lib/payout.js)
  // Money is shown in the marketer's own currency (Phase 4): pay_amount / sale_amount on each row.
  const money = await moneyFor(agent.country);
  const rows = classifyAll(commissions || [], () => agent.role).map((r) => ({ ...r, pay_amount: payAmount(r, money), sale_amount: saleAmount(r, money) }));
  const byState = totalsByState(rows, (r) => r.pay_amount);
  const ghsMonth = thisMonth(rows); // the rule is counted in GH₵; shown converted
  const now = new Date(), sameMonth = (d) => { d = new Date(d); return d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth(); };
  const salesHere = rows.filter((r) => !r.level && ["initial_sale", "upgrade"].includes(r.event_type) && sameMonth(r.created_at)).reduce((t, r) => t + r.sale_amount, 0);
  const month = { ...ghsMonth, sales: Math.round(salesHere * 100) / 100, minimum: money.currency === "GHS" ? ghsMonth.minimum : Math.ceil(fromGHS(ghsMonth.minimum, money) / 100) * 100 }; // e.g. about ₦11,900

  const sum = (list) => Math.round(list.reduce((s, c) => s + Number(c.pay_amount || 0), 0) * 100) / 100;
  const total = sum(rows.filter((c) => c.payout_state !== "expired"));
  const unpaid = byState.ready + byState.held; // owed or still to be unlocked (expired not included)
  const ownSalesEarned = sum(rows.filter((c) => !c.level));
  const teamEarned = total - ownSalesEarned;

  // Walk the network down 5 levels: level 1 = people they recruited, level 2 = their recruits, ...
  const levels = [];
  let direct = [];
  let parentIds = [agent.id];
  const seen = new Set([agent.id]);
  for (let level = 1; level <= 5 && parentIds.length; level++) {
    const { data: members } = await jobsDb
      .from("sales_agents")
      .select(level === 1 ? "id, full_name, code, region, is_active, created_at, manager_id, phone, email" : "id, full_name, code, region, is_active, created_at, manager_id")
      .in("manager_id", parentIds)
      .order("full_name");
    const fresh = (members || []).filter((m) => !seen.has(m.id));
    fresh.forEach((m) => seen.add(m.id));
    const earned = sum(rows.filter((c) => c.level === level));
    levels.push({ level, count: fresh.length, active: fresh.filter((m) => m.is_active).length, earned });
    parentIds = fresh.map((m) => m.id);
    if (level === 1) direct = fresh;
  }
  const teamSize = levels.reduce((s, l) => s + l.count, 0);

  // Each direct recruit's own sales and how many people they have recruited themselves.
  let directRecruits = [];
  if (direct.length) {
    const ids = direct.map((d) => d.id);
    const [{ data: theirSales }, { data: theirRecruits }] = await Promise.all([
      jobsDb.from("sales_attributions").select("agent_id, amount_paid, currency, local_amount_paid").in("agent_id", ids).eq("level", 0),
      jobsDb.from("sales_agents").select("manager_id").in("manager_id", ids),
    ]);
    directRecruits = direct.map((d) => {
      const sales = (theirSales || []).filter((x) => x.agent_id === d.id);
      return {
        full_name: d.full_name,
        code: d.code,
        region: d.region,
        is_active: d.is_active,
        joined: d.created_at,
        phone: d.phone || null, // their own recruits only: so they can support them
        email: d.email || null,
        saleCount: sales.length,
        totalSales: sales.reduce((s, x) => s + saleAmount(x, money), 0),
        recruits: (theirRecruits || []).filter((x) => x.manager_id === d.id).length,
      };
    });
  }

  return {
    commissions: rows, total, unpaid, ownSalesEarned, teamEarned, levels, teamSize, directRecruits,
    readyToPay: byState.ready, held: byState.held, expired: byState.expired, month,
    currency: money.currency, symbol: money.symbol,
  };
}

exports.handler = async (event) => {
  const { agent, error } = await getAuthenticatedAgent(event);
  if (error) return { statusCode: 401, body: JSON.stringify({ error }) };

  const jobsDb = getAgentsClient();

  try {
    // Marketers (and pre-remodel sales_rep / sales_manager rows).
    if (["marketer", "sales_rep", "sales_manager"].includes(agent.role)) {
      const mine = await marketerData(jobsDb, agent);
      return { statusCode: 200, body: JSON.stringify({ ok: true, agent, ...mine }) };
    }

    if (agent.role === "accountant_hr" || agent.role === "master") {
      const { data: allCommissions } = await jobsDb
        .from("sales_attributions")
        .select("*, sales_agents(full_name, code, role)")
        .order("created_at", { ascending: false });

      const classified = classifyAll(allCommissions || [], (r) => r.sales_agents?.role);
      const t = totalsByState(classified);
      const totalOwed = t.ready; // ready to pay now
      const totalPaid = t.paid;
      const totalHeld = t.held;
      const totalExpired = t.expired;

      let allAgents = null;
      let mine = {};
      if (agent.role === "master") {
        const { data } = await jobsDb.from("sales_agents").select("*").order("created_at", { ascending: false });
        allAgents = data;
        mine = await marketerData(jobsDb, agent); // the master sells, recruits and earns like any marketer
      }

      return { statusCode: 200, body: JSON.stringify({ ok: true, agent, ...mine, allCommissions: classified, totalOwed, totalPaid, totalHeld, totalExpired, allAgents }) };
    }

    return { statusCode: 400, body: JSON.stringify({ error: "Unknown role" }) };
  } catch (err) {
    console.error("agent-dashboard error:", err);
    return { statusCode: 500, body: JSON.stringify({ error: "Internal error" }) };
  }
};
