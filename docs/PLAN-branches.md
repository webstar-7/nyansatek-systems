# Branches: plan

Agreed with Robert on 1 January 2027. One business, several branches: each branch keeps its own
stock, staff and sales; the owner sees every branch from anywhere.

## Decisions (Robert)

- **Price of an extra branch:** 80% of that app's own price. For POS and Restaurant: **GH₵79 a month or
  GH₵790 a year** (a full subscription is GH₵99 / GH₵990). Outside Ghana: 80% of the local price. The first
  branch ("Main branch") is included in the subscription.
- **Prices per branch:** the owner sets the menu or product list once, and can give any item a different
  price at any branch (for example, drinks dearer at an airport branch). If no branch price is set, the
  normal price applies.
- **Reports:** every report first shows **each branch on its own**, then the **total across branches**.
- **Order of work:** POS and Restaurant first, then the shared business-app core (8 apps), then the rest.

## Already done

- 1 Jan 2027: **the two-till stock bug is fixed** in POS and Restaurant. Every stock change goes through
  `adjust_stock` / `adjust_stock_many` (nyansatek-pos database): the server adds or takes away the amount in
  one step, so two tills selling the same item at once no longer overwrite each other.
- 1 Jan 2027: **A1 done** (migration `branches_a1_foundation`, nyansatek-pos). `branches` and `branch_products`
  exist; all 15 businesses have a "Main branch"; `branch_id` was added to sales, credit sales, credit payments,
  inventory log, supply receipts, stores, store transfers and releases, expenses, cash ledger, supplier invoices
  and profiles. All 1,753 existing sales and the rest of the history are tagged to each Main branch, and a
  trigger (`default_branch`) tags new rows to it until the apps choose a branch (A2). Owners/admins have no
  branch (= all branches); cashier and kitchen logins belong to Main. `branch_products` is still empty: it is
  filled from `products.stock` at the moment the apps switch over in A2, so the two can't drift apart.
  Nine cashier logins have no business at all (left from deleted businesses) and were left alone.
- 1 Jan 2027: **A2 done** (migration `branches_a2_stock_per_branch`; repos `nyansatek-pos`, `rest`).
  - `my_branch(org)`: the caller's branch = their own branch (cashier/kitchen), else `profiles.active_branch_id`
    (an owner's chosen branch, set in A3), else Main. `default_branch` now tags new rows with `my_branch`.
  - `adjust_stock` / `adjust_stock_many` change stock in `branch_products` at the caller's branch (a missing row
    counts as 0). `branch_products` for Main was filled from `products.stock`, and two triggers keep
    `products.stock` and the Main row equal both ways, so the online shop and older cached apps still work.
  - `branch_catalog(org)` returns the caller's branch stock and prices; the apps lay it over the product list in
    `loadInv` (`applyBranchStock`). A branch price overrides the normal price; `p.base_price` keeps the normal one.
  - Tested in the database with the demo cashier moved to a test branch: sales and stock went to that branch,
    Main and `products.stock` were untouched; the test branch was then deleted and the demo stock restored.
  - **Left for A3:** owners still work at Main. When the branch switcher comes: editing a product's stock,
    "made to order" on/off (`toggleSoldOut`) and the starting stock of a new product must go to the chosen
    branch, not `products.stock`; a per-branch price field is needed in Edit; a new branch must copy Main's
    "made to order" availability.
- 1 Jan 2027: **A3 done** (migrations `branches_a3_owner_view`, `branches_a3_staff_branch`; repos `nyansatek-pos`, `rest`).
  Shows only when a business has more than one active branch; single-branch businesses see no change.
  - **Branch picker** at the top (owners choose; cashiers and kitchen see their branch name). `set_active_branch`
    stores the owner's choice in `profiles.active_branch_id`, so the server tags their sales and stock there.
  - **Every list and report follows the branch being worked in:** the apps wrap `sb.from(...).select` for sales,
    credit, credit payments, expenses, cash ledger, inventory log, supplies, supplier invoices, stores, transfers and
    releases with `branch_id = current branch` (`BRANCH_TABLES` / `branchFilterId`). Checked with supabase-js itself.
  - **Overview "Branches" table** (`branch_report(from, to)`, owners only): per branch sales and profit today,
    last 7 and 30 days, expenses today, low stock, stock value, then an "All branches" total row.
  - **Edit at a branch other than Main:** prices typed there are saved as that branch's prices (`set_branch_prices`,
    left empty when equal to the normal price) and the count as that branch's stock (`set_branch_stock`); name,
    cost, section and photo stay shared. New items created at another branch start at 0 at Main. "Sold out"
    on/off (Restaurant) is per branch. Offline edits at a non-Main branch are refused with a message.
  - **Staff:** a Branch column on each cashier/kitchen login (`set_staff_branch`).
  - Tested with a stand-in database in a browser (both apps) and in the real database (owner at a test branch).
