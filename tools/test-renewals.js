// node tools/test-renewals.js -- automatic MoMo renewals, end to end, with a fake database and a fake Paystack.
const path = require("path"), crypto = require("crypto");
const F = path.join(__dirname, "../netlify/functions/");
process.env.PAYSTACK_SECRET_KEY = "test"; process.env.URL = "https://site.test";
let failures = 0;
const ok = (cond, msg, x) => { console.log((cond ? "  ok   " : "  FAIL ") + msg + (cond || x === undefined ? "" : "  " + JSON.stringify(x))); if (!cond) failures++; };
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const uuid = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
let breakOrgUpdate = false, breakLog = false;
function fakeDb(tables) {
  const T = (n) => (tables[n] = tables[n] || []);
  return { tables, from(name) {
    const fs = []; let op = "select", payload = null;
    const run = () => {
      if (op === "insert") {
        if (name === "subscription_renewals" && breakLog) return { data: null, error: { message: "down" } };
        const rows = [].concat(payload).map((x) => ({ id: "r" + Math.random(), created_at: new Date().toISOString(), ...x }));
        if (name === "subscription_renewals" && rows.some((x) => T(name).some((y) => y.reference === x.reference))) return { data: null, error: { code: "23505" } };
        T(name).push(...rows); return { data: rows, error: null };
      }
      if (fs.some((f) => f.badId)) return { data: null, error: { code: "22P02", message: "invalid input syntax for type uuid" } };
      const r = T(name).filter((row) => fs.every((f) => f(row)));
      if (op === "update") { if (name === "organizations" && breakOrgUpdate) return { data: null, error: { message: "down" } }; r.forEach((row) => Object.assign(row, payload)); }
      return { data: r.map((x) => ({ ...x })), error: null };
    };
    const one = () => { const r = run(); return Promise.resolve({ data: (r.data && r.data[0]) || null, error: r.error }); };
    const add = (f) => { fs.push(f); return api; };
    const api = { select: () => api, limit: () => api, order: () => api, ilike: (k, v) => add((r) => String(r[k]).toLowerCase() === v.toLowerCase()),
      eq: (k, v) => { const f = (r) => r[k] === v; if (k === "id" && name === "organizations" && !/^[0-9a-f-]{36}$/.test(v)) f.badId = true; return add(f); },
      neq: (k, v) => add((r) => r[k] !== v), in: (k, v) => add((r) => v.includes(r[k])), lte: (k, v) => add((r) => r[k] && r[k] <= v), lt: (k, v) => add((r) => r[k] < v),
      maybeSingle: one, single: one, insert(p) { op = "insert"; payload = p; return api; }, update(p) { op = "update"; payload = p; return api; }, then: (a, b) => Promise.resolve(run()).then(a, b) };
    return api;
  } };
}
let pos, school, misc, gold, hrms, subs, charges, verify, chargeReply, forwarded;
function reset(orgs) {
  pos = fakeDb({ organizations: orgs.map((o) => ({ payment_channel: "momo", subscription_status: "active", plan_key: "standard", momo_phone: "0240000000", momo_provider: "mtn", contact_email: "a@b.gh", ...o })) });
  school = fakeDb({ institutions: [] }); gold = fakeDb({}); hrms = fakeDb({}); subs = []; misc = fakeDb({ sales_agents: [{ id: "a1", role: "marketer", is_active: true, manager_id: null }] });
  charges = []; verify = {}; forwarded = []; chargeReply = () => ({ ok: true, body: { status: true, data: { status: "pay_offline" } } });
}
require.cache[require.resolve(F + "_supabase.js")] = { exports: { getSupabaseFor: (p) => (p === "pos" || p === "rest" ? pos : p === "school" ? school : p === "gold" ? gold : p === "hrms" ? hrms : misc), isConfigured: () => true, getJobsClient: () => pos, getAgentsClient: () => misc } };
let texts = [], smsDown = false;
process.env.HUBTEL_CLIENT_ID = "x"; process.env.HUBTEL_CLIENT_SECRET = "y";
global.fetch = async (url, opt) => {
  if (/hubtel/.test(url)) { if (smsDown) throw new Error("network"); const q = new URL(url).searchParams; texts.push({ to: q.get("to"), text: q.get("content") }); return { ok: true, status: 200, json: async () => ({ Status: 0 }) }; }
  if (/\/charge$/.test(url)) { const b = JSON.parse(opt.body); charges.push(b); const r = chargeReply(b); if (r.throw) throw new Error("network"); return { ok: r.ok, status: r.code || 200, json: async () => r.body }; }
  if (/\/transaction\/verify\//.test(url)) { const v = verify[decodeURIComponent(url.split("/").pop())]; if (v === "down") throw new Error("network");
    return { ok: !!v, status: v ? 200 : 404, json: async () => (v ? { status: true, data: v } : { status: false, message: "Transaction reference not found." }) }; }
  if (/\/plan\//.test(url)) return { ok: true, status: 200, json: async () => ({ status: true, data: { amount: 19900, interval: "monthly" } }) };
  if (/\/subscription$/.test(url)) { subs.push(JSON.parse(opt.body)); return { ok: true, status: 200, json: async () => ({ status: true, data: { subscription_code: "SUB_x" } }) }; }
  forwarded.push(JSON.parse(opt.body)); return { ok: true, status: 200, json: async () => ({}) };
};
const job = require(F + "charge-momo-renewals.js"), hook = require(F + "paystack-webhook.js");
const send = (event, data) => { const body = JSON.stringify({ event, data }); return hook.handler({ headers: { "x-paystack-signature": crypto.createHmac("sha512", "test").update(body).digest("hex") }, body }); };
const org = (i = 0) => pos.tables.organizations[i], log = () => pos.tables.subscription_renewals || [];
const age = (h) => log().forEach((r) => { r.created_at = new Date(Date.now() - h * 36e5).toISOString(); });
const quiet = { error: console.error, log: console.log };
const run = async () => { await new Promise((r) => setTimeout(r, 3)); console.error = () => {}; const l = console.log; console.log = () => {}; try { await job.handler({}); } finally { console.log = l; console.error = quiet.error; } };
const event = async (...a) => { console.error = () => {}; try { return await send(...a); } finally { console.error = quiet.error; } };
const nextMonth = (d) => { const x = new Date(d); x.setMonth(x.getMonth() + 1); return x.toISOString().slice(0, 10); };
(async () => {
  reset([{ id: uuid(1), paid_through_date: day(0), sales_agent_id: "a1" }, { id: uuid(2), paid_through_date: day(5) }]);
  await run(); ok(charges.length === 1 && charges[0].amount === 9900 && charges[0].mobile_money.provider === "mtn", "only the business that is due is asked to pay GH₵99", charges);
  const ref = charges[0].reference; ok(/^[A-Za-z0-9.=-]+$/.test(ref), "the reference only has characters Paystack allows", ref);
  await run(); ok(charges.length === 1, "while the prompt is waiting, the next run does not ask again", charges.length);
  await event("charge.success", { reference: ref, amount: 9900, channel: "mobile_money" });
  ok(org().paid_through_date === nextMonth(day(0)) && log()[0].status === "success", "an approved payment adds a month", [org(), log()]);
  ok((misc.tables.sales_attributions || []).length === 1, "the marketer's renewal commission is recorded");
  await event("charge.success", { reference: ref, amount: 9900 }); ok(org().paid_through_date === nextMonth(day(0)), "the same notice twice adds only one month", org().paid_through_date);
  await event("charge.failed", { reference: ref }); ok(org().subscription_status === "active" && log()[0].status === "success", "a late 'failed' notice can't undo a paid renewal");
  age(30); await run(); ok(org().subscription_status === "active" && charges.length === 1, "a paid business is not suspended or charged the next day");

  reset([{ id: uuid(3), paid_through_date: day(0) }]); await run(); await event("charge.failed", { reference: charges[0].reference, gateway_response: "Declined" });
  ok(org().subscription_status === "suspended" && log()[0].status === "failed", "a declined prompt suspends, as before", [org(), log()]);
  await event("charge.success", { reference: charges[0].reference, amount: 9900 }); ok(org().subscription_status === "active" && log()[0].status === "success", "if it is paid after all, access comes back");

  reset([{ id: uuid(4), paid_through_date: day(0) }]); await run(); verify[charges[0].reference] = { status: "success", amount: 9900, currency: "GHS" }; age(30); await run();
  ok(org().subscription_status === "active" && org().paid_through_date === nextMonth(day(0)) && charges.length === 1, "paid but the notice never came: Paystack is asked, and the month is added", [org(), charges.length]);
  reset([{ id: uuid(4), paid_through_date: day(0) }]); await run(); verify[charges[0].reference] = { status: "abandoned" }; age(30); await run();
  ok(org().subscription_status === "suspended" && charges.length === 1, "a prompt ignored for a day suspends, as before");
  reset([{ id: uuid(4), paid_through_date: day(0) }]); await run(); verify[charges[0].reference] = "down"; age(30); await run();
  ok(org().subscription_status === "active" && log()[0].status === "pending" && charges.length === 1, "Paystack can't be reached: nobody is suspended or charged on a guess", [org(), log()]);

  reset([{ id: uuid(5), paid_through_date: day(0) }]); chargeReply = () => ({ throw: true }); await run();
  ok(org().subscription_status === "active" && log()[0].status === "pending", "our own network failure doesn't suspend a customer", [org(), log()]);
  chargeReply = () => ({ ok: true, body: { status: true } }); age(30); await run(); ok(org().subscription_status === "active" && charges.length === 2, "...and they are asked again once Paystack says nothing was taken", [org(), charges.length]);
  reset([{ id: uuid(5), paid_through_date: day(0) }]); chargeReply = () => ({ ok: false, code: 400, body: { status: false, message: "Invalid phone" } }); await run();
  ok(org().subscription_status === "suspended" && log()[0].status === "failed", "a charge Paystack refuses suspends, as before");
  reset([{ id: uuid(5), paid_through_date: day(0) }]); breakLog = true; await run(); breakLog = false; ok(charges.length === 0, "a charge that can't be logged is not made", charges.length);

  reset([{ id: uuid(6), paid_through_date: day(0) }]); await run(); breakOrgUpdate = true; await event("charge.success", { reference: charges[0].reference, amount: 9900 }); breakOrgUpdate = false;
  ok(log()[0].status === "pending", "paid, but our database failed: kept open"); verify[charges[0].reference] = { status: "success", amount: 9900, currency: "GHS" }; age(2); await run();
  ok(org().paid_through_date === nextMonth(day(0)) && log()[0].status === "success", "...and credited by the next run", [org(), log()]);

  reset([{ id: uuid(7), paid_through_date: day(0) }]); await run(); org().paid_through_date = day(30); verify[charges[0].reference] = { status: "abandoned" }; age(30); await run();
  ok(org().subscription_status === "active" && log()[0].status === "failed", "ignored the prompt but renewed in the app: not suspended", org());
  reset([{ id: uuid(8), paid_through_date: day(0) }, { id: uuid(9), paid_through_date: day(0) }]); chargeReply = () => ({ ok: false, code: 401, body: { status: false, message: "Invalid key" } }); await run();
  ok(pos.tables.organizations.every((o) => o.subscription_status === "active"), "a wrong Paystack key doesn't suspend every customer");
  const { momoNetwork } = require(F + "_lib/renewals.js"); const net = (bank) => momoNetwork({ authorization: { bank } });
  ok(net("MTN Mobile Money") === "mtn" && net("Telecel Cash") === "vod" && net("Vodafone Cash") === "vod" && net("AirtelTigo") === "atl" && net("") === null && momoNetwork({}) === null, "network not chosen at checkout: read from the payment");

  // ---- cards: Paystack charges them itself and sends the invoice ----
  const inv = (code, reference, amount, paid = true) => event("invoice.update", { paid, amount, subscription: { subscription_code: code }, transaction: { reference, amount } });
  reset([{ id: uuid(1), payment_channel: "card", paystack_subscription_code: "SUB_pos", paid_through_date: day(0) }]);
  misc.tables.biz_orgs = [{ id: uuid(2), app: "pharmacy", plan_key: "standard", status: "active", paid_through_date: day(0) }]; misc.tables.biz_billing = [{ org_id: uuid(2), paystack_subscription_code: "SUB_ph", sales_agent_id: "a1" }];
  gold.tables.organizations = [{ id: uuid(3), plan_key: "standard", paystack_subscription_code: "SUB_g", paid_through_date: day(0) }];
  hrms.tables.organizations = [{ id: uuid(4), plan_key: "standard", status: "active", paid_through_date: day(0) }]; hrms.tables.org_billing = [{ org_id: uuid(4), paystack_subscription_code: "SUB_h" }];
  await event("charge.success", { reference: "T1", amount: 9900, plan: { plan_code: "PLN_x" } }); await inv("SUB_pos", "T1", 9900); await inv("SUB_pos", "T1", 9900);
  ok(org().paid_through_date === nextMonth(day(0)) && log().length === 1 && log()[0].channel === "card", "POS card renewal: one month, once, logged", [org(), log()]);
  await inv("SUB_ph", "T2", 19900); ok(misc.tables.biz_orgs[0].paid_through_date === nextMonth(day(0)) && log()[1].tenant_product === "pharmacy" && misc.tables.sales_attributions[0].commission_amount === 19.9, "Pharmacy card renewal: credited, with the marketer's 10%", [misc.tables, log()]);
  await inv("SUB_g", "T3", 19900); ok(gold.tables.organizations[0].paid_through_date === nextMonth(day(0)), "Gold card renewal: credited");
  await inv("SUB_h", "T4", 19900); ok(hrms.tables.organizations[0].paid_through_date === nextMonth(day(0)) && hrms.tables.organizations[0].status === "active", "HRMS card renewal: credited");
  await inv("SUB_g", "T5", 19900, false); ok(gold.tables.organizations[0].paid_through_date === nextMonth(day(0)), "an invoice not paid yet adds nothing");
  await event("invoice.payment_failed", { subscription: { subscription_code: "SUB_pos" } }); ok(org().subscription_status === "active", "a failed card doesn't pause a business that is paid up");
  org().paid_through_date = day(0); await event("invoice.payment_failed", { subscription: { subscription_code: "SUB_pos" } }); ok(org().subscription_status === "suspended", "a failed card on the due date pauses POS, as before");
  await event("invoice.payment_failed", { subscription: { subscription_code: "SUB_ph" } }); ok(misc.tables.biz_orgs[0].status === "active", "a business app keeps its 7 days' grace");
  breakOrgUpdate = true; const rr = await inv("SUB_pos", "T6", 9900); breakOrgUpdate = false; await inv("SUB_pos", "T6", 9900);
  ok(rr.statusCode === 500 && org().paid_through_date === nextMonth(day(0)) && org().subscription_status === "active", "our database fails: Paystack is asked to send it again, and then it is credited", [rr, org()]);
  const { createCardSubscription } = require(F + "_lib/billing.js"); const sub = { email: "a@b.gh", planCode: "PLN_x", authorizationCode: "AUTH", expectedAmount: 19900, expectedCycle: "monthly" };
  await createCardSubscription({ ...sub, startDate: "2027-02-01" }); ok(subs[0].start_date === "2027-02-01T06:00:00.000Z", "a new card's first automatic charge is on the paid-until date, not at sign-up", subs);
  console.error = () => {}; const none = await createCardSubscription(sub); console.error = quiet.error; ok(none === null && subs.length === 1, "no date, no subscription");

  // ---- the 8:00 text ----
  const remind = require(F + "remind-momo-renewals.js"), tell = async () => { const l = console.log; console.log = console.error = () => {}; try { return JSON.parse((await remind.handler({})).body); } finally { console.log = l; console.error = quiet.error; } };
  reset([{ id: uuid(1), paid_through_date: day(0), vertical: "food", momo_phone: "0240000001" }, { id: uuid(2), paid_through_date: day(3), momo_phone: "0240000002" },
    { id: uuid(3), paid_through_date: day(0), vertical: "shop", momo_phone: "0240000003", subscription_status: "suspended" }, { id: uuid(4), paid_through_date: day(0), payment_channel: "card", momo_phone: "0240000004" },
    { id: uuid(5), paid_through_date: day(0), vertical: "shop", momo_phone: "0240000005" }, { id: uuid(6), paid_through_date: day(0), momo_phone: "0240000006" }]);
  pos.tables.tenant_billing = [{ tenant_id: uuid(6), product: "pos", country: "NG" }];
  await tell(); ok(charges.length === 0 && log().length === 0, "the 8:00 text charges nobody"); const told = texts.map((t) => t.to).sort();
  await run(); ok(told.join() === "233240000001,233240000005" && charges.map((c) => "233" + c.mobile_money.phone.slice(1)).sort().join() === told.join(), "the text goes to exactly the phones charged at 9:00", [told, charges]);
  ok(/Restaurant.*9:00am.*GHS 99\./.test(texts[0].text) && /POS/.test(texts[1].text) && texts.every((t) => t.text.length <= 160 && /^[\x20-\x7e]+$/.test(t.text)), "it names the app, time and amount, in one SMS", texts);
  ok(remind.reminderText({ amountGHS: 4790, appName: "Restaurant" }).length <= 160, "still one SMS for the largest price"); console.log("       " + texts[0].text + " (" + texts[0].text.length + ")");
  texts = []; await tell(); ok(!texts.length, "no text while a prompt is already waiting", texts);
  reset([{ id: uuid(1), paid_through_date: day(0) }]); smsDown = true; const bad = await tell(); smsDown = false; await run(); ok(bad.failed === 1 && charges.length === 1, "a text that fails doesn't stop the 9:00 charge", bad);

  reset([]); await event("charge.success", { reference: "NYT-pos-1", amount: 9900, customer: { email: "a@b.gh" }, metadata: { product: "pos", plan: "standard", momoProvider: "vod", salesCode: "NGH0001" } });
  ok(forwarded[0] && forwarded[0].order.momoProvider === "vod" && forwarded[0].order.salesCode === "NGH0001", "a sign-up keeps its MoMo network and sales code when Paystack's notice arrives first", forwarded[0]);
  ok((await hook.handler({ headers: { "x-paystack-signature": "bad" }, body: "{}" })).statusCode === 401, "an unsigned notice is refused");
  console.log(failures ? failures + " FAILED" : "All good"); process.exit(failures ? 1 : 0);
})().catch((e) => { console.error = quiet.error; console.error(e); process.exit(1); });
