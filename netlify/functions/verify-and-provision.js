/* ============================================================
   POST /.netlify/functions/verify-and-provision
   Body: { reference, order: { product, plan, businessName,
           ownerName, phone, email, location } }

   This is the heart of "no human interaction":
   1. Re-verify the transaction directly with Paystack (never
      trust amount/status from the client or the URL).
   2. Idempotency check — a reference is only ever provisioned once,
      even if this endpoint is called twice (e.g. webhook + client
      callback both fire).
   3. Create the tenant + starter data, in whichever Supabase
      PROJECT actually backs the product purchased (POS, School,
      and Gold are three separate projects — see _supabase.js).
   4. Send credentials by SMS + email.

   Every step's progress is written to `provisioning_jobs`, which
   lives in the POS project regardless of which product was
   bought (it's the storefront's own bookkeeping table, not
   tenant data — see getJobsClient() in _supabase.js).
   ============================================================ */

const { CATALOG, isAcceptedPrice, acceptedPrices, countryOf, COUNTRIES } = require("./_catalog");
const { getSupabaseFor, getJobsClient, getAgentsClient } = require("./_supabase");
const { generateBusinessSlug, generateTempPassword } = require("./_lib/credentials");
const { sendSMS, sendEmail, welcomeEmailHTML } = require("./_lib/notify");
const { addCycle, createCardSubscription, generateCommissions } = require("./_lib/billing");
const { momoNetwork } = require("./_lib/renewals");
const { provisionPOS, provisionRest } = require("./_provisioners/pos");
const { provisionSchool } = require("./_provisioners/school");
const { provisionGold } = require("./_provisioners/gold");
const { provisionHRMS } = require("./_provisioners/hrms");

