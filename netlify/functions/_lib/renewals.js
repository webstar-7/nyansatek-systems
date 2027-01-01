/* ============================================================
   Crediting and failing automatic renewals: Mobile Money (POS, Restaurant and School) and cards (every app).
   Used by paystack-webhook.js,
   when Paystack tells us what happened, and by charge-momo-renewals.js, which asks Paystack about any
   charge we never heard back on.

   subscription_renewals has one row per payment reference, and its status decides everything: only the
   call that turns the row into "success" adds the time, so the same notice twice, or a notice and the
   daily check together, add it once.
   ============================================================ */
const { CATALOG } = require("../_catalog");
const { getSupabaseFor, getJobsClient, isConfigured } = require("../_supabase");
const { addCycle, generateCommissions } = require("./billing");

const { BIZ_APPS } = require("../_provisioners/biz");

const TENANT_TABLES = { pos: "organizations", school: "institutions" };   // the apps renewed by Mobile Money prompt

// Where each app keeps its plan. `billing`: the payment details and marketer are in a table of their own.
const STORES = {
  pos: { table: "organizations", status: "subscription_status" },          // Restaurant too
  school: { table: "institutions", status: "subscription_status" },
  gold: { table: "organizations", status: "subscription_status" },
  hrms: { table: "organizations", status: "status", billing: "org_billing" },
};
for (const app of BIZ_APPS) STORES[app] = { table: "biz_orgs", status: "status", billing: "biz_billing" };

// Whose card subscription is this? { product, tenantId } or null.
async function findCardSubscriber(code) {
  if (!code) return null;
  for (const product of ["pos", "school", "gold", "hrms", BIZ_APPS[0]]) {   // the business apps share one table
    if (!isConfigured(product)) continue;
    const { table, billing } = STORES[product], db = getSupabaseFor(product);
    const { data, error } = await db.from(billing || table).select("*").eq("paystack_subscription_code", code).maybeSingle();
    if (error) throw error;
    if (!data) continue;
    if (product !== BIZ_APPS[0]) return { product, tenantId: billing ? data.org_id : data.id };
    const { data: org, error: oe } = await db.from("biz_orgs").select("id, app").eq("id", data.org_id).maybeSingle();
    if (oe) throw oe;
    return org && { product: org.app, tenantId: org.id };
  }
  return null;
}

// RNW-{product}-{tenantId}-{timestamp}. The tenant id is a UUID, which has dashes of its own.
function parseRenewalReference(reference) {
  const m = /^RNW-([a-z]+)-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-\d+$/i.exec(reference || "");
  return m && TENANT_TABLES[m[1]] ? { product: m[1], tenantId: m[2] } : null;
}

// The payment went through: add the time paid for. Returns false if it was already credited.
async function creditRenewal({ product, tenantId, channel, reference, amountPesewas }) {
  const db = getSupabaseFor(product), jobsDb = getJobsClient(), { table, status, billing } = STORES[product];
  const { data: tenant, error: te } = await db.from(table).select("*").eq("id", tenantId).maybeSingle();
  if (te) throw te;
  const plan = tenant && CATALOG[product].plans[tenant.plan_key];
  if (!plan) throw new Error(`paid renewal ${reference}: no business or plan for ${product}/${tenantId}`);
  const amount = (amountPesewas || plan.price) / 100;   // what Paystack actually charged

  const { data: won, error: ce } = await jobsDb.from("subscription_renewals").update({ status: "success", error: null, amount })
    .eq("reference", reference).in("status", ["pending", "failed"]).select("id");
  if (ce) throw ce;
  if (!won || !won.length) {
    // already credited, or (a card charged by Paystack itself) not in the log yet
    const { error: ie } = await jobsDb.from("subscription_renewals").insert({ tenant_product: product, tenant_id: tenantId, reference,
      event_type: "renewal", channel, amount, status: "success" });
    if (ie && ie.code === "23505") return false;
    if (ie) throw ie;
  }

  let from = tenant.paid_through_date || new Date();
  // a business app already locked (over 7 days past due) starts a fresh cycle today, as in renew-subscription.js
  if (BIZ_APPS.includes(product) && new Date(from) < new Date(Date.now() - 7 * 864e5)) from = new Date();
  const { error: ue } = await db.from(table).update({ paid_through_date: addCycle(from, plan.cycle), [status]: "active" }).eq("id", tenantId);
  if (ue) {
    await jobsDb.from("subscription_renewals").update({ status: "pending", error: "paid, but the business was not updated yet" }).eq("reference", reference);
    throw ue;   // the daily check picks it up again
  }

  let agentId = tenant.sales_agent_id;
  if (billing) {
    const { data: bill } = await db.from(billing).select("sales_agent_id").eq("org_id", tenantId).maybeSingle();
    agentId = bill && bill.sales_agent_id;
  }
  if (agentId) {
    try {
      await generateCommissions(jobsDb, { tenantProduct: product, tenantId, agentId, reference, plan: tenant.plan_key,
        amountPaidGHS: amount, eventType: "renewal" });
    } catch (e) { console.error("Renewal commission generation failed (non-fatal):", e); }
  }
  return true;
}

// The payment did not go through: close it and pause the business, unless it was credited or the owner has paid another way since.
async function failRenewal({ product, tenantId, reference, reason, suspend = true }) {
  const db = getSupabaseFor(product), jobsDb = getJobsClient(), table = TENANT_TABLES[product];
  const { data: closed, error } = await jobsDb.from("subscription_renewals").update({ status: "failed", error: String(reason || "").slice(0, 500) })
    .eq("reference", reference).eq("status", "pending").select("id");
  if (error) throw error;
  if (!suspend || !closed || !closed.length) return false;
  const today = new Date().toISOString().slice(0, 10);
  const { error: ue } = await db.from(table).update({ subscription_status: "suspended" }).eq("id", tenantId).lte("paid_through_date", today);
  if (ue) throw ue;
  return true;
}

// Which Mobile Money network a payment came from, as the code Paystack's Charge API wants (mtn, vod, atl).
function momoNetwork(txn) {
  const a = (txn && txn.authorization) || {}, s = `${a.bank || ""} ${a.brand || ""}`;
  return /mtn/i.test(s) ? "mtn" : /vod|telecel/i.test(s) ? "vod" : /atl|airtel|tigo/i.test(s) ? "atl" : null;
}

module.exports = { TENANT_TABLES, parseRenewalReference, findCardSubscriber, creditRenewal, failRenewal, momoNetwork };
