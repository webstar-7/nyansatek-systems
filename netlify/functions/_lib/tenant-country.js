/* Which country a business bought in (tenant_billing, written at sign-up) and what a renewal or
   upgrade payment must be for a business outside Ghana. Until the apps show local prices (Phase 3),
   their renew button may still ask for the Ghana price: any payment that covers the local price at
   today's rate is accepted (3% allowed for rate movement), so nobody pays without being served. */
const { localPrice } = require("../_catalog");
const { ghsPerUnit, toPesewas } = require("./fx");

async function tenantCountry(jobsDb, product, tenantId) {
  const { data } = await jobsDb.from("tenant_billing").select("country, currency").eq("product", product).eq("tenant_id", tenantId).maybeSingle();
  return data || { country: "GH", currency: "GHS" };
}

// For a foreign business: { minPesewas } the payment must reach, or null if it can't be priced right now.
async function foreignMinimum(jobsDb, product, planKey, country) {
  const price = localPrice(product, planKey, country);
  if (!price) return null;
  const rate = await ghsPerUnit(jobsDb, price.currency);
  if (!rate) return null;
  return { minPesewas: Math.floor(toPesewas(price.amount, rate) * 0.97), price };
}

module.exports = { tenantCountry, foreignMinimum };
