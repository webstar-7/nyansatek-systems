/* ============================================================
   POST /.netlify/functions/register-agent
   Body: { role, fullName, email, phone, region, password,
           sponsorCode }

   Marketers only: the sign-up page is the recruiting link, and the
   Accountant/HR role is no longer created here (add one directly in
   the database if ever needed).

   Zero human review, instant approval -- this IS the application
   process. Two gates keep it from being wide open:
     - Marketer requires a sponsor: an EXISTING active marketer's own
       code, which permanently places them under that marketer in the
       5-level network. To start a new line at the top (no sponsor),
       the MASTER_INVITE_CODE goes in the sponsor field instead.

   Master itself is never created here -- there's only one, created
   directly, not through this form.

   Same-origin call (this page lives on the storefront itself), so no
   CORS handling needed here, unlike renew/upgrade-subscription.js.
   ============================================================ */

const { getAgentsClient } = require("./_supabase");

const REGION_CODES = {
  Ahafo: "AH", Ashanti: "AS", Bono: "BO", "Bono East": "BE", Central: "CE",
  Eastern: "EA", "Greater Accra": "GA", "North East": "NE", Northern: "NO",
  Oti: "OT", Savannah: "SA", "Upper East": "UE", "Upper West": "UW",
  Volta: "VO", Western: "WE", "Western North": "WN",
};

// Nigeria (Phase 4): the 36 states and the FCT. A Nigerian marketer's code is N + NG + the
// sequence (e.g. NNG0042): the state is kept in `region`, the country in `country`.
// Phase 5: regions (Togo, Cameroon), districts (Côte d'Ivoire) and counties (Liberia).
const OTHER_REGIONS = {"TG": ["Maritime", "Plateaux", "Centrale", "Kara", "Savanes"], "CI": ["Abidjan", "Yamoussoukro", "Bas-Sassandra", "Comoé", "Denguélé", "Gôh-Djiboua", "Lacs", "Lagunes", "Montagnes", "Sassandra-Marahoué", "Savanes", "Vallée du Bandama", "Woroba", "Zanzan"], "CM": ["Adamawa", "Centre", "East", "Far North", "Littoral", "North", "Northwest", "South", "Southwest", "West"], "LR": ["Bomi", "Bong", "Gbarpolu", "Grand Bassa", "Grand Cape Mount", "Grand Gedeh", "Grand Kru", "Lofa", "Margibi", "Maryland", "Montserrado", "Nimba", "River Cess", "River Gee", "Sinoe"]};
const NG_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River",
  "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano",
  "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo",
  "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara",
];

// A marketer's own-sale rate; the sponsor shares (5/4/3/2/1%) live in _lib/billing.js.
const COMMISSION_RATES = { marketer: 10 };
// "master" too: Robert recruits marketers directly under himself with his own link.
// The master is a marketer too, and earns on his team like any sponsor (see _lib/billing.js).
const SPONSOR_ROLES = ["marketer", "master", "sales_rep", "sales_manager"]; // the last two: pre-remodel rows

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON" }) };
  }

  const { role, fullName, email, phone, region, password, inviteCode } = body;
  const country = ["NG", ...Object.keys(OTHER_REGIONS)].includes(body.country) ? body.country : "GH"; // older forms send no country: Ghana
  const sponsorCode = body.sponsorCode || body.managerCode; // managerCode: older form field name

  if (role !== "marketer") {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid role" }) };
  }
  if (!fullName || !email || !phone || !region || !password) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing required fields" }) };
  }
  const okRegion = country === "GH" ? !!REGION_CODES[region] : country === "NG" ? NG_STATES.includes(region) : OTHER_REGIONS[country].includes(region);
  if (!okRegion) {
    return { statusCode: 400, body: JSON.stringify({ error: country === "NG" ? "Invalid state" : "Invalid region" }) };
  }
  if (password.length < 8) {
    return { statusCode: 400, body: JSON.stringify({ error: "Password must be at least 8 characters" }) };
  }

  const jobsDb = getAgentsClient(); // sales_agents lives in nyansatek-misc regardless of role

  try {
    let managerId = null;

    if (!sponsorCode || !sponsorCode.trim()) {
      return { statusCode: 400, body: JSON.stringify({ error: "Your sponsor's code is required" }) };
    }
    const given = sponsorCode.trim();
    if (process.env.MASTER_INVITE_CODE && given === process.env.MASTER_INVITE_CODE) {
      managerId = null; // starts a new line at the top of the network
    } else {
      const { data: sponsor } = await jobsDb
        .from("sales_agents")
        .select("*")
        .in("role", SPONSOR_ROLES)
        .ilike("code", given)
        .eq("is_active", true)
        .maybeSingle();
      if (!sponsor) {
        return { statusCode: 404, body: JSON.stringify({ error: "That sponsor code wasn't found or is inactive" }) };
      }
      managerId = sponsor.id; // manager_id holds the sponsor
    }

    // ---- generate the unique code first: N + region + global sequence ----
    // Done BEFORE the login is created, so a failure here never leaves a login
    // with no agent record behind (which then blocks the email: "already exists").
    // nextval_sales_code() and sales_code_seq live in nyansatek-misc with sales_agents.
    const { data: seq, error: seqErr } = await jobsDb.rpc("nextval_sales_code");
    if (seqErr) {
      console.error("nextval_sales_code RPC failed", seqErr);
      return { statusCode: 500, body: JSON.stringify({ error: "Server not fully configured yet. Please try again shortly or contact support." }) };
    }
    const code = `N${country === "GH" ? REGION_CODES[region] : country}${String(seq).padStart(4, "0")}`;   // e.g. NAS0057, NNG0058, NTG0059

    // ---- create the actual login ----
    const { data: authUser, error: authErr } = await jobsDb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });
    if (authErr) {
      const msg = /already.*registered|already exists/i.test(authErr.message || "")
        ? "An account with this email already exists."
        : `Could not create account: ${authErr.message}`;
      return { statusCode: 400, body: JSON.stringify({ error: msg }) };
    }

    const { error: insertErr } = await jobsDb.from("sales_agents").insert({
      full_name: fullName,
      email,
      phone,
      role,
      code,
      region,
      country,
      manager_id: managerId,
      commission_rate: COMMISSION_RATES[role],
      is_active: true,
      auth_user_id: authUser.user.id,
    });

    if (insertErr) {
      // Roll back the auth user so a failed registration doesn't leave
      // an orphaned login with no matching agent record.
      await jobsDb.auth.admin.deleteUser(authUser.user.id);
      return { statusCode: 500, body: JSON.stringify({ error: `Could not save your record: ${insertErr.message}` }) };
    }

    return { statusCode: 200, body: JSON.stringify({ ok: true, code }) };
  } catch (err) {
    console.error("register-agent error:", err);
    return { statusCode: 500, body: JSON.stringify({ error: "Internal error" }) };
  }
};

/* ============================================================
   ONE-TIME SETUP (done 2 Dec 2026 in nyansatek-misc, where sales_agents lives):

   create or replace function nextval_sales_code()
   returns integer language sql as $$
     select nextval('sales_code_seq')::integer;
   $$;

   (Supabase's client can't call nextval() on a raw sequence directly
   via .rpc() -- it needs a wrapping SQL function. This one-liner
   provides that.)

   Also add MASTER_INVITE_CODE as a new Netlify environment variable
   on the storefront site -- pick your own private phrase, never
   share it publicly, hand it out personally to whoever you're
   bringing on as an Accountant/HR, or as a marketer who starts a
   new line at the top of the network (no sponsor above them).
   ============================================================ */
