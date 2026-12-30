/* ============================================================
   Server-side catalog — NEVER trust the price sent by the client.
   Keep in sync with js/products.js on the frontend.
   Prices are in pesewas (GHS * 100), matching Paystack's amount unit.

   POS: two plans (monthly / yearly). Yearly is priced below 12x
   monthly specifically to encourage the annual commitment (99/mo
   would be 1,188/yr at parity; yearly is 990, two months free).

   School: pricing is tiered by "up to N students" for the YEARLY
   plans, plus a single flat-rate MONTHLY plan for schools not ready
   to commit annually. The "up to N" framing means natural
   subsidization within a tier (a 250-student school on the "up to
   300" tier costs less to serve than one with the full 300, so the
   tier's real margin is healthier than a worst-case per-student
   calculation suggests) -- this is deliberate, not an oversight.

   includesSms: the monthly SMS allowance bundled into each plan,
   enforced by sms_billing.monthly_allowance (see
   sms-metering-migration.sql) -- Gate/Bus notifications always send
   regardless of this limit; only Bulk SMS and Fee Defaulter reminders
   are gated by it. Sized at ~10 SMS/student/month since the Dec 2026 price cut (was ~25).

   The flat monthly plan is capped at "up to 300 students" with the
   same allowance as the smallest yearly tier -- pricing it uncapped
   would let a large school pay the smallest plan's rate indefinitely
   with no incentive to move to a tier that actually reflects their
   size, undercutting the entire tiered structure below it.

   paystackPlanCode: see "2027 PRICE CHANGE" below. It IS read: a card
   payment at checkout subscribes the card to that Paystack Plan.

   Gold: GH₵199/mo, GH₵1,990/yr. No Paystack Plans yet.

   HRMS ("hrms", nyansatek.space): the NYANSATEK Employee Management
   System, in its own Supabase project (nyansatek-hrms). GH₵199/mo,
   GH₵1,990/yr. No Paystack plan codes yet, so a card payment does not
   create an automatic subscription: the owner renews from inside the
   app (Settings > Your plan), which calls renew-subscription.js.
   Needs SUPABASE_HRMS_URL and SUPABASE_HRMS_SERVICE_ROLE_KEY in
   Netlify; until they are set, checkout-ready.js stops the checkout
   before any payment is taken.

   Restaurant ("rest", nyansatek.rest): the restaurant edition of POS.
   Same plans and prices as POS, and the same database: a restaurant is
   an organizations row with vertical = 'food'. After sign-up it is
   billed exactly like a POS tenant (renewals arrive as tenantProduct
   "pos"), so "rest" only exists as a checkout product.
   ================================================================ */

/* ---- 2027 PRICE CHANGE: two safety rules (added with Phase 1) ----
   1. (29 Dec 2026: new Plans at the 2027 prices are now set in PAYSTACK_PLAN_CODES below.)
      Before that, paystackPlanCode was null everywhere. When set, a CARD payment at
      checkout (or a card monthly->yearly upgrade) subscribes the card to
      that Paystack Plan, and Paystack then charges the PLAN's stored
      amount on every renewal. The POS and School Plans in the Paystack
      dashboard still carry the pre-2027 amounts, so a card customer
      would pay the new price today and be auto-charged the old one next
      cycle. With null, card customers renew from inside the app. To turn
      card subscriptions back on, create new Plans at the new amounts
      and paste their codes here. Old codes, for reference:
        POS PLN_ez02qfzpibedqdc (monthly) / PLN_dkear4a4gtcs5lo (yearly)
        School monthly PLN_bcjf15xnpn0gi1k, yearly_300 PLN_rxdsv75rd07wbtf,
        500 PLN_oozs5ekdidbpwtq, 800 PLN_eitxxlbe4rnfnn8, 1000 PLN_y4axcsjww832hnb,
        1500 PLN_uo91nehe3ntpbk8, 2000 PLN_f2dglqfekpe1zi8, 2500 PLN_t7dnk8ju82p9hv0,
        3000 PLN_yjsyequiszhtxj2, 3500 PLN_jaocxu7w3isr0mo, 4000 PLN_3to649nkq1zjrfz,
        4500 PLN_k6gnd0l7yi8e25z
   2. The pre-2027 prices (LEGACY at the bottom) are still ACCEPTED until
      LEGACY_UNTIL, through acceptedPrices()/isAcceptedPrice(): a customer
      whose phone still runs a cached older app, or whose checkout page
      loaded before the change, pays the old amount and must still be
      served -- otherwise Paystack takes the money and verification
      rejects it. Nothing ever CHARGES a legacy price: automatic MoMo
      renewals always use the current price.
   ============================================================ */

