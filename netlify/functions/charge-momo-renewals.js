/* ============================================================
   Scheduled function -- runs daily (see netlify.toml).

   Finds every MoMo-paying tenant (across BOTH Supabase projects)
   whose paid_through_date has arrived, and initiates that cycle's
   charge via Paystack's Charge API. This only STARTS the charge --
   MoMo payments complete offline (the customer approves via a PIN
   prompt on their phone), so the actual success/failure, the
   paid_through_date update, and commission generation all happen
   later in paystack-webhook.js when Paystack's webhook tells us
   what happened.

   Card renewals need NONE of this -- Paystack's own Subscriptions
   engine charges those silently on its own schedule.
   ============================================================ */

const { CATALOG } = require("./_catalog");
const { getSupabaseFor, getJobsClient } = require("./_supabase");
const { chargeMomo } = require("./_lib/billing");
const { TENANT_TABLES, creditRenewal, failRenewal } = require("./_lib/renewals");

async function processProduct(product, jobsDb) {
  const db = getSupabaseFor(product);
  const table = TENANT_TABLES[product];
  const today = new Date().toISOString().split("T")[0];

  const { data: due, error } = await db
    .from(table)
    .select("*")
    .eq("payment_channel", "momo")
    .eq("subscription_status", "active")
    .lte("paid_through_date", today);

  if (error) {
    console.error(`Failed to fetch due ${product} tenants:`, error);
    return { attempted: 0, failed: 0 };
  }

  let attempted = 0;
  let failed = 0;

  // Businesses outside Ghana are never charged by Ghana Mobile Money (they pay by card, in their own currency).
  const ids = (due || []).map((t) => t.id);
  const { data: foreign } = ids.length
    ? await jobsDb.from("tenant_billing").select("tenant_id").eq("product", product).neq("country", "GH").in("tenant_id", ids)
    : { data: [] };
  const abroad = new Set((foreign || []).map((r) => r.tenant_id));

  // A charge we have not heard back on may still be approved: never ask for the same month twice.
  const { data: open, error: openErr } = ids.length
    ? await jobsDb.from("subscription_renewals").select("tenant_id").eq("tenant_product", product).eq("status", "pending").in("tenant_id", ids)
    : { data: [] };
  if (openErr) {
    console.error(`Could not read the open ${product} charges -- charging nobody this run:`, openErr);
    return { attempted: 0, failed: 0 };
  }
  const waiting = new Set((open || []).map((r) => r.tenant_id));

  for (const tenant of due || []) {
    if (abroad.has(tenant.id) || waiting.has(tenant.id)) continue;
    const catalogPlan = CATALOG[product] && CATALOG[product].plans[tenant.plan_key];
    if (!catalogPlan) {
      console.error(`No catalog entry for ${product}/${tenant.plan_key} on tenant ${tenant.id} -- skipping`);
      continue;
    }
    if (!tenant.momo_phone || !tenant.momo_provider) {
      console.error(`Tenant ${tenant.id} is momo but missing phone/provider -- skipping`);
      continue;
    }

    attempted++;
    const reference = `RNW-${product}-${tenant.id}-${Date.now()}`;

    const { error: logErr } = await jobsDb.from("subscription_renewals").insert({
      tenant_product: product,
      tenant_id: tenant.id,
      reference,
      event_type: "renewal",
      channel: "momo",
      amount: catalogPlan.price / 100,
      status: "pending",
    });
    if (logErr) {
      failed++;
      console.error(`Could not log the charge for tenant ${tenant.id} -- not charging:`, logErr);
      continue;
    }

    try {
      const contactEmail = tenant.contact_email || tenant.email;
      const result = await chargeMomo({
        email: contactEmail,
        amountPesewas: catalogPlan.price,
        phone: tenant.momo_phone,
        provider: tenant.momo_provider,
        reference,
      });

      if (!result.ok) {
        failed++;
        // Our side or Paystack's (a wrong key, too many requests, an outage): not the customer's fault.
        // The row stays pending and settleOpenCharges finds out what happened.
        if (result.httpStatus >= 500 || [401, 403, 429].includes(result.httpStatus)) {
          console.error(`MoMo charge for tenant ${tenant.id} got HTTP ${result.httpStatus}:`, result.raw);
          continue;
        }
        // Paystack refused the charge itself (a prompt that never even sent): pause straight away. A prompt
        // that WAS sent is settled by the webhook, or by settleOpenCharges if no notice comes.
        await failRenewal({ product, tenantId: tenant.id, reference, reason: JSON.stringify(result.raw) });
      }
      // If result.ok, the charge is now pending the customer's PIN
      // approval -- we wait for the webhook, we don't assume success here.
    } catch (chargeErr) {
      // No answer from Paystack: the prompt may or may not have gone out, so nobody is paused on a guess.
      failed++;
      console.error(`MoMo renewal charge got no answer for tenant ${tenant.id}:`, chargeErr);
    }
  }

  return { attempted, failed };
}

exports.handler = async () => {
  const jobsDb = getJobsClient();
  const settled = await settleOpenCharges(jobsDb);   // first, so a payment we missed is credited before anyone is charged
  const posResult = await processProduct("pos", jobsDb);
  const schoolResult = await processProduct("school", jobsDb);

  console.log("MoMo renewal run:", { settled, pos: posResult, school: schoolResult });
  return { statusCode: 200, body: JSON.stringify({ settled, pos: posResult, school: schoolResult }) };
};

// ---- Safety net: charges we never heard back on. Paystack is asked what happened to each: ----
// ---- paid -> credited; refused, or not approved within a day -> closed and the business paused; ----
// ---- never reached Paystack -> closed, and asked again on this run. If Paystack can't be asked, ----
// ---- it waits for the next run. ----
const WAIT_HOURS = 20;   // the job runs every 24 hours, so a prompt gets one full day
async function settleOpenCharges(jobsDb) {
  const out = { credited: 0, failed: 0, waiting: 0 };
  const { data: open, error } = await jobsDb.from("subscription_renewals").select("*").eq("status", "pending");
  if (error) {
    console.error("Failed to fetch open renewals:", error);
    return out;
  }
  for (const row of open || []) {
    if (!TENANT_TABLES[row.tenant_product]) continue;
    const ref = { product: row.tenant_product, tenantId: row.tenant_id, reference: row.reference };
    const expired = new Date(row.created_at) < new Date(Date.now() - WAIT_HOURS * 36e5);
    try {
      const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(row.reference)}`, {
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
      });
      const json = await res.json();
      const txn = json.status === true ? json.data : null;
      if (txn && txn.status === "success" && txn.currency === "GHS" && txn.amount >= Math.round(row.amount * 100)) {
        await creditRenewal({ ...ref, channel: row.channel, amountPesewas: txn.amount });
        out.credited++;
      } else if (txn && (txn.status === "failed" || (expired && txn.status !== "success"))) {
        await failRenewal({ ...ref, reason: txn.status === "failed" ? txn.gateway_response || "failed" : `not approved within a day (${txn.status})` });
        out.failed++;
      } else if (!txn && expired && /not found/i.test(json.message || "")) {
        await failRenewal({ ...ref, reason: "the charge never reached Paystack", suspend: false });
        out.failed++;
      } else out.waiting++;
    } catch (e) {
      out.waiting++;
      console.error(`Could not settle ${row.reference}, trying again next run:`, e);
    }
  }
  return out;
}
