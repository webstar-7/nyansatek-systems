/* ============================================================
   Website language (Phase 5): English or French.

   French is used for visitors from Togo, Côte d'Ivoire and Cameroon
   (the country js/country.js works out), unless the visitor picks a
   language themselves in the footer; that choice is remembered.

   How it works: the page is written in English. In French, every piece
   of text whose English wording is in js/i18n-fr.js is swapped for its
   French, including text added later by scripts (prices, checkout
   messages). Anything not in the list simply stays in English. To
   translate a new sentence, add it to js/i18n-fr.js.
   ============================================================ */
(function () {

  // The page is already in French: stop the browser's own translator (Chrome's "always translate French")
  // from turning it back into rough English on top of ours.
  function noBrowserTranslate() {
    document.documentElement.setAttribute("translate", "no");
    if (!document.querySelector('meta[name="google"][content="notranslate"]')) {
      var m = document.createElement("meta"); m.name = "google"; m.content = "notranslate"; document.head.appendChild(m);
    }
  }
  var KEY = "nt_lang", FR_COUNTRIES = { TG: 1, CI: 1, CM: 1 };
  var chosen = null; try { chosen = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  var lang = "en", dict = null, observer = null;
  var ATTRS = ["placeholder", "title", "aria-label"];
  var PATTERNS = [
    [/^Up to ([\d,]+) — (.*)$/, function (m) { return "Jusqu\u2019\u00e0 " + m[1].replace(/,/g, "\u202f") + " \u00e9l\u00e8ves \u2014 " + m[2]; }],
    [/^Up to ([\d,]+) students$/, function (m) { return "Jusqu\u2019\u00e0 " + m[1].replace(/,/g, "\u202f") + " \u00e9l\u00e8ves"; }],
    [/^Yearly — up to ([\d,]+) students$/, function (m) { return "Annuel, jusqu\u2019\u00e0 " + m[1].replace(/,/g, "\u202f") + " \u00e9l\u00e8ves"; }],
    [/^(.+)\/mo$/, function (m) { return m[1] + "/mois"; }],
    [/^(.+)\/yr$/, function (m) { return m[1] + "/an"; }],
    [/^Charged in GH₵ at today's rate \(about (.+)\)\.$/, function (m) { return "D\u00e9bit\u00e9 en cedis ghan\u00e9ens au taux du jour (environ " + m[1] + ")."; }],
    [/^We can't take online orders for (.+) right now, so nothing has been charged\. Please call or WhatsApp 0536 340 578 and we will set you up\.$/, function (m) { return "Nous ne pouvons pas prendre de commande en ligne pour " + m[1] + " pour le moment ; rien n\u2019a \u00e9t\u00e9 d\u00e9bit\u00e9. Appelez-nous ou \u00e9crivez-nous sur WhatsApp au +233 536 340 578 et nous vous installerons."; }],
    [/^Checkout — (.+) — NYANSATEK Systems$/, function (m) { return "Paiement \u2014 " + m[1] + " \u2014 NYANSATEK Systems"; }],
  ];
  var norm = function (s) { return s.replace(/\s+/g, " ").trim(); };

  function fr(text) {
    var k = norm(text);
    if (!k) return null;
    if (dict[k]) return dict[k];
    for (var i = 0; i < PATTERNS.length; i++) { var m = k.match(PATTERNS[i][0]); if (m) return PATTERNS[i][1](m); }
    return null;
  }
  function textNode(n) {
    var p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(p.tagName) || p.closest("[data-no-translate], .brand, .logo, .nav-logo, .brand-name")) return;
    var t = fr(n.nodeValue);
    if (t) { var lead = n.nodeValue.match(/^\s*/)[0], trail = n.nodeValue.match(/\s*$/)[0]; n.nodeValue = lead + t + trail; }
  }
  function element(el) {
    ATTRS.forEach(function (a) { var v = el.getAttribute && el.getAttribute(a); var t = v && fr(v); if (t) el.setAttribute(a, t); });
    if (el.tagName === "INPUT" && /^(submit|button)$/.test(el.type)) { var t = fr(el.value); if (t) el.value = t; }
  }
  function walk(root) {
    if (root.nodeType === 3) return textNode(root);
    if (root.nodeType !== 1) return;
    element(root);
    root.querySelectorAll("*").forEach(element);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) textNode(n);
  }
  function translateAll() {
    document.documentElement.lang = "fr"; noBrowserTranslate();
    var t = fr(document.title); if (t) document.title = t;
    var md = document.querySelector('meta[name="description"]'); if (md) { var d = fr(md.content); if (d) md.content = d; }
    // headlines split over several elements carry their French as a whole in data-fr (word order differs)
    document.querySelectorAll("[data-fr]").forEach(function (el) { el.innerHTML = el.getAttribute("data-fr"); var l = el.getAttribute("aria-label"); if (l) el.setAttribute("aria-label", el.textContent.replace(/\s+/g, " ").trim()); });
    walk(document.body);
    if (!observer) {
      observer = new MutationObserver(function (list) {
        observer.disconnect();
        list.forEach(function (m) {
          if (m.type === "characterData") textNode(m.target);
          else m.addedNodes.forEach(walk);
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }
  function useFrench() {
    if (lang === "fr") return;
    lang = "fr";
    if (window.NT_FR) { dict = window.NT_FR; return translateAll(); }
    var s = document.createElement("script"); s.src = "js/i18n-fr.js";
    s.onload = function () { dict = window.NT_FR || {}; translateAll(); };
    document.head.appendChild(s);
  }
  function setLang(l, remember) {
    if (remember) { try { localStorage.setItem(KEY, l); } catch (e) { /* ignore */ } }
    if (l === lang) return;
    if (l === "fr") useFrench(); else location.reload();   // back to English: simplest is a fresh page
  }
  function fromCountry(c) { if (!chosen) setLang(FR_COUNTRIES[c] ? "fr" : "en", false); }

  function addSwitch() {
    var pick = document.getElementById("nt-country-pick");
    var host = pick ? pick.parentElement : document.querySelector("footer");
    if (!host || document.getElementById("nt-lang")) return;
    var b = document.createElement("span");
    b.id = "nt-lang"; b.setAttribute("data-no-translate", "");
    b.style.cssText = "font-size:13px;display:inline-flex;gap:6px;align-items:center;margin-left:10px";
    b.innerHTML = '<a href="#" data-l="en" style="color:inherit">English</a><span>\u00b7</span><a href="#" data-l="fr" style="color:inherit">Fran\u00e7ais</a>';
    b.addEventListener("click", function (e) { var l = e.target.getAttribute("data-l"); if (!l) return; e.preventDefault(); chosen = l; setLang(l, true); });
    host.appendChild(b);
  }

  function start() {
    addSwitch();
    if (chosen === "fr") useFrench();
    else if (!chosen && window.NTCountry) { fromCountry(window.NTCountry.get()); window.NTCountry.onChange(fromCountry); }
  }
  window.NTLang = { get: function () { return lang; }, set: setLang };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(start, 0); });
  else setTimeout(start, 0);
})();