const POS_PLANS = {
  standard: { label: "Monthly", price: 9900, cycle: "monthly", paystackPlanCode: null },
  yearly:   { label: "Yearly", price: 99000, cycle: "yearly", paystackPlanCode: null },
};

// GH₵199/mo, GH₵1,990/yr, the same as HRMS. Renewed from inside the app (Settings > Your plan).
const BIZ_199 = {
  standard: { label: "Monthly", price: 19900, cycle: "monthly", paystackPlanCode: null },
  yearly:   { label: "Yearly", price: 199000, cycle: "yearly", paystackPlanCode: null },
};

// GH₵99/mo, GH₵990/yr: Gym, Church & Association and Transport.
const BIZ_99 = {
  standard: { label: "Monthly", price: 9900, cycle: "monthly", paystackPlanCode: null },
  yearly:   { label: "Yearly", price: 99000, cycle: "yearly", paystackPlanCode: null },
};

const CATALOG = {
  // ---- business apps on the shared nyansatek-misc backend (see _provisioners/biz.js) ----
  accounts: {
    name: "NYANSATEK Accounts",
    loginUrl: "https://accounts.nyansatek.systems/",
    plans: BIZ_199,
  },
  hotel: {
    name: "NYANSATEK Hotel & Lodge",
    loginUrl: "https://hotel.nyansatek.systems/",
    plans: BIZ_199,
  },
  pharmacy: {
    name: "NYANSATEK Pharmacy",
    loginUrl: "https://pharmacy.nyansatek.systems/",
    plans: BIZ_199,
  },
  clinic: {
    name: "NYANSATEK Clinic",
    loginUrl: "https://clinic.nyansatek.systems/",
    plans: BIZ_199,
  },
  diagnostics: {
    name: "NYANSATEK Diagnostics",
    loginUrl: "https://diagnostics.nyansatek.systems/",
    plans: BIZ_199,
  },
  gym: {
    name: "NYANSATEK Gym",
    loginUrl: "https://gym.nyansatek.systems/",
    plans: BIZ_99,
  },
  church: {
    name: "NYANSATEK Church & Association",
    loginUrl: "https://church.nyansatek.systems/",
    plans: BIZ_99,
  },
  transport: {
    name: "NYANSATEK Transport",
    loginUrl: "https://transport.nyansatek.systems/",
    plans: BIZ_99,
  },
  rest: {
    name: "NYANSATEK Restaurant",
    loginUrl: "https://nyansatek.rest",
    plans: POS_PLANS, // same plans as POS, on purpose
  },
  pos: {
    name: "NYANSATEK POS",
    loginUrl: "https://nyansatek.shop",
    plans: POS_PLANS,
  },
  school: {
    name: "NYANSATEK School",
    loginUrl: "https://nyansatek.school",
    plans: {
      monthly:     { label: "Monthly — up to 300 students",   price: 19900,   cycle: "monthly", studentCap: 300,  includesSms: 3000,   paystackPlanCode: null },
      yearly_300:  { label: "Yearly — up to 300 students",    price: 199000,  cycle: "yearly",  studentCap: 300,  includesSms: 3000,   paystackPlanCode: null },
      yearly_500:  { label: "Yearly — up to 500 students",    price: 319000,  cycle: "yearly",  studentCap: 500,  includesSms: 5000,  paystackPlanCode: null },
      yearly_800:  { label: "Yearly — up to 800 students",    price: 479000, cycle: "yearly",  studentCap: 800,  includesSms: 8000,  paystackPlanCode: null },
      yearly_1000: { label: "Yearly — up to 1,000 students",  price: 599000, cycle: "yearly",  studentCap: 1000, includesSms: 10000,  paystackPlanCode: null },
      yearly_1500: { label: "Yearly — up to 1,500 students",  price: 799000, cycle: "yearly",  studentCap: 1500, includesSms: 15000,  paystackPlanCode: null },
      yearly_2000: { label: "Yearly — up to 2,000 students",  price: 999000, cycle: "yearly",  studentCap: 2000, includesSms: 20000,  paystackPlanCode: null },
      yearly_2500: { label: "Yearly — up to 2,500 students",  price: 1199000, cycle: "yearly",  studentCap: 2500, includesSms: 25000,  paystackPlanCode: null },
      yearly_3000: { label: "Yearly — up to 3,000 students",  price: 1399000, cycle: "yearly",  studentCap: 3000, includesSms: 30000,  paystackPlanCode: null },
      yearly_3500: { label: "Yearly — up to 3,500 students",  price: 1599000, cycle: "yearly",  studentCap: 3500, includesSms: 35000,  paystackPlanCode: null },
      yearly_4000: { label: "Yearly — up to 4,000 students",  price: 1799000, cycle: "yearly",  studentCap: 4000, includesSms: 40000, paystackPlanCode: null },
      yearly_4500: { label: "Yearly — up to 4,500 students",  price: 1999000, cycle: "yearly",  studentCap: 4500, includesSms: 45000, paystackPlanCode: null },
    },
  },
  gold: {
    name: "NYANSATEK Gold Dealership",
    loginUrl: "https://nyansatek.gold",
    plans: {
      // TODO: plan codes are placeholders -- create matching Plans in the
      // Paystack dashboard and paste the real paystackPlanCode values here.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", paystackPlanCode: null },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", paystackPlanCode: null },
    },
  },
  hrms: {
    name: "NYANSATEK HRMS",
    loginUrl: "https://nyansatek.space",
    plans: {
      // paystackPlanCode is null on purpose: no Paystack Plans exist for HRMS yet, and null makes
      // createCardSubscription skip cleanly instead of calling Paystack with a made-up code.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", paystackPlanCode: null },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", paystackPlanCode: null },
    },
  },
};

