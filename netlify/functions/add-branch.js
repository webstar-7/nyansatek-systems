/* ============================================================
   POST /.netlify/functions/add-branch         (branches, step A4 -- docs/PLAN-branches.md)
   Called from INSIDE POS and Restaurant (Settings > Branches).

   { mode: "quote", tenantId, cycle }
       -> { amountPesewas, local: { currency, amount } }   what to charge for one branch
   { mode: "pay", reference, tenantId, cycle, branchName }        a new branch
   { mode: "pay", reference, tenantId, cycle, branchId }          renewing a branch

   An extra branch costs 80% of the app's own price (Robert, 1 Jan 2027): GH₵79 a month or
   GH₵790 a year in Ghana; abroad, 80% of the local price at today's rate. The payment is checked
   with Paystack here (never trusted from the app), the same way as renew-subscription.js.
   ============================================================ */

const { getSupabaseFor, getJobsClient } = require("./_supabase");
const { tenantCountry, foreignMinimum } = require("./_lib/tenant-country");
const { addCycle, generateCommissions } = require("./_lib/billing");
const { corsHeaders, handlePreflight } = require("./_lib/cors");

const BRANCH_SHARE = 0.8;
const GH_PESEWAS = { monthly: 7900, yearly: 79000 };
const PLAN_KEY = { monthly: "standard", yearly: "yearly" };   // the app's own plan keys in _catalog.js

// what one branch costs this business: { amountPesewas to charge, minPesewas to accept, local }
async function branchPrice(jobsDb, tenantId, cycle) {
  const where = await tenantCountry(jobsDb, "pos", tenantId);
  if (where.country === "GH") {
    const p = GH_PESEWAS[cycle];
    return { amountPesewas: p, minPesewas: p, local: { currency: "GHS", amount: p / 100 } };
  }
  const f = await foreignMinimum(jobsDb, "pos", PLAN_KEY[cycle], where.country);
  if (!f) return null;
  const full = Math.ceil(f.minPesewas / 0.97);   // foreignMinimum allows 3% for rate movement; undo it to charge the full amount
  return {
    amountPesewas: Math.ceil(full * BRANCH_SHARE),
    minPesewas: Math.floor(f.minPesewas * BRANCH_SHARE),
    local: { currency: f.price.currency, amount: Math.round((f.price.amount / 100) * BRANCH_SHARE) },
  };
}

exports.handler = async (event) => {
  const preflight = handlePreflight(event);
  if (preflight) return preflight;
  const headers = corsHeaders(event.headers.origin);
  const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
  if (event.httpMethod !== "POST") return reply(405, { error: "Method not allowed" });

  let body;
  try { body = JSON.parse(event.body); } catch { return reply(400, { error: "Invalid JSON" }); }
  const { mode, reference, tenantId, cycle, branchId } = body;
  const branchName = String(body.branchName || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!tenantId || !GH_PESEWAS[cycle] || !["quote", "pay"].includes(mode)) return reply(400, { error: "Missing or invalid fields" });

  const jobsDb = getJobsClient();
  const db = getSupabaseFor("pos");

  try {
    const { data: org } = await db.from("organizations").select("id, sales_agent_id, is_active").eq("id", tenantId).maybeSingle();
    if (!org) return reply(404, { error: "Business not found" });
    const price = await branchPrice(jobsDb, tenantId, cycle);
    if (!price) return reply(503, { error: "Branch prices for your country are not available right now. Please try again later." });
    if (mode === "quote") return reply(200, { amountPesewas: price.amountPesewas, local: price.local });

    if (!reference) return reply(400, { error: "Missing payment reference" });
    let branch = null;
    if (branchId) {
      const { data } = await db.from("branches").select("*").eq("id", branchId).eq("org_id", tenantId).maybeSingle();
      if (!data || data.is_main) return reply(404, { error: "Branch not found" });
      branch = data;
    } else if (branchName.length < 2) {
      return reply(400, { error: "Give the branch a name" });
    }

    // ---- once per payment ----
    const { data: seen } = await jobsDb.from("subscription_renewals").select("id, status").eq("reference", reference).maybeSingle();
    if (seen) return reply(200, { ok: true, alreadyHandled: true });

    // ---- check the payment with Paystack ----
    const vr = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    const vj = await vr.json();
    const txn = vj.data;
    const ok = vj.status === true && txn && txn.status === "success" && txn.currency === "GHS" && txn.amount >= price.minPesewas;
    await jobsDb.from("subscription_renewals").insert({
      tenant_product: "pos", tenant_id: tenantId, reference, event_type: "branch",
      channel: txn && txn.channel === "card" ? "card" : "momo",
      amount: txn && txn.amount ? txn.amount / 100 : 0,
      status: ok ? "success" : "failed",
      error: ok ? null : `branch payment not accepted: paystack_amount=${txn && txn.amount} expected>=${price.minPesewas}`,
    });
    if (!ok) return reply(400, { error: "Payment verification failed" });

    let result;
    if (branch) {
      // renewing: extend from the current paid-through date, or from today if it had run out over a week ago
      let from = branch.paid_through_date ? new Date(branch.paid_through_date) : new Date();
      if (from < new Date(Date.now() - 7 * 864e5)) from = new Date();
      const paidThrough = addCycle(from, cycle);
      await db.from("branches").update({ paid_through_date: paidThrough, plan_cycle: cycle, is_active: true }).eq("id", branch.id);
      result = { branchId: branch.id, paidThroughDate: paidThrough, renewed: true };
    } else {
      const paidThrough = addCycle(new Date(), cycle);
      const { data: nb, error: be } = await db.from("branches")
        .insert({ org_id: tenantId, name: branchName, plan_cycle: cycle, paid_through_date: paidThrough })
        .select().single();
      if (be) throw be;
      // the menu is shared: every item starts at 0 here, except "made to order" dishes, which copy Main's on/off
      const { data: prods } = await db.from("products").select("id, stock, made_to_order").eq("org_id", tenantId);
      const rows = (prods || []).map((p) => ({ branch_id: nb.id, product_id: p.id, stock: p.made_to_order ? Number(p.stock) || 0 : 0 }));
      for (let i = 0; i < rows.length; i += 500) await db.from("branch_products").insert(rows.slice(i, i + 500));
      result = { branchId: nb.id, paidThroughDate: paidThrough, created: true };
    }

    if (org.sales_agent_id) {
      try {
        await generateCommissions(jobsDb, {
          tenantProduct: "pos", tenantId, agentId: org.sales_agent_id, reference, plan: PLAN_KEY[cycle],
          amountPaidGHS: txn.amount / 100, eventType: branch ? "renewal" : "upgrade",
        });
      } catch (e) { console.error("Branch commission failed (non-fatal):", e); }
    }
    return reply(200, { ok: true, ...result });
  } catch (err) {
    console.error("add-branch error:", err);
    return reply(500, { error: "Internal error" });
  }
};
