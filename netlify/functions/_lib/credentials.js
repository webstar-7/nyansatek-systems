/* ============================================================
   Credential generation — first-login username & temp password.
   ============================================================ */

function slugify(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Adds a short random suffix so two businesses with the same
// name don't collide (e.g. "mensah-stores-4f2a").
function generateBusinessSlug(businessName) {
  const base = slugify(businessName) || "business";
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}

// Human-typeable temp password: word-word-number, easy to read over SMS.
// 30 Dec 2026: was 10 words and a 4-digit number from Math.random (900,000
// possibilities). Now 24 words and a 6-digit number from crypto.randomInt
// (over 500 million), and every user must change it at first login anyway.
const crypto = require("crypto");
const WORDS = ["kente", "asante", "adom", "nkosuo", "sanko", "nyame", "obaa", "kwame", "amma", "yaa",
  "akwaaba", "sika", "nsuo", "dwom", "abusua", "nhyira", "kokoo", "aburo", "bayere", "ntoma",
  "afua", "kofi", "esi", "kojo"];

function generateTempPassword() {
  const w1 = WORDS[crypto.randomInt(WORDS.length)];
  const w2 = WORDS[crypto.randomInt(WORDS.length)];
  const num = crypto.randomInt(100000, 1000000);
  return `${w1}-${w2}-${num}`;
}

module.exports = { slugify, generateBusinessSlug, generateTempPassword };
