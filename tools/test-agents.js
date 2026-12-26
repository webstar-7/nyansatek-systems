// node tools/test-agents.js -- Phase 4: Nigerian marketers, commissions in the sale's currency, payouts by country.
const path = require("path");
const F = path.join(__dirname, "../netlify/functions/");
let failures = 0, seq = 0;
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
      in(k, vs) { filters.push((r) => vs.includes(r[k])); return api; }, lte() { return api; }, order() { return api; }, range() { return api; }, ilike(k, v) { filters.push((r) => String(r[k]).toLowerCase() === String(v).toLowerCase()); return api; },
      maybeSingle() { const d = run().data; return Promise.resolve({ data: d[0] || null, error: null }); },
      single() { return api.maybeSingle(); },
      insert(row) { (Array.isArray(row) ? row : [row]).forEach((x) => T(name).push({ id: 'r' + (++seq), created_at: new Date().toISOString(), status: 'unpaid', ...x })); return Promise.resolve({ error: null }); },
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
  return { from: q, tables, auth: { getUser: async (t) => ({ data: { user: { id: t } }, error: null }) } };
}

const RATE = 1 / 118.275; // cedis per naira
const db = fakeDb({
  fx_rates: [{ currency: "NGN", ghs_per_unit: RATE, fetched_at: new Date().toISOString() }],
  tenant_billing: [{ product: "pos", tenant_id: "t-ng", country: "NG", currency: "NGN" }],
  sales_agents: [
    { id: "robert", full_name: "Robert", code: "NAS0001", role: "master", country: "GH", is_active: true, manager_id: null, auth_user_id: "u-robert" },
    { id: "kofi", full_name: "Kofi", code: "NAS0002", role: "marketer", country: "GH", is_active: true, manager_id: "robert", auth_user_id: "u-kofi" },
    { id: "ada", full_name: "Ada", code: "NNG0003", role: "marketer", country: "NG", region: "Lagos", phone: "08031234567", is_active: true, manager_id: "kofi", auth_user_id: "u-ada" },
    { id: "acct", full_name: "Accountant", code: "NAC0004", role: "accountant_hr", country: "GH", is_active: true, auth_user_id: "u-acct" },
  ],
});
require.cache[require.resolve(F + "_supabase.js")] = { exports: { getJobsClient: () => db, getAgentsClient: () => db, getSupabaseFor: () => db, isConfigured: () => true } };
global.fetch = async () => { throw new Error("offline in tests"); };
const call = async (h, token, body) => {
  const r = await h({ httpMethod: "POST", headers: token ? { authorization: "Bearer " + token } : {}, body: JSON.stringify(body || {}) });
  return { code: r.statusCode, ...JSON.parse(r.body) };
};
const rows = (ref) => db.tables.sales_attributions.filter((r) => r.reference === ref);

