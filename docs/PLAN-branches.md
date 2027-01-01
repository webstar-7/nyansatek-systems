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
