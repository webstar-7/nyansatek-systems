// node tools/test-branches.js -- checks add-branch.js with a fake database and a fake Paystack.
const path = require("path");
const F = path.join(__dirname, "../netlify/functions/");
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? "  ok   " : "  FAIL ") + msg); if (!cond) failures++; };
const ORG = "11111111-1111-1111-1111-111111111111", NG = "22222222-2222-2222-2222-222222222222", POS = "33333333-3333-3333-3333-333333333333", TG = "44444444-4444-4444-4444-444444444444";
const UNIQUE = { subscription_renewals: ["reference"] };
let breakLog = false, breakBranch = false, seq = 0;
function fakeDb(tables) {
  const T = (n) => (tables[n] = tables[n] || []);
  return { tables, from(name) {
    const filters = []; let op = "select", payload = null;
    const run = () => {
      if (op === "insert") {
        if (name === "subscription_renewals" && breakLog) return { data: null, error: { code: "23514", message: "check constraint" } };
        if (name === "biz_branches" && breakBranch) return { data: null, error: { message: "database down" } };
        const rows = [].concat(payload);
        for (const x of rows) for (const k of UNIQUE[name] || []) if (T(name).some((y) => y[k] === x[k])) return { data: null, error: { code: "23505", message: "duplicate" } };
        const made = rows.map((x) => ({ id: "new-" + ++seq, ...x })); T(name).push(...made);
        return { data: made, error: null };
      }
      const r = T(name).filter((row) => filters.every((f) => f(row)));
      if (op === "update") r.forEach((row) => Object.assign(row, payload));
      return { data: r, error: null };
    };
    const one = () => { const r = run(); return Promise.resolve({ data: r.data && r.data[0] ? { ...r.data[0] } : null, error: r.error }); };
    const api = { select() { return api; }, eq(k, v) { filters.push((r) => r[k] === v); return api; }, maybeSingle: one, single: one,
      insert(p) { op = "insert"; payload = p; return api; }, update(p) { op = "update"; payload = p; return api; },
      then(a, b) { return Promise.resolve(run()).then(a, b); } };
    return api;
  } };
}
const agent = { id: "a1", role: "marketer", is_active: true, manager_id: null };
const pos = fakeDb({ fx_rates: [{ currency: "NGN", ghs_per_unit: 0.0085, fetched_at: new Date().toISOString() }, { currency: "XOF", ghs_per_unit: 0.02, fetched_at: new Date().toISOString() }],
  organizations: [{ id: POS, sales_agent_id: null, is_active: true }], products: [{ id: "p1", org_id: POS, stock: 9 }, { id: "p2", org_id: POS, stock: 100000, made_to_order: true }],
  tenant_billing: [{ product: "pharmacy", tenant_id: NG, country: "NG", currency: "NGN" }, { product: "pos", tenant_id: TG, country: "TG", currency: "XOF" }] });
pos.tables.organizations.push({ id: TG });
const misc = fakeDb({ biz_orgs: [{ id: ORG, app: "pharmacy" }, { id: NG, app: "pharmacy" }], biz_billing: [{ org_id: ORG, sales_agent_id: "a1" }], sales_agents: [agent],
  biz_branches: [{ id: "main", org_id: ORG, name: "Main branch", is_main: true }] });
