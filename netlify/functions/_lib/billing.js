/* ============================================================
   Shared billing helpers -- used by verify-and-provision.js,
   charge-momo-renewals.js, and paystack-webhook.js.

   Two renewal tracks, because Paystack's Subscriptions API only
   supports Card + Nigerian Direct Debit -- NOT Mobile Money
   (confirmed via Paystack's own docs, Aug 2026):
     - CARD: a real Paystack Subscription is created once; Paystack
       itself charges silently every cycle, no code of ours runs.
     - MOMO: no persistent "subscription" exists on Paystack's side.
       We store the phone + provider, and charge-momo-renewals.js
       (a daily scheduled function) calls the Charge API fresh each
       cycle with those same details. The customer still approves
       via PIN each time -- that's a Ghana-wide MoMo constraint, not
       something we can bypass.
   ============================================================ */

const PAYSTACK_BASE = "https://api.paystack.co";
const { getAgentsClient, getJobsClient } = require("../_supabase");

function paystackHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    "Content-Type": "application/json",
  };
}

// ---- Date math for renewal cycles ----
function addCycle(fromDate, cycle) {
  const d = new Date(fromDate);
  if (cycle === "yearly") {
    d.setFullYear(d.getFullYear() + 1);
  } else {
    d.setMonth(d.getMonth() + 1);
  }
  return d.toISOString().split("T")[0]; // date-only, matches the `date` column type
}

// ---- Card: create a real Paystack Subscription so future charges are silent ----
// startDate: the day of the FIRST automatic charge (the paid-until date). Always needed: the customer has just
// paid for the time up to then, and without a date it is up to Paystack when to charge first.
async function createCardSubscription({ email, planCode, authorizationCode, expectedAmount, expectedCycle, startDate }) {
  if (planCode && !startDate) {
    console.error("No first charge date -- not subscribing this card");
    return null;
  }
  if (planCode && (expectedAmount || expectedCycle)) {
    // Never subscribe a card to a Plan whose price or interval differs from the catalog
    // (e.g. a Plan saved as "annually" by mistake): Paystack would charge the Plan's terms.
    try {
      const pr = await fetch(`${PAYSTACK_BASE}/plan/${encodeURIComponent(planCode)}`, { headers: paystackHeaders() });
      const pj = await pr.json();
      const wantInterval = expectedCycle === "yearly" ? "annually" : expectedCycle === "monthly" ? "monthly" : null;
      const bad = !pr.ok || !pj.status || !pj.data
        || (expectedAmount && pj.data.amount !== expectedAmount)
        || (wantInterval && pj.data.interval !== wantInterval);
      if (bad) {
        console.error("Paystack Plan does not match the catalog -- not subscribing this card", { planCode, expectedAmount, expectedCycle, plan: pj && pj.data && { amount: pj.data.amount, interval: pj.data.interval } });
        return null;
      }
    } catch (e) {
      console.error("Could not check the Paystack Plan -- not subscribing this card", planCode, e && e.message);
      return null;
    }
  }
  if (!planCode) {
    // No Paystack Plan configured yet for this catalog entry -- the
    // initial payment still succeeded, it just won't auto-renew until
    // a plan code is added to _catalog.js. Don't fail the signup over this.
    console.warn("No paystackPlanCode set -- skipping subscription creation");
    return null;
  }
  const res = await fetch(`${PAYSTACK_BASE}/subscription`, {
    method: "POST",
    headers: paystackHeaders(),
    body: JSON.stringify({ customer: email, plan: planCode, authorization: authorizationCode, start_date: `${startDate}T06:00:00.000Z` }),
  });
  const json = await res.json();
  if (!res.ok || !json.status) {
    console.error("Paystack subscription creation failed:", json);
    return null;
  }
  return json.data.subscription_code;
}

// ---- MoMo: initiate one charge attempt (used both at signup time is NOT ----
// ---- needed -- the initial payment already happened via Inline; this is ----
// ---- only ever called by the scheduled renewal job) ----
async function chargeMomo({ email, amountPesewas, phone, provider, reference }) {
  const res = await fetch(`${PAYSTACK_BASE}/charge`, {
    method: "POST",
    headers: paystackHeaders(),
    body: JSON.stringify({
      email,
      amount: amountPesewas,
      reference,
      mobile_money: { phone, provider },
    }),
  });
  const json = await res.json();
  return { ok: res.ok && json.status, httpStatus: res.status, data: json.data, raw: json };
}

// ---- Commission generation: 5-level marketer network. ----
// ---- The seller earns 10%, then each sponsor above them earns 5, 4, 3, 2 and 1% ----
// ---- (25% in all), on first sales, renewals and upgrades alike. One row per ----
// ---- agent, same reference, made possible by the (agent_id, reference) unique key, ----
// ---- so a retried webhook cannot pay anyone twice. ----
const LEVEL_RATES = [10, 5, 4, 3, 2, 1]; // index 0 = the seller, 1-5 = sponsors above them
// The master is a marketer too: sells, recruits and earns like everyone else.
const MARKETER_ROLES = ["marketer", "master", "sales_rep", "sales_manager"]; // the last two: pre-remodel rows

