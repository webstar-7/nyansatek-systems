/* ============================================================
   Monthly sales rule: when team commissions can be paid.

   - A marketer's own-sale commission (level 0) is always ready to pay.
   - Team commissions (levels 1-5) are held until the marketer makes at
     least GH₵100 of NEW personal sales (first sales and upgrades, not
     renewals) in a calendar month. Reaching it releases every held team
     commission from that month and the 2 months before it.
   - A team commission earned in month M expires if the marketer does not
     qualify in M, M+1 or M+2. From the 1st of M+3 it goes back to NYANSATEK.
   - The master is exempt, and team commissions earned before the rule
     starts (RULE_START) are not held.

   Nothing here changes the database: each commission's state is worked
   out when it is read, so the rule needs no scheduled job. Months are
   counted in UTC, which is Ghana time.
   ============================================================ */

const RULE_START = "2027-01-01T00:00:00Z";
const MONTHLY_MINIMUM = 100; // GH₵ (was 500 before the Dec 2026 price cut) of new personal sales in a calendar month
const HOLD_MONTHS = 3; // the month earned and the 2 after it
const QUALIFYING_EVENTS = ["initial_sale", "upgrade"];

const monthIndex = (d) => {
  const x = new Date(d);
  return x.getUTCFullYear() * 12 + x.getUTCMonth();
};
const monthStartISO = (index) => new Date(Date.UTC(Math.floor(index / 12), index % 12, 1)).toISOString().slice(0, 10);

// New personal sales per month, from one agent's own (level 0) commission rows.
function monthlySales(rows) {
  const byMonth = new Map();
  for (const r of rows || []) {
    if (r.level || !QUALIFYING_EVENTS.includes(r.event_type)) continue;
    const m = monthIndex(r.created_at);
    byMonth.set(m, (byMonth.get(m) || 0) + Number(r.amount_paid || 0));
  }
  return byMonth;
}

function qualifiedMonths(rows) {
  const q = new Set();
  for (const [m, total] of monthlySales(rows)) if (total >= MONTHLY_MINIMUM) q.add(m);
  return q;
}

// state: "paid" | "ready" | "held" | "expired"; held rows carry expiresOn (YYYY-MM-DD).
function classify(row, role, qualified, now = new Date()) {
  if (row.status === "paid") return { state: "paid" };
  if (!row.level || role === "master" || new Date(row.created_at) < new Date(RULE_START)) return { state: "ready" };
  const m = monthIndex(row.created_at);
  for (let k = m; k < m + HOLD_MONTHS; k++) if (qualified.has(k)) return { state: "ready" };
  if (monthIndex(now) >= m + HOLD_MONTHS) return { state: "expired" };
  return { state: "held", expiresOn: monthStartISO(m + HOLD_MONTHS) };
}

// Adds payout_state (and expires_on) to rows that may belong to many agents.
// roleOf(row) gives the row's agent role; rowsOfAgent is every row, grouped by agent_id.
function classifyAll(rows, roleOf, now = new Date()) {
  const byAgent = new Map();
  for (const r of rows || []) {
    if (!byAgent.has(r.agent_id)) byAgent.set(r.agent_id, []);
    byAgent.get(r.agent_id).push(r);
  }
  const qualifiedByAgent = new Map();
  for (const [id, list] of byAgent) qualifiedByAgent.set(id, qualifiedMonths(list));
  return (rows || []).map((r) => {
    const c = classify(r, roleOf(r), qualifiedByAgent.get(r.agent_id), now);
    return { ...r, payout_state: c.state, expires_on: c.expiresOn || null };
  });
}

// This month's progress for one agent.
function thisMonth(rows, now = new Date()) {
  const sales = monthlySales(rows).get(monthIndex(now)) || 0;
  return { sales, minimum: MONTHLY_MINIMUM, qualified: sales >= MONTHLY_MINIMUM, ruleStarted: now >= new Date(RULE_START) };
}

// amountOf: which figure to add up (default GH₵; a marketer's dashboard passes their own currency's)
function totalsByState(rows, amountOf = (r) => Number(r.commission_amount || 0)) {
  const t = { paid: 0, ready: 0, held: 0, expired: 0 };
  for (const r of rows || []) t[r.payout_state] = (t[r.payout_state] || 0) + amountOf(r);
  for (const k in t) t[k] = Math.round(t[k] * 100) / 100;
  return t;
}

module.exports = { RULE_START, MONTHLY_MINIMUM, HOLD_MONTHS, classify, classifyAll, qualifiedMonths, thisMonth, totalsByState };