- 1 Jan 2027: **A4 done** (function `add-branch.js`; migration `branches_a4_rename`; repos `nyansatek-pos`, `rest`).
  - **Settings > Branches** (owners): each branch with its paid-until date ("due" 3 days before, "ended" 7 days
    after), Rename, Renew; "Add a branch" with a name and Monthly/Yearly.
  - `add-branch` `mode: quote` gives the amount (Ghana GH₵79 / GH₵790; abroad 80% of the local price at today's
    rate, e.g. 8,000 CFA a month in Togo); `mode: pay` checks the Paystack payment (GHS, at least the quote; 3%
    allowed for rate movement abroad), records it in `subscription_renewals` (event_type `branch`, once per
    reference), then creates the branch (paid one cycle from today; every item starts at 0 stock there, "made to
    order" dishes copy Main's on/off) or renews it (from its paid-until date, or from today if it ended over a
    week ago). Commission: `upgrade` for a new branch, `renewal` for a branch renewal.
  - A branch more than 7 days past its paid-until date: its cashier/kitchen tills show a "paused" screen; the
    owner sees a red notice while working there. Main is covered by the normal subscription.
  - Tested: the function with stand-in services (quotes, new branch, repeat payment, short payment, renewal,
    refusing to "renew" Main), and the Settings card in a browser.
  - **Not yet:** branch renewals are manual (Renew button); automatic renewal with the main subscription could come later.
- 1 Jan 2027: **A5 done** (migration `branches_a5_control`; repos `nyansatek-pos`, `rest`).
  - **Closing count** (menu item for owners and cashiers): a blind count; staff type what is on the shelf, never
    seeing the book figure. `submit_stock_count` compares with the branch's stock, records `stock_counts` /
    `stock_count_items`, sets the branch's stock to what was counted, and returns how many items were short/over.
  - **Owner's "Closing counts" card** on the Overview (7 days; 30 days on the count page): per branch, who counted,
    items short with names, value missing at cost, then the total for all branches.
  - **Move stock between branches** (Settings > Branches, owners, 2+ branches): `transfer_stock` refuses to move
    more than the sending branch has and logs every line in `branch_transfers`.
  - **Text alerts** (Ghana): the owner sets a number (`organizations.alert_phone`, `set_alert_phone`). Texts go
    through the existing `_send_order_sms` (so the global SMS switch in market_settings applies) when an item falls
    to 5 or fewer at a branch (trigger `low_stock_alert`, once per item per branch per day, `stock_alerts_sent`) and
    when a closing count finds items short.
  - The owner's Overview refreshes itself every minute while open.
  - Tested in the real database (move, refusal, count at a test branch, then cleaned up) and in a browser (both apps).
- 1 Jan 2027: **A6 done** (migrations `branches_a6_recipes`, `branches_a6_recipe_available`; repos `nyansatek-pos`, `rest`).
  - `product_recipes` (item -> ingredient, amount per one sold) and `products.is_ingredient`. `adjust_stock`
    expands a recipe: selling the item takes its ingredients from the branch's stock (a void puts them back); one
    level only (an ingredient can't have a recipe). Works for online, offline-synced and voided sales unchanged.
  - `set_recipe` (owners) replaces an item's recipe and makes the item "made to order" and available (stock flag
    100000) at every branch, so it is never refused for "no stock" and is left out of counts and low-stock alerts.
  - Edit item (both apps): "This is an ingredient" (hidden from the till) and "Made from": add ingredients with
    an amount per sale, or the tot helper (pick the bottle, type how many tots a bottle gives: amount = 1/N).
    Shows the ingredient cost of one.
  - Tested in the real database (gin tot from a bottle, jollof from rice; voids; refusal of nested recipes; test
    items deleted afterwards) and in a browser (both apps).
  - Small gaps: "This is an ingredient" is only in Edit (not the Create form); POS shows recipe items with the
    stock flag (100000) as their stock.

