/* ============================================================
   GET /.netlify/functions/provision-status?reference=NYT-xxx
   Lets the success page poll job progress without re-triggering
   provisioning.

   Security (30 Dec 2026): the job result holds the new login and its
   temporary password. They are only returned for 30 minutes after the
   job last changed, so a guessed or leaked reference can't be used
   later to read someone's password. The same details also go out by
   SMS and email.
   ============================================================ */
const SHOW_CREDENTIALS_FOR_MS = 30 * 60 * 1000;

const { getJobsClient } = require("./_supabase");

exports.handler = async (event) => {
  const reference = event.queryStringParameters && event.queryStringParameters.reference;
  if (!reference) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing reference" }) };
  }

  // provisioning_jobs always lives in the POS project — see _supabase.js
  const supabase = getJobsClient();
  const { data, error } = await supabase
    .from("provisioning_jobs")
    .select("state, result, error, updated_at, created_at")
    .eq("reference", reference)
    .maybeSingle();

  if (error || !data) {
    return { statusCode: 404, body: JSON.stringify({ state: "unknown" }) };
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ state: data.state, result: safeResult(data), error: data.error }),
  };
};

function safeResult(job) {
  const r = job.result;
  if (!r || typeof r !== "object") return r || null;
  const changed = new Date(job.updated_at || job.created_at || 0).getTime();
  if (Date.now() - changed <= SHOW_CREDENTIALS_FOR_MS) return r;
  const { tempPassword, ...rest } = r;   // too old: never show the password again
  return rest;
}