// ---- Pre-2027 prices, still accepted (never charged) until LEGACY_UNTIL. See the note above POS_PLANS. ----
/* ---- Paystack Plan codes (added 29 Dec 2026, read from Robert's Paystack dashboard) ----
   Each product has its own Plans, so each gets its own copy of its plan objects here (the
   shared POS_PLANS / BIZ_99 / BIZ_199 objects are never changed). Plans are cedi prices,
   so only Ghana card customers are put on them (verify-and-provision.js, upgrade-subscription.js).
   A code Paystack doesn't recognise only means that customer renews from inside the app;
   tools/check-plans.js compares every code below with Paystack (run it with PAYSTACK_SECRET_KEY set). */
const PAYSTACK_PLAN_CODES = {
  pos:         { standard: "PLN_ez02qfzpibedqdc", yearly: "PLN_dkear4a4gtcs51o" },
  rest:        { standard: "PLN_8qnoqw2e1264cl6", yearly: "PLN_e3n1fxpbm9hzyr8" },
  gym:         { standard: "PLN_2w3ijrwwb1a40rg", yearly: "PLN_ukxh4hwo3g16ytg" },
  church:      { standard: "PLN_lx0yhdya6ftwv15", yearly: "PLN_7pyyh6p7o5uzuab" },
  transport:   { standard: "PLN_ror7ytflh7vdpu3", yearly: "PLN_tltwxyaaxaw82yb" },
  accounts:    { standard: "PLN_c9lm3k3kpspty2p", yearly: "PLN_08m2wwqlwexosyi" },
  hotel:       { standard: "PLN_jwjeebu1gxld6a7", yearly: "PLN_ot6pf9oj09c8rmz" },
  pharmacy:    { standard: "PLN_77yf32voyrroctp", yearly: "PLN_0e3sk90uhoo3rlr" },
  clinic:      { standard: "PLN_h4fa87i1jkxmviq", yearly: "PLN_zcht5dkwg9850ca" },
  diagnostics: { standard: "PLN_clwy9a8smd9hou4", yearly: "PLN_zfvi0q2c1aptqm0" },
  gold:        { standard: "PLN_fwpn5qqcd826rmp", yearly: "PLN_qbyxsfolhtucvux" },
  hrms:        { standard: "PLN_wnk1d36bu2q12wt", yearly: "PLN_n5qlwfjyfpsb00i" },
  school: {
    monthly: "PLN_bcjf15xnpn0gi1k",
    yearly_300: "PLN_rxdsv75rd07wbtf", yearly_500: "PLN_oozs5ekdldbpwtq", yearly_800: "PLN_eitxxlbe4rnfnn8",
    yearly_1000: "PLN_v4axcsjww832hnb", yearly_1500: "PLN_uo91nehe3ntpbk8", yearly_2000: "PLN_f2dglqfekpe1zl8",
    yearly_2500: "PLN_t7drk8ju82p9hv0", yearly_3000: "PLN_vjsyequiazhtxj2", yearly_3500: "PLN_jaacxu7w3isr0mo",
    yearly_4000: "PLN_3to649nkq1zjrfz", yearly_4500: "PLN_k6gnd0l7yi8e25z",
  },
};
for (const [product, byPlan] of Object.entries(PAYSTACK_PLAN_CODES)) {
  const entry = CATALOG[product];
  const plans = {};
  for (const [key, plan] of Object.entries(entry.plans)) plans[key] = { ...plan, paystackPlanCode: byPlan[key] || null };
  entry.plans = plans;
}

