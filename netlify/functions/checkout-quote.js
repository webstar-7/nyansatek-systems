/* ============================================================
   POST /.netlify/functions/checkout-quote
   Body: { product, plan, country, preview? }   (preview: just the amount, nothing saved)
   -> { ok, reference, country, currency, localAmount, chargePesewas, ghsPerUnit }

   Called by the checkout page before the payment window opens. Ghana
   pays the catalog price in GHS. Elsewhere the buyer's local price is
   converted at the stored daily rate; the quote is saved under a
   reference, and verify-and-provision.js checks the Paystack payment
   against THAT row, so the browser's numbers are never trusted.
   ============================================================ */
const { localPrice, countryOf, COUNTRIES } = require("./_catalog");
const { getJobsClient } = require("./_supabase");
const { ghsPerUnit, toPesewas } = require("./_lib/fx");

const reply = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { ok: false, error: "Method not allowed" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { ok: false, error: "Invalid JSON" }); }
  const country = countryOf(body.country);
  const price = localPrice(body.product, body.plan, country);
  if (!price) return reply(400, { ok: false, error: "Unknown product or plan" });

  const reference = `NYT-${body.product}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (country === "GH") {
    return reply(200, { ok: true, reference, country, currency: "GHS", localAmount: price.amount, chargePesewas: price.amount, ghsPerUnit: 1 });
  }
  const jobsDb = getJobsClient();
  const rate = await ghsPerUnit(jobsDb, price.currency);
  if (!rate) return reply(503, { ok: false, error: `We can't take payments from ${COUNTRIES[country].name} at the moment. Please try again later or contact us on WhatsApp.` });
  const chargePesewas = toPesewas(price.amount, rate);
  if (body.preview) return reply(200, { ok: true, country, currency: price.currency, localAmount: price.amount, chargePesewas, ghsPerUnit: rate });
  const { error } = await jobsDb.from("checkout_quotes").insert({
    reference, product: body.product, plan: body.plan, country, currency: price.currency,
    local_amount: price.amount, ghs_pesewas: chargePesewas, ghs_per_unit: rate,
  });
  if (error) return reply(500, { ok: false, error: "Could not prepare the payment. Please try again." });
  return reply(200, { ok: true, reference, country, currency: price.currency, localAmount: price.amount, chargePesewas, ghsPerUnit: rate });
};