## Later: WhatsApp instead of SMS (Robert, 1 Jan 2027)

SMS costs Robert money. Alerts to owners (low stock, closing-count shortages, later more) should move to
WhatsApp. Options to weigh: the WhatsApp Business Platform (Meta's official API, directly or through a provider;
needs a verified business and approved message templates; business-started messages are charged per message
by Meta, so the price per message needs comparing with the SMS rate), or free **in-app push notifications** to the owner's phone
(the apps are already installable web apps).

**1 Jan 2027: push notifications done for POS and Restaurant** (migration `owner_push_notifications`, edge function
`owner-push` in nyansatek-pos, `sw.js` push handlers). Owners turn them on per phone in Settings > Branches.
`_notify_owner(org, title, body)` sends a phone notification when the business has any phone turned on, and only
otherwise a text (Ghana, alert number set). The signing keys were made by `owner-push` on the server (`push_config`,
no access from the apps) and the database-to-function secret is in the Vault (`owner_push_secret`). Checked: the
function signs and sends to the push service, and deletes subscriptions the service reports as gone. iPhones need
the app added to the Home Screen first. WhatsApp can still come later for messages to customers.

## Stage A: POS and Restaurant (nyansatek-pos database, repos `nyansatek-pos` and `rest`)

Both apps share one database and almost the same code, so each step is done in both repos.

| Step | What | Notes |
|---|---|---|
| A1 | **Database foundation.** `branches` (org, name, main or not, active, paid-through date); `branch_products` (branch, product, stock, optional price/wholesale/promo); `branch_id` on profiles, sales, credit sales, inventory log, supply receipts and transfers | Every existing business gets a "Main branch" holding its current stock; all history is tagged to it. Nothing changes for them. |
| A2 | **Tills work per branch.** Cashier and kitchen logins belong to one branch; a sale takes stock from that branch and uses that branch's price | Offline queue keeps the branch too. `adjust_stock` gains a branch. |
| A3 | **Owner view.** Branch switcher; Overview, sales, stock, low stock and history per branch, then "All branches" totals | Works from any device. |
| A4 | **Adding a branch.** Settings > Branches > Add branch, paid by Paystack (card or MoMo) at the branch price; renewals with the main subscription | Server checks the quote like every other payment. |
| A5 | **Control.** Live owner view with low-stock alerts (SMS in Ghana, WhatsApp later); **closing count**: staff count stock at close, owner gets expected vs counted per branch with the missing value in money; **transfers between branches** | The closing count is what catches theft. |
| A6 | **Restaurant and bar detail.** Sell spirits by the tot from a bottle (e.g. 1 bottle = 25 tots); recipes, so a plate of jollof takes rice, chicken and oil from stock | Restaurant first, POS can reuse units. |

## Stage B: the shared business-app core (nyansatek-misc, `biz_*`)

**Findings (1 Jan 2027):** the 8 apps have only their demo businesses so far (no paying customers), so Stage B can be
built without any migration risk. They are local-first: each app keeps its tables in `S.t` on the device and
`cloud.js` (identical in all 8 repos) syncs every row to `biz_records (org_id, tbl, id, data jsonb, rev)`.
There are no server-side stock columns; stock lives inside each app's own rows.

**Progress:**

- 1 Jan 2027: **B1 done** (migration `biz_branches`, nyansatek-misc; kept in `accounts/supabase/migrations`).
  `biz_branches` with a Main branch for all 8 businesses and, by trigger, every new one; `biz_members.branch_id` (empty =
  Main; owners work at any branch); `biz_my_orgs` also returns the person's branch and the business's branches, so
  they are on the device offline. Owners rename a branch (`biz_rename_branch`) and place staff (`biz_set_member_branch`);
  only the server can create a branch or change its paid-until date. Tested in the real database as owner and as
  staff, then rolled back.
