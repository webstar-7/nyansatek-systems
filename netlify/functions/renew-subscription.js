/* ============================================================
   POST /.netlify/functions/renew-subscription
   Body: { reference, tenantProduct, tenantId }

   Called from INSIDE pos.html / School's app (not the storefront)
   when an admin clicks "Renew Now" -- e.g. paying ahead of the
   automatic renewal date. Verifies the payment directly with
   Paystack (never trusts the client), then extends paid_through_date
   from the tenant's CURRENT due date (not from today) -- so an early
   payment doesn't shift their regular cycle forward, it just tops it
   up. This matches the "early renewal" rule agreed for this project.
   ============================================================ */

const { CATALOG, isAcceptedPrice } = require("./_catalog");
const { tenantCountry, foreignMinimum } = require("./_lib/tenant-country");
const { getSupabaseFor, getJobsClient } = require("./_supabase");
const { addCycle, generateCommissions } = require("./_lib/billing");
const { corsHeaders, handlePreflight } = require("./_lib/cors");

const { BIZ_APPS } = require("./_provisioners/biz");
const TENANT_TABLES = { pos: "organizations", school: "institutions", hrms: "organizations" };
// HRMS calls its status column `status`; POS and School call it `subscription_status`.
const STATUS_COLUMN = { hrms: "status" };
// The business apps (Accounts, Hotel & Lodge, ...): one shared table, status column `status`.
for (const app of BIZ_APPS) { TENANT_TABLES[app] = "biz_orgs"; STATUS_COLUMN[app] = "status"; }

exports.handler = async (event) => {
  const preflight = handlePreflight(event);
  if (preflight) return preflight;

  const headers = corsHeaders(event.headers.origin);
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: "Method not allowed" };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid JSON" }) };
  }

  const { reference, tenantProduct, tenantId } = body;
  if (!reference || !tenantProduct || !tenantId || !TENANT_TABLES[tenantProduct]) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Missing or invalid fields" }) };
  }

  const jobsDb = getJobsClient();
  const db = getSupabaseFor(tenantProduct);
  const table = TENANT_TABLES[tenantProduct];

  try {
    // ---- idempotency, same pattern as verify-and-provision.js ----
    const { data: existing } = await jobsDb.from("subscription_renewals").select("*").eq("reference", reference).maybeSingle();
    if (existing) {
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, alreadyHandled: true }) };
    }

    const { data: tenant } = await db.from(table).select("*").eq("id", tenantId).maybeSingle();
    if (!tenant) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: "Tenant not found" }) };
    }

    const catalogPlan = CATALOG[tenantProduct] && CATALOG[tenantProduct].plans[tenant.plan_key];
    if (!catalogPlan) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "No matching catalog plan" }) };
    }

    // ---- verify directly with Paystack -- never trust the client ----
    const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    const verifyJson = await verifyRes.json();
    const txn = verifyJson.data;

    // the current price, or the pre-2027 price during the grace period (an app still cached on an old version)
    const where = await tenantCountry(jobsDb, tenantProduct, tenantId);
    const foreign = where.country !== "GH" ? await foreignMinimum(jobsDb, tenantProduct, tenant.plan_key, where.country) : null;
    const amountOk = where.country === "GH" ? isAcceptedPrice(tenantProduct, tenant.plan_key, txn && txn.amount)
      : !!(foreign && txn && txn.amount >= foreign.minPesewas);
    const isValid = verifyJson.status === true && txn && txn.status === "success" && txn.currency === "GHS" && amountOk;
    const paidGHS = isValid ? txn.amount / 100 : catalogPlan.price / 100;

    await jobsDb.from("subscription_renewals").insert({
      tenant_product: tenantProduct,
      tenant_id: tenantId,
      reference,
      event_type: "renewal",
      channel: txn && txn.channel === "card" ? "card" : "momo",
      amount: paidGHS,
      status: isValid ? "success" : "failed",
      error: isValid ? null : `verification failed: paystack_amount=${txn && txn.amount} expected=${catalogPlan.price}`,
    });

    if (!isValid) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "Payment verification failed" }) };
    }

    // Extend from the CURRENT due date, not today -- paying early tops
    // up the existing cycle rather than shifting it forward.
    // A business app that had already been locked (more than 7 days past due) starts a fresh cycle today.
    let from = tenant.paid_through_date || new Date();
    if (BIZ_APPS.includes(tenantProduct) && tenant.paid_through_date && new Date(tenant.paid_through_date) < new Date(Date.now() - 7 * 864e5)) from = new Date();
    const newPaidThrough = addCycle(from, catalogPlan.cycle);
    await db.from(table).update({ paid_through_date: newPaidThrough, [STATUS_COLUMN[tenantProduct] || "subscription_status"]: "active" }).eq("id", tenantId);

    // the business apps keep the marketer on biz_billing, not on the business row
    if (BIZ_APPS.includes(tenantProduct) && !tenant.sales_agent_id) {
      const { data: bill } = await db.from("biz_billing").select("sales_agent_id").eq("org_id", tenantId).maybeSingle();
      if (bill && bill.sales_agent_id) tenant.sales_agent_id = bill.sales_agent_id;
    }
    if (tenant.sales_agent_id) {
      try {
        await generateCommissions(jobsDb, {
          tenantProduct,
          tenantId,
          agentId: tenant.sales_agent_id,
          reference,
          plan: tenant.plan_key,
          amountPaidGHS: paidGHS, // commission on what was actually paid
          eventType: "renewal",
        });
      } catch (commissionErr) {
        console.error("Renewal commission generation failed (non-fatal):", commissionErr);
      }
    }

    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, paidThroughDate: newPaidThrough }) };
  } catch (err) {
    console.error("renew-subscription error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Internal error" }) };
  }
};
