// node tools/test-countries.js -- checks the Phase 2 server logic with a fake database and a fake Paystack.
const path = require("path");
const F = path.join(__dirname, "../netlify/functions/");
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? "  ok   " : "  FAIL ") + msg); if (!cond) failures++; };

// ---- a tiny in-memory stand-in for the Supabase client ----
function fakeDb(tables) {
  const T = (n) => (tables[n] = tables[n] || []);
  function q(name) {
    let rows = null, filters = [], op = "select", payload = null;
    const run = () => {
      let r = T(name).filter((row) => filters.every((f) => f(row)));
      if (op === "update") { r.forEach((row) => Object.assign(row, payload)); return { data: r, error: null }; }
      return { data: r, error: null };
    };
    const api = {
      select() { return api; }, eq(k, v) { filters.push((r) => r[k] === v); return api; }, neq(k, v) { filters.push((r) => r[k] !== v); return api; },
      in(k, vs) { filters.push((r) => vs.includes(r[k])); return api; }, lte() { return api; },
      maybeSingle() { const d = run().data; return Promise.resolve({ data: d[0] || null, error: null }); },
      single() { return api.maybeSingle(); },
      insert(row) { (Array.isArray(row) ? row : [row]).forEach((x) => T(name).push({ ...x })); return Promise.resolve({ error: null }); },
      upsert(row, opt) {
        const keys = (opt && opt.onConflict || "").split(",").filter(Boolean);
        (Array.isArray(row) ? row : [row]).forEach((x) => {
          const i = T(name).findIndex((y) => keys.length && keys.every((k) => y[k] === x[k]));
          if (i >= 0) Object.assign(T(name)[i], x); else T(name).push({ ...x });
        });
        return Promise.resolve({ error: null });
      },
      update(p) { op = "update"; payload = p; return api; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return api;
  }
  return { from: q, tables };
}
const db = fakeDb({ fx_rates: [{ currency: "NGN", ghs_per_unit: 1 / 118.275, fetched_at: new Date().toISOString() }],
  organizations: [{ id: "11111111-1111-1111-1111-111111111111", country: "GH", currency: "GHS" }, { id: "44444444-4444-4444-4444-444444444444", country: "GH", currency: "GHS" }] });
require.cache[require.resolve(F + "_supabase.js")] = { exports: {
  getJobsClient: () => db, getAgentsClient: () => db, getSupabaseFor: () => db, isConfigured: () => true } };
// notifications and provisioners: record calls instead of sending
const sent = [];
const ids = ["11111111-1111-1111-1111-111111111111", "44444444-4444-4444-4444-444444444444", "55555555-5555-5555-5555-555555555555"];
require.cache[require.resolve(F + "_lib/notify.js")] = { exports: {
  sendSMS: async (to) => sent.push(["sms", to]), sendEmail: async (o) => sent.push(["email", o.to]), welcomeEmailHTML: () => "" } };
require.cache[require.resolve(F + "_provisioners/pos.js")] = { exports: {
  provisionPOS: async () => ({ id: ids.shift() }), provisionRest: async () => ({ id: "22222222-2222-2222-2222-222222222222" }) } };
let paystack = null;   // what the fake Paystack verify returns
global.fetch = async (url) => {
  if (String(url).includes("api.paystack.co/transaction/verify")) return { status: 200, ok: true, json: async () => ({ status: true, data: paystack }) };
  if (String(url).includes("open.er-api.com")) throw new Error("offline in tests");
  throw new Error("unexpected fetch " + url);
};

(async () => {
  const quote = require(F + "checkout-quote.js").handler;
  const call = async (h, body) => { const r = await h({ httpMethod: "POST", body: JSON.stringify(body) }); return { code: r.statusCode, ...JSON.parse(r.body) }; };

  console.log("checkout-quote");
  let r = await call(quote, { product: "pos", plan: "standard", country: "GH" });
  ok(r.ok && r.chargePesewas === 9900 && r.currency === "GHS", "Ghana POS monthly is GH₵99, no conversion");
  r = await call(quote, { product: "pos", plan: "standard", country: "NG", preview: true });
  ok(r.ok && r.localAmount === 200000 && r.chargePesewas === Math.ceil(2000 / 118.275 * 100), "Nigeria preview: ₦2,000 -> GH₵" + (r.chargePesewas / 100));
  ok(!(db.tables.checkout_quotes || []).length, "a preview saves nothing");
  r = await call(quote, { product: "school", plan: "yearly_800", country: "NG" });
  const saved = (db.tables.checkout_quotes || [])[0];
  ok(r.ok && saved && saved.reference === r.reference && saved.local_amount === 36000000 && saved.ghs_pesewas === r.chargePesewas, "Nigeria School 800: ₦360,000 quoted and saved under its reference");
  r = await call(quote, { product: "pos", plan: "nonsense", country: "NG" });
  ok(r.code === 400, "unknown plan refused");
  const fresh = db.tables.fx_rates[0].fetched_at;
  db.tables.fx_rates[0].fetched_at = new Date(Date.now() - 10 * 864e5).toISOString();
  r = await call(quote, { product: "pos", plan: "standard", country: "NG" });
  ok(r.code === 503 && !r.ok, "a 10-day-old rate that can't be refreshed: no quote, nothing charged");
  db.tables.fx_rates[0].fetched_at = fresh;

  console.log("verify-and-provision (Nigeria)");
  const verify = require(F + "verify-and-provision.js").handler;
  const q = await call(quote, { product: "pos", plan: "standard", country: "NG" });
  const order = { product: "pos", plan: "standard", country: "NG", businessName: "Ade Stores", ownerName: "Ade", phone: "08031234567", email: "a@b.ng", location: "Lagos" };
  paystack = { status: "success", currency: "GHS", amount: q.chargePesewas - 1, channel: "card" };
  r = await call(verify, { reference: q.reference, order });
  ok(r.code === 402, "one pesewa short of the quote: refused");
  const job1 = db.tables.provisioning_jobs.find((j) => j.reference === q.reference);
  ok(job1 && /amount_mismatch/.test(job1.error), "reason recorded: " + (job1 && job1.error));
  const q2 = await call(quote, { product: "pos", plan: "standard", country: "NG" });
  paystack = { status: "success", currency: "GHS", amount: 9900, channel: "card" };
  r = await call(verify, { reference: q2.reference, order });
  ok(r.code === 402, "paying the Ghana price on a Nigerian quote: refused");
  paystack = { status: "success", currency: "GHS", amount: 9900, channel: "card" };
  r = await call(verify, { reference: "NYT-pos-nope", order });
  const job3 = db.tables.provisioning_jobs.find((j) => j.reference === "NYT-pos-nope");
  ok(r.code === 402 && /no_matching_quote_for_NG/.test(job3.error), "Nigerian order with no saved quote: refused");
  const q3 = await call(quote, { product: "pos", plan: "standard", country: "NG" });
  paystack = { status: "success", currency: "GHS", amount: q3.chargePesewas, channel: "card", authorization: { authorization_code: "AUTH_x" } };
  sent.length = 0;
  r = await call(verify, { reference: q3.reference, order });
  ok(r.code === 200 && r.ok, "exactly the quoted amount: account created");
  const tb = (db.tables.tenant_billing || []).find((t) => t.reference === q3.reference);
  ok(tb && tb.country === "NG" && tb.currency === "NGN" && tb.product === "pos", "country recorded for renewals: " + JSON.stringify(tb && { country: tb.country, currency: tb.currency }));
  ok(!sent.some((s) => s[0] === "sms") && sent.some((s) => s[0] === "email"), "login sent by email only (no Ghana SMS to a Nigerian number)");
  const org = db.tables.organizations.find((o) => o.id === "11111111-1111-1111-1111-111111111111");
  ok(org.country === "NG" && org.currency === "NGN", "the shop's own app is set to Nigeria / naira");
  console.log("verify-and-provision (Ghana unchanged)");
  paystack = { status: "success", currency: "GHS", amount: 9900, channel: "mobile_money" };
  sent.length = 0;
  r = await call(verify, { reference: "NYT-pos-gh1", order: { ...order, country: "GH", phone: "0244000000" } });
  ok(r.code === 200, "Ghana GH₵99 accepted without any quote");
  ok(sent.some((s) => s[0] === "sms"), "Ghana still gets the SMS");
  ok(db.tables.organizations.find((o) => o.id === "44444444-4444-4444-4444-444444444444").country === "GH", "a Ghana shop's app stays on Ghana / cedis");
  paystack = { status: "success", currency: "GHS", amount: 20000, channel: "mobile_money" };
  r = await call(verify, { reference: "NYT-pos-gh2", order: { ...order, country: undefined, phone: "0244000000" } });
  ok(r.code === 200, "old page (no country, old GH₵200 price) still served during the grace period");

  console.log("renewals for a Nigerian business");
  const { tenantCountry, foreignMinimum } = require(F + "_lib/tenant-country.js");
  const where = await tenantCountry(db, "pos", "11111111-1111-1111-1111-111111111111");
  ok(where.country === "NG", "renewal finds the business is in Nigeria");
  const fm = await foreignMinimum(db, "pos", "standard", "NG");
  ok(fm && fm.minPesewas === Math.floor(Math.ceil(2000 / 118.275 * 100) * 0.97), "a renewal must cover ₦2,000 at today's rate (3% leeway): GH₵" + (fm.minPesewas / 100));
  const unknown = await tenantCountry(db, "pos", "33333333-3333-3333-3333-333333333333");
  ok(unknown.country === "GH", "a business with no record is treated as Ghanaian");

  console.log(failures ? failures + " FAILED" : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