- 1 Jan 2027: **B2 done** (`add-branch.js`; test: `node tools/test-branches.js`). `add-branch` takes `product` for the business
  apps (POS and Restaurant send nothing, as before). Price: 80% of the app's price rounded down like POS: **GH₵159 a
  month / GH₵1,590 a year** for the GH₵199 apps, GH₵79 / GH₵790 for the GH₵99 apps; abroad 80% of the local price.
  Only apps listed in `BRANCH_APPS` can sell a branch (now: pharmacy): add an app there when its own lists and reports
  follow the branch. Business-app payments must carry their own reference (`MAN-BR-<app>-<business>-...`), a payment that
  can't be logged delivers nothing, and the same payment sent twice at once makes one branch.
- 1 Jan 2027: **B3 done** (`cloud.js`, identical in all 8 repos; the copy in `accounts` is the original). Switched on per app by
  `branchTables` in its APP_CONFIG (the tables each branch keeps to itself); only Pharmacy has it, the other 7 apps behave as before.
  - **Owners** pick the branch at the top (remembered per device); **staff** see their branch's name and only work there. With one
    branch there is no picker and nothing is tagged. **A row without `branch_id` belongs to Main**, so old records need no change.
  - `NTC.branchRows(tbl[, branch])`, `NTC.branchOf(row)`, `NTC.multi()`, `NTC.branches()`, `NTC.branchId()`, `NTC.branchName(id)`. New rows are
    tagged with the branch they were entered at; call `NTC.stamp()` before reading a per-branch table directly.
  - **Settings > Branches**: list with paid-until date, Rename, Renew, Add a branch (Paystack; a slow confirmation is retried).
    Users get a Branch. Ended over 7 days ago: staff see "paused", the owner a red notice. Demo businesses can't buy a branch.
  - New branches, renewals and staff moves reach open devices within about 5 minutes. `APP_CONFIG.onData` runs after other devices' changes
    arrive; `K.hold()` stops the redraw that emptied a half-filled cart when another till made a sale (used by Pharmacy's till).
  - Shown to staff by the app, like POS: every branch's records are still on each staff device. Limiting that on the server is not done.
- 1 Jan 2027: **B4 Pharmacy done.** Stock is no longer a number on the medicine: it is worked out per branch and batch from opening stock
  (`moves`), deliveries, sales (each line keeps the batches it took), write-offs and `transfers`. This also **fixes the two-till
  stock bug in Pharmacy**, online and offline. If two offline tills sell the same last units, the count settles on another batch.
  - Medicines, customers and suppliers are shared; sales, deliveries, write-offs and activity are per branch. Price per branch: Edit
    while working at that branch. Receipts show the branch and number per branch (D-0001, D2-0001). With 2+ branches only
    the owner can delete a medicine.
  - **Branch transfers** screen: owners move stock (first to expire first; batch and expiry go with it); staff see their branch's.
  - **Reports:** Overview and Sales history show each branch, then the total. Guide section "More than one branch" (English, French).
  - Tested in a browser with a stand-in backend (`tools/test-biz-branches`): two tills, offline, two branches, paying, French, phone.
    The demo pharmacy's stock was converted. **Not yet tried:** a real Paystack payment for a branch.
  - Not built for Pharmacy: closing count and low-stock notifications (POS has them from A5).
- 1 Jan 2027: **automatic MoMo renewals fixed** (`_lib/renewals.js`; test: `node tools/test-renewals.js`). Before: an approved payment was
  never credited (the business id in the reference was cut short), the customer could be charged again the next day, then suspended.
  Now the payment log decides: one payment adds the time once; no second prompt while one is waiting; each morning Paystack is asked
  about any charge we never heard back on before anyone is paused or charged; our own or Paystack's faults never suspend a customer.
  **Sign-ups** now keep the **sales agent code** and MoMo network: Paystack's notice, which has created every online account so far, did not carry them.
  - 2 Jan 2027: one restaurant was taken off automatic renewal at Robert's request; he collects that payment himself. To put a business back,
    set `organizations.payment_channel` to `momo`.
- 2 Jan 2027: **MoMo prompts go out at 9:00, not 6:00, and a text at 8:00 says so** (`remind-momo-renewals.js`, to the phone that gets the
  prompt). Both use `_lib/momo-due.js`, so the text goes to exactly the businesses about to be charged. A failed text does not stop the charge.
- 1 Jan 2027: **automatic card renewals fixed for every app.** They are credited from Paystack's `invoice.update` (which names the subscription),
  for POS, Restaurant, School, Gold, HRMS and the 8 business apps, once per payment. A new subscription's first charge is set to
  the paid-until date, so nobody is charged twice at sign-up. If our database fails, Paystack is asked to send the notice again.
  In Paystack's dashboard the webhook must be on for live mode. Not yet seen with a real card subscription.
- 1 Jan 2027: **B5 Diagnostics done.** Branches are collection centres feeding the main lab.
  - A request, its payments and its release belong to the centre. Once samples are taken they appear in Main's worklist marked
    "From <centre>"; the lab enters and approves results, the centre gives out the report. Scans and ECGs stay at the centre until they need
    approval. Lab setup > Centres: tick a branch that tests its own samples.
  - Patients, tests, referring doctors, commission and insurers are shared. Request and patient numbers differ per branch (DX2-0001, P2-0001);
    a number used twice is flagged, and scanning it never guesses. Test prices can differ per branch. Receipts, reports and texts name the branch.
  - Reagents are worked out per branch from `moves` and `transfers` ("Send to branch"), like Pharmacy.
  - **Shared core, `mergeTables`:** when two people change one record, both changes are kept (a centre takes the payment while the lab types
    results), online or offline. Before, the later save replaced the whole record, and results typed while another change arrived were lost.
    Only Diagnostics' requests use it. Worth switching on for Clinic visits and Hotel bookings when their turn comes.
  - Tested: `test_diagnostics.py`. Not built: recording when samples leave the centre and reach the lab.
- 1 Jan 2027: **B6 to B11 done: every business app now has branches.** In each: branch picker, own numbers (M2-0001, BK2-0001...), receipts and
  texts that name the branch, a table of each branch then the total on the Overview and the main report (owners), French, a guide section.
  - **Clinic (B6):** queue, appointments, visits and payments per branch; patients shared, with history from every branch; practitioners can be
    placed at one branch. Also fixed: the front desk could see and search diagnoses through Edit visit; an open form wrote back old values.
  - **Church (B7):** members, giving, services, attendance and pledges per assembly. Owners move a member; past giving stays. Also fixed: the text
    group "absent last Sunday" looked at a sample service, so it would have texted every member of a real church.
  - **Gym (B8):** members and cards work at every branch; payments, check-ins and plan prices per branch.
  - **Hotel (B9):** rooms, bookings and payments per property; guests shared. Also fixed: changing a room's rate changed old bills (a booking now
    keeps its rate); payments taken at once both count; a room booked twice by two offline devices is flagged.
  - **Transport (B10):** trips and takings per station; routes and vehicles shared; a station can sell seats on another station's trips and
    keeps that money in its own takings.
  - **Accounts (B11):** every journal entry belongs to a branch; ledger, trial balance and statements for this branch or the whole business;
    "Send money to another branch" posts a balanced entry at each. Also fixed: Add line wiped the memo; an entry could be reversed twice.
  - Tests: `tools/test-biz-branches`, one file per app. Not yet tried with real logins or a real payment.
