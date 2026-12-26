/* ============================================================
   Exchange rates for selling outside Ghana (Phase 2).
   fx_rates (jobs DB) holds how many cedis one unit of a currency is
   worth. update-fx-rates.js refreshes it every day; if a checkout finds
   the rate older than REFRESH_AFTER_H it tries to refresh it first, and
   it refuses to quote at all if the rate is older than MAX_AGE_H.
   ============================================================ */
const RATE_API = "https://open.er-api.com/v6/latest/GHS";   // free, no key, daily mid-market rates
const REFRESH_AFTER_H = 30;
const MAX_AGE_H = 24 * 7;

async function fetchRates() {
  const res = await fetch(RATE_API);
  const json = await res.json();
  if (!res.ok || json.result !== "success" || !json.rates) throw new Error("rate service: " + (json["error-type"] || res.status));
  return json.rates;   // units of each currency per 1 GHS
}

async function refreshRates(jobsDb, currencies) {
  const rates = await fetchRates();
  const rows = currencies.filter((c) => rates[c] > 0).map((c) => ({
    currency: c, ghs_per_unit: 1 / rates[c], source: RATE_API, fetched_at: new Date().toISOString(),
  }));
  if (rows.length) {
    const { error } = await jobsDb.from("fx_rates").upsert(rows, { onConflict: "currency" });
    if (error) throw error;
  }
  return rows;
}

// Cedis per unit of `currency` (e.g. 0.0085 for NGN), or null if no usable rate.
async function ghsPerUnit(jobsDb, currency) {
  if (currency === "GHS") return 1;
  const read = async () => (await jobsDb.from("fx_rates").select("*").eq("currency", currency).maybeSingle()).data;
  let row = await read();
  const ageH = (r) => (r ? (Date.now() - new Date(r.fetched_at).getTime()) / 36e5 : Infinity);
  if (ageH(row) > REFRESH_AFTER_H) {
    try { await refreshRates(jobsDb, [currency]); row = await read(); } catch (e) { console.warn("fx refresh failed:", e.message); }
  }
  return row && ageH(row) <= MAX_AGE_H ? Number(row.ghs_per_unit) : null;
}

// minor units of a foreign currency -> pesewas, rounded up to a whole pesewa
const toPesewas = (minor, rate) => Math.ceil((minor / 100) * rate * 100);

module.exports = { ghsPerUnit, toPesewas, refreshRates };
