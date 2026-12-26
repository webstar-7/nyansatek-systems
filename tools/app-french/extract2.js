// node extract2.js out.json files... : English UI strings from HTML + JS, with {n} where values go.
const fs = require("fs"), acorn = require("acorn"), walk = require("acorn-walk");
const out = new Map();
const LEAD = /^[^A-Za-z0-9{'"(¿]+/, TRAIL = /[\s:*…]+$/;
function clean(s) {
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "’").replace(/&mdash;/g, "—").replace(/&middot;/g, "·").replace(/&hellip;/g, "…").replace(/&[a-z]+;/g, " ");
  s = s.replace(/\s+/g, " ").trim().replace(LEAD, "").replace(TRAIL, "").trim();
  if (s.endsWith("...")) s = s.slice(0, -3).trim();
  // placeholders at the very start/end go (they are separate values) unless joined to a word
  let n = 0; s = s.replace(/\{\d+\}/g, () => "{" + n++ + "}");
  return s;
}
function good(s) {
  if (!s || s.length > 700 || !/[A-Za-z]{2,}/.test(s.replace(/\{\d+\}/g, ""))) return false;
  if (/^[a-z0-9_\-]+$/.test(s)) return false;                         // keys, ids, classes
  if (/^[\w$.]+$/.test(s) && /[a-z][A-Z]|\./.test(s)) return false;   // identifiers
  if (/=>|===|!==|\(\)|function\b|document\.|window\.|https?:\/\/|^#[0-9a-f]{3,8}$|^rgba?\(|var\(--|[{};]\s*$/.test(s.replace(/\{\d+\}/g, ""))) return false;
  if (/^[\w-]+(\s+[\w-]+)+$/.test(s) && !/[A-Z]/.test(s) && /-/.test(s)) return false; // class lists
  if (/^(\{\d+\}[\s/·,.:-]*)+$/.test(s)) return false;
  if (/^[A-Z_]{3,}$/.test(s) && /_/.test(s)) return false;
  if (/\.(js|css|png|jpg|svg|json|mp4|html)$/.test(s)) return false;
  if (/="|=\{|\[[\w-]+|\]$|:not\(|^[MmLl][\d.\s-]+/.test(s)) return false;           // html attributes, selectors, svg paths
  if (/^[\w-]+(\s+[\w-]+)*\s*>?$/.test(s) && /^(div|span|button|input|td|th|tr|table|select|option|textarea|label|svg|rect|text|path|details|video|source|a|p|i|b|li|ul|ol|img|h\d)\b/.test(s)) return false;
  if (/^(application|text|image)\//.test(s) || /^[a-z]+:[a-z]/.test(s)) return false;
  return true;
}
function add(s, kind) { s = clean(s); if (good(s) && !out.has(s)) out.set(s, kind); }
const TEXTY = /^(esc|String|fmt|money|fmtDate|fmtLb|fmtMoney|M|GH|n|num|cur|x\.|[a-z]\w*$)/;
// split a joined template (with \u0000n\u0000 markers for values) into the text pieces the screen shows
function fromTemplate(parts) {
  // parts: [{lit}] | [{expr, src}]
  let s = "", k = 0;
  for (const p of parts) {
    if (p.lit != null) s += p.lit;
    else {
      const html = /Html|btn\(|sec\(|ol\(|\.map\(|\.join\(|row2?\(|K\.list|LOGO|SVG|icon|svg|tag\(|pill\(|badge|opts?\(|options|chip|card\(|table|rows|inp\b|field\(/.test(p.src);
      s += html ? "<x>" : "{" + k++ + "}";
    }
  }
  // a piece of a tag at either end of a literal (the rest of the tag is in another literal)
  if (/^[^<]*>/.test(s) && /="|^\s*"?\s*[\w-]*\s*>/.test(s.slice(0, s.indexOf(">") + 1))) s = s.slice(s.indexOf(">") + 1);
  s = s.replace(/<[^>]*$/, "");
  s = s.replace(/<style[\s\S]*?<\/style>/g, "<x>").replace(/<script[\s\S]*?<\/script>/g, "<x>");
  // attribute texts
  for (const m of s.matchAll(/(?:placeholder|title|aria-label|data-tip)\s*=\s*["']([^"']+)["']/g)) add(m[1], "attr");
  s = s.replace(/<[^>]*>/g, "<x>");
  for (const seg of s.split("<x>")) add(seg, "text");
}
function flatten(node, src) {
  // a + b + c chain or template literal -> parts
  if (node.type === "Literal" && typeof node.value === "string") return [{ lit: node.value }];
  if (node.type === "TemplateLiteral") {
    const parts = [];
    node.quasis.forEach((q, i) => { parts.push({ lit: q.value.cooked || "" }); if (node.expressions[i]) parts.push(...flatExpr(node.expressions[i], src)); });
    return parts;
  }
  if (node.type === "BinaryExpression" && node.operator === "+") return [...flatten(node.left, src), ...flatten(node.right, src)];
  return [{ expr: true, src: src.slice(node.start, node.end) }];
}
function flatExpr(n, src) {
  return n.type === "TemplateLiteral" || (n.type === "BinaryExpression" && n.operator === "+") ? flatten(n, src) : [{ expr: true, src: src.slice(n.start, n.end) }];
}
function doJS(src) {
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script", allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }); }
  catch (e) { try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" }); } catch (e2) { console.error("parse failed:", e2.message); return; } }
  const isChain = (n) => (n.type === "BinaryExpression" && n.operator === "+") || n.type === "TemplateLiteral";
  walk.ancestor(ast, {
    Literal(node, anc) { visit(node, anc); },
    BinaryExpression(node, anc) { visit(node, anc); },
    TemplateLiteral(node, anc) { visit(node, anc); },
  });
  function visit(node, anc) {
    if (node.type === "Literal" && typeof node.value !== "string") return;
    if (node.type === "BinaryExpression" && node.operator !== "+") return;
    const parent = anc[anc.length - 2];
    if (parent && isChain(parent)) return;              // part of a bigger joined string: read with it
    // developer messages
    // the call this string is handed to directly (an argument), if any
    const call = parent && (parent.type === "CallExpression" || parent.type === "NewExpression") && parent.arguments.includes(node) ? parent : null;
    if (call && call.callee && /^console\.|^(Error|TypeError)$/.test(src.slice(call.callee.start, call.callee.end))) return;
    if (call && call.callee && /querySelector|getElementById|addEventListener|matchMedia|setAttribute|getAttribute|closest|getItem|setItem|removeItem|createElement|classList|toggle|\.from$|\.rpc$|\.eq$|\.select$|\.order$|toLocale|Intl\./.test(src.slice(call.callee.start, call.callee.end))) return;
    const parts = node.type === "Literal" ? [{ lit: node.value }] : flatten(node, src);
    if (parts.some((p) => p.lit && /[A-Za-z]/.test(p.lit))) fromTemplate(parts);
  }
}
// skip developer console messages and thrown errors
function stripConsole(src) { return src; }
for (const f of process.argv.slice(3)) {
  const text = fs.readFileSync(f, "utf8");
  if (f.endsWith(".js")) doJS(text);
  else {
    const scripts = [...text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    scripts.forEach(doJS);
    const markup = text.replace(/<script[\s\S]*?<\/script>/g, "<x>");
    fromTemplate([{ lit: markup }]);
  }
}
// drop strings that only appear in console.* calls
fs.writeFileSync(process.argv[2], JSON.stringify(Object.fromEntries(out), null, 0));
console.log(process.argv[2], out.size, [...out.keys()].reduce((a, k) => a + k.length, 0));
