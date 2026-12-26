/* ============================================================
   POST /.netlify/functions/payouts-due
   Header: Authorization: Bearer <supabase access token>

   Master and Accountant/HR only. Every commission that is ready to pay
   now (own sales, plus team commissions the monthly sales rule has
   unlocked), grouped by the marketer's country and then by marketer,
   in the currency they are paid in:
     - Ghana: GH₵, paid by mobile money as before
     - Nigeria: ₦, paid by transfer service (Grey, Eversend), since
       Ghana mobile money can't pay into Nigeria
   A row in the marketer's own currency counts at its recorded amount;
   one in another currency is converted at today's rate (see
   _lib/agent-money.js). Run it once a month, pay, then "Mark paid" for
   each marketer (mark-commission-paid with { agentId, payAll: true, ids }).
   ============================================================ */
const { getAgentsClient } = require("./_supabase");
const { getAuthenticatedAgent } = require("./_lib/agent-auth");
const { classifyAll } = require("./_lib/payout");
const { moneyFor, payAmount } = require("./_lib/agent-money");
const { COUNTRIES } = require("./_catalog");

const HOW_TO_PAY = { GH: "Mobile money", NG: "Transfer service (Grey, Eversend) to their Nigerian bank account",
  TG: "Transfer service to their mobile money or bank account in Togo", CI: "Transfer service to their mobile money or bank account in C\u00f4te d'Ivoire",
  CM: "Transfer service to their mobile money or bank account in Cameroon", LR: "Transfer service to their mobile money or bank account in Liberia" };

exports.handler = async (event) => {
  const { agent, error } = await getAuthenticatedAgent(event);
  if (error) return { statusCode: 401, body: JSON.stringify({ error }) };
  if (agent.role !== "master" && agent.role !== "accountant_hr") {
    return { statusCode: 403, body: JSON.stringify({ error: "Only the master and Accountant can see payouts" }) };
  }
  const db = getAgentsClient();
  try {
    // every row, paid ones included: the monthly rule looks at each marketer's whole sales history
    const [{ data: all, error: e1 }, { data: agents, error: e2 }] = await Promise.all([
      db.from("sales_attributions").select("*").range(0, 49999),
      db.from("sales_agents").select("id, full_name, code, phone, email, region, role, country, is_active"),
    ]);
    if (e1 || e2) throw e1 || e2;
    const byId = new Map((agents || []).map((a) => [a.id, a]));
    const rows = classifyAll(all || [], (r) => (byId.get(r.agent_id) || {}).role);
    const states = new Map(rows.map((r) => [r.id, r.payout_state]));

    const moneyCache = {};
    const money = async (c) => (moneyCache[c] = moneyCache[c] || (await moneyFor(c)));
    const countries = {};
    for (const r of rows || []) {
      if (states.get(r.id) !== "ready") continue;
      const a = byId.get(r.agent_id);
      if (!a) continue;
      const m = await money(a.country || "GH");
      const c = (countries[m.country] = countries[m.country] || {
        country: m.country, name: COUNTRIES[m.country].name, currency: m.currency, symbol: m.symbol,
        howToPay: HOW_TO_PAY[m.country] || "Transfer", rate: m.rate, total: 0, agents: {},
      });
      const p = (c.agents[a.id] = c.agents[a.id] || {
        id: a.id, full_name: a.full_name, code: a.code, phone: a.phone, email: a.email, region: a.region,
        is_active: a.is_active, amount: 0, count: 0, ids: [], converted: false, oldest: r.created_at,
      });
      const amt = payAmount(r, m);
      p.amount += amt; p.count++; p.ids.push(r.id); c.total += amt;
      if ((r.currency || "GHS") !== m.currency) p.converted = true;
      if (r.created_at < p.oldest) p.oldest = r.created_at;
    }
    const r2 = (x) => Math.round(x * 100) / 100;
    const out = Object.values(countries)
      .sort((a, b) => (a.country === "GH" ? -1 : b.country === "GH" ? 1 : a.name.localeCompare(b.name)))
      .map((c) => ({ ...c, total: r2(c.total), agents: Object.values(c.agents).map((p) => ({ ...p, amount: r2(p.amount) })).sort((a, b) => b.amount - a.amount) }));
    return { statusCode: 200, body: JSON.stringify({ ok: true, asOf: new Date().toISOString(), countries: out }) };
  } catch (err) {
    console.error("payouts-due failed:", err);
    return { statusCode: 500, body: JSON.stringify({ error: "Could not build the payouts report" }) };
  }
};