(async () => {
  const { generateCommissions } = require(F + "_lib/billing.js");
  console.log("commissions in the sale's currency");
  // Ada (Nigeria) sells POS monthly to a Nigerian shop: ₦2,000, charged GH₵16.91
  await generateCommissions(null, { tenantProduct: "pos", tenantId: "t-ng", agentId: "ada", reference: "NYT-1", plan: "standard", amountPaidGHS: 16.91, eventType: "initial_sale", currency: "NGN", localAmount: 2000 });
  const r1 = rows("NYT-1");
  const lv = (l) => r1.find((r) => r.level === l);
  ok(r1.length === 3, "three rows: Ada, her sponsor Kofi, and Robert above him");
  ok(lv(0).agent_id === "ada" && lv(0).currency === "NGN" && lv(0).local_commission === 200 && lv(0).commission_amount === 1.69, "Ada: 10% = ₦200 (GH₵1.69 at the day's rate)");
  ok(lv(1).agent_id === "kofi" && lv(1).local_commission === 100, "Kofi (level 1): 5% = ₦100");
  ok(lv(2).agent_id === "robert" && lv(2).local_commission === 80, "Robert (level 2): 4% = ₦80");
  // A renewal from the same shop, with no currency passed: found from tenant_billing and the naira price list
  await generateCommissions(null, { tenantProduct: "pos", tenantId: "t-ng", agentId: "ada", reference: "REN-1", plan: "standard", amountPaidGHS: 16.95, eventType: "renewal" });
  ok(rows("REN-1")[0].currency === "NGN" && rows("REN-1")[0].local_amount_paid === 2000, "renewal looked up as a Nigerian sale of ₦2,000");
  // Kofi sells to a Ghanaian shop (no tenant_billing record): GH₵99
  await generateCommissions(null, { tenantProduct: "pos", tenantId: "t-gh", agentId: "kofi", reference: "NYT-2", plan: "standard", amountPaidGHS: 99, eventType: "initial_sale" });
  ok(rows("NYT-2")[0].currency === "GHS" && rows("NYT-2")[0].local_commission === 9.9, "Ghana sale stays in cedis: Kofi earns GH₵9.90");

  console.log("dashboards in the marketer's own currency");
  const dash = require(F + "agent-dashboard.js").handler;
  const ada = await call(dash, "u-ada");
  ok(ada.ok && ada.symbol === "\u20A6" && ada.currency === "NGN", "Ada's dashboard is in naira");
  ok(ada.total === 400 && ada.readyToPay === 400, "Ada has earned ₦400 (two own sales of ₦200), all ready to pay");
  ok(ada.month.minimum === Math.ceil(100 / RATE / 100) * 100, "her monthly sales target is shown as about ₦" + ada.month.minimum);
  const kofi = await call(dash, "u-kofi");
  ok(kofi.symbol === "GH\u20B5" && kofi.total === Math.round((9.9 + 100 * 0.0085 * 0 + rows("NYT-1").find(r=>r.level===1).commission_amount + rows("REN-1").find(r=>r.level===1).commission_amount) * 100) / 100, "Kofi sees cedis: his GH₵9.90 plus his naira team commissions at their GH₵ value: GH₵" + kofi.total);
  const kofiRecruit = kofi.directRecruits.find((d) => d.code === "NNG0003");
  ok(kofiRecruit && Math.abs(kofiRecruit.totalSales - (16.91 + 16.95)) < 0.01, "Kofi sees Ada's sales in cedis");

  console.log("payouts due by country");
  const due = require(F + "payouts-due.js").handler;
  ok((await call(due, "u-kofi")).code === 403, "a marketer can't open the payouts report");
  const rep = await call(due, "u-acct");
  const gh = rep.countries.find((c) => c.country === "GH"), ng = rep.countries.find((c) => c.country === "NG");
  ok(rep.countries[0].country === "GH" && gh && ng, "two groups, Ghana first");
  const pAda = ng.agents.find((a) => a.code === "NNG0003");
  ok(ng.currency === "NGN" && pAda.amount === 400 && !pAda.converted && /Grey/.test(ng.howToPay), "Nigeria: Ada ₦400, to pay by transfer service");
  const pKofi = gh.agents.find((a) => a.code === "NAS0002");
  ok(pKofi.converted && pKofi.count === 3, "Ghana: Kofi's naira team commissions are included, marked as converted");
  ok((await call(due, "u-robert")).ok, "the master can open it too");

  console.log("mark one marketer's payout paid");
  const mark = require(F + "mark-commission-paid.js").handler;
  // a new sale after the report was opened must NOT be marked paid
  await generateCommissions(null, { tenantProduct: "pos", tenantId: "t-ng", agentId: "ada", reference: "NYT-3", plan: "standard", amountPaidGHS: 16.91, eventType: "initial_sale", currency: "NGN", localAmount: 2000 });
  const m = await call(mark, "u-acct", { agentId: "ada", payAll: true, ids: pAda.ids });
  ok(m.ok && m.marked === 2, "Ada's 2 reported commissions marked paid");
  ok(rows("NYT-3").find((r) => r.agent_id === "ada").status === "unpaid", "the sale made after the report stays unpaid");
  ok((await call(mark, "u-kofi", { agentId: "ada", payAll: true, ids: [] })).code === 403, "a marketer can't mark payouts");
  const rep2 = await call(due, "u-acct");
  ok(rep2.countries.find((c) => c.country === "NG").agents[0].amount === 200, "next report: Ada is owed only the new ₦200");

  console.log("registering a Nigerian marketer");
  db.auth.admin = { createUser: async () => ({ data: { user: { id: "u-new" } }, error: null }), deleteUser: async () => ({}) };
  db.rpc = async () => ({ data: 57, error: null });
  const reg = require(F + "register-agent.js").handler;
  const base = { role: "marketer", fullName: "Chidi", email: "c@x.ng", phone: "08020000000", password: "longenough", sponsorCode: "NNG0003" };
  let r = await call(reg, null, { ...base, country: "NG", region: "Lagos" });
  ok(r.ok && r.code === "NNG0057", "Nigerian marketer gets code NNG0057");
  const chidi = db.tables.sales_agents.find((a) => a.code === "NNG0057");
  ok(chidi && chidi.country === "NG" && chidi.region === "Lagos" && chidi.manager_id === "ada", "saved with country NG, state Lagos, under Ada");
  r = await call(reg, null, { ...base, email: "d@x.ng", country: "NG", region: "Ashanti" });
  ok(r.code === 400, "a Ghana region with Nigeria is refused");
  r = await call(reg, null, { ...base, email: "e@x.gh", region: "Ashanti" });
  ok(r.ok && /^NAS/.test(r.code) && db.tables.sales_agents.find((a) => a.code === r.code).country === "GH", "an old form with no country still registers in Ghana: " + r.code);

  console.log(failures ? failures + " FAILED" : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