- **Server-side limit on staff devices: done 2 Jan 2027.** Apps pushed and
  `accounts/supabase/migrations/20270102002000_biz_branch_access.sql` applied to nyansatek-misc.
  - Staff receive and can change only their own branch's records; owners and one-branch businesses are unaffected.
    Still shared on purpose: Church members, Transport trips (and tickets until the day of departure), Clinic visits for every role
    except Front desk, and Diagnostics requests from centres without their own lab (to Main).
  - A moved staff member keeps the old branch for 3 days so offline work still gets in.
  - The apps (`cloud.js`) reload when a person's branch changes and drop what no longer belongs on the device, without deleting it on the server.
  - With more than one branch, owner only: sending money between branches and deleting an account (Accounts), referring doctors (Diagnostics).
    A giving statement printed by branch staff (Church) names the branch.
  - Known limit: a clinic's front desk device still receives its own branch's visits, diagnoses included; only the app hides them.
  - Test: `tools/test-biz-branches/test_access.py`.
- **The four extras: apps pushed 2 Jan 2027. DATABASE MIGRATION STILL TO APPLY:** `accounts/supabase/migrations/20270102070000_biz_all_branches.sql`
  (nyansatek-misc), not yet tested on the real database. Until then the "All branches" choice for a user fails; everything else works.
  - **Accountant login (all 8 apps):** Settings > Users > Edit > Branch > "All branches" (`biz_members.all_branches`). They see every branch and the
    totals and work at any branch, in their own role; users, branches, settings and payment stay with the owner. In code: `NTC.seesAll()`.
  - **Pharmacy closing count:** a blind count (`counts`, per branch); differences become `moves` of kind `count`. Staff hear how many items were short
    or over; the owner, superintendent and all-branches staff see which, and the value at selling price. The Stock screen still shows staff the book figure.
  - **Diagnostics sample transfers:** a centre without its own lab sends its samples as a batch (`dispatches`, shared), the lab scans or ticks what
    arrived, and a missing sample goes back to "Waiting for sample". The lab can still enter results for a sample not marked as arrived.
  - **Transport fares per station:** `route.bf = {branch: fare}`; the fare of the station the trip leaves from, whoever sells it.
  - Test: `tools/test-biz-branches/test_extras.py`.
