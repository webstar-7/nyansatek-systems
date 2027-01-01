/* ============================================================
   POST /.netlify/functions/paystack-webhook
   Configure this URL in your Paystack dashboard under
   Settings → API Keys & Webhooks -- for BOTH Test and Live mode.

   Handles four cases:

   1. Initial signup (charge.success) -- reference starts "NYT-" (set by checkout.js).
      Forwarded to verify-and-provision.js.

   2. Our own MoMo renewal charge succeeding (charge.success) -- reference starts
      "RNW-" (set by charge-momo-renewals.js).

   3. A card renewal Paystack charged by itself (invoice.update with paid: true). The
      invoice names the subscription; charge.success for the same payment may not, so
      it is ignored. Every app that sells card subscriptions is searched.

   4. A renewal failing -- invoice.payment_failed (card) or charge.failed (momo).

   Renewals are credited in _lib/renewals.js, once per payment.
   ============================================================ */

const crypto = require("crypto");
const { getSupabaseFor } = require("./_supabase");
const { TENANT_TABLES, parseRenewalReference, findCardSubscriber, creditRenewal, failRenewal } = require("./_lib/renewals");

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
      const { reference, metadata } = payload.data;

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
      }
      // Any other charge.success (e.g. a one-off test charge) is ignored.
    } else if (payload.event === "invoice.update") {
      // ---- Case 3: Paystack charged a card subscription ----
      const d = payload.data, txn = d.transaction || {};
      if ((d.paid === true || d.paid === 1) && txn.reference) {
        const code = d.subscription && d.subscription.subscription_code;
        const found = await findCardSubscriber(code);
        if (found) await creditRenewal({ ...found, channel: "card", reference: txn.reference, amountPesewas: txn.amount || d.amount });
        else console.error("A card renewal was paid but no business has that subscription:", code, txn.reference);
      }
    } else if (payload.event === "invoice.payment_failed") {
      // ---- Case 4a: a card renewal failed ----
      // POS and School pause at once, as for Mobile Money, unless the owner has paid another way. The other apps
      // lock by themselves 7 days after the paid-until date, so there is nothing to do for them.
      const found = await findCardSubscriber(payload.data.subscription && payload.data.subscription.subscription_code);
      if (found && TENANT_TABLES[found.product]) {
        const { error } = await getSupabaseFor(found.product).from(TENANT_TABLES[found.product]).update({ subscription_status: "suspended" })
          .eq("id", found.tenantId).lte("paid_through_date", new Date().toISOString().slice(0, 10));
        if (error) throw error;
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
    // Ask Paystack to send it again. That is safe: every payment is credited once, by its reference.
    console.error("Webhook handling error:", err);
    return { statusCode: 500, body: "try again" };
  }

  return { statusCode: 200, body: "ok" };
};
