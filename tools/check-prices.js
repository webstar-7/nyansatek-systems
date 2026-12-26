// node tools/check-prices.js -- fails if js/products.js and the server catalog disagree on any price.
const { CATALOG, LOCAL_PRICES } = require("../netlify/functions/_catalog.js");
const src = require("fs").readFileSync(__dirname + "/../js/products.js", "utf8");
const window = {};
const [PRODUCTS, WEB_LOCAL] = new Function("window", src + "; return [NYANSATEK_CATALOG, NYANSATEK_LOCAL_PRICES];")(window);
let bad = 0;
for (const [k, v] of Object.entries(CATALOG)) {
  const p = PRODUCTS[k];
  if (!p) { console.log("missing on the website:", k); bad++; continue; }
  for (const [pk, plan] of Object.entries(v.plans)) {
    const w = p.plans[pk];
    if (!w || w.price !== plan.price || (plan.includesSms != null && w.includesSms !== plan.includesSms)) { console.log("mismatch", k, pk, w && w.price, plan.price); bad++; }
  }
}
for (const [c, list] of Object.entries(LOCAL_PRICES)) for (const [k, plans] of Object.entries(list)) for (const [pk, amt] of Object.entries(plans))
  if (!WEB_LOCAL[c] || !WEB_LOCAL[c][k] || WEB_LOCAL[c][k][pk] !== amt) { console.log("local mismatch", c, k, pk); bad++; }
console.log(bad ? bad + " problem(s)" : "website prices match the server catalog");
process.exit(bad ? 1 : 0);
