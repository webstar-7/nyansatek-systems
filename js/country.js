/* ============================================================
   Country-aware prices (docs/PLAN-pricing-and-africa.md, Phase 2).

   Which country's prices to show: the visitor's own choice (footer
   picker, remembered), otherwise the country Netlify detects
   (/.netlify/functions/geo), otherwise Ghana. Countries we don't sell
   in yet see Ghana's prices.

   Markup it understands:
     data-price="product:plan"   the element's text becomes the local price
     data-fmt="{p}/mo"           optional wrapper ({p} = the price)
     data-sms-note               "Includes N SMS" lines: outside Ghana, says texts are coming soon
     data-gh-only / data-abroad-only   shown only in / outside Ghana

   Display only: every payment is priced on the server.
   ============================================================ */
(function () {
  var COUNTRIES = { GH: "Ghana", NG: "Nigeria", TG: "Togo", CI: "C\u00F4te d\u2019Ivoire", CM: "Cameroon", LR: "Liberia" };
  var KEY = "nt_country", GEO_KEY = "nt_geo";
  var store = { get: function (s, k) { try { return s.getItem(k); } catch (e) { return null; } },
                set: function (s, k, v) { try { s.setItem(k, v); } catch (e) { /* private mode */ } } };

  var chosen = store.get(localStorage, KEY);
  var current = COUNTRIES[chosen] ? chosen : (COUNTRIES[store.get(sessionStorage, GEO_KEY)] ? store.get(sessionStorage, GEO_KEY) : "GH");
  var listeners = [];

  function needProducts(cb) {
    if (typeof priceIn === "function") return cb();
    var s = document.querySelector('script[data-nt-products]');
    if (!s) {
      s = document.createElement("script"); s.src = "js/products.js"; s.setAttribute("data-nt-products", "1");
      document.head.appendChild(s);
    }
    s.addEventListener("load", cb);
  }

  function apply() {
    document.documentElement.setAttribute("data-country", current);
    var abroad = current !== "GH";
    document.querySelectorAll("[data-gh-only]").forEach(function (el) { el.hidden = abroad; });
    document.querySelectorAll("[data-abroad-only]").forEach(function (el) { el.hidden = !abroad; });
    document.querySelectorAll("[data-sms-note]").forEach(function (el) {
      if (!el.hasAttribute("data-gh-text")) el.setAttribute("data-gh-text", el.textContent);
      el.textContent = abroad ? "Text messages (SMS) outside Ghana: coming soon, pay as you go." : el.getAttribute("data-gh-text");
    });
    var priced = document.querySelectorAll("[data-price]");
    if (priced.length) needProducts(function () {
      priced.forEach(function (el) {
        if (!el.hasAttribute("data-gh-text")) el.setAttribute("data-gh-text", el.textContent);
        var parts = el.getAttribute("data-price").split(":");
        var p = priceIn(parts[0], parts[1], current);
        if (!p || current === "GH") { el.textContent = el.getAttribute("data-gh-text"); return; }
        var fmt = el.getAttribute("data-fmt") || "{p}";
        el.textContent = fmt.replace("{p}", formatMoney(p.amount, p.symbol));
      });
    });
    var pick = document.getElementById("nt-country-pick");
    if (pick) pick.value = current;
    listeners.forEach(function (f) { try { f(current); } catch (e) { /* ignore */ } });
  }

  function set(code, remember) {
    if (!COUNTRIES[code]) code = "GH";
    current = code;
    if (remember) store.set(localStorage, KEY, code);
    apply();
  }

  function addPicker() {
    var foot = document.querySelector("footer");
    if (!foot || document.getElementById("nt-country-pick")) return;
    var wrap = document.createElement("div");
    wrap.style.cssText = "font-size:13px;display:flex;gap:8px;align-items:center;color:inherit";
    wrap.innerHTML = '<label for="nt-country-pick">Prices for</label>' +
      '<select id="nt-country-pick" style="background:transparent;color:inherit;border:1px solid currentColor;border-radius:6px;padding:4px 8px;font:inherit">' +
      Object.keys(COUNTRIES).map(function (c) { return '<option value="' + c + '" style="color:#111">' + COUNTRIES[c] + "</option>"; }).join("") + "</select>";
    // into the footer's bottom bar (the line with the copyright), so it sits inside the page's layout
    var copy = Array.prototype.find.call(foot.querySelectorAll("*"), function (el) { return el.children.length === 0 && /^\s*©/.test(el.textContent); });
    var bar = copy && copy.parentElement !== foot ? copy.parentElement : (foot.firstElementChild || foot);
    if (copy && copy.parentElement === foot) bar = foot;
    // in the middle of the bar, clear of the WhatsApp button that floats over the bottom-right corner
    if (bar !== foot && bar.children.length >= 2) bar.insertBefore(wrap, bar.lastElementChild); else bar.appendChild(wrap);
    wrap.querySelector("select").addEventListener("change", function () { set(this.value, true); });
  }

  window.NTCountry = {
    get: function () { return current; },
    set: set,
    name: function (c) { return COUNTRIES[c || current]; },
    onChange: function (f) { listeners.push(f); },
    supported: COUNTRIES,
  };

  function start() {
    addPicker();
    apply();
    // first visit this session and no choice made: ask the server where the visitor is
    if (!chosen && !store.get(sessionStorage, GEO_KEY)) {
      fetch("/.netlify/functions/geo", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
        var c = j && COUNTRIES[j.country] ? j.country : "GH";
        store.set(sessionStorage, GEO_KEY, c);
        if (c !== current) set(c, false);
      }).catch(function () { /* offline or not deployed: stay on Ghana */ });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
