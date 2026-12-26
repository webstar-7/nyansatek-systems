/* ============================================================
   Product catalog — single source of truth for pricing.
   IMPORTANT: this list must be mirrored server-side
   (netlify/functions/_catalog.js) since client-side prices
   should never be trusted for the actual charge amount.
   ============================================================ */

const NYANSATEK_CATALOG = {
  pos: {
    name: "NYANSATEK POS",
    liveUrl: "https://nyansatek.shop",
    plans: {
      standard: { label: "Monthly", price: 9900, cycle: "monthly", cycleLabel: "per month" }, // amount in pesewas (GHS * 100)
      yearly:   { label: "Yearly", price: 99000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // The restaurant edition of POS: same plans and prices (keep in sync with _catalog.js).
  rest: {
    name: "NYANSATEK Restaurant",
    liveUrl: "https://nyansatek.rest",
    plans: {
      standard: { label: "Monthly", price: 9900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 99000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  school: {
    name: "NYANSATEK School",
    liveUrl: "https://nyansatek.school",
    plans: {
      monthly:     { label: "Monthly — up to 300 students",   price: 19900,   cycle: "monthly", cycleLabel: "per month", includesSms: 3000 },
      yearly_300:  { label: "Yearly — up to 300 students",    price: 199000,  cycle: "yearly",  cycleLabel: "per year",  includesSms: 3000 },
      yearly_500:  { label: "Yearly — up to 500 students",    price: 319000,  cycle: "yearly",  cycleLabel: "per year",  includesSms: 5000 },
      yearly_800:  { label: "Yearly — up to 800 students",    price: 479000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 8000 },
      yearly_1000: { label: "Yearly — up to 1,000 students",  price: 599000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 10000 },
      yearly_1500: { label: "Yearly — up to 1,500 students",  price: 799000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 15000 },
      yearly_2000: { label: "Yearly — up to 2,000 students",  price: 999000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 20000 },
      yearly_2500: { label: "Yearly — up to 2,500 students",  price: 1199000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 25000 },
      yearly_3000: { label: "Yearly — up to 3,000 students",  price: 1399000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 30000 },
      yearly_3500: { label: "Yearly — up to 3,500 students",  price: 1599000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 35000 },
      yearly_4000: { label: "Yearly — up to 4,000 students",  price: 1799000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 40000 },
      yearly_4500: { label: "Yearly — up to 4,500 students",  price: 1999000, cycle: "yearly",  cycleLabel: "per year",  includesSms: 45000 }
    }
  },
  gold: {
    name: "NYANSATEK Gold Dealership",
    liveUrl: "https://nyansatek.gold",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Accounts: one of the business apps on the shared backend. The owner signs in with their email.
  accounts: {
    name: "NYANSATEK Accounts",
    liveUrl: "https://accounts.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Hotel & Lodge: one of the business apps on the shared backend. The owner signs in with their email.
  hotel: {
    name: "NYANSATEK Hotel & Lodge",
    liveUrl: "https://hotel.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Pharmacy: one of the business apps on the shared backend. The owner signs in with their email.
  pharmacy: {
    name: "NYANSATEK Pharmacy",
    liveUrl: "https://pharmacy.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Clinic: one of the business apps on the shared backend. The owner signs in with their email.
  clinic: {
    name: "NYANSATEK Clinic",
    liveUrl: "https://clinic.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Diagnostics: one of the business apps on the shared backend. The owner signs in with their email.
  diagnostics: {
    name: "NYANSATEK Diagnostics",
    liveUrl: "https://diagnostics.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Gym: one of the business apps on the shared backend. The owner signs in with their email.
  gym: {
    name: "NYANSATEK Gym",
    liveUrl: "https://gym.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵99 per month, GH₵990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 9900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 99000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Church & Association: one of the business apps on the shared backend. The owner signs in with their email.
  church: {
    name: "NYANSATEK Church & Association",
    liveUrl: "https://church.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵99 per month, GH₵990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 9900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 99000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // NYANSATEK Transport: one of the business apps on the shared backend. The owner signs in with their email.
  transport: {
    name: "NYANSATEK Transport",
    liveUrl: "https://transport.nyansatek.systems/",
    loginBy: "email",
    plans: {
      // GH₵99 per month, GH₵990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 9900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 99000, cycle: "yearly", cycleLabel: "per year" }
    }
  },
  // The NYANSATEK Employee Management System. The owner signs in with their email, not a business name.
  hrms: {
    name: "NYANSATEK HRMS",
    liveUrl: "https://nyansatek.space",
    loginBy: "email",
    plans: {
      // GH₵199 per month, GH₵1,990 per year. Keep in sync with _catalog.js.
      standard: { label: "Monthly", price: 19900, cycle: "monthly", cycleLabel: "per month" },
      yearly:   { label: "Yearly", price: 199000, cycle: "yearly", cycleLabel: "per year" }
    }
  }
};

// Prices outside Ghana, in minor units of the local currency (kobo for NGN). Display only: the server
// (netlify/functions/_catalog.js LOCAL_PRICES) prices every payment. Keep in sync; tools/check-prices.js checks.
const NYANSATEK_COUNTRIES = {
  GH: { name: "Ghana", currency: "GHS", symbol: "GH₵", smsBundled: true },
  NG: { name: "Nigeria", currency: "NGN", symbol: "₦", smsBundled: false },
  TG: { name: "Togo", currency: "XOF", symbol: "CFA ", smsBundled: false },
  CI: { name: "Côte d'Ivoire", currency: "XOF", symbol: "CFA ", smsBundled: false },
  CM: { name: "Cameroon", currency: "XAF", symbol: "FCFA ", smsBundled: false },
  LR: { name: "Liberia", currency: "USD", symbol: "US$", smsBundled: false },
};
const NG_99 = { standard: 200000, yearly: 1900000 }, NG_199 = { standard: 400000, yearly: 3900000 };
function nyansatekPriceList(p99, p199, school) {
  return { pos: p99, rest: p99, gym: p99, church: p99, transport: p99,
    accounts: p199, hotel: p199, pharmacy: p199, clinic: p199, diagnostics: p199, gold: p199, hrms: p199, school };
}
const NYANSATEK_LOCAL_PRICES = {
  NG: {
    pos: NG_99, rest: NG_99, gym: NG_99, church: NG_99, transport: NG_99,
    accounts: NG_199, hotel: NG_199, pharmacy: NG_199, clinic: NG_199, diagnostics: NG_199, gold: NG_199, hrms: NG_199,
    school: { monthly: 1500000, yearly_300: 15000000, yearly_500: 24000000, yearly_800: 36000000, yearly_1000: 45000000,
      yearly_1500: 60000000, yearly_2000: 75000000, yearly_2500: 90000000, yearly_3000: 105000000, yearly_3500: 120000000,
      yearly_4000: 135000000, yearly_4500: 150000000 },
  },
  TG: nyansatekPriceList({ standard: 500000, yearly: 5000000 }, { standard: 1000000, yearly: 10000000 }, { monthly: 1000000, yearly_300: 10000000, yearly_500: 16000000, yearly_800: 24000000, yearly_1000: 30000000, yearly_1500: 40000000, yearly_2000: 50000000, yearly_2500: 60000000, yearly_3000: 70000000, yearly_3500: 80000000, yearly_4000: 90000000, yearly_4500: 100000000 }),
  LR: nyansatekPriceList({ standard: 800, yearly: 8000 }, { standard: 1500, yearly: 15000 }, { monthly: 1500, yearly_300: 15000, yearly_500: 24000, yearly_800: 36000, yearly_1000: 45000, yearly_1500: 60000, yearly_2000: 75000, yearly_2500: 90000, yearly_3000: 105000, yearly_3500: 120000, yearly_4000: 135000, yearly_4500: 150000 }),
};
NYANSATEK_LOCAL_PRICES.CI = NYANSATEK_LOCAL_PRICES.TG;
NYANSATEK_LOCAL_PRICES.CM = NYANSATEK_LOCAL_PRICES.TG;

// { amount (minor units), currency, symbol } for a product/plan in a country (Ghana if unknown)
function priceIn(productId, planId, country) {
  const c = NYANSATEK_COUNTRIES[country] ? country : "GH";
  const plan = NYANSATEK_CATALOG[productId] && NYANSATEK_CATALOG[productId].plans[planId];
  if (!plan) return null;
  if (c === "GH") return { amount: plan.price, currency: "GHS", symbol: "GH₵" };
  const amount = NYANSATEK_LOCAL_PRICES[c][productId] && NYANSATEK_LOCAL_PRICES[c][productId][planId];
  return amount ? { amount, currency: NYANSATEK_COUNTRIES[c].currency, symbol: NYANSATEK_COUNTRIES[c].symbol } : null;
}
function formatMoney(minor, symbol) {
  const v = minor / 100;
  return symbol + v.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
}

function formatGHS(pesewas) {
  return "GH₵" + (pesewas / 100).toLocaleString("en-GH", { minimumFractionDigits: 0 });
}
