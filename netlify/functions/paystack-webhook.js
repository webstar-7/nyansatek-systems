/* ============================================================
   POST /.netlify/functions/paystack-webhook
   Configure this URL in your Paystack dashboard under
   Settings → API Keys & Webhooks -- for BOTH Test and Live mode.

   Handles four distinct cases, all arriving as charge.success
   (or, for failures, invoice.payment_failed / charge.failed):

   1. Initial signup -- reference starts "NYT-" (set by checkout.js).
      Forwarded to verify-and-provision.js exactly as before.

   2. Our own MoMo renewal charge succeeding -- reference starts
      "RNW-" (set by charge-momo-renewals.js). Update paid_through_date,
      mark the renewal row success, generate commissions.

   3. A Paystack-subscription-driven CARD renewal succeeding --
      identified by a `plan` object in the payload (Paystack's own
      docs warn charge.success fires for these too, not just one-time
      charges). We match it to a tenant via paystack_subscription_code,
      since we don't control this reference format.

   4. A renewal failing -- invoice.payment_failed (card) or
      charge.failed (momo). Suspends that tenant's access immediately.
   ============================================================ */

const crypto = require("crypto");
const { getSupabaseFor } = require("./_supabase");
const { TENANT_TABLES, parseRenewalReference, creditRenewal, failRenewal } = require("./_lib/renewals");

// Paystack's own subscription references aren't ours to parse -- find the
// tenant by the subscription_code we stored at signup, checking both
// projects since the webhook doesn't tell us which product it's for.
async function findTenantBySubscriptionCode(subscriptionCode) {
  for (const product of ["pos", "school"]) {
    const db = getSupabaseFor(product);
    const table = TENANT_TABLES[product];
    const { data } = await db.from(table).select("*").eq("paystack_subscription_code", subscriptionCode).maybeSingle();
    if (data) return { product, tenant: data };
  }
  return null;
}

exports.handler = async (event) => {
  const signature = event.headers["x-paystack-signature"];
  const secret = process.env.PAYSTACK_SECRET_KEY;

  const expected = crypto.createHmac("sha512", secret).update(event.body).digest("hex");
  if (signature !== expected) {
    return { statusCode: 401, body: "Invalid signature" };
  }

  const payload = JSON.parse(event.body);

  try {
    if (payload.event === "charge.success") {
      const { reference, metadata, plan } = payload.data;

      const ownRef = parseRenewalReference(reference);

      if (reference && reference.startsWith("NYT-")) {
        // ---- Case 1: initial signup ----
        const baseUrl = process.env.URL || `https://${event.headers.host}`;
        await fetch(`${baseUrl}/.netlify/functions/verify-and-provision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reference,
            order: {
              product: metadata.product,
              plan: metadata.plan,
              country: metadata.country, // buyers outside Ghana: checked against their saved quote
              businessName: metadata.businessName,
              ownerName: metadata.ownerName,
              phone: metadata.phone,
              email: payload.data.customer.email,
              location: metadata.location,
              source: metadata.source,
              salesCode: metadata.salesCode,       // this notice usually arrives before the buyer's browser does,
              momoProvider: metadata.momoProvider, // so it must carry everything the browser would have sent
            },
          }),
        });
      } else if (ownRef) {
        // ---- Case 2: our own MoMo renewal charge succeeded ----
        await creditRenewal({ ...ownRef, channel: "momo", reference, amountPesewas: payload.data.amount });
      } else if (plan) {
        // ---- Case 3: Paystack-subscription-driven card renewal ----
        const subscriptionCode = plan.subscription_code || (payload.data.subscription && payload.data.subscription.subscription_code);
        const found = subscriptionCode ? await findTenantBySubscriptionCode(subscriptionCode) : null;
        if (found) {
          await creditRenewal({ product: found.product, tenantId: found.tenant.id, channel: "card", reference, amountPesewas: payload.data.amount });
        } else {
          console.error("charge.success had a plan object but no matching tenant found for subscription:", subscriptionCode);
        }
      }
      // Any other charge.success (e.g. a one-off test charge) is ignored.
    } else if (payload.event === "invoice.payment_failed") {
      // ---- Case 4a: card renewal failed ----
      const subscriptionCode = payload.data.subscription && payload.data.subscription.subscription_code;
      const found = subscriptionCode ? await findTenantBySubscriptionCode(subscriptionCode) : null;
      if (found) {
        // a card charge Paystack made itself: there is no row of ours to close, so the business is paused directly
        await getSupabaseFor(found.product).from(TENANT_TABLES[found.product]).update({ subscription_status: "suspended" }).eq("id", found.tenant.id);
      }
    } else if (payload.event === "charge.failed") {
      // ---- Case 4b: our own MoMo renewal charge failed / was declined ----
      const ownRef = parseRenewalReference(payload.data.reference);
      if (ownRef) {
        await failRenewal({
          ...ownRef,
          reference: payload.data.reference,
          reason: payload.data.gateway_response || "charge.failed",
        });
      }
    }
  } catch (err) {
    // Log but still return 200. A MoMo renewal that could not be credited stays "pending" and
    // charge-momo-renewals.js asks Paystack about it on its next run.
    console.error("Webhook handling error:", err);
  }

  // Always 200 quickly so Paystack doesn't retry unnecessarily.
  return { statusCode: 200, body: "ok" };
};
