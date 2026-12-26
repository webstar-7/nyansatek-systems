/* Scheduled daily (netlify.toml): refresh the exchange rates used for foreign prices (see _lib/fx.js). */
const { getJobsClient } = require("./_supabase");
const { refreshRates } = require("./_lib/fx");
const { COUNTRIES } = require("./_catalog");

exports.handler = async () => {
  const currencies = [...new Set(Object.values(COUNTRIES).map((c) => c.currency))].filter((c) => c !== "GHS");
  try {
    const rows = await refreshRates(getJobsClient(), currencies);
    console.log("fx rates updated:", rows.map((r) => `${r.currency}=${r.ghs_per_unit}`).join(", "));
    return { statusCode: 200, body: JSON.stringify({ ok: true, updated: rows.length }) };
  } catch (e) {
    console.error("fx update failed:", e);
    return { statusCode: 500, body: JSON.stringify({ ok: false }) };
  }
};
