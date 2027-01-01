/* ============================================================
   POST /.netlify/functions/add-branch         (branches, step A4 -- docs/PLAN-branches.md)
   Called from INSIDE POS, Restaurant and the business apps (Settings > Branches).
   `product` is the business app ("pharmacy", ...); POS and Restaurant leave it out.

   { mode: "quote", product, tenantId, cycle }
       -> { amountPesewas, local: { currency, amount } }   what to charge for one branch
   { mode: "pay", reference, product, tenantId, cycle, branchName }   a new branch
   { mode: "pay", reference, product, tenantId, cycle, branchId }     renewing a branch

   An extra branch costs 80% of the app's own price (Robert, 1 Jan 2027), rounded down to the cedi
   (the ten cedis for a year): GH₵79 a month or GH₵790 a year for the GH₵99 apps, GH₵159 or GH₵1,590 for
   the GH₵199 apps; abroad, 80% of the local price at today's rate. The payment is checked
   with Paystack here (never trusted from the app), the same way as renew-subscription.js.
   ============================================================ */

const { CATALOG } = require("./_catalog");
const { getSupabaseFor, getJobsClient } = require("./_supabase");
const { tenantCountry, foreignMinimum } = require("./_lib/tenant-country");
const { addCycle, generateCommissions } = require("./_lib/billing");
const { corsHeaders, handlePreflight } = require("./_lib/cors");

const BRANCH_SHARE = 0.8;
const CYCLES = ["monthly", "yearly"];
// The business apps that can already work with more than one branch. Add an app here only when its own
// lists and reports follow the branch (docs/PLAN-branches.md, Stage B): nobody may pay for a branch before that.
const BRANCH_APPS = ["pharmacy", "diagnostics", "clinic", "church", "gym", "hotel", "transport", "accounts"];
const PLAN_KEY = { monthly: "standard", yearly: "yearly" };   // the app's own plan keys in _catalog.js
function ghanaPesewas(product, cycle) {
  const step = cycle === "yearly" ? 1000 : 100;
  return Math.floor((CATALOG[product].plans[PLAN_KEY[cycle]].price * 80) / 100 / step) * step;
}

