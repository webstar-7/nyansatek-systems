/* ============================================================
   Marketers' money in their own currency (Phase 4).

   Every commission row keeps two figures:
     - commission_amount / amount_paid: GH₵ at the day's rate (as before; the
       monthly GH₵100 rule and company totals use these)
     - local_commission / local_amount_paid: in the SALE's currency (`currency`)

   A marketer is shown and paid in their own country's currency
   (sales_agents.country). A row in that same currency is paid exactly.
   A row in another currency is converted: to cedis at the rate on the
   day of the sale (its recorded GH₵ figure), to naira at today's rate.
   ============================================================ */
const { COUNTRIES } = require("../_catalog");
const { getJobsClient } = require("../_supabase");
const { ghsPerUnit } = require("./fx");

const r2 = (x) => Math.round(x * 100) / 100;

// { country, currency, symbol, rate } where rate = cedis per unit of the currency (1 for GHS).
// rate is null if no usable exchange rate (then amounts in another currency can't be converted).
async function moneyFor(country) {
  const c = COUNTRIES[country] ? country : "GH";
  const { currency, symbol } = COUNTRIES[c];
  const rate = currency === "GHS" ? 1 : await ghsPerUnit(getJobsClient(), currency).catch(() => null);
  return { country: c, currency, symbol, rate };
}

const fromGHS = (ghs, m) => (m.currency === "GHS" ? r2(Number(ghs || 0)) : m.rate ? r2(Number(ghs || 0) / m.rate) : 0);

// A commission row in the marketer's currency.
function payAmount(row, m) {
  if ((row.currency || "GHS") === m.currency && row.local_commission != null) return Number(row.local_commission);
  return fromGHS(row.commission_amount, m);
}
function saleAmount(row, m) {
  if ((row.currency || "GHS") === m.currency && row.local_amount_paid != null) return Number(row.local_amount_paid);
  return fromGHS(row.amount_paid, m);
}

module.exports = { moneyFor, fromGHS, payAmount, saleAmount };
