/* ============================================================
   Marketer referral codes from links.
   A marketer shares nyansatek.systems/links.html?ref=THEIRCODE (e.g. in their social
   media bio). The code is remembered on this device for 30 days, so when the customer
   browses product pages and reaches checkout, the "Sales agent code" box is already
   filled and the sale is credited to that marketer. A code the customer types themselves
   always wins.
   ============================================================ */
(function () {
  var KEY = 'nt_ref', DAYS = 30, RE = /^[A-Za-z0-9_-]{3,24}$/;
  function read() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && RE.test(o.code) && Date.now() - o.at < DAYS * 864e5) return o.code;
    } catch (e) {}
    return '';
  }
  var fromUrl = '';
  try { fromUrl = (new URLSearchParams(location.search).get('ref') || '').trim(); } catch (e) {}
  if (RE.test(fromUrl)) {
    try { localStorage.setItem(KEY, JSON.stringify({ code: fromUrl.toUpperCase(), at: Date.now() })); } catch (e) {}
  }
  window.NT_REF = function () { return RE.test(fromUrl) ? fromUrl.toUpperCase() : read(); };
  function fill() {
    var box = document.getElementById('salesCode'), code = window.NT_REF();
    if (box && code && !box.value) box.value = code;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
