// Who will be asked to pay by Mobile Money prompt today. Used by the 8:00 text and the 9:00 charge, so both mean the same businesses.
const { CATALOG } = require("../_catalog");
const { getSupabaseFor } = require("../_supabase");
const { TENANT_TABLES } = require("./renewals");

async function dueForMomo(product, jobsDb) {
  const today = new Date().toISOString().split("T")[0];
  const { data: due, error } = await getSupabaseFor(product).from(TENANT_TABLES[product]).select("*")
    .eq("payment_channel", "momo").eq("subscription_status", "active").lte("paid_through_date", today);
  if (error) {
    console.error(`Failed to fetch due ${product} tenants:`, error);
    return [];
  }
  const ids = (due || []).map((t) => t.id);
  if (!ids.length) return [];

  // Businesses outside Ghana are never charged by Ghana Mobile Money (they pay by card, in their own currency).
  const { data: foreign } = await jobsDb.from("tenant_billing").select("tenant_id").eq("product", product).neq("country", "GH").in("tenant_id", ids);
  const abroad = new Set((foreign || []).map((r) => r.tenant_id));

  // A charge we have not heard back on may still be approved: never ask for the same month twice.
  const { data: open, error: openErr } = await jobsDb.from("subscription_renewals").select("tenant_id").eq("tenant_product", product).eq("status", "pending").in("tenant_id", ids);
  if (openErr) {
    console.error(`Could not read the open ${product} charges -- asking nobody this run:`, openErr);
    return [];
  }
  const waiting = new Set((open || []).map((r) => r.tenant_id));

  const out = [];
  for (const tenant of due) {
    if (abroad.has(tenant.id) || waiting.has(tenant.id)) continue;
    const plan = CATALOG[product] && CATALOG[product].plans[tenant.plan_key];
    if (!plan) console.error(`No catalog entry for ${product}/${tenant.plan_key} on tenant ${tenant.id} -- skipping`);
    else if (!tenant.momo_phone || !tenant.momo_provider) console.error(`Tenant ${tenant.id} is momo but missing phone/provider -- skipping`);
    else out.push({ tenant, plan });
  }
  return out;
}
module.exports = { dueForMomo };
