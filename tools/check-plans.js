/* ============================================================
   node tools/check-plans.js   (with PAYSTACK_SECRET_KEY set in the shell)
   Moved out of netlify/functions on 30 Dec 2026 so the public can't call it:
   it made 36 Paystack calls per request. All 36 codes were confirmed on 29 Dec.
   Compares every Paystack Plan code in _catalog.js with Paystack itself:
   does the code exist, and does it have the catalog's cedi price and
   interval? Read-only; shows plan codes and prices only (nothing secret).
   ============================================================ */
const { CATALOG } = require("../netlify/functions/_catalog");

const reply = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body, null, 2) });

exports.handler = async () => {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) return reply(500, { ok: false, error: "PAYSTACK_SECRET_KEY is not set" });
  const rows = [];
  for (const [product, entry] of Object.entries(CATALOG)) {
    for (const [planKey, plan] of Object.entries(entry.plans)) {
      const code = plan.paystackPlanCode;
      if (!code) { rows.push({ product, plan: planKey, status: "no code" }); continue; }
      const want = { amount: plan.price, interval: plan.cycle === "yearly" ? "annually" : "monthly" };
      let status = "ok", got = null;
      try {
        const res = await fetch(`https://api.paystack.co/plan/${encodeURIComponent(code)}`, { headers: { Authorization: `Bearer ${key}` } });
        const json = await res.json();
        if (!res.ok || !json.status || !json.data) status = "NOT FOUND (check the code)";
        else {
          got = { amount: json.data.amount, interval: json.data.interval, name: json.data.name, currency: json.data.currency };
          const problems = [];
          if (got.amount !== want.amount) problems.push(`price is GHS ${got.amount / 100}, should be GHS ${want.amount / 100}`);
          if (got.interval !== want.interval) problems.push(`interval is ${got.interval}, should be ${want.interval}`);
          if (got.currency && got.currency !== "GHS") problems.push(`currency is ${got.currency}`);
          if (problems.length) status = "WRONG: " + problems.join("; ");
        }
      } catch (e) { status = "could not reach Paystack"; }
      rows.push({ product, plan: planKey, code, status, paystackName: got && got.name });
    }
  }
  const bad = rows.filter((r) => r.status !== "ok");
  return reply(200, { ok: bad.length === 0, checked: rows.length, problems: bad, all: rows });
};

if (require.main === module) {
  exports.handler().then((r) => { console.log(r.body); process.exit(JSON.parse(r.body).ok ? 0 : 1); });
}
