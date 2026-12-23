// i18n tooling for the B58 Log Analyzer.
//   node tools/i18n.js extract            → writes tools/i18n_runs.json (all text runs found in string/template literals)
//   node tools/i18n.js transform <file>   → prints the source with every string/template literal wrapped in __t()/__tt``
// The runtime (src/i18n.js) splits each literal into text runs between HTML tags and translates each run
// with an exact-match dictionary (src/lang/en.json). Literals that are not display text simply have no entry.
const fs = require('fs'), path = require('path');
const acorn = require('acorn'), walk = require('acorn-walk');
const SRC = path.join(__dirname, '..', 'src');
const FILES = ['core.js', 'parse.js', 'analysis.js', 'diagnose.js', 'ui1.js', 'ui2.js', 'features.js', 'features2.js'];

// must stay identical to splitRuns() in src/i18n.js
function splitRuns(s, startsInTag) {
  const out = []; let i = 0, inTag = !!startsInTag, buf = '';
  const flush = () => { if (buf) out.push({ text: !inTag, s: buf }); buf = ''; };
  while (i < s.length) {
    const c = s[i];
    if (!inTag && c === '<' && /[a-zA-Z\/!]/.test(s[i + 1] || '')) { flush(); inTag = true; buf = c; i++; continue; }
    if (inTag && c === '>') { buf += c; flush(); inTag = false; i++; continue; }
    buf += c; i++;
  }
  flush(); return out;
}
const ATTR = /\b(title|placeholder|aria-label|alt)="([^"$]*)"/g;
function runsOf(s, startsInTag) {
  const r = [];
  for (const p of splitRuns(s, startsInTag)) {
    if (p.text) { const t = p.s.trim(); if (t) r.push(t); }
    else { let m; ATTR.lastIndex = 0; while ((m = ATTR.exec(p.s))) if (m[2].trim()) r.push(m[2].trim()); }
  }
  return r;
}
function literals(code) {
  const ast = acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', allowAwaitOutsideFunction: true });
  const keyNodes = new Set(), tagged = new Set(), skip = new Set();
  walk.full(ast, n => {
    if ((n.type === 'Property' || n.type === 'MethodDefinition' || n.type === 'PropertyDefinition') && !n.computed && n.key) keyNodes.add(n.key);
    if (n.type === 'TaggedTemplateExpression') tagged.add(n.quasi);
    if (n.type === 'ExpressionStatement' && n.directive) skip.add(n.expression);
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') skip.add(n.source);
  });
  const lits = [];
  walk.full(ast, n => {
    if (n.type === 'Literal' && typeof n.value === 'string' && !n.regex && !keyNodes.has(n) && !skip.has(n)) lits.push(n);
    if (n.type === 'TemplateLiteral' && !tagged.has(n)) lits.push(n);
  });
  return lits;
}
// Track whether a template quasi starts inside an HTML tag (e.g. `<b class="${x}">text`)
function quasiStates(n) {
  const st = []; let inTag = false;
  for (const q of n.quasis) { st.push(inTag); for (const p of splitRuns(q.value.cooked || '', inTag)) { } inTag = endsInTag(q.value.cooked || '', inTag); }
  return st;
}
function endsInTag(s, start) { const parts = splitRuns(s, start); if (!parts.length) return start; const last = parts[parts.length - 1]; return !last.text && !last.s.endsWith('>'); }

const cmd = process.argv[2];
if (cmd === 'extract') {
  const runs = new Map();
  for (const f of FILES) {
    const code = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const n of literals(code)) {
      if (n.type === 'Literal') runsOf(n.value, false).forEach(r => runs.set(r, (runs.get(r) || 0) + 1));
      else { const st = quasiStates(n); n.quasis.forEach((q, i) => runsOf(q.value.cooked || '', st[i]).forEach(r => runs.set(r, (runs.get(r) || 0) + 1))); }
    }
  }
  // static HTML text
  const idx = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  const keep = [...runs.keys()].filter(r => /[A-Za-zÀ-ÿ]{2,}/.test(r));
  fs.writeFileSync(path.join(__dirname, 'i18n_runs.json'), JSON.stringify(keep, null, 0));
  console.log('runs', keep.length, 'chars', keep.join('').length);
} else if (cmd === 'transform') {
  const code = fs.readFileSync(process.argv[3], 'utf8');
  const lits = literals(code).sort((a, b) => b.start - a.start);
  let out = code;
  for (const n of lits) {
    if (n.type === 'Literal') out = out.slice(0, n.start) + '__t(' + out.slice(n.start, n.end) + ')' + out.slice(n.end);
    else { const st = quasiStates(n); out = out.slice(0, n.start) + '__tt([' + st.map(Number).join(',') + '])' + out.slice(n.start, n.end) + out.slice(n.end); }
  }
  process.stdout.write(out);
}
