/* =========================================================
   CSV parsing, column recognition, unit conversion, pulls
   ========================================================= */
function splitLine(line, delim) {
  if (line.indexOf('"') < 0) return line.split(delim);
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur); return out;
}
function looksNumeric(s, dec) {
  s = s.trim(); if (!s) return false;
  if (dec === ',') s = s.replace(',', '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s);
}
function normName(name) {
  return String(name).replace(/\[[^\]]*\]/g, ' ').replace(/\((psi[ag]?|bar|kpa|hpa|mbar|mpa|[°*]?[cfk]|%|rpm|nm|kg\/h|g\/s|km\/h|mph|afr|ms|s|°|\*|kw|mm|-)\)\s*$/i, ' ').replace(/[_\s]+/g, ' ').trim().toLowerCase();
}
function unitOf(name) {
  const m = String(name).match(/\[([^\]]*)\]\s*$/) || String(name).match(/\[([^\]]*)\]/);
  if (m) return m[1].trim();
  const p = String(name).match(/\(([^)]*)\)\s*$/);
  if (p && /^(psi[ag]?|bar|kpa|hpa|mbar|mpa|[°*]?[cfk]|deg ?[cf]?|%|rpm|1\/min|nm|lb.?ft|kg\/h|g\/s|lb\/min|mg\/stk|mg\/str|km\/h|mph|afr|lambda|λ|ms|s|°|\*|kw|mm|-)$/i.test(p[1].trim())) return p[1].trim();
  return '';
}

