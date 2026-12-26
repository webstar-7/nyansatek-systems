/* ============================================================
   GET /.netlify/functions/agent-team?code=NAS0009

   One member's recruits, for the portal's clickable team names:
   click a name to see who they recruited, then click one of those,
   and so on down the network.

   Who may look at whom:
     - A marketer may open themselves and anyone below them, up to
       5 levels down (the levels they earn on).
     - The master and Accountant/HR may open anyone.

   Returns the member, the path from the viewer down to them (for the
   breadcrumbs), and each of their recruits with their own sales and
   how many people they have recruited. Phone numbers and emails go to the
   master and Accountant/HR for everyone, and to a marketer only for the
   people they recruited themselves (their level 1), so they can support them.
   ============================================================ */

const { getAgentsClient } = require("./_supabase");
const { getAuthenticatedAgent } = require("./_lib/agent-auth");
const { moneyFor, saleAmount } = require("./_lib/agent-money");

const MAX_DEPTH = 5;
const PUBLIC_FIELDS = "id, full_name, code, region, is_active, created_at, manager_id, role";
const CONTACT_FIELDS = PUBLIC_FIELDS + ", phone, email";

exports.handler = async (event) => {
  const { agent: viewer, error } = await getAuthenticatedAgent(event);
  if (error) return { statusCode: 401, body: JSON.stringify({ error }) };

  const code = ((event.queryStringParameters || {}).code || "").trim();
  if (!code) return { statusCode: 400, body: JSON.stringify({ error: "Which member? Add ?code=" }) };

  const db = getAgentsClient();
  try {
    const seesContacts = viewer.role === "master" || viewer.role === "accountant_hr";
    // contacts are read here but sent only where allowed (see canSee below)
    const { data: member } = await db.from("sales_agents").select(CONTACT_FIELDS).eq("code", code).maybeSingle();
    if (!member) return { statusCode: 404, body: JSON.stringify({ error: "Member not found" }) };

    // Walk up from the member towards the top, collecting the path.
    const chain = [member]; // member first, then their sponsor, and so on
    let cur = member;
    const seen = new Set([member.id]);
    while (cur.manager_id && chain.length <= 50) {
      const { data: up } = await db.from("sales_agents").select(PUBLIC_FIELDS).eq("id", cur.manager_id).maybeSingle();
      if (!up || seen.has(up.id)) break;
      seen.add(up.id);
      chain.push(up);
      cur = up;
    }

    const seesEveryone = viewer.role === "master" || viewer.role === "accountant_hr";
    const viewerAt = chain.findIndex((a) => a.id === viewer.id); // 0 = themselves, 1 = their recruit, ...
    if (!seesEveryone && (viewerAt === -1 || viewerAt > MAX_DEPTH)) {
      return { statusCode: 403, body: JSON.stringify({ error: "You can only see your own team, up to 5 levels down." }) };
    }

    // Breadcrumbs: from the viewer (or the top of the line, for those who see everyone) down to the member.
    const top = viewerAt === -1 ? chain.length - 1 : viewerAt;
    const path = chain
      .slice(0, top + 1)
      .reverse()
      .map((a) => ({ full_name: a.full_name, code: a.code }));

    // The member's recruits, with their own sales and their own recruit counts.
    const { data: recruits } = await db
      .from("sales_agents")
      .select(CONTACT_FIELDS)
      .eq("manager_id", member.id)
      .order("full_name");
    const ids = (recruits || []).map((r) => r.id);
    let sales = [];
    let grand = [];
    if (ids.length) {
      const [s, g] = await Promise.all([
        db.from("sales_attributions").select("agent_id, amount_paid, currency, local_amount_paid").in("agent_id", ids).eq("level", 0),
        db.from("sales_agents").select("manager_id").in("manager_id", ids),
      ]);
      sales = s.data || [];
      grand = g.data || [];
    }

    // Own sales of the member themselves, for the heading.
    const { data: memberSales } = await db
      .from("sales_attributions")
      .select("amount_paid, currency, local_amount_paid")
      .eq("agent_id", member.id)
      .eq("level", 0);

    const money = await moneyFor(viewer.country); // sales values in the viewer's own currency
    const depth = viewerAt === -1 ? null : viewerAt; // how many levels below the viewer
    const canSee = (a) => seesContacts || a.manager_id === viewer.id; // own recruits only
    const contact = (a) => (canSee(a) ? { phone: a.phone || null, email: a.email || null } : {});
    return {
      statusCode: 200,
      body: JSON.stringify({
        ok: true,
        member: {
          full_name: member.full_name,
          code: member.code,
          region: member.region,
          is_active: member.is_active,
          joined: member.created_at,
          ...contact(member),
          depth,
          saleCount: (memberSales || []).length,
          totalSales: (memberSales || []).reduce((t, x) => t + saleAmount(x, money), 0),
        },
        path,
        currency: money.currency, symbol: money.symbol,
        // Their recruits are one level further down; a marketer can open them while within 5 levels.
        canOpenRecruits: seesEveryone || depth + 1 <= MAX_DEPTH,
        recruits: (recruits || []).map((r) => {
          const mine = sales.filter((x) => x.agent_id === r.id);
          return {
            full_name: r.full_name,
            code: r.code,
            region: r.region,
            is_active: r.is_active,
            joined: r.created_at,
            ...contact(r),
            saleCount: mine.length,
            totalSales: mine.reduce((t, x) => t + saleAmount(x, money), 0),
            recruits: grand.filter((x) => x.manager_id === r.id).length,
          };
        }),
      }),
    };
  } catch (err) {
    console.error("agent-team failed:", err);
    return { statusCode: 500, body: JSON.stringify({ error: "Could not load this member's team" }) };
  }
};