const LEGACY_UNTIL = "2027-03-31";
const OLD_200 = { standard: 20000, yearly: 200000 }, OLD_500 = { standard: 50000, yearly: 500000 };
const LEGACY = {
  pos: OLD_200, rest: OLD_200, gym: OLD_200, church: OLD_200, transport: OLD_200,
  accounts: OLD_500, hotel: OLD_500, pharmacy: OLD_500, clinic: OLD_500, diagnostics: OLD_500, gold: OLD_500, hrms: OLD_500,
  school: { monthly: 50000, yearly_300: 500000, yearly_500: 800000, yearly_800: 1200000, yearly_1000: 1500000, yearly_1500: 2000000,
    yearly_2000: 2500000, yearly_2500: 3000000, yearly_3000: 3500000, yearly_3500: 4000000, yearly_4000: 4500000, yearly_4500: 5000000 },
};

// Amounts (pesewas) a payment for this product/plan may be: the current price, plus the old one during the grace period.
function acceptedPrices(product, planKey, now = new Date()) {
  const plan = CATALOG[product] && CATALOG[product].plans[planKey];
  if (!plan) return [];
  const out = [plan.price];
  const old = LEGACY[product] && LEGACY[product][planKey];
  if (old && old !== plan.price && now.toISOString().slice(0, 10) <= LEGACY_UNTIL) out.push(old);
  return out;
}
const isAcceptedPrice = (product, planKey, amount) => acceptedPrices(product, planKey).includes(amount);

