/* ---------- Language: Dutch (source) / English ----------
   Every string and template literal in the app is wrapped at build time in __t()/__tt``.
   In Dutch mode they return the text unchanged. In English mode each text run between HTML tags
   (and title/placeholder/aria-label/alt attributes) is looked up in the dictionary; unknown runs stay as they are.
   Choice: localStorage 'b58_lang' = auto | nl | en; auto follows the phone language. Changing it reloads the app. */
const __DICT = /*__LANG_EN__*/{};
const __LANGPREF = (() => { try { return localStorage.getItem('b58_lang') || 'auto'; } catch (e) { return 'auto'; } })();
const __LANG = __LANGPREF === 'nl' || __LANGPREF === 'en' ? __LANGPREF : (/^nl\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || 'nl') ? 'nl' : 'en');
const __EN = __LANG === 'en';
const __CACHE = new Map();
function __splitRuns(s, startsInTag) {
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
function __trRun(s) { const t = s.trim(); if (!t) return s; const e = __DICT[t]; if (e === undefined) return s; const a = s.indexOf(t); return s.slice(0, a) + e + s.slice(a + t.length); }
function __trText(s, startsInTag) {
  const key = (startsInTag ? '1' : '0') + s; const c = __CACHE.get(key); if (c !== undefined) return c;
  let r = '';
  for (const p of __splitRuns(s, startsInTag)) r += p.text ? __trRun(p.s) : p.s.replace(/\b(title|placeholder|aria-label|alt)="([^"$]*)"/g, (m, a, v) => `${a}="${__trRun(v)}"`);
  if (__CACHE.size < 20000) __CACHE.set(key, r); return r;
}
function __t(s) { return __EN && typeof s === 'string' && s.length > 1 ? __trText(s, false) : s; }
function __tt(states) {
  return (strs, ...vals) => { let r = ''; for (let i = 0; i < strs.length; i++) { r += __EN ? __trText(strs[i], states[i]) : strs[i]; if (i < vals.length) r += vals[i]; } return r; };
}
function ord(n) { n = +n; if (!__EN) return n + 'e'; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function setLanguage(v) { try { localStorage.setItem('b58_lang', v); } catch (e) { } location.reload(); }
document.addEventListener('DOMContentLoaded', () => {
  document.documentElement.lang = __LANG;
  if (__EN) document.querySelectorAll('[data-i18n]').forEach(el => { el.innerHTML = __trText(el.innerHTML, false); if (el.getAttribute('aria-label')) el.setAttribute('aria-label', __trRun(el.getAttribute('aria-label'))); });
});
