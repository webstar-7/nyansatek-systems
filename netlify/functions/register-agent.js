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

// ---- Who is signing up, and keeping robots out (27 Dec 2026) ----
// An automated test ("qa-test-…") signed up two fake marketers on 27 Dec, and nothing showed
// who sent it. So every attempt now (1) writes one line to the Netlify function log and
// (2) is saved in agent_signup_log (nyansatek-misc) with its address, country, browser and outcome.
// Robot checks that a real recruit never sees: a hidden "website" box people can't see (robots
// fill it), a form filled in under 4 seconds, too many signups from one address, and test names.
// The sponsor example NAS0001 stays on purpose, so real recruits get in without friction.
const MIN_FILL_MS = 4000;
const MAX_SIGNUPS_PER_HOUR = 10;  // per address: generous, mobile networks share addresses
const MAX_ATTEMPTS_PER_HOUR = 30;
const TEST_NAME = /\bqa[-_ ]?test\b/i;

function visitor(event) {
  const h = event.headers || {};
  let country = h["x-country"] || "";
  if (!country && h["x-nf-geo"]) {
    try { country = JSON.parse(Buffer.from(h["x-nf-geo"], "base64").toString("utf8")).country.code || ""; } catch (e) { /* ignore */ }
  }
  return {
    ip: h["x-nf-client-connection-ip"] || (h["x-forwarded-for"] || "").split(",")[0].trim() || "",
    country,
    ua: (h["user-agent"] || "").slice(0, 300),
    referer: (h["referer"] || "").slice(0, 300),
  };
}

function safeDb() { try { return getAgentsClient(); } catch (e) { return null; } }

async function record(db, who, body, outcome, detail, code) {
  const row = {
    ip: who.ip || null, geo_country: who.country || null, user_agent: who.ua || null, referer: who.referer || null,
    email: (body && typeof body.email === "string" ? body.email.slice(0, 200) : null),
    full_name: (body && typeof body.fullName === "string" ? body.fullName.slice(0, 200) : null),
    sponsor_code: (body && typeof (body.sponsorCode || body.managerCode) === "string" ? String(body.sponsorCode || body.managerCode).slice(0, 60) : null),
    outcome, detail: detail ? String(detail).slice(0, 300) : null, agent_code: code || null,
  };
  console.log("signup-attempt " + JSON.stringify(row));
  try { if (db) await db.from("agent_signup_log").insert(row); } catch (e) { /* logging must never block a signup */ }
}

async function recentCount(db, ip, onlyOk) {
  if (!db || !ip) return 0;
  try {
    let q = db.from("agent_signup_log").select("id", { count: "exact", head: true })
      .eq("ip", ip).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    if (onlyOk) q = q.eq("outcome", "ok");
    const { count, error } = await q;
    return error ? 0 : (count || 0);
  } catch (e) { return 0; }
}

// A robot is told the same thing as a person with a slow connection, so it learns nothing.
const ROBOT_REPLY = { statusCode: 400, body: JSON.stringify({ error: "We couldn't submit your application. Please wait a moment and try again." }) };

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    await record(safeDb(), visitor(event), null, "rejected", "invalid JSON");
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON" }) };
  }
  const who = visitor(event);
  const logDb = safeDb();

  // ---- robot checks (invisible to real recruits) ----
  if (body.website) { await record(logDb, who, body, "robot", "hidden box filled"); return ROBOT_REPLY; }
  const fillMs = Number(body.fillMs);
  if (!Number.isFinite(fillMs) || fillMs < MIN_FILL_MS) {   // the careers page always sends it; a script posting straight here does not
    await record(logDb, who, body, "robot", (Number.isFinite(fillMs) ? "filled in " + Math.round(fillMs) + " ms" : "not sent from the careers page")); return ROBOT_REPLY;
  }
  if (TEST_NAME.test(String(body.fullName || "")) || TEST_NAME.test(String(body.email || ""))) {
    await record(logDb, who, body, "robot", "test name"); return ROBOT_REPLY;
  }
  if (await recentCount(logDb, who.ip, false) >= MAX_ATTEMPTS_PER_HOUR || await recentCount(logDb, who.ip, true) >= MAX_SIGNUPS_PER_HOUR) {
    await record(logDb, who, body, "limited", "too many from this address this hour");
    return { statusCode: 429, body: JSON.stringify({ error: "Too many applications from this connection. Please try again in an hour." }) };
  }

  const { role, fullName, email, phone, region, password, inviteCode } = body;
  const country = ["NG", ...Object.keys(OTHER_REGIONS)].includes(body.country) ? body.country : "GH"; // older forms send no country: Ghana
  const sponsorCode = body.sponsorCode || body.managerCode; // managerCode: older form field name

  if (role !== "marketer") {
    await record(logDb, who, body, "rejected", "invalid role");
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid role" }) };
  }
  if (!fullName || !email || !phone || !region || !password) {
    await record(logDb, who, body, "rejected", "missing fields");
    return { statusCode: 400, body: JSON.stringify({ error: "Missing required fields" }) };
  }
  const okRegion = country === "GH" ? !!REGION_CODES[region] : country === "NG" ? NG_STATES.includes(region) : OTHER_REGIONS[country].includes(region);
  if (!okRegion) {
    await record(logDb, who, body, "rejected", "invalid region");
    return { statusCode: 400, body: JSON.stringify({ error: country === "NG" ? "Invalid state" : "Invalid region" }) };
  }
  if (password.length < 8) {
    await record(logDb, who, body, "rejected", "short password");
    return { statusCode: 400, body: JSON.stringify({ error: "Password must be at least 8 characters" }) };
  }

  const jobsDb = getAgentsClient(); // sales_agents lives in nyansatek-misc regardless of role

  try {
    let managerId = null;

    if (!sponsorCode || !sponsorCode.trim()) {
      await record(logDb, who, body, "rejected", "no sponsor code");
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
        await record(logDb, who, body, "rejected", "sponsor not found: " + given);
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
      await record(logDb, who, body, "rejected", msg);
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

    await record(logDb, who, body, "ok", null, code);
    return { statusCode: 200, body: JSON.stringify({ ok: true, code }) };
  } catch (err) {
    console.error("register-agent error:", err);
    await record(logDb, who, body, "error", err && err.message);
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
