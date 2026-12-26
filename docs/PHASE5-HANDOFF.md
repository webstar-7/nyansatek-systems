# Phase 5 handoff: French for the apps and the marketer tools

Phase 5 is split between two sessions so their work never touches the same files. **Only work in the repos and files listed for you.** Push each one to `main` when it's done.

## Who does what

| Work | Session | Repos |
|---|---|---|
| The 8 business apps: Accounts, Hotel & Lodge, Pharmacy, Clinic, Diagnostics, Gym, Church & Association, Transport (app screens and their written How to use guides) | **Session A** (the one that wrote this) ✅ done | `accounts`, `hotel`, `pharmacy`, `clinic`, `diagnostics`, `gym`, `church`, `transport` |
| POS and Restaurant (app screens, How to use, receipts) | **Session A** ✅ done | `nyansatek-pos`, `rest` |
| **School** (app screens, the parent portal, How to use, PDFs and report cards) | **Session B** (the other session) | `nyansatek-attendance` |
| **Gold** (app screens, How to use, receipts) | **Session B** | `gold` |
| **HRMS** (app screens, How to use, payslips) | **Session B** | `hrsm` (repo name as it is) |
| **Team Portal** in French for marketers in Togo, Côte d'Ivoire and Cameroon, including the flyers and price list it draws in CFA | **Session B** | `nyansatek-systems` (`portal.html` only, plus `js/i18n-fr.js` additions) |
| **Resources** site (training hub) in French | **Session B** | `resources` |

Session A doesn't touch `nyansatek-systems` for Phase 5, apart from this file.

## How the French is done (same everywhere)

1. **Language follows the business's country.** Since Phase 3, every app knows its business's country:
   - the 8 business apps: `window.NT_LOC.country`, from `biz_orgs.country` via `cloud.js`
   - POS and Restaurant: `CCODE`
   - School: `CCODE`
   - Gold: `LOC.country`
   - HRMS: `state.org.country`, which is a free-text name

   **TG, CI and CM mean French.** Every other country stays in English.
2. **Each person can override it.** Add a Language choice (English · Français) in Settings, or on the sign-in screen. Store it on the device (`localStorage`, key `nt_lang`) so it works offline.
3. **Translate at runtime, not by rewriting the app.** Copy the website's approach in `nyansatek-systems/js/i18n.js`:
   - A dictionary keyed by the exact English text, with whitespace collapsed.
   - A walk over every text node, plus `placeholder`, `title`, `aria-label` and button `value`.
   - A `MutationObserver` so screens drawn later are translated too.
   - Regex patterns for sentences with numbers or names in them, e.g. `/^(\d+) students$/`.
   - Untranslated text simply stays English, so nothing breaks.
4. **Build the dictionary by extracting the strings.** Load each screen in a headless browser and collect the visible text. Also scan the JS for alert/confirm/toast messages. Then translate.
   - Keep product names (NYANSATEK POS, Gold, HRMS, School) and the logo text untranslated. Put `data-no-translate` on anything that must stay English.
   - Money already shows in the business's currency (Phase 3), so don't put currency symbols in translations.
5. **Things that also need French:**
   - Printed documents: receipts, report cards, payslips, PDFs.
   - `alert()`/`confirm()` text: wrap them in a `t()` helper.
   - The How to use written guides.
6. **Test** with a business set to Togo (or by setting `localStorage.nt_lang='fr'`) and screenshot the main screens. The demo logins (`role@app.demo` / `Nyansatek`) must keep working in both languages.
7. **French style:**
   - Use "vous".
   - Use these words: Mobile Money, caisse, reçu, formule (plan), identifiant (login), élève (student), frais de scolarité (fees).
   - Write amounts as 5 000 CFA, without a symbol in front.

## Notes for Session B

- **School texts:** these are Ghana-only. Outside Ghana they are already switched off (Phase 3), so translate the screens but don't spend time on SMS templates.
- **HRMS:** the Ghana SSNIT/PAYE quick setup only shows for Ghana (Phase 3). For French-speaking countries, label the pension item generically: "Cotisation retraite (CNSS/CNPS)".
- **Team Portal:**
  - Marketers there earn in CFA (Phase 4/5).
  - The flyers and price list the portal draws (`mkFlyerSVG`, `mkPriceSVG`) should use the marketer's country prices from `js/products.js` (`priceIn`), and French text.
- When done, update `docs/PLAN-pricing-and-africa.md` (Phase 5 section).

## Session A's engine, if you want it

The business apps, POS and Restaurant share one engine: `diagnostics/i18n.js` (copy it as `i18n.js`). It reads `window.NT_FR` (text), `window.NT_FR_PATTERNS` (regex) and `window.NT_FR_HTML` (whole sentences with `<b>` or links inside, keyed by their English HTML, with `{btn}` for any button inside). Call `NTI18N.auto(country)` once the country is known, `NTI18N.set('fr'|'en')` from a Language button, and `NTI18N.html(html)` on a printout before printing. Shared patterns (dates, counts, "Expires in N days"…) are in `diagnostics/i18n/patterns.fr.js`.