// The sale's own currency and amount (Phase 4): a Nigerian business pays in naira (charged in GH₵ at the
// day's rate), so its marketers' commissions are recorded in naira too. Callers that know it pass it
// (verify-and-provision, from the saved quote); otherwise it is looked up from tenant_billing, using the
// naira price list, or converting what was paid at today's rate if the plan isn't in it.
async function saleCurrency({ tenantProduct, tenantId, plan, amountPaidGHS }) {
  try {
    const { tenantCountry } = require("./tenant-country");
    const { localPrice } = require("../_catalog");
    const { ghsPerUnit } = require("./fx");
    const pos = getJobsClient();
    const where = await tenantCountry(pos, tenantProduct, tenantId);
    if (!where || where.country === "GH") return { currency: "GHS", localAmount: amountPaidGHS };
    const listed = localPrice(tenantProduct, plan, where.country);
    if (listed && listed.currency === where.currency) return { currency: where.currency, localAmount: listed.amount / 100 };
    const rate = await ghsPerUnit(pos, where.currency);
    if (rate) return { currency: where.currency, localAmount: Math.round(amountPaidGHS / rate) };
  } catch (e) {
    console.error("saleCurrency lookup failed, recording in GHS:", e.message);
  }
  return { currency: "GHS", localAmount: amountPaidGHS };
}

async function generateCommissions(_jobsDb, { tenantProduct, tenantId, agentId, reference, plan, amountPaidGHS, eventType, currency, localAmount }) {
  if (!agentId) return; // no sales code was ever linked to this tenant -- nothing to attribute
  const jobsDb = getAgentsClient(); // agents + commissions live in nyansatek-misc (first arg kept for callers)
  if (!currency || localAmount == null) ({ currency, localAmount } = await saleCurrency({ tenantProduct, tenantId, plan, amountPaidGHS }));
  const round2 = (x) => Math.round(x * 100) / 100;

  const fetchAgent = async (id) => (await jobsDb.from("sales_agents").select("*").eq("id", id).maybeSingle()).data;

  let current = await fetchAgent(agentId);
  // Only an active marketer's (or the master's) code earns anything; an accountant's earns nothing.
  if (!current || !current.is_active || !MARKETER_ROLES.includes(current.role)) return;

  const seen = new Set();
  for (let level = 0; current && level < LEVEL_RATES.length; level++) {
    if (seen.has(current.id)) break; // guard against a sponsor loop in bad data
    seen.add(current.id);

    // An inactive sponsor is skipped (their share stays with NYANSATEK), but still counts as a level.
    if (current.is_active && MARKETER_ROLES.includes(current.role)) {
      const commission = round2(amountPaidGHS * (LEVEL_RATES[level] / 100)); // GH₵, at the day's rate
      const localCommission = round2(localAmount * (LEVEL_RATES[level] / 100)); // in the sale's currency
      const { error } = await jobsDb.from("sales_attributions").insert({
        agent_id: current.id,
        reference,
        product: tenantProduct,
        plan,
        amount_paid: amountPaidGHS,
        commission_amount: commission,
        currency,
        local_amount_paid: localAmount,
        local_commission: localCommission,
        event_type: eventType,
        tenant_product: tenantProduct,
        tenant_id: tenantId,
        level,
      });
      if (error && error.code !== "23505") console.error(`Commission row failed (level ${level}):`, error);
    }

    if (!current.manager_id) break; // top of this line: nobody above to pay
    current = await fetchAgent(current.manager_id);
  }
}

// ---- Card: fetch a subscription's details -- needed to get the email_token, ----
// ---- which Paystack requires (alongside the subscription_code) to disable one ----
async function fetchSubscription(subscriptionCode) {
  const res = await fetch(`${PAYSTACK_BASE}/subscription/${encodeURIComponent(subscriptionCode)}`, {
    headers: paystackHeaders(),
  });
  const json = await res.json();
  if (!res.ok || !json.status) return null;
  return json.data;
}

// ---- Card: cancel a subscription (used when upgrading -- the old monthly ----
// ---- subscription must be retired or Paystack will keep charging it too) ----
async function cancelCardSubscription(subscriptionCode) {
  const sub = await fetchSubscription(subscriptionCode);
  if (!sub || !sub.email_token) {
    console.error("Could not fetch subscription/email_token -- cannot disable:", subscriptionCode);
    return false;
  }
  const res = await fetch(`${PAYSTACK_BASE}/subscription/disable`, {
    method: "POST",
    headers: paystackHeaders(),
    body: JSON.stringify({ code: subscriptionCode, token: sub.email_token }),
  });
  const json = await res.json();
  return res.ok && json.status;
}

module.exports = { addCycle, createCardSubscription, chargeMomo, generateCommissions, fetchSubscription, cancelCardSubscription };