- **Left in Stage B:** the migration above; trying a real branch payment and a real staff login at a second branch.

**Design:**
1. `biz_branches` (org, name, main, active, plan cycle, paid-through) with a Main branch for every org, and
   `biz_members.branch_id` (staff belong to a branch; owners = all branches).
2. `cloud.js` (shared, same change in all 8 repos): knows the current branch (staff: their own; owners: a branch
   picker), **stamps `branch_id` on every new row** of the app's per-branch tables, and offers
   `NTC.branchRows(tbl)` / `NTC.branchOf(row)` so each app's lists and reports can show the current branch.
   Each app declares which of its tables are per branch (e.g. Pharmacy sales and stock movements) and which are
   shared (e.g. the drug list, patients, members).
3. Stock in the apps that have it (Pharmacy, Diagnostics reagents): stock per branch computed from movements
   tagged with the branch, not a single number on the item.
4. Reports: each branch first, then the total, in the app's own report screens.
5. Billing: `add-branch` gains the business apps (80% of the app's price; the price tables are already in
   `_catalog.js`), plus the same Settings > Branches card.
6. Order: shared core (1, 2, 5) once, then **Pharmacy**, then the others in the order of the table below.

Accounts, Hotel, Church, Clinic, Gym, Pharmacy, Transport and Diagnostics share one core, so branches are
built once there: `biz_branches`, staff assigned to a branch, records tagged with a branch, owner switcher,
per-branch then total reports, add-branch billing at 80% of the app price. Then each app's own needs:

| App | What branches mean there |
|---|---|
| **Pharmacy** | Stock per branch (with expiry dates), transfers between branches, per-branch sales. Most urgent after POS. |
| **Diagnostics** | Sample collection centres feeding one lab; results and payments per centre |
| **Clinic** | Several sites; patients shared, visits and payments per site |
| **Church & Association** | Assemblies / branches; members, giving and attendance per assembly, totals for the head office |
| **Hotel & Lodge** | Several properties; rooms and bookings per property |
| **Gym** | Several locations; members may use any location, payments per location |
| **Transport** | Stations / terminals; trips and takings per station |
| **Accounts** | Branches as cost centres: income and spending per branch, then the whole business |

## Stage C: other apps (assess after A and B)

- **Gold Dealership:** buying centres, each with its own gold stock and cash.
- **School:** campuses under one school.
- **HRMS:** already has departments and gates; a branch field for staff and attendance per office.

## Rules for whoever builds this

- Existing businesses must not notice anything until they add a second branch.
- Build in the order above and push each step to main; test each step with the demo accounts (password
  `Nyansatek`) before pushing.
- Bump the service-worker cache version whenever an app's files change.
- **Netlify credits:** every push to `nyansatek-systems` that changes the website or functions is a paid production deploy. Collect changes and push
  them once. Pushes that only touch `docs`, `tools`, `supabase` or the README are skipped (`ignore` in `netlify.toml`). The 8 business apps are on GitHub Pages and use no Netlify credits.