const { BIZ_APPS, BIZ_PROVISIONERS } = require("./_provisioners/biz");
const PROVISIONERS = { pos: provisionPOS, rest: provisionRest, school: provisionSchool, gold: provisionGold, hrms: provisionHRMS, ...BIZ_PROVISIONERS };

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: "Invalid JSON" };
  }

  const { reference, order } = body;
  if (!reference || !order) {
    return { statusCode: 400, body: "Missing reference or order details" };
  }

  const catalogProduct = CATALOG[order.product];
  const catalogPlan = catalogProduct && catalogProduct.plans[order.plan];
  if (!catalogProduct || !catalogPlan) {
    return { statusCode: 400, body: JSON.stringify({ ok: false, error: "Unknown product or plan" }) };
  }

  // Jobs table always lives in the POS project (bookkeeping, not tenant data).
  const jobsDb = getJobsClient();
  // Tenant data goes into whichever project actually backs this product.
  const tenantDb = getSupabaseFor(order.product);

  try {
    // ---- idempotency: has this reference already been handled? ----
    const { data: existing } = await jobsDb
      .from("provisioning_jobs")
      .select("*")
      .eq("reference", reference)
      .maybeSingle();

    if (existing) {
      return { statusCode: 200, body: JSON.stringify({ ok: true, alreadyHandled: true }) };
    }

    // Claim this reference immediately so a concurrent call (e.g. the
    // Paystack webhook and the browser's own callback both firing for
    // the same purchase) doesn't double-provision. `reference` has a
    // UNIQUE constraint, so if another request claimed it a moment ago,
    // this insert fails — and unlike before, we now actually check for
    // that and stop here instead of silently continuing on to create a
    // second account for the same purchase.
    const { error: claimErr } = await jobsDb.from("provisioning_jobs").insert({
      reference,
      state: "verifying",
      product: order.product,
      payload: order,
    });

    if (claimErr) {
      // Someone else (webhook or client callback) is already handling
      // this exact reference. Not an error from the customer's point
      // of view — just step back and let that other request finish.
      return { statusCode: 200, body: JSON.stringify({ ok: true, alreadyHandled: true }) };
    }

    // ---- 1. verify the transaction with Paystack directly ----
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } }
    );
    const verifyJson = await verifyRes.json();

    const txn = verifyJson.data;
    // Outside Ghana the price was quoted in the buyer's currency and converted to GHS by checkout-quote.js:
    // the payment must match THAT saved quote (same reference, product, plan and country).
    const country = countryOf(order.country);
    let quote = null;
    if (country !== "GH") {
      const { data } = await jobsDb.from("checkout_quotes").select("*").eq("reference", reference).maybeSingle();
      quote = data && data.product === order.product && data.plan === order.plan && data.country === country ? data : null;
    }
    const amountOk = country === "GH"
      ? isAcceptedPrice(order.product, order.plan, txn && txn.amount) // current price, or the pre-2027 one during the grace period
      : !!quote && txn && txn.amount === Number(quote.ghs_pesewas);
    const isValid =
      verifyJson.status === true &&
      txn &&
      txn.status === "success" &&
      txn.currency === "GHS" &&
      amountOk;

    if (!isValid) {
      // Build a specific, diagnosable reason instead of a generic
      // message — this gets stored on the job and is readable via
      // provision-status without needing to dig through function logs.
      const reasons = [];
      if (verifyRes.status !== 200) reasons.push(`http_status=${verifyRes.status}`);
      if (verifyJson.status !== true) reasons.push(`paystack_status_false: ${verifyJson.message || "no message"}`);
      if (!txn) reasons.push("no_transaction_data_returned");
      if (txn && txn.status !== "success") reasons.push(`txn_status=${txn.status}`);
      if (txn && txn.currency !== "GHS") reasons.push(`currency=${txn.currency}`);
      if (country !== "GH" && !quote) reasons.push(`no_matching_quote_for_${country}`);
      if (txn && !amountOk) {
        reasons.push(`amount_mismatch: paystack=${txn.amount} expected=${country === "GH" ? acceptedPrices(order.product, order.plan).join(" or ") : quote && quote.ghs_pesewas}`);
      }

      await jobsDb
        .from("provisioning_jobs")
        .update({ state: "failed", error: `payment_verification_failed [${reasons.join("; ")}]` })
        .eq("reference", reference);
      return { statusCode: 402, body: JSON.stringify({ ok: false, error: "Payment could not be verified" }) };
    }

    // ---- 2. create the tenant in the RIGHT Supabase project ----
    await jobsDb.from("provisioning_jobs").update({ state: "seeding" }).eq("reference", reference);

    const slug = generateBusinessSlug(order.businessName);
    const tempPassword = generateTempPassword();
    const provisioner = PROVISIONERS[order.product];
    const tenant = await provisioner({
      supabase: tenantDb, // <-- POS orders write to the POS project, School orders to the School project, Gold orders to the Gold project
      slug,
      business: { ...order, plan: order.plan },
      credentials: { tempPassword },
      catalogPlan, // { label, price, cycle } for the purchased plan -- needed to derive enforceable limits
      reference, // ties the tenant row back to its originating payment -- also useful for the test-data cleanup pass
    });

    // ---- 3. billing setup: card subscription OR stored MoMo details ----
    // Paystack's Subscriptions API only supports Card (+ Nigerian Direct
    // Debit) -- Mobile Money has no persistent "subscription" concept on
    // their side, confirmed via their own docs (Aug 2026). So: card gets
    // a real silent-renewing subscription; MoMo just gets its phone +
    // provider stored, and charge-momo-renewals.js (a daily scheduled
    // function) initiates a fresh charge each cycle using those same
    // details -- the customer still approves via PIN each time, which is
    // a Ghana-wide MoMo constraint, not something we can bypass.
    const TENANT_TABLES = { pos: "organizations", rest: "organizations", school: "institutions", gold: "organizations", hrms: "organizations" };
    const tenantTable = TENANT_TABLES[order.product];
    const channel = txn.channel; // 'card' | 'mobile_money' (as returned by Paystack's verify endpoint)
    const paidThroughDate = addCycle(new Date(), catalogPlan.cycle);

    const billingUpdate = {
      paid_through_date: paidThroughDate,
      subscription_status: "active",
    };

    if (channel === "card" && txn.authorization && txn.authorization.authorization_code) {
      billingUpdate.payment_channel = "card";
      billingUpdate.paystack_authorization_code = txn.authorization.authorization_code;
      billingUpdate.paystack_subscription_code = await createCardSubscription({
        email: order.email,
        // Paystack Plans hold one fixed cedi amount (the Ghana price). Customers outside Ghana pay
        // their own local price converted at the day's rate, so they are never put on a Plan:
        // with no plan code they renew from inside the app at that day's rate.
        planCode: country === "GH" ? catalogPlan.paystackPlanCode : null,
        expectedAmount: catalogPlan.price,
        expectedCycle: catalogPlan.cycle,
        startDate: paidThroughDate,
        authorizationCode: txn.authorization.authorization_code,
      });
    } else {
      // Treat anything that isn't a confirmed card authorization as MoMo --
      // the only other channel Paystack Ghana actually supports at checkout.
      billingUpdate.payment_channel = "momo";
      billingUpdate.momo_phone = order.phone;
      billingUpdate.momo_provider = order.momoProvider || momoNetwork(txn);   // without it the business can never be asked to renew
    }

    // ---- 4. sales agent attribution (optional, never blocks a sale) ----
    // If a valid code was entered, this link is PERMANENT on the tenant
    // row -- every future renewal re-attributes automatically, without
    // the code ever being re-entered.
    let matchedAgentId = null;
    if (order.salesCode && String(order.salesCode).trim()) {
      try {
        const code = String(order.salesCode).trim();
        const { data: agent } = await getAgentsClient()
          .from("sales_agents")
          .select("*")
          .ilike("code", code)
          .eq("is_active", true)
          .maybeSingle();
        if (agent) matchedAgentId = agent.id;
      } catch (lookupErr) {
        console.error("Sales code lookup failed (non-fatal):", lookupErr);
      }
    }
    if (matchedAgentId) billingUpdate.sales_agent_id = matchedAgentId;

    if (BIZ_APPS.includes(order.product)) {
      // The business apps keep the plan on biz_orgs (which members can read) and the payment details in
      // biz_billing (which they cannot), like HRMS. Their status column is `status`.
      const { paid_through_date, subscription_status, ...paymentDetails } = billingUpdate;
      await tenantDb.from("biz_orgs").update({ paid_through_date, status: subscription_status }).eq("id", tenant.id);
      await tenantDb.from("biz_billing").update({ ...paymentDetails, updated_at: new Date().toISOString() }).eq("org_id", tenant.id);
    } else if (order.product === "hrms") {
      // HRMS keeps the plan on the organization row (which its members can read) and the payment
      // details in hrms.org_billing (which they cannot). Its status column is `status`.
      const { paid_through_date, subscription_status, ...paymentDetails } = billingUpdate;
      await tenantDb.from("organizations").update({ paid_through_date, status: subscription_status }).eq("id", tenant.id);
      await tenantDb.from("org_billing").update({ ...paymentDetails, updated_at: new Date().toISOString() }).eq("org_id", tenant.id);
    } else {
      await tenantDb.from(tenantTable).update(billingUpdate).eq("id", tenant.id);
    }

    if (matchedAgentId) {
      try {
        await generateCommissions(jobsDb, {
          // a restaurant is billed as a POS tenant from here on, so its commissions are filed under "pos" too
          tenantProduct: order.product === "rest" ? "pos" : order.product,
          tenantId: tenant.id,
          agentId: matchedAgentId,
          reference,
          plan: order.plan,
          amountPaidGHS: txn.amount / 100, // what was actually paid
          eventType: "initial_sale",
          // the sale's own currency: naira from the saved quote outside Ghana
          currency: country === "GH" ? "GHS" : quote.currency,
          localAmount: country === "GH" ? txn.amount / 100 : Number(quote.local_amount) / 100,
        });
      } catch (commissionErr) {
        // Never let a commission-bookkeeping problem fail the customer's purchase.
        console.error("Commission generation failed (non-fatal):", commissionErr);
      }
    }

    // ---- 4b. remember which country this business bought in (prices and payment for renewals) ----
    try {
      await jobsDb.from("tenant_billing").upsert({
        product: order.product === "rest" ? "pos" : order.product, tenant_id: tenant.id, country,
        currency: country === "GH" ? "GHS" : quote.currency, reference,
      }, { onConflict: "product,tenant_id" });
    } catch (e) { console.error("tenant_billing write failed (non-fatal):", e); }

    // ---- 4c. outside Ghana: the app itself shows money in the business's currency (Phase 3 columns) ----
    // New businesses default to Ghana/cedis; HRMS keeps the country's full name, the others its code.
    if (country !== "GH") {
      try {
        const cur = quote.currency;
        const where = BIZ_APPS.includes(order.product) ? "biz_orgs" : tenantTable;
        const value = order.product === "hrms" ? { country: COUNTRIES[country].name, currency: cur } : { country, currency: cur };
        const { error: locErr } = await tenantDb.from(where).update(value).eq("id", tenant.id);
        if (locErr) throw locErr;
      } catch (e) { console.error("setting the business's country failed (non-fatal; the owner can change it in Settings):", e); }
    }

    // ---- 5. notify the customer ----
    await jobsDb.from("provisioning_jobs").update({ state: "notifying" }).eq("reference", reference);

    // Login identifier by product, confirmed via a live test purchase +
    // SQL inspection (Aug 2026) for POS/School, and matched for Gold
    // since its login_lookup/profiles pattern mirrors POS exactly:
    //   - POS & Gold: the admin/owner logs in with the EXACT business
    //     name via the login_lookup table. The generated slug only
    //     resolves through staff_login_lookup, which is filtered to
    //     non-owner roles -- it does NOT include the owner who just paid.
    //   - School: the login screen takes an email directly (teachers/
    //     parents log in by email too) -- the slug isn't an email at
    //     all, and the field HTML5-validates as one.
    // School and HRMS sign in with the email; POS, Restaurant and Gold with the business name
    const loginIdentifier = order.product === "school" || order.product === "hrms" || BIZ_APPS.includes(order.product) ? order.email : order.businessName;

    let smsText = `Welcome to ${catalogProduct.name}! Login: ${catalogProduct.loginUrl} | User: ${loginIdentifier} | Pass: ${tempPassword}`;
    // A business app bought with an email that already has a NYANSATEK login: the password is unchanged.
    const shownPassword = tenant.existingLogin ? "The password you already use with this email" : tempPassword;
    if (tenant.existingLogin) smsText = `Welcome to ${catalogProduct.name}! Login: ${catalogProduct.loginUrl} | User: ${loginIdentifier} | Use the password you already have for this email.`;
    // Businesses that signed up from their marketplace (see _provisioners/pos.js): say their listing is in review.
    if (tenant.marketListing) smsText += ` | Your ${tenant.marketListing.site} request is in review. Add your ${tenant.marketListing.vertical === "food" ? "dishes" : "products"} with photos meanwhile.`;
    await Promise.allSettled([
      // texts go through Hubtel, which only reaches Ghana: elsewhere the email carries the login
      country === "GH" ? sendSMS(order.phone, smsText) : Promise.resolve(),
      sendEmail({
        to: order.email,
        subject: `Your ${catalogProduct.name} account is ready`,
        html: welcomeEmailHTML({
          ownerName: order.ownerName,
          productName: catalogProduct.name,
          loginUrl: catalogProduct.loginUrl,
          username: loginIdentifier,
          tempPassword: shownPassword,
          marketListing: tenant.marketListing,
        }),
      }),
    ]);

    // ---- 6. mark complete ----
    const result = {
      productName: catalogProduct.name,
      loginUrl: catalogProduct.loginUrl,
      username: loginIdentifier,
      tempPassword: shownPassword,
      tenantId: tenant.id,
    };

    await jobsDb
      .from("provisioning_jobs")
      .update({ state: "complete", result })
      .eq("reference", reference);

    return { statusCode: 200, body: JSON.stringify({ ok: true, result }) };
  } catch (err) {
    console.error("Provisioning failed:", err);
    await jobsDb
      .from("provisioning_jobs")
      .update({ state: "failed", error: String(err.message || err) })
      .eq("reference", reference);
    return { statusCode: 500, body: JSON.stringify({ ok: false, error: "Provisioning failed" }) };
  }
};