require.cache[require.resolve(F + "_supabase.js")] = { exports: { getSupabaseFor: (p) => (p === "pos" ? pos : misc), getJobsClient: () => pos, getAgentsClient: () => misc } };
let paid = {};
global.fetch = async (url) => { const ref = decodeURIComponent(url.split("/").pop()), amount = paid[ref]; return { ok: true, json: async () => (amount ? { status: true, data: { status: "success", currency: "GHS", amount, channel: "mobile_money" } } : { status: false }) }; };
const { handler } = require(F + "add-branch.js");
const call = async (body) => { const r = await handler({ httpMethod: "POST", headers: { origin: "https://pharmacy.nyansatek.systems" }, body: JSON.stringify(body) }); return { code: r.statusCode, ...JSON.parse(r.body) }; };
const err = console.error; console.error = () => {};
(async () => {
  const P = { product: "pharmacy", tenantId: ORG };
  let r = await call({ mode: "quote", ...P, cycle: "monthly" }); ok(r.amountPesewas === 15900 && r.local.amount === 159, "Pharmacy, a month: GH₵159");
  r = await call({ mode: "quote", ...P, cycle: "yearly" }); ok(r.amountPesewas === 159000, "Pharmacy, a year: GH₵1,590");
  r = await call({ mode: "quote", tenantId: POS, cycle: "monthly" }); ok(r.amountPesewas === 7900, "POS, a month: still GH₵79");
  r = await call({ mode: "quote", tenantId: POS, cycle: "yearly" }); ok(r.amountPesewas === 79000, "POS, a year: still GH₵790");
  r = await call({ mode: "quote", tenantId: TG, cycle: "monthly" }); ok(r.local.amount === 4000 && r.local.currency === "XOF", "POS in Togo: 80% of 5,000 CFA (got " + JSON.stringify(r.local) + ")");
  r = await call({ mode: "quote", product: "pharmacy", tenantId: NG, cycle: "monthly" }); ok(r.local.amount === 3200 && r.local.currency === "NGN", "Pharmacy in Nigeria: 80% of ₦4,000");
  r = await call({ mode: "quote", product: "hotel", tenantId: ORG, cycle: "monthly" }); ok(r.code === 400, "an app that isn't ready for branches is refused");
  r = await call({ mode: "quote", product: "pharmacy", tenantId: POS, cycle: "monthly" }); ok(r.code === 404, "unknown business refused");

  const ref = `MAN-BR-pharmacy-${ORG}-1`; paid[ref] = 15900;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: " Adum ", reference: ref }); ok(r.created && misc.tables.biz_branches.length === 2 && misc.tables.biz_branches[1].name === "Adum", "a paid branch is created");
  ok(pos.tables.subscription_renewals[0].tenant_product === "pharmacy" && pos.tables.subscription_renewals[0].event_type === "branch", "the payment is logged");
  ok((misc.tables.sales_attributions || []).some((c) => c.commission_amount === 15.9 && c.event_type === "upgrade"), "the marketer's 10% is recorded");
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Free one", reference: ref }); ok(r.alreadyHandled && misc.tables.biz_branches.length === 2, "the same payment can't buy a second branch");
  paid["NYT-signup"] = 19900;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Sneaky", reference: "NYT-signup" }); ok(r.code === 400 && misc.tables.biz_branches.length === 2, "a payment for something else is refused");
  const low = `MAN-BR-pharmacy-${ORG}-2`; paid[low] = 7900;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Cheap", reference: low }); ok(r.code === 400 && misc.tables.biz_branches.length === 2, "a short payment is refused");
  const dup = `MAN-BR-pharmacy-${ORG}-3`; paid[dup] = 159000;
  r = await call({ mode: "pay", ...P, cycle: "yearly", branchName: "adum", reference: dup }); ok(r.created && misc.tables.biz_branches[2].name === "adum 2", "a name used twice gets a number");
  const both = `MAN-BR-pharmacy-${ORG}-4`; paid[both] = 15900;
  const two = await Promise.all([1, 2].map(() => call({ mode: "pay", ...P, cycle: "monthly", branchName: "Tema", reference: both })));
  ok(two.filter((x) => x.created).length === 1 && two.filter((x) => x.alreadyHandled).length === 1, "the same payment sent twice at once makes one branch");
  const ren = `MAN-BR-pharmacy-${ORG}-5`; paid[ren] = 15900; const b = misc.tables.biz_branches[1]; b.paid_through_date = "2099-03-10";
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchId: b.id, reference: ren }); ok(r.renewed && b.paid_through_date === "2099-04-10", "a renewal adds a month to the paid-until date");
  const mn = `MAN-BR-pharmacy-${ORG}-6`; paid[mn] = 15900;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchId: "main", reference: mn }); ok(r.code === 404, "Main can't be renewed as a branch");
  breakLog = true; const bl = `MAN-BR-pharmacy-${ORG}-7`; paid[bl] = 15900; const n = misc.tables.biz_branches.length;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Unlogged", reference: bl }); ok(r.code === 500 && misc.tables.biz_branches.length === n, "a payment that can't be logged delivers nothing (and can be retried)"); breakLog = false;
  const late = `MAN-BR-pharmacy-${ORG}-8`; let k = misc.tables.biz_branches.length;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Late", reference: late }); ok(r.code === 400, "not settled at Paystack yet: refused for now");
  paid[late] = 15900; r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Late", reference: late }); ok(r.created && misc.tables.biz_branches.length === k + 1, "...and accepted on the next try");
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Late 2", reference: late }); ok(r.alreadyHandled, "...but only once");
  const down = `MAN-BR-pharmacy-${ORG}-9`; paid[down] = 15900; breakBranch = true;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Down", reference: down }); ok(r.code === 500, "paid, but the database failed"); breakBranch = false;
  r = await call({ mode: "pay", ...P, cycle: "monthly", branchName: "Down", reference: down }); ok(r.created, "...the same payment delivers the branch on the next try");
  paid["MAN-pos-1"] = 7900;
  r = await call({ mode: "pay", tenantId: POS, cycle: "monthly", branchName: "Airport", reference: "MAN-pos-1" }); ok(r.created && pos.tables.branches.length === 1 && pos.tables.branch_products.map((x) => x.stock).join() === "0,100000", "POS still works as before (stock 0, made-to-order copied)");
  console.error = err; console.log(failures ? failures + " FAILED" : "All good"); process.exit(failures ? 1 : 0);
})();