// ---- Countries (docs/PLAN-pricing-and-africa.md, Phase 2) ----
// Ghana pays the CATALOG prices above in GHS. Other countries see their own prices in their own currency
// (amounts in minor units: kobo for NGN). Paystack (a Ghanaian account) can only charge GHS, so a
// foreign price is converted at the stored daily rate when the buyer starts checkout (checkout-quote.js),
// and the payment is checked against that saved quote.
// smsBundled: Hubtel only texts Ghana, so outside Ghana texts are not part of the plan.
const COUNTRIES = {
  GH: { name: "Ghana", currency: "GHS", symbol: "GH₵", smsBundled: true },
  NG: { name: "Nigeria", currency: "NGN", symbol: "₦", smsBundled: false },
  // Phase 5. CFA francs have no coins, but amounts are still kept x100 like every other currency here.
  TG: { name: "Togo", currency: "XOF", symbol: "CFA ", smsBundled: false },
  CI: { name: "Côte d'Ivoire", currency: "XOF", symbol: "CFA ", smsBundled: false },
  CM: { name: "Cameroon", currency: "XAF", symbol: "FCFA ", smsBundled: false },
  LR: { name: "Liberia", currency: "USD", symbol: "US$", smsBundled: false },
};
const NG_99 = { standard: 200000, yearly: 1900000 };      // ₦2,000 / ₦19,000
const NG_199 = { standard: 400000, yearly: 3900000 };     // ₦4,000 / ₦39,000
// Phase 5: the CFA countries (close to Ghana's value) and Liberia (US dollars), x100 like the rest.
const CFA_99 = { standard: 500000, yearly: 5000000 };      // 5,000 / 50,000 CFA
const CFA_199 = { standard: 1000000, yearly: 10000000 };   // 10,000 / 100,000 CFA
const CFA_SCHOOL = { monthly: 1000000, yearly_300: 10000000, yearly_500: 16000000, yearly_800: 24000000, yearly_1000: 30000000, yearly_1500: 40000000, yearly_2000: 50000000, yearly_2500: 60000000, yearly_3000: 70000000, yearly_3500: 80000000, yearly_4000: 90000000, yearly_4500: 100000000 };   // 10,000 a month; 100,000 a year for up to 300, scaled like Ghana's tiers
const USD_99 = { standard: 800, yearly: 8000 };            // US$8 / US$80
const USD_199 = { standard: 1500, yearly: 15000 };         // US$15 / US$150
const USD_SCHOOL = { monthly: 1500, yearly_300: 15000, yearly_500: 24000, yearly_800: 36000, yearly_1000: 45000, yearly_1500: 60000, yearly_2000: 75000, yearly_2500: 90000, yearly_3000: 105000, yearly_3500: 120000, yearly_4000: 135000, yearly_4500: 150000 };
const priceList = (p99, p199, school) => ({
  pos: p99, rest: p99, gym: p99, church: p99, transport: p99,
  accounts: p199, hotel: p199, pharmacy: p199, clinic: p199, diagnostics: p199, gold: p199, hrms: p199, school,
});
const LOCAL_PRICES = {
  NG: {
    pos: NG_99, rest: NG_99, gym: NG_99, church: NG_99, transport: NG_99,
    accounts: NG_199, hotel: NG_199, pharmacy: NG_199, clinic: NG_199, diagnostics: NG_199, gold: NG_199, hrms: NG_199,
    // School: ₦15,000 a month (up to 300); yearly tiers scaled like Ghana's (old tier / old 300-student tier x ₦150,000)
    school: { monthly: 1500000, yearly_300: 15000000, yearly_500: 24000000, yearly_800: 36000000, yearly_1000: 45000000,
      yearly_1500: 60000000, yearly_2000: 75000000, yearly_2500: 90000000, yearly_3000: 105000000, yearly_3500: 120000000,
      yearly_4000: 135000000, yearly_4500: 150000000 },
  },
  TG: priceList(CFA_99, CFA_199, CFA_SCHOOL),
  CI: priceList(CFA_99, CFA_199, CFA_SCHOOL),
  CM: priceList(CFA_99, CFA_199, CFA_SCHOOL),
  LR: priceList(USD_99, USD_199, USD_SCHOOL),
};
const countryOf = (code) => (COUNTRIES[String(code || "").toUpperCase()] ? String(code).toUpperCase() : "GH");

// The price for a product/plan in a country: { country, currency, amount } (amount in minor units), or null.
function localPrice(product, planKey, country) {
  const c = countryOf(country);
  const plan = CATALOG[product] && CATALOG[product].plans[planKey];
  if (!plan) return null;
  if (c === "GH") return { country: "GH", currency: "GHS", amount: plan.price };
  const amount = LOCAL_PRICES[c] && LOCAL_PRICES[c][product] && LOCAL_PRICES[c][product][planKey];
  return amount ? { country: c, currency: COUNTRIES[c].currency, amount } : null;
}

module.exports = { PAYSTACK_PLAN_CODES, CATALOG, acceptedPrices, isAcceptedPrice, LEGACY_UNTIL, COUNTRIES, LOCAL_PRICES, localPrice, countryOf };