// what one branch costs this business: { amountPesewas to charge, minPesewas to accept, local }
async function branchPrice(jobsDb, product, tenantId, cycle) {
  const where = await tenantCountry(jobsDb, product, tenantId);
  if (where.country === "GH") {
    const p = ghanaPesewas(product, cycle);
    return { amountPesewas: p, minPesewas: p, local: { currency: "GHS", amount: p / 100 } };
  }
  const f = await foreignMinimum(jobsDb, product, PLAN_KEY[cycle], where.country);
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
  const product = body.product || "pos", biz = product !== "pos";
  if (biz && !BRANCH_APPS.includes(product)) return reply(400, { error: "Branches are not available for this app yet" });
  if (!tenantId || !CYCLES.includes(cycle) || !["quote", "pay"].includes(mode)) return reply(400, { error: "Missing or invalid fields" });

  const jobsDb = getJobsClient();
  const db = getSupabaseFor(product);
  const BRANCHES = biz ? "biz_branches" : "branches";

  try {
    let org;
    if (biz) {
      ({ data: org } = await db.from("biz_orgs").select("id").eq("id", tenantId).eq("app", product).maybeSingle());
      if (org) {
        const { data: bill } = await db.from("biz_billing").select("sales_agent_id").eq("org_id", tenantId).maybeSingle();
        org.sales_agent_id = bill && bill.sales_agent_id;   // the business apps keep the marketer on biz_billing
      }
    } else {
      ({ data: org } = await db.from("organizations").select("id, sales_agent_id, is_active").eq("id", tenantId).maybeSingle());
    }
    if (!org) return reply(404, { error: "Business not found" });
    const price = await branchPrice(jobsDb, product, tenantId, cycle);
    if (!price) return reply(503, { error: "Branch prices for your country are not available right now. Please try again later." });
    if (mode === "quote") return reply(200, { amountPesewas: price.amountPesewas, local: price.local });

    if (!reference) return reply(400, { error: "Missing payment reference" });
    // the business apps name the payment after the business, so a payment made for anything else can't buy a branch
    if (biz && !String(reference).startsWith(`MAN-BR-${product}-${tenantId}-`)) return reply(400, { error: "That payment is not for a branch of this business" });
    let branch = null;
    if (branchId) {
      const { data } = await db.from(BRANCHES).select("*").eq("id", branchId).eq("org_id", tenantId).maybeSingle();
      if (!data || data.is_main) return reply(404, { error: "Branch not found" });
      branch = data;
    } else if (branchName.length < 2) {
      return reply(400, { error: "Give the branch a name" });
    }

    // ---- once per payment (one that failed its check, or whose branch could not be saved, may be tried again) ----
    const { data: seen } = await jobsDb.from("subscription_renewals").select("id, status").eq("reference", reference).maybeSingle();
    if (seen && seen.status === "success") return reply(200, { ok: true, alreadyHandled: true });

    // ---- check the payment with Paystack ----
    const vr = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    const vj = await vr.json();
    const txn = vj.data;
    const ok = vj.status === true && txn && txn.status === "success" && txn.currency === "GHS" && txn.amount >= price.minPesewas;
    const log = {
      tenant_product: product, tenant_id: tenantId, reference, event_type: "branch",
      channel: txn && txn.channel === "card" ? "card" : "momo",
      amount: txn && txn.amount ? txn.amount / 100 : 0,
      status: ok ? "success" : "failed",
      error: ok ? null : `branch payment not accepted: paystack_amount=${txn && txn.amount} expected>=${price.minPesewas}`,
    };
    if (seen) {
      // only one of two retries can turn the failed row into a success
      const { data: won, error: wonErr } = await jobsDb.from("subscription_renewals").update(log).eq("reference", reference).eq("status", "failed").select("id");
      if (wonErr) throw new Error(`could not record the payment: ${wonErr.message}`);
      if (!won || !won.length) return reply(200, { ok: true, alreadyHandled: true });
    } else {
      const { error: logErr } = await jobsDb.from("subscription_renewals").insert(log);
      if (logErr && logErr.code === "23505") return reply(200, { ok: true, alreadyHandled: true });   // the same payment, sent twice at once
      if (logErr) throw new Error(`could not record the payment: ${logErr.message}`);   // never deliver a payment that could be used again
    }
    if (!ok) return reply(400, { error: "Payment verification failed" });

    let result;
    try {
      if (branch) {
        // renewing: extend from the current paid-through date, or from today if it had run out over a week ago
        let from = branch.paid_through_date ? new Date(branch.paid_through_date) : new Date();
        if (from < new Date(Date.now() - 7 * 864e5)) from = new Date();
        const paidThrough = addCycle(from, cycle);
        const { error: ue } = await db.from(BRANCHES).update({ paid_through_date: paidThrough, plan_cycle: cycle, is_active: true }).eq("id", branch.id);
        if (ue) throw ue;
        result = { branchId: branch.id, paidThroughDate: paidThrough, renewed: true };
      } else {
        const paidThrough = addCycle(new Date(), cycle);
        // the payment is already taken: a name used twice gets a number instead of an error
        const { data: named } = await db.from(BRANCHES).select("name").eq("org_id", tenantId);
        const taken = new Set((named || []).map((b) => b.name.toLowerCase()));
        let name = branchName;
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${branchName.slice(0, 56)} ${i}`;
        const { data: nb, error: be } = await db.from(BRANCHES)
          .insert({ org_id: tenantId, name, plan_cycle: cycle, paid_through_date: paidThrough })
          .select().single();
        if (be) throw be;
        // the menu is shared: every item starts at 0 here, except "made to order" dishes, which copy Main's on/off
        // (the business apps work out stock from each branch's own records, so there is nothing to create)
        const { data: prods } = biz ? { data: [] } : await db.from("products").select("id, stock, made_to_order").eq("org_id", tenantId);
        const rows = (prods || []).map((p) => ({ branch_id: nb.id, product_id: p.id, stock: p.made_to_order ? Number(p.stock) || 0 : 0 }));
        for (let i = 0; i < rows.length; i += 500) await db.from("branch_products").insert(rows.slice(i, i + 500));
        result = { branchId: nb.id, paidThroughDate: paidThrough, created: true };
      }
    } catch (e) {
      // paid but not delivered: let the same payment be tried again
      await jobsDb.from("subscription_renewals").update({ status: "failed", error: `paid, but the branch was not saved: ${e.message}`.slice(0, 500) }).eq("reference", reference);
      throw e;
    }

    if (org.sales_agent_id) {
      try {
        await generateCommissions(jobsDb, {
          tenantProduct: product, tenantId, agentId: org.sales_agent_id, reference, plan: PLAN_KEY[cycle],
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