/** Parse CSV text into structured log. Throws Error with Dutch message on failure. */
function parseCSV(text, opts = {}) {
  if (!text || !text.trim()) throw new Error('Het bestand is leeg.');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  if (/\u0000/.test(text.slice(0, 2000))) throw new Error('Dit lijkt geen tekst-CSV te zijn (binair bestand). Exporteer de log in MHD als CSV.');
  const lines = text.split(/\r\n|\n|\r/);
  // --- delimiter detection on candidate header lines ---
  const cands = [',', ';', '\t', '|'];
  let best = null;
  for (let h = 0; h < Math.min(lines.length - 2, 60); h++) {
    const L = lines[h]; if (!L || L.trim().length < 3) continue;
    for (const d of cands) {
      const hf = splitLine(L, d); if (hf.length < 3) continue;
      // check next non-empty lines have same count and are mostly numeric
      let ok = 0, tested = 0, numFrac = 0;
      for (let k = h + 1; k < Math.min(lines.length, h + 8); k++) {
        if (!lines[k] || !lines[k].trim()) continue;
        const f = splitLine(lines[k], d); tested++;
        if (Math.abs(f.length - hf.length) <= 1) {
          ok++;
          const dec = d === ',' ? '.' : (/\d,\d/.test(lines[k]) ? ',' : '.');
          numFrac += f.filter(x => looksNumeric(x, dec)).length / f.length;
        }
      }
      if (!tested || ok / tested < .8) continue;
      numFrac /= ok;
      const headerNum = hf.filter(x => looksNumeric(x, '.')).length / hf.length;
      if (numFrac < .5 || headerNum > .5) continue;
      const score = hf.length * numFrac;
      if (!best || score > best.score + 0.5) best = { h, d, score, n: hf.length };
    }
    if (best && best.h === h) break;
  }
  if (!best) throw new Error('Geen geldige CSV-kop gevonden. Controleer of dit een MHD-datalog (CSV) is met kolomnamen en meetwaarden.');
  const delim = best.d, hIdx = best.h;
  const header = splitLine(lines[hIdx], delim).map(s => s.trim().replace(/^"|"$/g, ''));
  // --- decimal detection ---
  let dec = '.';
  if (delim !== ',') {
    let c = 0, p = 0;
    for (let k = hIdx + 1; k < Math.min(lines.length, hIdx + 60); k++) {
      const L = lines[k]; if (!L) continue;
      c += (L.match(/\d,\d/g) || []).length; p += (L.match(/\d\.\d/g) || []).length;
    }
    if (c > p) dec = ',';
  }
  // --- rows ---
  const nCol = header.length;
  const colsRaw = Array.from({ length: nCol }, () => []);
  let rows = 0, badRows = 0;
  const pre = lines.slice(0, hIdx).filter(l => l.trim());
  for (let k = hIdx + 1; k < lines.length; k++) {
    const L = lines[k]; if (!L || !L.trim()) continue;
    const f = splitLine(L, delim);
    if (f.length < nCol * 0.6) { badRows++; continue; }
    // skip repeated header rows / unit rows
    if (!looksNumeric(f[0], dec) && !looksNumeric(f[1] || '', dec) && rows === 0) { badRows++; continue; }
    for (let c = 0; c < nCol; c++) {
      let s = f[c]; if (s === undefined) { colsRaw[c].push(NaN); continue; }
      s = s.trim(); if (s[0] === '"') s = s.replace(/^"|"$/g, '');
      if (dec === ',') s = s.replace(',', '.');
      const v = s === '' ? NaN : Number(s);
      colsRaw[c].push(v);
    }
    rows++;
  }
  if (rows < 5) throw new Error(`Te weinig datarijen gevonden (${rows}). De log is mogelijk leeg of afgebroken.`);
  // --- column recognition ---
  const norm = header.map(normName);
  const units = header.map(unitOf);
  const assigned = {}; const used = new Set();
  const overrides = opts.overrides || {};
  // overrides: key -> column index (or -1 for none)
  Object.entries(overrides).forEach(([k, ci]) => { if (ci >= 0 && ci < nCol) { assigned[k] = ci; used.add(ci); } else assigned[k] = -1; });
  for (const key of ASSIGN_ORDER) {
    if (key in assigned) continue;
    const def = P[key];
    outer: for (const re of def.re) {
      for (let c = 0; c < nCol; c++) {
        if (used.has(c)) continue;
        const nm = norm[c];
        if (!re.test(nm)) continue;
        if (def.ex && def.ex.some(x => x.test(nm))) continue;
        // must contain at least some numeric data
        if (!colsRaw[c].some(isNum)) continue;
        assigned[key] = c; used.add(c); break outer;
      }
    }
  }
  Object.keys(assigned).forEach(k => { if (assigned[k] === -1) delete assigned[k]; });
  // --- conversion ---
  const S = opts.settings || DEFAULT_SETTINGS;
  const data = {}; const conv = {};
  const arr = c => Float64Array.from(colsRaw[c]);
  const getUnit = c => (units[c] || '').toLowerCase().replace(/\s/g, '');
  const pressToBar = (a, u, key) => {
    let f = 1, note = 'bar';
    if (/psi/.test(u)) { f = 1 / PSI_PER_BAR; note = 'psi → bar'; }
    else if (/^kpa/.test(u)) { f = 0.01; note = 'kPa → bar'; }
    else if (/^(hpa|mbar)/.test(u)) { f = 0.001; note = u + ' → bar'; }
    else if (/^mpa/.test(u)) { f = 10; note = 'MPa → bar'; }
    else if (/^bar/.test(u)) { f = 1; }
    else if (!u) {
      // unit unknown: infer from magnitude for fuel pressure / boost (documented in conv note)
      const mx = maxOf(a);
      if (key.startsWith('hpfp')) { if (mx > 1000) { f = 1 / PSI_PER_BAR; note = 'eenheid onbekend, psi aangenomen (waarde > 1000)'; } else if (mx < 40) { f = 10; note = 'eenheid onbekend, MPa aangenomen'; } else note = 'eenheid onbekend, bar aangenomen'; }
      else if (key.startsWith('lpfp')) { if (mx > 30) { f = 1 / PSI_PER_BAR; note = 'eenheid onbekend, psi aangenomen'; } else note = 'eenheid onbekend, bar aangenomen'; }
      else if (key === 'amb_press') { if (mx > 500) { f = 0.001; note = 'eenheid onbekend, hPa aangenomen'; } else if (mx > 50) { f = 0.01; note = 'eenheid onbekend, kPa aangenomen'; } else if (mx > 5) { f = 1 / PSI_PER_BAR; note = 'eenheid onbekend, psi aangenomen'; } else note = 'eenheid onbekend, bar aangenomen'; }
      else { if (mx > 500) { f = 0.001; note = 'eenheid onbekend, hPa aangenomen'; } else if (mx > 60) { f = 0.01; note = 'eenheid onbekend, kPa aangenomen'; } else if (mx > 3.5) { f = 1 / PSI_PER_BAR; note = 'eenheid onbekend, psi aangenomen'; } else note = 'eenheid onbekend, bar aangenomen'; }
    }
    for (let i = 0; i < a.length; i++) a[i] *= f;
    return note;
  };
  for (const [key, c] of Object.entries(assigned)) {
    const a = arr(c); const u = getUnit(c); let note = units[c] || '—';
    if (key === 'time') { if (/^ms/.test(u)) { for (let i = 0; i < a.length; i++) a[i] /= 1000; note = 'ms → s'; } }
    else if (['boost_act', 'boost_tgt', 'boost_mani', 'boost_dev_log', 'hpfp_act', 'hpfp_tgt', 'lpfp_act', 'lpfp_tgt', 'amb_press'].includes(key)) note = pressToBar(a, u, key) + (u ? ` (${units[c]})` : '');
    else if (['iat', 'cat', 'coolant', 'oil', 'amb_temp', 'egt'].includes(key)) {
      if (/f$/.test(u) || u === '°f' || u === 'degf') { for (let i = 0; i < a.length; i++) a[i] = (a[i] - 32) * 5 / 9; note = '°F → °C'; }
      else if (u === 'k') { for (let i = 0; i < a.length; i++) a[i] -= 273.15; note = 'K → °C'; }
      else note = units[c] ? units[c] + ' (°C)' : 'eenheid onbekend, °C aangenomen';
    }
    else if (['lambda_act', 'lambda_act2', 'lambda_tgt'].includes(key)) {
      const med = median(a);
      if (/afr/.test(u) || med > 4) { const st = S.stoichAFR || 14.7; for (let i = 0; i < a.length; i++) a[i] /= st; note = `AFR → λ (÷ ${st})`; }
      else note = 'λ';
    }
    else if (key === 'airmass') {
      if (/g\/s/.test(u)) { for (let i = 0; i < a.length; i++) a[i] *= 3.6; note = 'g/s → kg/h'; }
      else if (/lb\/min/.test(u)) { for (let i = 0; i < a.length; i++) a[i] *= 27.2155; note = 'lb/min → kg/h'; }
      else if (/mg\/(stk|str|stroke|cyl|hub)/.test(u)) { note = 'mg/slag → kg/h (via RPM, 6 cil.)'; conv._airmassPerStroke = true; }
      else note = units[c] || 'kg/h aangenomen';
    }
    else if (key === 'speed') { if (/mph/.test(u)) { for (let i = 0; i < a.length; i++) a[i] *= 1.609344; note = 'mph → km/h'; } }
    else if (key === 'torque') { if (/lb/.test(u)) { for (let i = 0; i < a.length; i++) a[i] *= 1.35582; note = 'lb-ft → Nm'; } }
    data[key] = a; conv[key] = { col: c, name: header[c], unit: units[c], note };
  }
  if (conv._airmassPerStroke && data.rpm) { const a = data.airmass; for (let i = 0; i < a.length; i++) a[i] = a[i] * data.rpm[i] * 3 * 60 / 1e6; }
  delete conv._airmassPerStroke;
  // --- boost gauge/absolute handling ---
  const meta = { delimiter: delim, decimal: dec, headerRow: hIdx, preLines: pre.slice(0, 6), rows, badRows, header, units, nCol, info: {} };
  pre.forEach(l => { const m = l.match(/^#\s*([^:]+):\s*(.*)$/); if (m) meta.info[m[1].trim()] = m[2].trim(); });
  header.forEach(hn => { const m = String(hn).match(/^MHD\s+([\d.]+)\s+(\S+)\s+(.+\.mhd)$/i); if (m) { meta.info['MHD versie'] = m[1]; meta.info['Map-bestand'] = m[3]; } });
  if (data.boost_act) {
    let mode = S.boostMode || 'auto', reason = '';
    if (mode === 'auto') {
      const u = conv.boost_act.unit.toLowerCase();
      if (/psia|abs|kpaa/.test(u)) { mode = 'absolute'; reason = 'eenheid geeft absolute druk aan'; }
      else if (/psig|rel|gauge/.test(u)) { mode = 'gauge'; reason = 'eenheid geeft relatieve druk aan'; }
      else {
        // idle/low-load samples: absolute ≈ 0.6..1.1 bar, gauge ≈ -0.8..0.3
        const idx = []; const ld = data.pedal || data.throttle;
        for (let i = 0; i < rows; i++) if ((!ld || ld[i] < 8) && (!data.rpm || data.rpm[i] < 2500)) idx.push(i);
        const sample = (idx.length > 5 ? idx : [...Array(rows).keys()]).map(i => data.boost_act[i]).filter(isNum);
        const lo = percentile(sample, 0.2);
        mode = idx.length > 5 && lo > 0.55 ? 'absolute' : 'gauge';
        meta.boostUncertain = idx.length <= 5;
        reason = meta.boostUncertain ? 'Overdruk aangenomen. Controleer het druktype in Settings.' : `automatisch: lage-belastingswaarde ${lo.toFixed(2)} bar`;
      }
    } else reason = 'handmatig ingesteld';
    meta.boostMode = mode; meta.boostReason = reason;
    if (mode === 'absolute') {
      for (const k of ['boost_act', 'boost_tgt', 'boost_mani']) {
        const a = data[k]; if (!a) continue;
        for (let i = 0; i < a.length; i++) a[i] -= (data.amb_press && isNum(data.amb_press[i]) && data.amb_press[i] > 0.5) ? data.amb_press[i] : 1.013;
        conv[k].note += data.amb_press ? ' · absoluut − omgevingsdruk' : ' · absoluut − 1.013 bar (geen omgevingsdruk in log)';
      }
    }
  }
  // --- timing correction sign ---
  const corrKeys = CYL.map(n => 'cor_cyl' + n).filter(k => data[k]);
  if (corrKeys.length) {
    let sign = S.corrSign || 'auto', why = '';
    if (sign === 'auto') {
      let mn = Infinity, mx = -Infinity;
      corrKeys.forEach(k => { mn = Math.min(mn, minOf(data[k])); mx = Math.max(mx, maxOf(data[k])); });
      if (mn < -0.2) { sign = 'negative'; why = 'negatieve waarden aanwezig → negatief = terugregeling'; }
      else if (mx > 0.2) { sign = 'positive'; why = 'alleen positieve waarden → positief geïnterpreteerd als terugregeling'; }
      else { sign = 'negative'; why = 'geen correcties gemeten'; }
    } else why = 'handmatig ingesteld';
    if (sign === 'positive') corrKeys.forEach(k => { const a = data[k]; for (let i = 0; i < a.length; i++) a[i] = -a[i]; });
    meta.corrSign = sign; meta.corrReason = why;
  }
  // --- time / sample rate ---
  if (data.time) {
    const t = data.time; let t0 = NaN;
    for (let i = 0; i < t.length; i++) if (isNum(t[i])) { t0 = t[i]; break; }
    // if time looks like epoch ms or seconds, normalise to start at 0
    if (isNum(t0)) for (let i = 0; i < t.length; i++) t[i] -= t0;
    const dur = lastNum(t);
    meta.duration = dur;
    // gaps: the logger lost data. The first row after a gap mixes values from before and after it (MHD fills a row in two parts).
    const dts = []; for (let i = 1; i < rows; i++) if (t[i] > t[i - 1]) dts.push(t[i] - t[i - 1]);
    const step = percentile(dts, .5), maxStep = Math.max(.4, 4 * step);
    meta.gaps = []; let lost = 0;
    for (let i = 1; i < rows; i++) if (t[i] - t[i - 1] > maxStep) { meta.gaps.push(i); lost += t[i] - t[i - 1] - step; }
    meta.gapSec = lost;
    meta.sampleRate = dur > lost ? (rows - 1) / (dur - lost) : NaN;
    if (!(dur > 0)) { delete data.time; meta.timeInvalid = true; }
  }
  // --- gear: estimate when missing ---
  meta.gearEstimated = false;
  const unmapped = header.map((h, i) => used.has(i) || Object.values(assigned).includes(i) ? null : { i, h }).filter(Boolean);
  return { meta, data, conv, assigned, unmapped, rows };
}
function minOf(a) { let m = Infinity; for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m === Infinity ? NaN : m; }
function maxOf(a) { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m === -Infinity ? NaN : m; }
function lastNum(a) { for (let i = a.length - 1; i >= 0; i--) if (isNum(a[i])) return a[i]; return NaN; }
function median(a) { return percentile(Array.from(a).filter(isNum), .5); }
function percentile(arr, p) { const s = arr.filter(isNum).sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
function mean(arr) { let s = 0, n = 0; for (const v of arr) if (isNum(v)) { s += v; n++; } return n ? s / n : NaN; }
function mode(arr) { const m = new Map(); let best = NaN, bc = 0; for (const v of arr) if (isNum(v)) { const r = Math.round(v); const c = (m.get(r) || 0) + 1; m.set(r, c); if (c > bc) { bc = c; best = r; } } return best; }

/* -------- Gear estimation from RPM/speed (labelled as estimate) -------- */
function estimateGear(rpm, kmh, prof) {
  const ratios = String(prof.gearRatios || '').split(/[,;\s]+/).map(Number).filter(v => v > 0);
  const fd = +prof.finalDrive, circ = tyreCircOf(prof).c;
  if (!ratios.length || !(fd > 0) || !(circ > 0) || !(kmh > 8) || !(rpm > 900)) return NaN;
  const wheelRpm = (kmh / 3.6) / circ * 60;
  const overall = rpm / wheelRpm / fd;
  let best = NaN, err = Infinity;
  ratios.forEach((r, i) => { const e = Math.abs(r - overall) / r; if (e < err) { err = e; best = i + 1; } });
  return err < 0.08 ? best : NaN;
}

/* -------- Pull (WOT run) detection -------- */
function detectPulls(L, S, prof) {
  const d = L.data, n = L.rows; const pulls = [];
  const rpm = d.rpm; if (!rpm) return pulls;
  const ped = d.pedal || d.throttle; const thr = S.wotPedal || 90;
  const t = d.time;
  const inWot = i => ped ? ped[i] >= thr : (d.load_act ? d.load_act[i] >= 70 : false);
  const gap0 = new Set(L.meta.gaps || []);
  let i = 0;
  while (i < n) {
    if (!inWot(i) || gap0.has(i)) { i++; continue; }
    let j = i; let gap = 0;
    while (j + 1 < n) {
      if (gap0.has(j + 1) || (d.gear && isNum(d.gear[j]) && isNum(d.gear[j+1]) && d.gear[j] !== d.gear[j+1]) ||
          rpm[j+1] < rpm[j]-400 || (t && !(t[j+1]>t[j]))) break;
      if (inWot(j + 1)) { gap = 0; j++; }
      else { gap++; if (gap > 2) break; j++; }
    }
    while (j > i && !inWot(j)) j--;
    // trim to rising rpm: start at min rpm in first half, end at max rpm
    let a = i, b = j;
    let imax = a; for (let k = a; k <= b; k++) if (rpm[k] > rpm[imax]) imax = k;
    let imin = a; for (let k = a; k <= imax; k++) if (rpm[k] < rpm[imin]) imin = k;
    a = imin; b = imax;
    // cut at upshift: if rpm drops > 400 within the window, stop there
    for (let k = a + 1; k <= b; k++) if (rpm[k] < rpm[k - 1] - 400) { b = k - 1; break; }
    // stop before a gear change (MHD flags the new gear as the shift begins)
    if (d.gear && isNum(d.gear[a])) for (let k = a + 1; k <= b; k++) if (isNum(d.gear[k]) && d.gear[k] !== d.gear[a]) { b = k - 1; break; }
    const span = rpm[b] - rpm[a];
    const dur = t ? t[b] - t[a] : NaN;
    if (span >= (S.minPullRpmSpan || 1200) && (!t || dur >= (S.minPullSec || 1.5)) && b - a >= 5) {
      let gear = d.gear ? mode(Array.from(d.gear.slice(a, b + 1))) : NaN, gearEst = false;
      if (!isNum(gear) && d.speed) {
        const g = []; for (let k = a; k <= b; k++) g.push(estimateGear(rpm[k], d.speed[k], prof));
        gear = mode(g); gearEst = isNum(gear);
      }
      pulls.push({ a, b, rpmStart: rpm[a], rpmEnd: rpm[b], dur, gear, gearEst, n: b - a + 1, wot: !!d.pedal });
    }
    i = j + 1;
  }
  pulls.sort((x, y) => (y.rpmEnd - y.rpmStart) - (x.rpmEnd - x.rpmStart));
  pulls.forEach((p, k) => p.rank = k);
  // present chronologically but remember the best
  const bestA = pulls.length ? pulls[0].a : -1;
  pulls.sort((x, y) => x.a - y.a);
  pulls.forEach((p, k) => { p.idx = k; p.best = p.a === bestA; });
  return pulls;
}

/** Extract pull arrays (sorted by rpm, with original order kept as time order) */
function pullSlice(L, pull) {
  const o = {}; const keys = Object.keys(L.data);
  if (!pull) { keys.forEach(k => o[k] = L.data[k]); o._n = L.rows; return o; }
  keys.forEach(k => o[k] = L.data[k].subarray(pull.a, pull.b + 1));
  o._n = pull.b - pull.a + 1; return o;
}

/** Build monotonic rpm → value series (binned & averaged) for interpolation */
function rpmSeries(rpm, val) {
  const pts = []; for (let i = 0; i < rpm.length; i++) if (isNum(rpm[i]) && isNum(val[i])) pts.push([rpm[i], val[i]]);
  pts.sort((a, b) => a[0] - b[0]);
  const out = []; // merge points within 25 rpm
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && p[0] - last.x0 < 25) { last.s += p[1]; last.sx += p[0]; last.c++; }
    else out.push({ x0: p[0], sx: p[0], s: p[1], c: 1 });
  }
  return out.map(o => [o.sx / o.c, o.s / o.c]);
}
function interp(series, x) {
  if (!series.length || x < series[0][0] || x > series[series.length - 1][0]) return NaN;
  let lo = 0, hi = series.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (series[m][0] <= x) lo = m; else hi = m; }
  const [x0, y0] = series[lo], [x1, y1] = series[hi];
  if (x1 === x0) return y0;
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}
function smooth(a, w) {
  const out = new Float64Array(a.length); const h = Math.max(1, Math.floor(w / 2));
  for (let i = 0; i < a.length; i++) { let s = 0, c = 0; for (let k = i - h; k <= i + h; k++) if (k >= 0 && k < a.length && isNum(a[k])) { s += a[k]; c++; } out[i] = c ? s / c : NaN; }
  return out;
}
