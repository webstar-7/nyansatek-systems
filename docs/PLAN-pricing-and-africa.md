# NYANSATEK: new prices and expansion to Africa

Plan agreed with Robert on 25–26 Dec 2026. Work through the phases in order, and finish and push each phase to `main` before starting the next. Check with Robert on anything marked **Ask Robert**.

## Why

Marketers report that most lost sales are because the product is "too expensive". Robert's contacts in Nigeria, Togo, Cameroon, Côte d'Ivoire and Liberia advised making the apps usable in any country, in the local language and currency, and dropping wording that makes NYANSATEK sound small.

---

## Phase 1: new Ghana prices and wording  ✅ DONE 26 Dec 2026

Done: catalog, products.js, every product page, links, platform, portal (flyers, price list, captions), careers, all 12 apps' in-app renewal prices, School SMS allowance, wording, the training deck + portal PDF, the 15 social reels and the 14 scheduled Facebook posts. Robert's decisions: qualification minimum **GH₵100** (not 250), M1 sales target **GH₵1,000** (deck earnings scaled ×0.2). Still showing old figures: the commission video (GH₵5,000 plan, GH₵500 rule): re-render if Robert asks.

### 1a. Prices (GH₵)

| Products | Old | New monthly | New yearly |
|---|---|---|---|
| POS, Restaurant, Gym, Church & Association, Transport | 200 / 2,000 | **99** | **990** |
| Accounts, Hotel, Pharmacy, Clinic, Diagnostics, Gold, HRMS | 500 / 5,000 | **199** | **1,990** |
| School monthly (up to 300 students) | 500 | **199** | n/a |

**School yearly tiers.** Scale every tier by 1,990 / 5,000 and round to end in 90:

| Students up to | Old | New |
|---|---|---|
| 300 | 5,000 | 1,990 |
| 500 | 8,000 | 3,190 |
| 800 | 12,000 | 4,790 |
| 1,000 | 15,000 | 5,990 |
| 1,500 | 20,000 | 7,990 |
| 2,000 | 25,000 | 9,990 |
| 2,500 | 30,000 | 11,990 |
| 3,000 | 35,000 | 13,990 |
| 3,500 | 40,000 | 15,990 |
| 4,000 | 45,000 | 17,990 |
| 4,500 | 50,000 | 19,990 |

**School SMS allowance must come down too.** `includesSms` is a *monthly* allowance (about 25 SMS per student per month). At the new prices a school that uses all of it would cost more in SMS than it pays. Cut every `includesSms` value to 40% of what it is now (for example 7,500 → 3,000, which is about 10 SMS per student per month). Gate/Bus notifications stay unlimited, as now. Check the real Hubtel price per SMS and confirm each tier still makes a profit.

**Where prices live.** Update all of these:
- `netlify/functions/_catalog.js`: the server-side truth, in pesewas. `POS_PLANS`, `BIZ_500` (rename it, e.g. `BIZ_199`), `BIZ_200`, School, Gold, HRMS.
- `js/products.js`: must match the catalog.
- Every `product-*.html` page, `index.html`, `checkout`, `platform`, `links.html`, and the price list in `portal.html`.
- The Resources site, the M1–M6 training deck (Slides artifact 8610e432-9865-4d74-9e89-b2c3f5f157c9) and its portal PDF, and the WhatsApp price list and app flyers.
- Any caption, reel or narration that states a price. Social reels and the commission video should be re-rendered only if they show the old prices on screen. List any that do and ask Robert before re-rendering.

**Paystack plan codes.** Done 29 Dec 2026: Robert created Plans at the 2027 prices for every product (36 in all, Restaurant separate from POS), and their codes are in `PAYSTACK_PLAN_CODES` in `_catalog.js`. The check-plans function confirmed all 36 against Paystack (`ok: true`); on 30 Dec it was moved to `tools/check-plans.js` so the public can no longer call it. Only Ghana card customers are put on a Plan (Plans are cedi prices); customers abroad renew in the app at their local price. Before subscribing a card, `createCardSubscription` checks the Plan's price and interval with Paystack and skips it if they differ. Robert also emailed Flutterwave (ticket FLW-665703) and Moneroo on 26 Dec about local mobile money.

