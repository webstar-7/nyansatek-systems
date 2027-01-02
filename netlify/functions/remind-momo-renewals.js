/* ============================================================
   Scheduled function -- runs daily at 08:00 (see netlify.toml), an hour before charge-momo-renewals.js.
   Texts each business that will be asked to pay by Mobile Money at 9:00, on the phone that gets the prompt,
   so the prompt is expected. It charges nobody, and a text that fails does not stop the 9:00 charge.
   ============================================================ */
const { getJobsClient } = require("./_supabase");
const { dueForMomo } = require("./_lib/momo-due");
const { sendSMS } = require("./_lib/notify");

// Plain letters only (GHS, not the cedi sign): one special character more than doubles the cost of the text.
function reminderText({ amountGHS, appName }) {
  return `NYANSATEK: Your ${appName} subscription is due. At 9:00am today you will get a MoMo prompt for GHS ${amountGHS}. ` +
    `Approve it to stay active. Help: 0536340578`;
}

exports.handler = async () => {
  const jobsDb = getJobsClient(), out = { sent: 0, skipped: 0, failed: 0 };
  for (const product of ["pos", "school"]) {
    for (const { tenant, plan } of await dueForMomo(product, jobsDb)) {
      const appName = product === "school" ? "School" : tenant.vertical === "food" ? "Restaurant" : "POS";
      try {
        const r = await sendSMS(tenant.momo_phone, reminderText({ amountGHS: plan.price / 100, appName }));
        if (r && r.skipped) out.skipped++; else { out.sent++; console.log(`Renewal text to tenant ${tenant.id}:`, JSON.stringify(r)); }
      } catch (e) {
        out.failed++;
        console.error(`Renewal text to tenant ${tenant.id} failed:`, e);
      }
    }
  }
  console.log("MoMo renewal texts:", out);
  return { statusCode: 200, body: JSON.stringify(out) };
};
exports.reminderText = reminderText;
