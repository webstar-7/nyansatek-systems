/* ============================================================
   Business-apps provisioner: NYANSATEK Accounts, Hotel & Lodge,
   Church & Association, Clinic, Gym, Pharmacy and Transport.

   All of them share one backend in the nyansatek-misc Supabase
   project (see _supabase.js): every business is a public.biz_orgs
   row tagged with its app, its people are public.biz_members, and
   its payment details are public.biz_billing (no RLS policies, so
   only this service key can read it).

   The owner signs in with their EMAIL at the app's address. If that
   email already has a login in nyansatek-misc (a customer buying a
   second app, or a marketer buying for their own business), the new
   business is added to that login and the password is left alone.

   Steps:
     1. Find or create the Supabase Auth user.
     2. Create the business (biz_orgs).
     3. Add the buyer as its owner (biz_members).
     4. Create the billing row (biz_billing).
   Any failure after step 1 removes the business, and the auth user
   too if this purchase created it.
   ============================================================ */

const BIZ_APPS = ["accounts", "hotel", "church", "clinic", "diagnostics", "gym", "pharmacy", "transport"];

function makeBizProvisioner(app) {
  return async function provisionBiz({ supabase, business, credentials, catalogPlan, reference }) {
    // ---- 1. The login ----
    let userId = null, createdLogin = false;
    const { data: existingId } = await supabase.rpc("biz_user_id_by_email", { p_email: business.email });
    if (existingId) {
      userId = existingId;
    } else {
      const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
        email: business.email,
        password: credentials.tempPassword,
        email_confirm: true, // a paying customer, not a self sign-up
        user_metadata: { full_name: business.ownerName, app, must_change_password: true },
      });
      if (authErr) throw new Error(`Failed to create auth user: ${authErr.message}`);
      userId = authData.user.id;
      createdLogin = true;
    }

    let orgId = null;
    try {
      // ---- 2. The business ----
      const { data: org, error: orgErr } = await supabase
        .from("biz_orgs")
        .insert({
          app,
          name: business.businessName,
          plan_key: business.plan,
          status: "active",
          created_by: userId,
          external_refs: { signup_reference: reference },
        })
        .select()
        .single();
      if (orgErr) throw new Error(`Failed to create the business: ${orgErr.message}`);
      orgId = org.id;

      // ---- 3. The buyer owns it ----
      const { error: memberErr } = await supabase.from("biz_members").insert({
        org_id: orgId,
        user_id: userId,
        app,
        role: "Owner",
        is_owner: true,
        email: business.email,
        display_name: business.ownerName,
      });
      if (memberErr) throw new Error(`Failed to add the owner: ${memberErr.message}`);

      // ---- 4. Billing details (filled in further by the caller) ----
      const { error: billErr } = await supabase.from("biz_billing").insert({
        org_id: orgId,
        plan_cycle: catalogPlan.cycle,
        signup_reference: reference,
        contact_email: business.email,
        contact_phone: business.phone,
      });
      if (billErr) throw new Error(`Failed to create billing row: ${billErr.message}`);

      return { id: orgId, authUserId: userId, existingLogin: !createdLogin };
    } catch (err) {
      if (orgId) await supabase.from("biz_orgs").delete().eq("id", orgId).then(() => {}, () => {});
      if (createdLogin) await supabase.auth.admin.deleteUser(userId).catch(() => {});
      throw err;
    }
  };
}

const BIZ_PROVISIONERS = Object.fromEntries(BIZ_APPS.map((a) => [a, makeBizProvisioner(a)]));

module.exports = { BIZ_APPS, BIZ_PROVISIONERS };