**Existing customers** get the new price at their next renewal. Check that `renew-subscription.js` charges the current catalog price, not a stored old price.

### 1b. Marketer qualification rule

`netlify/functions/_lib/payout.js` has `MONTHLY_MINIMUM = 500` (GH₵ of new personal sales per month). At the new prices that's about twice as hard to reach. The proposal is to lower it to **250**. **Ask Robert** to confirm the number, then update it along with every place it's explained (Team Portal, Resources, the deck, the commission video if it's stated there).

### 1c. Wording: confident, not small

Remove phrasing that makes NYANSATEK sound small or local-only, e.g. "small business in Obuasi led by…" and "a single outsourced IT partner in Obuasi". Replace it with something confident **and true**, such as *"Built in Ghana for businesses across Africa."* Don't invent offices, countries, client numbers or awards.

Keep:
- The legal company details and postal address on `legal.html` and in footers, because they're legally required.
- Real customer names in testimonials (e.g. "RITPACK Supermarket, Obuasi"). They're real and they build trust.

---

## Phase 2: country-aware website (Nigeria first)  ✅ DONE 26 Dec 2026

Done: visitor country from Netlify's `x-country` header (`geo.js`), "Prices for" picker in every page footer (remembered), naira prices on every product page, Platform, links and checkout (`js/country.js` + `data-price` markup), naira price list in `_catalog.js` (`LOCAL_PRICES`, School tiers ₦150,000 x old-tier ratio) mirrored in `js/products.js` (`tools/check-prices.js` checks both). Checkout outside Ghana: card only, "Charged in GH₵ at today's rate (about GH₵X)"; the server saves a quote (`checkout-quote.js`, table `checkout_quotes`) and `verify-and-provision.js` checks the payment against that quote. Daily rate in `fx_rates` (`update-fx-rates.js`, 05:15 UTC, open.er-api.com; checkout refuses to quote on a rate older than 7 days). The country each business bought in is in `tenant_billing` (POS project); MoMo auto-renewals skip foreign businesses, and until Phase 3 an in-app renewal from abroad is accepted if it covers the local price at today's rate (3% leeway). SMS outside Ghana shown as "coming soon, pay as you go"; Nigerian sign-ups get their login by email only. Tests: `node tools/test-countries.js`.
For Phase 3: the apps should read the business's country from `tenant_billing` (or their own new country column) and renew at the local price via `checkout-quote`.


- Detect the visitor's country with Netlify's geo data (`context.geo.country.code` in an Edge Function, or the `x-country` header). Add a manual country picker in the footer and remember the choice.
- Add per-country price lists to the catalog. The server must check the amount for the buyer's country; the client price must never be trusted.

**Nigeria prices.** The aim is to be the cheapest. The lowest competitor found was Shopkite at ₦2,500 a month / ₦20,000 a year (POS). For schools, Edunile charges ₦29,000 a month or ₦255,000 a year for up to 150 students.

| Products | Monthly | Yearly |
|---|---|---|
| POS, Restaurant, Gym, Church, Transport | ₦2,000 | ₦19,000 |
| Accounts, Hotel, Pharmacy, Clinic, Diagnostics, Gold, HRMS | ₦4,000 | ₦39,000 |
| School, up to 300 students | ₦15,000 | ₦150,000 |

Scale the bigger School tiers the same way as in Ghana.

**Payment.** Robert's Paystack account is Ghanaian, so it can only charge in GHS. Show the naira price, then at checkout state clearly: *"Charged in GH₵ at today's rate (about GH₵X)."* Use a daily exchange rate stored server-side. A Nigerian Paystack account (which needs a CAC-registered Nigerian business) would fix this later.

**SMS outside Ghana.** Hubtel is Ghana-only. Outside Ghana, show SMS as "coming soon / pay as you go", and don't bundle it.

---

## Phase 3: country and currency inside the apps  ✅ DONE 26 Dec 2026

Done:
- Each business has a country and currency: `biz_orgs.country/currency` (misc), `organizations.country/currency` (POS and Gold), `institutions.country/currency` (School), all defaulting to GH/GHS. HRMS already had them.
- The owner or admin changes them in Settings. This goes through the RPCs `biz_set_locale`, `set_org_locale` (POS, Gold) and `set_institution_locale` (School).
- Money is shown in the business's currency. Supported: GHS, NGN, XOF, XAF, LRD and USD. CFA is shown without decimals.
- Gold converts the world gold price into the dealership's currency. `world-gold-price` now accepts `{currency}` and returns `usdLocal`.
- SMS is switched off outside Ghana, both in the apps and on the server (biz-send-sms).
- HRMS only offers the Ghana SSNIT/PAYE quick setup to organizations in Ghana.
- NYANSATEK's own plan price stays in GH₵ everywhere.

**For the Phase 2 session:** when a business signs up from Nigeria (or another country), have the provisioners set these columns, e.g. `country:'NG', currency:'NGN'`. Until then, new businesses start as Ghana/cedis and the owner can change it in Settings. **Done 26 Dec:** `verify-and-provision.js` step 4c sets them for every sign-up outside Ghana (HRMS gets the full country name, as it already uses).

- Add country, currency and a number/date format to each organisation's settings: `biz_orgs` in nyansatek-misc, plus POS, School, Gold and HRMS in their own projects. A new sign-up defaults to the country it bought in.
- Every money display uses the organisation's currency, via one shared formatter: `cloud.js` for the 8 biz apps (diagnostics is the master copy, so keep all 8 identical), and the equivalent in the older apps.
- Make Ghana-specific things configurable or hidden outside Ghana: VAT/NHIL/GETFund tax lines, Ghana phone formats, the Ghana school terms and grading, and Hubtel SMS.
- Keep the demo logins (`role@app.demo` / `Nyansatek`) working.

## Phase 4: Nigerian marketers  ✅ DONE 26 Dec 2026

Done: `sales_agents.country` (GH/NG, misc project). Careers sign-up asks for the country; Nigerians pick a state and get an `NNG####` code. Every commission row now also keeps the sale's own currency (`currency`, `local_amount_paid`, `local_commission`); `amount_paid` / `commission_amount` stay in GH₵ at the day's rate, so company totals and the monthly GH₵100 rule work as before. Same 10% and 5/4/3/2/1% levels. Each marketer sees their dashboard in their own currency (`_lib/agent-money.js`): same-currency rows at their recorded amount, others converted (to GH₵ at the sale-day rate, to ₦ at today's). Team Portal for the master and Accountant has **Payouts due**, grouped by country (Ghana: mobile money; Nigeria: Grey/Eversend transfer), with a CSV per country and **Mark paid** per marketer, which marks exactly the commissions in the report (`payouts-due.js`, `mark-commission-paid` with `payAll` + `ids`). Tests: `node tools/test-agents.js`.


- Add a `country` to `sales_agents` and record commissions in the sale's currency. Keep the same 10% and 5/4/3/2/1% levels.
- Ghana mobile money can't pay into Nigeria. Add a monthly "payouts due" report per country for the master/Accountant, so Robert can pay Nigerian agents through a transfer service (Grey, Eversend).

## Phase 5: French and the CFA countries, then Liberia  🔄 French done; payments and SMS open

Done 26 Dec:
- **Prices** for Togo, Côte d'Ivoire and Cameroon (CFA 5,000/10,000 a month; 50,000/100,000 a year; School 10,000 a month or 100,000 a year for up to 300 students) and Liberia (US$8/15 a month; US$80/150 a year; School US$15/150). They're in `_catalog.js` and `js/products.js`, and `tools/check-prices.js` checks them.
- **Payment**: buyers pay by card through the Ghana Paystack account, charged in GH₵ at the day's rate, using the Phase 2 quote mechanism. Local mobile money (Moov, MTN, Orange) in those countries still needs a second provider (Flutterwave or CinetPay). International card payments are **enabled** in Paystack (Settings → Preferences, checked 26 Dec). Foreign card payments later found fraudulent are reversed from the balance, so watch Disputes.
- **Marketers** can join from the four countries (regions, districts and counties) with codes like NTG0059, and are paid by transfer.
- **Website in French**: `js/i18n.js` plus the dictionary `js/i18n-fr.js`. French is automatic for TG/CI/CM visitors, and there's an English · Français switch in the footer. To translate a new English sentence, add it to `js/i18n-fr.js`. Headlines split across elements carry their French in `data-fr`.

- **Apps in French (Session A, done 26 Dec):** the 8 business apps (Accounts, Hotel, Pharmacy, Clinic, Diagnostics, Gym, Church, Transport), plus POS and Restaurant. Screens, receipts and prints, pop-ups and the written How to use guide. Each app has `i18n.js` (the engine, identical everywhere) and `fr.js` (built from that app's `i18n/*.fr.json`). French starts by itself for TG/CI/CM businesses, and there's a Language card in Settings (POS and Restaurant also show it on the How to use page for staff). Whole sentences with bold words are translated together (`i18n/<app>.html.fr.json`) so the French word order is right. Not translated: the narrated guide videos and the sign-in reels, and the NYANSATEK-only admin screens.

- **School, Gold, HRMS, Team Portal and Resources in French (Session B, done 26 Dec):** each has `nt-i18n.js` (one engine, identical everywhere; `js/nt-i18n-app.js` in the Team Portal) and `nt-i18n-fr.js` (`js/portal-fr.js`), English text → French with `{0}` for values. Everything drawn later is translated too, plus alert/confirm messages, pages opened for printing (School receipts, Gold receipts, HRMS payslips) and School's jsPDF report cards and reports. French starts by itself for TG/CI/CM (School and Gold by country code, HRMS by country name); the English · Français switch is on each sign-in screen and in Settings (Resources: the account menu; it follows the device language, as staff have no country). CFA is written 10 000 CFA. Outside Ghana, School hides the SMS sender-name card. Team Portal: marketers in TG/CI/CM read it in French; flyers and the price list use their country's prices (`priceIn`), grouped by price, French text, no SMS promises outside Ghana; the reels (Ghana prices) are replaced by a "coming soon" note outside Ghana. How the dictionaries were built, and how to add a sentence: `tools/app-french/README.md`. Tested with each app set to Togo (and to Ghana, which is unchanged). Not translated: narrated guide videos, sign-in reels, the M1–M6 training slides and video, and NYANSATEK-only admin screens (School master console).

Still open:

- French for Togo, Côte d'Ivoire and Cameroon: website, all apps, How to use guides and printables. Add a language switcher, with French as the default for those countries.
- Prices in XOF (Togo, Côte d'Ivoire) and XAF (Cameroon). Both are worth the same. Liberia is priced in USD.
- **Ask Robert / research:** local mobile money collection. Paystack only covers Côte d'Ivoire. Check whether a Ghana-registered business can collect through Flutterwave (licensed in Cameroon, 34 countries) or Moneroo (Moov Togo, MTN Liberia, Orange CI/Cameroon).
- Pan-African SMS provider to replace Hubtel outside Ghana.

---

## Conventions (as before)

- Push straight to `main`: `git -c push.negotiate=true push -q origin HEAD:main`.
- Don't commit `node_modules` or `package-lock.json`.
- Never paste secrets in chat. Robert adds them himself in Netlify or Supabase.
