/* ============================================================
   GET /.netlify/functions/geo -> { country: "NG" }
   The visitor's country, from the header Netlify's proxy adds to every
   request (x-country), or its newer geo header (x-nf-geo). The website
   uses it to pick prices and currency; the visitor can still change
   country in the footer. Prices are always checked on the server.
   ============================================================ */
exports.handler = async (event) => {
  const h = event.headers || {};
  let country = (h["x-country"] || "").toUpperCase();
  if (!country && h["x-nf-geo"]) {
    try { country = (JSON.parse(Buffer.from(h["x-nf-geo"], "base64").toString("utf8")).country || {}).code || ""; } catch (e) { /* ignore */ }
  }
  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    body: JSON.stringify({ country: /^[A-Z]{2}$/.test(country) ? country : null }),
  };
};
