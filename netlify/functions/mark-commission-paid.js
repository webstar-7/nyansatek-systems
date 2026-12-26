/* ============================================================
   POST /.netlify/functions/mark-commission-paid
   Header: Authorization: Bearer <supabase access token>
   Body: { attributionId, paid: true|false }

   Restricted to accountant_hr and master roles -- checked
   server-side against the verified caller, never trusted from
   the client.
   ============================================================ */

const { getAgentsClient } = require("./_supabase");
const { getAuthenticatedAgent } = require("./_lib/agent-auth");
const { classifyAll } = require("./_lib/payout");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }

  const { agent, error } = await getAuthenticatedAgent(event);
  if (error) return { statusCode: 401, body: JSON.stringify({ error }) };

  if (agent.role !== "accountant_hr" && agent.role !== "master") {
    return { statusCode: 403, body: JSON.stringify({ error: "Not authorized to mark commissions as paid" }) };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON" }) };
  }

  const { attributionId, paid } = body;
  const jobsDb = getAgentsClient();

  // { agentId, payAll: true, ids }: the monthly payout to one marketer -- marks every commission of theirs
  // that is ready to pay now (from the payouts-due report). Held and expired rows are left alone.
  if (body.payAll && body.agentId && Array.isArray(body.ids)) {
    const { data: owner } = await jobsDb.from("sales_agents").select("id, role").eq("id", body.agentId).maybeSingle();
    if (!owner) return { statusCode: 404, body: JSON.stringify({ error: "Marketer not found" }) };
    const { data: theirs } = await jobsDb.from("sales_attributions").select("*").eq("agent_id", owner.id);
    const ready = classifyAll(theirs || [], () => owner.role).filter((r) => r.payout_state === "ready")
      // only the commissions on the report they paid from (ids), never one unlocked or earned since
      .filter((r) => body.ids.includes(r.id))
      .map((r) => r.id);
    if (!ready.length) return { statusCode: 200, body: JSON.stringify({ ok: true, marked: 0 }) };
    const { error: e } = await jobsDb.from("sales_attributions").update({ status: "paid", paid_at: new Date().toISOString() }).in("id", ready);
    if (e) return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
    return { statusCode: 200, body: JSON.stringify({ ok: true, marked: ready.length }) };
  }

  if (!attributionId) {
    return { statusCode: 400, body: JSON.stringify({ error: "attributionId is required" }) };
  }

  // The monthly GH₵100 sales rule: a held or expired team commission cannot be marked paid.
  if (paid) {
    const { data: row } = await jobsDb
      .from("sales_attributions")
      .select("*, sales_agents(role)")
      .eq("id", attributionId)
      .maybeSingle();
    if (!row) return { statusCode: 404, body: JSON.stringify({ error: "Commission not found" }) };
    const { data: agentRows } = await jobsDb
      .from("sales_attributions")
      .select("id, agent_id, level, event_type, amount_paid, created_at, status, commission_amount")
      .eq("agent_id", row.agent_id);
    const role = row.sales_agents?.role;
    const mine = classifyAll(agentRows || [], () => role).find((r) => r.id === row.id);
    if (mine && mine.payout_state === "held") {
      return { statusCode: 409, body: JSON.stringify({ error: `Held: this marketer hasn't reached GH₵100 in new sales yet. It expires on ${mine.expires_on} if they don't.` }) };
    }
    if (mine && mine.payout_state === "expired") {
      return { statusCode: 409, body: JSON.stringify({ error: "Expired: the marketer didn't reach GH₵100 in new sales within 3 months, so this went back to NYANSATEK." }) };
    }
  }

  const update = paid
    ? { status: "paid", paid_at: new Date().toISOString() }
    : { status: "unpaid", paid_at: null };

  const { error: updateErr } = await jobsDb.from("sales_attributions").update(update).eq("id", attributionId);
  if (updateErr) {
    return { statusCode: 500, body: JSON.stringify({ error: updateErr.message }) };
  }

  return { statusCode: 200, body: JSON.stringify({ ok: true }) };
};
