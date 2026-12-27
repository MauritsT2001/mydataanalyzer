/* =========================================================
   Extra features: acceleration times, records, dyno sheet,
   replay, maintenance log + trend, knock heatmap, gear matching
   ========================================================= */

/* ---------- 1. Acceleration times (from logged vehicle speed) ---------- */
const ACCEL_RUNS = [[0, 100], [60, 130], [80, 120], [100, 200]];
function accelTimes(L) {
  if (L._acc) return L._acc;
  const d = L.data, out = [];
  if (!has(d, 'speed') || !d.time) return (L._acc = out);
  const n = L.rows, t = d.time;
  const raw = Float64Array.from(d.speed);
  const intOnly = Array.from(raw).every(v => !isNum(v) || Math.abs(v - Math.round(v)) < 1e-6);
  const v = intOnly ? smooth(raw, 3) : raw;
  const ped = d.pedal || d.throttle, gaps = new Set(L.meta.gaps || []);
  const cross = (i, target) => { const a = v[i - 1], b = v[i]; return t[i - 1] + (t[i] - t[i - 1]) * (target - a) / ((b - a) || 1); };
  ACCEL_RUNS.forEach(([a, b]) => {
    let best = null;
    for (let i = 1; i < n; i++) {
      const startOk = a === 0 ? (v[i - 1] <= 1 && v[i] > 1) : (v[i - 1] < a && v[i] >= a);
      if (!startOk || gaps.has(i) || gaps.has(i - 1)) continue;
      const t0 = a === 0 ? cross(i, 1) : cross(i, a);
      let peak = v[i], ok = true, wotN = 0, tot = 0;
      for (let j = i + 1; j < n; j++) {
        if (!isNum(v[j]) || gaps.has(j)) { ok = false; break; }   // no timing across missing data
        if (v[j] < peak - 4) { ok = false; break; }            // lifted / braked
        peak = Math.max(peak, v[j]); tot++; if (!ped || ped[j] >= 80) wotN++;
        if (t[j] - t0 > 40) { ok = false; break; }
        if (v[j - 1] < b && v[j] >= b) {
          const t1 = cross(j, b);
          if (ok && tot && wotN / tot >= 0.8) { const dt = t1 - t0; if (!best || dt < best.dt) best = { dt, i0: i, i1: j, from: a, to: b }; }
          break;
        }
      }
    }
    if (best) out.push(Object.assign(best, { label: `${a}–${b} km/h`, res: 1 / (L.meta.sampleRate || 10), intOnly }));
  });
  return (L._acc = out);
}

/* ---------- 4. Records across all logs ---------- */
async function computeRecords() {
  const R = {};
  const put = (k, val, L, extra, lowerIsBetter) => { if (!isNum(val)) return; if (!R[k] || (lowerIsBetter ? val < R[k].val : val > R[k].val)) R[k] = { val, id: L.id, version: L.rec.version, date: L.rec.logDate, extra }; };
  for (const r of realLogs()) {
    let L; try { L = await getLog(r.id); } catch (e) { continue; }
    L.pulls.forEach(p => {
      const st = pullStats(L, p);
      if (st.boost_act) put('boost', st.boost_act.max, L, `bij ${pullLabel(p)}`);
      if (st.airmass) put('air', st.airmass.max, L, '');
      if (st.torque) put('torque', st.torque.max, L, 'ECU-koppel (berekend)');
    });
    const pw = powerOf(L, curPull(L));
    if (pw.ok) { const m = pw.methods[0]; put('hp', isNum(m.peakHpC) ? m.peakHpC : m.peakHp, L, `${m.id === 'ecu' ? 'ECU-koppel' : 'virtuele dyno'}${pw.cf ? ', ' + pw.cf.name : ''} · ±${(m.unc * 100).toFixed(0)}%`); }
    accelTimes(L).forEach(a => put('acc_' + a.from + '_' + a.to, a.dt, L, '', true));
  }
  return R;
}
const REC_DEF = [['hp', 'Hoogste geschat vermogen', v => fmtInt(v) + ' pk'], ['torque', 'Hoogste ECU-koppel', v => fmtInt(v) + ' Nm'], ['boost', 'Hoogste boost', v => boostStr(v)], ['air', 'Meeste luchtmassa', v => fmtInt(v) + ' kg/h'],
  ...ACCEL_RUNS.map(([a, b]) => ['acc_' + a + '_' + b, `Snelste ${a}–${b} km/h`, v => v.toFixed(2) + ' s'])];

RENDER.records = async el => {
  if (!realLogs().length) { el.innerHTML = '<h2>Records</h2>' + noLogCard(); bindCommon(el); return; }
  const R = await computeRecords();
  const rows = []; for (const r of realLogs()) { try { const L = await getLog(r.id); accelTimes(L).forEach(a => rows.push({ L, a })); } catch (e) { } }
  const anySpeed = realLogs().length && (await Promise.all(realLogs().map(r => getLog(r.id).catch(() => null)))).some(L => L && has(L.data, 'speed'));
  let h = `<h2>Records</h2><div class="kpis" style="margin-bottom:12px">${REC_DEF.map(([k, l, f]) => R[k] ? `<div class="kpi" style="border-color:rgba(227,18,27,.35)"><span style="white-space:normal">🏆 ${esc(l)}</span><b style="font-size:17px">${f(R[k].val)}</b><i>${esc(R[k].version)} · ${new Date(R[k].date).toLocaleDateString('nl-NL')}${R[k].extra ? ' · ' + esc(R[k].extra) : ''}</i></div>` : '').join('')}</div>`;
  h += `<div class="card"><h3>Acceleratietijden</h3>`;
  if (!anySpeed) h += `<div class="notice warn small" style="margin:0">Geen van je logs bevat voertuigsnelheid. Zet <b>Vehicle speed</b> aan in de MHD-logger om acceleratietijden te meten.</div>`;
  else if (!rows.length) h += `<p class="mut small">Snelheid is gelogd, maar er is geen volledige acceleratie gevonden (bijv. 0–100 of 100–200 km/h zonder gas los te laten).</p>`;
  else {
    ACCEL_RUNS.forEach(([a, b]) => {
      const rr = rows.filter(x => x.a.from === a && x.a.to === b).sort((x, y) => x.a.dt - y.a.dt);
      if (!rr.length) return;
      h += `<h4 style="margin-top:12px">${a}–${b} km/h</h4><div class="tw"><table><thead><tr><th>#</th><th>Tuneversie</th><th class="n">Tijd</th></tr></thead><tbody>${rr.map((x, i) => `<tr><td>${i === 0 ? '🏆' : i + 1}</td><td>${esc(x.L.rec.version)}<div class="mut small">${fmtDate(x.L.rec.logDate)}</div></td><td class="n"><b>${x.a.dt.toFixed(2)} s</b><div class="mut small">± ${x.a.res.toFixed(2)} s</div></td></tr>`).join('')}</tbody></table></div>`;
    });
    h += `<p class="small mut">Gemeten uit de snelheid die de DME logt, niet met GPS. Nauwkeurigheid ongeveer één sample (± 1 / samplefrequentie)${rows.some(x => x.a.intOnly) ? '; snelheid in hele km/h gelogd, daarom licht afgevlakt' : ''}. Helling, wind en bandenmaat beïnvloeden de tijd. Rij alleen op een afgesloten terrein of waar het veilig en toegestaan is.</p>`;
  }
  h += `</div>`;
  el.innerHTML = h;
};
async function recordToast(newId) {
  try { const R = await computeRecords(); const won = REC_DEF.filter(([k]) => R[k] && R[k].id === newId).map(([, l]) => l); if (won.length && realLogs().length > 1) toast('🏆 Nieuw record: ' + won.join(', ')); } catch (e) { }
}

/* ---------- 3. Dyno sheet PNG ---------- */
async function dynoSheet(L) {
  const pull = curPull(L), pw = powerOf(L, pull), prof = profileOf(L.rec);
  if (!pw.ok) { toast('Onvoldoende gegevens voor een vermogenscurve', true); return; }
  const W = 1600, H = 1000, m0 = pw.methods[0];
  const ds = []; const corr = !!pw.cf;
  ds.push({ label: corr ? `Vermogen (pk, ${pw.cf.name})` : 'Vermogen (pk)', data: m0.pts.map(p => ({ x: p.rpm, y: corr ? p.hpC : p.hp })), borderColor: '#e3121b', backgroundColor: 'rgba(227,18,27,.12)', fill: true, borderWidth: 5, pointRadius: 0, yAxisID: 'y' });
  ds.push({ label: corr ? `Koppel (Nm, ${pw.cf.name})` : 'Koppel (Nm)', data: m0.pts.map(p => ({ x: p.rpm, y: corr ? p.nmC : p.nm })), borderColor: '#f4f4f5', borderWidth: 4, pointRadius: 0, yAxisID: 'y2' });
  const o = chartOpts({ y: 'Vermogen [pk]', y2: 'Koppel [Nm]' }); o.plugins.zoom = undefined; o.responsive = false; o.devicePixelRatio = 1; o.animation = false;
  o.plugins.legend.labels.font = { size: 22 }; o.plugins.legend.labels.color = '#e4e4e7';
  ['x', 'y', 'y2'].forEach(a => { o.scales[a].ticks = Object.assign({}, o.scales[a].ticks, { font: { size: 20 }, color: '#b4b4be' }); if (o.scales[a].title) o.scales[a].title.font = { size: 20 }; });
  o.scales.y.grid = { color: '#2a2a31' }; o.scales.x.grid = { color: '#2a2a31' };
  const cv = document.createElement('canvas'); cv.width = 1500; cv.height = 640;
  const holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:1500px;height:640px'; holder.appendChild(cv); document.body.appendChild(holder);
  let chartURL = ''; try { const ch = new Chart(cv, { type: 'line', data: { datasets: ds }, options: o }); chartURL = ch.toBase64Image(); ch.destroy(); } finally { holder.remove(); }
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#141418'); g.addColorStop(1, '#0a0a0c'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#e3121b'; x.fillRect(50, 48, 10, 70);
  x.fillStyle = '#f4f4f5'; x.font = '800 46px -apple-system,Helvetica,Arial,sans-serif'; x.fillText(`${prof.model} · ${prof.engine} · ${prof.turbo}`, 80, 92);
  x.fillStyle = '#9b9ba6'; x.font = '500 26px -apple-system,Helvetica,Arial,sans-serif'; x.fillText(`${L.rec.version} · ${new Date(L.rec.logDate).toLocaleDateString('nl-NL')} · ${optLabel(L.rec.fuel || '')}${isNum(pull.gear) ? ' · ' + pull.gear + 'e versnelling' : ''}`, 80, 132);
  const hp = corr ? m0.peakHpC : m0.peakHp, nm = corr ? m0.peakNmC : m0.peakNm;
  const kpi = (lab, val, sub, xx) => { x.fillStyle = '#9b9ba6'; x.font = '600 20px -apple-system,Helvetica,Arial,sans-serif'; x.fillText(lab.toUpperCase(), xx, 190); x.fillStyle = '#ffffff'; x.font = '800 58px -apple-system,Helvetica,Arial,sans-serif'; x.fillText(val, xx, 252); x.fillStyle = '#9b9ba6'; x.font = '500 20px -apple-system,Helvetica,Arial,sans-serif'; x.fillText(sub, xx, 284); };
  kpi('Vermogen (geschat)', `${fmtInt(hp)} pk`, `@ ${fmtInt(m0.peakHpRpm)} rpm · ± ${(m0.unc * 100).toFixed(0)}%`, 80);
  kpi('Koppel (geschat)', `${fmtInt(nm)} Nm`, `@ ${fmtInt(m0.peakNmRpm)} rpm`, 560);
  kpi('Wiel (geschat)', `${fmtInt(corr ? m0.peakWhpC : m0.peakWhp)} whp`, `aandrijflijnverlies ${prof.drivetrainLoss}%`, 1040);
  const im = new Image(); await new Promise(r => { im.onload = r; im.src = chartURL; });
  x.drawImage(im, 50, 310, 1500, 640);
  x.fillStyle = '#6f6f7a'; x.font = '500 18px -apple-system,Helvetica,Arial,sans-serif';
  const foot = `Geschat uit ${m0.id === 'ecu' ? 'ECU-koppel × RPM' : 'virtuele dyno (acceleratie uit toerentalverloop)'}${corr ? ` · ${pw.cf.name}: ${pw.cf.pHpa.toFixed(0)} hPa, ${pw.cf.tC.toFixed(0)} °C` : ''} · geen rollenbankmeting · B58 MHD Log Analyzer`;
  x.fillText(foot, 80, 980);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const url = URL.createObjectURL(blob);
  openModal(`<h3>Dyno-sheet</h3><img src="${url}" style="width:100%;border-radius:10px;border:1px solid var(--line2)" alt="Dyno-sheet"><p class="small mut">Lang indrukken op de afbeelding om op te slaan in Foto's, of gebruik de knop.</p><div class="row"><button class="btn ghost" id="dsClose">Sluiten</button><span class="sp"></span><button class="btn pri" id="dsSave">Opslaan / delen</button></div>`, el => {
    $('#dsClose', el).onclick = () => { closeModal(); URL.revokeObjectURL(url); };
    $('#dsSave', el).onclick = () => saveFile(`B58_dyno_${L.rec.version.replace(/[^\w-]+/g, '_')}.png`, blob, true);
  });
}

/* ---------- 2. Replay ---------- */
function replayHTML(L, pull) {
  if (!pull) return '';
  return `<div class="card accent" id="rpCard"><div class="chead"><h4>Replay van de pull</h4><select id="rpSpeed" class="mapsel" style="width:auto"><option value="0.25">0,25×</option><option value="0.5">0,5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></div>
    <div class="kpis" id="rpTiles" style="grid-template-columns:repeat(4,minmax(0,1fr));gap:6px"></div>
    <div class="chartbox" style="height:200px;margin-top:10px"><canvas id="cv-replay"></canvas></div>
    <div class="row" style="margin-top:10px;flex-wrap:nowrap"><button class="btn pri sm" id="rpPlay" style="min-width:76px">▶ Play</button><input type="range" id="rpSlider" min="0" max="${pull.b - pull.a}" value="0" style="flex:1;accent-color:var(--red)"><span class="small mut num" id="rpTime" style="min-width:54px;text-align:right">0.0 s</span></div></div>`;
}
function bindReplay(el, L, pull) {
  const card = $('#rpCard', el); if (!card || !pull) return;
  const s = pullSlice(L, pull), n = s._n;
  const T = ST.settings.th;
  const tiles = [
    ['RPM', i => fmtInt(s.rpm[i]), () => ''],
    ['Boost ' + bUnit(), i => has(s, 'boost_act') ? (bUnit() === 'psi' ? (s.boost_act[i] * PSI_PER_BAR).toFixed(1) : s.boost_act[i].toFixed(2)) : '—', i => has(s, 'boost_tgt') && s.boost_tgt[i] - s.boost_act[i] >= T.boostUnderO && s.rpm[i] >= T.boostMinRpm ? 'warn' : ''],
    ['Tgt ' + bUnit(), i => has(s, 'boost_tgt') ? (bUnit() === 'psi' ? (s.boost_tgt[i] * PSI_PER_BAR).toFixed(1) : s.boost_tgt[i].toFixed(2)) : '—', () => ''],
    ['AFR', i => has(s, 'lambda_act') ? (s.lambda_act[i] * stoich()).toFixed(2) : '—', i => has(s, 'lambda_act') && has(s, 'lambda_tgt') && s.lambda_act[i] - s.lambda_tgt[i] >= T.lamLeanO ? 'bad' : ''],
    ['Rail bar', i => has(s, 'hpfp_act') ? fmtInt(s.hpfp_act[i]) : '—', i => has(s, 'hpfp_tgt') && s.hpfp_tgt[i] > 20 && (s.hpfp_tgt[i] - s.hpfp_act[i]) / s.hpfp_tgt[i] * 100 >= T.hpfpDropO ? 'bad' : ''],
    ['WGDC %', i => has(s, 'wgdc') ? s.wgdc[i].toFixed(0) : '—', i => has(s, 'wgdc') && s.wgdc[i] >= T.wgdcO && s.rpm[i] >= T.boostMinRpm ? 'warn' : ''],
    ['Corr. °', i => { const ck = corrKeysOf(s); if (!ck.length) return '—'; let mn = 0, c = 0; ck.forEach(k => { if (s[k][i] < mn) { mn = s[k][i]; c = P[k].cyl; } }); return mn < 0 ? `${mn.toFixed(1)} c${c}` : '0'; }, i => { const ck = corrKeysOf(s); const mn = ck.length ? Math.min(...ck.map(k => s[k][i])) : 0; return mn <= T.corrR ? 'bad' : mn <= T.corrO ? 'warn' : ''; }],
    ['IAT °C', i => has(s, 'iat') ? s.iat[i].toFixed(0) : '—', i => has(s, 'iat') && s.iat[i] >= T.iatO ? 'warn' : '']
  ];
  $('#rpTiles', card).innerHTML = tiles.map((t, k) => `<div class="kpi" data-t="${k}" style="padding:7px 6px"><span style="font-size:10px;letter-spacing:.04em">${t[0]}</span><b style="font-size:17px">—</b></div>`).join('');
  const tileEls = $$('#rpTiles .kpi', card);
  let idx = 0;
  const cursor = { id: 'rpCursor', afterDatasetsDraw: c => { const xs = c.scales.x; const xx = xs.getPixelForValue(s.rpm[idx]); const y = c.chartArea; const g = c.ctx; g.save(); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(xx, y.top); g.lineTo(xx, y.bottom); g.stroke(); g.restore(); } };
  const dsets = [has(s, 'boost_act') && mkDS(s, 'boost_act', {}), has(s, 'boost_tgt') && mkDS(s, 'boost_tgt', {}), has(s, 'lambda_act') && mkDS(s, 'lambda_act', { axis: 'y2' })].filter(Boolean);
  const o = chartOpts({ y: 'Boost [' + bUnit() + ']', y2: has(s, 'lambda_act') ? lUnit() : '' }); o.plugins.zoom = undefined; o.plugins.legend.display = false; o.plugins.tooltip.enabled = false;
  const ch = addChart('graphs', $('#cv-replay', card), { type: 'line', data: { datasets: dsets }, options: o, plugins: [cursor] });
  const slider = $('#rpSlider', card), tlab = $('#rpTime', card), btn = $('#rpPlay', card);
  const show = i => {
    idx = clamp(i, 0, n - 1); slider.value = idx;
    tiles.forEach((t, k) => { const b = $('b', tileEls[k]); b.textContent = t[1](idx); const sv = t[2](idx); tileEls[k].style.borderColor = sv === 'bad' ? 'var(--bad)' : sv === 'warn' ? 'var(--warn)' : ''; b.style.color = sv === 'bad' ? 'var(--bad)' : sv === 'warn' ? 'var(--warn)' : ''; });
    tlab.textContent = s.time ? (s.time[idx] - s.time[0]).toFixed(1) + ' s' : idx + '/' + (n - 1);
    ch.draw();
  };
  let playing = false, raf = 0, t0 = 0, base = 0;
  const step = now => {
    if (!playing) return;
    const sp = +$('#rpSpeed', card).value; const el_ = (now - t0) / 1000 * sp;
    let i = idx;
    if (s.time) { const target = s.time[base] - s.time[0] + el_; while (i < n - 1 && s.time[i + 1] - s.time[0] <= target) i++; }
    else i = base + Math.floor(el_ * 10);
    show(i);
    if (i >= n - 1) { playing = false; btn.textContent = '↺ Opnieuw'; return; }
    raf = requestAnimationFrame(step);
  };
  btn.onclick = () => {
    if (playing) { playing = false; cancelAnimationFrame(raf); btn.textContent = '▶ Play'; return; }
    if (idx >= n - 1) show(0);
    playing = true; btn.textContent = '❚❚ Pauze'; base = idx; t0 = performance.now(); raf = requestAnimationFrame(step);
  };
  $('#rpSpeed', card).onchange = () => { if (playing) { base = idx; t0 = performance.now(); } };
  slider.oninput = () => { if (playing) { playing = false; btn.textContent = '▶ Play'; } show(+slider.value); };
  show(0);
}

/* ---------- 5. Maintenance log + trend ---------- */
const MAINT_TYPES = ['Bougies (set)', 'Bougie (1 cilinder)', 'Bobine vervangen', 'Bobines gewisseld (test)', 'Injector', 'Brandstoffilter', 'LPFP', 'HPFP', 'Olie & filter', 'Luchtfilter', 'Boostlektest', 'Tune geflasht', 'Overig'];
async function getMaint() { const r = await DB.get('settings', 'maint'); return (r && r.value) || []; }
async function setMaint(a) { await DB.put('settings', { key: 'maint', value: a }); }
async function cylTrend() {
  const pts = [];
  for (const r of [...realLogs()].sort((a, b) => a.logDate - b.logDate)) {
    let L; try { L = await getLog(r.id); } catch (e) { continue; }
    const p = curPull(L); if (!p) continue;
    const s = pullSlice(L, p); const ck = corrKeysOf(s); if (!ck.length) continue;
    const per = {}; CYL.forEach(c => { const k = 'cor_cyl' + c; if (!has(s, k)) return; let mn = 0, cnt = 0; for (let i = 0; i < s._n; i++) { if (s[k][i] < mn) mn = s[k][i]; if (s[k][i] <= ST.settings.th.corrN) cnt++; } per[c] = { mn, cnt }; });
    pts.push({ L, date: r.logDate, per });
  }
  return pts;
}
RENDER.maint = async el => {
  const M = (await getMaint()).sort((a, b) => b.date - a.date);
  const today = new Date().toISOString().slice(0, 10);
  let h = `<h2>Onderhoud</h2><div class="card accent"><h3>Onderhoud toevoegen</h3>
    <div class="fg"><label class="f"><span>Datum</span><input type="date" id="mDate" value="${today}"></label><label class="f"><span>Kilometerstand</span><input type="number" id="mKm" inputmode="numeric" placeholder="optioneel"></label></div>
    <div class="fg"><label class="f"><span>Wat</span><select id="mType">${MAINT_TYPES.map(t => `<option>${esc(t)}</option>`).join('')}</select></label><label class="f"><span>Cilinder(s)</span><input type="text" id="mCyl" placeholder="bijv. 4 of 4↔5"></label></div>
    <label class="f"><span>Notitie</span><input type="text" id="mNote" placeholder="bijv. merk, warmtegraad, elektrodeafstand"></label>
    <div class="row"><span class="sp"></span><button class="btn pri" id="mAdd">Toevoegen</button></div></div>`;
  h += `<div class="card"><div class="chead"><h4>Timing corrections per cilinder over tijd</h4></div><div class="chartbox" style="height:260px"><canvas id="cv-trend"></canvas></div><div class="legend-note">Slechtste correctie per cilinder in de geselecteerde pull van elke log, op datum. Verticale lijnen = onderhoud. Zie je na een bougie- of bobinewissel de lijn van die cilinder naar 0 gaan, dan heeft het geholpen.</div><div id="trendNote"></div></div>`;
  h += `<div class="card"><h3>Logboek (${M.length})</h3>${M.length ? M.map(m => `<div class="li row" style="padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:nowrap"><div style="flex:1;min-width:0"><b>${esc(m.type)}${m.cyl ? ' · cil. ' + esc(m.cyl) : ''}</b><div class="small mut">${new Date(m.date).toLocaleDateString('nl-NL')}${m.km ? ' · ' + fmtInt(+m.km) + ' km' : ''}${m.note ? ' · ' + esc(m.note) : ''}</div></div><button class="iconbtn" data-md="${m.id}" style="color:#ff8a8a">${svg('del')}</button></div>`).join('') : '<p class="mut">Nog geen onderhoud geregistreerd.</p>'}</div>`;
  h += `<div class="card"><div class="chead"><h4>Klop-tijdlijn</h4><select id="ktScope" class="mapsel" style="width:auto"><option value="all">Alle logs</option><option value="active">Actieve log</option></select><select id="ktCyl" class="mapsel" style="width:auto"><option value="all">Alle cil.</option>${CYL.map(c => `<option value="${c}">Cil. ${c}</option>`).join('')}</select></div><div id="ktBox"><p class="small mut">Laden…</p></div></div>`;
  h += `<div class="card"><div class="chead"><h4>Klop-heatmap</h4><select id="hmScope" class="mapsel" style="width:auto"><option value="all">Alle logs</option><option value="active">Actieve log</option></select><select id="hmCyl" class="mapsel" style="width:auto"><option value="all">Alle cil.</option>${CYL.map(c => `<option value="${c}">Cil. ${c}</option>`).join('')}</select></div><div id="hmBox"></div></div>`;
  el.innerHTML = h;
  $('#mAdd', el).onclick = async () => {
    const d = $('#mDate', el).value; if (!d) { toast('Kies een datum', true); return; }
    const a = await getMaint(); a.push({ id: uid('mt'), date: new Date(d + 'T12:00').getTime(), km: $('#mKm', el).value, type: $('#mType', el).value, cyl: $('#mCyl', el).value.trim(), note: $('#mNote', el).value.trim() });
    await setMaint(a); toast('Onderhoud opgeslagen'); refresh();
  };
  $$('[data-md]', el).forEach(b => b.onclick = async () => { if (!(await ask('Deze onderhoudsregel verwijderen?'))) return; await setMaint((await getMaint()).filter(m => m.id !== b.dataset.md)); refresh(); });
  // trend chart
  const pts = await cylTrend();
  if (pts.length < 1) $('#trendNote', el).innerHTML = '<p class="small mut">Nog geen logs met timing corrections per cilinder.</p>';
  else {
    const labels = pts.map(p => new Date(p.date).toLocaleDateString('nl-NL', { day: '2-digit', month: 'short' }) + ' · ' + p.L.rec.version);
    const ds = CYL.map((c, i) => ({ label: 'Cil. ' + c, data: pts.map(p => p.per[c] ? p.per[c].mn : null), borderColor: CYLC[i], backgroundColor: CYLC[i], borderWidth: 2, pointRadius: 4, spanGaps: true, _fmt: v => v.toFixed(2) + '°' })).filter(d => d.data.some(v => v !== null));
    const events = M.map(m => ({ m, idx: pts.findIndex(p => p.date >= m.date) })).filter(e => e.idx >= 0);
    const evPlug = { id: 'maintLines', afterDatasetsDraw: c => { const g = c.ctx, xs = c.scales.x, a = c.chartArea; events.forEach(e => { const x0 = e.idx > 0 ? (xs.getPixelForValue(e.idx - 1) + xs.getPixelForValue(e.idx)) / 2 : xs.getPixelForValue(0) - 12; g.save(); g.strokeStyle = '#22c55e'; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, a.top); g.lineTo(x0, a.bottom); g.stroke(); g.fillStyle = '#22c55e'; g.font = '10px -apple-system,sans-serif'; g.fillText(e.m.type.split(' ')[0] + (e.m.cyl ? ' c' + e.m.cyl : ''), x0 + 3, a.top + 10); g.restore(); }); } };
    const o = chartOpts({ y: 'Slechtste correctie [°]', x: 'cat' }); o.plugins.zoom = undefined;
    addChart('maint', $('#cv-trend', el), { type: 'line', data: { labels, datasets: ds }, options: o, plugins: [evPlug] });
    if (pts.length === 1) $('#trendNote', el).innerHTML = '<p class="small mut">Pas met meerdere logs ontstaat een trend.</p>';
  }
  const drawHM = async () => { $('#hmBox', el).innerHTML = await heatmapHTML($('#hmScope', el).value, $('#hmCyl', el).value); };
  $('#hmScope', el).onchange = drawHM; $('#hmCyl', el).onchange = drawHM; drawHM();
  const drawKT = async () => { $('#ktBox', el).innerHTML = await knockTimelineHTML($('#ktScope', el).value, $('#ktCyl', el).value); };
  $('#ktScope', el).onchange = drawKT; $('#ktCyl', el).onchange = drawKT; drawKT();
};

/* ---------- 6. Knock heatmap (rpm × load) ---------- */
async function heatmapHTML(scope, cyl) {
  const RB = [1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000];
  const LB = [0, 50, 80, 110, 140, 170, 200, 230];
  const cells = {}; let anyCorr = false, anyLoad = false;
  const ids = scope === 'active' ? [ST.activeId] : realLogs().map(l => l.id);
  for (const id of ids) {
    let L; try { L = await getLog(id); } catch (e) { continue; } if (!L) continue;
    const d = L.data; const ck = cyl === 'all' ? corrKeysOf(d) : (has(d, 'cor_cyl' + cyl) ? ['cor_cyl' + cyl] : []);
    if (!ck.length || !has(d, 'rpm')) continue; anyCorr = true;
    const ld = has(d, 'load_act') ? d.load_act : null; if (ld) anyLoad = true; else continue;
    for (let i = 0; i < L.rows; i++) {
      const r = d.rpm[i], l = ld[i]; if (!(r >= RB[0]) || !isNum(l)) continue;
      const ri = RB.findIndex((b, k) => r >= b && (k === RB.length - 1 || r < RB[k + 1])); const li = LB.findIndex((b, k) => l >= b && (k === LB.length - 1 || l < LB[k + 1]));
      if (ri < 0 || li < 0) continue;
      const mn = minOf(ck.map(k=>d[k][i])); if(!isNum(mn))continue;
      const key = ri + '_' + li; const c = cells[key] || (cells[key] = { n: 0, hit: 0, worst: 0 });
      c.n++; if (mn <= ST.settings.th.corrN) c.hit++; if (mn < c.worst) c.worst = mn;
    }
  }
  if (!anyCorr) return '<p class="small mut">Geen timing corrections per cilinder in de log(s).</p>';
  if (!anyLoad) return '<p class="small mut">Engine load (Load act.) is niet gelogd — nodig voor de heatmap.</p>';
  const T = ST.settings.th;
  const color = c => { if (!c) return 'transparent'; if (c.worst <= T.corrR) return `rgba(239,68,68,${0.35 + 0.5 * Math.min(1, c.hit / c.n * 3)})`; if (c.worst <= T.corrO) return `rgba(245,158,11,${0.45 + 0.4 * Math.min(1, c.hit / c.n * 3)})`; if (c.worst <= T.corrN) return `rgba(245,158,11,${0.18 + 0.2 * Math.min(1, c.hit / c.n * 3)})`; if (c.worst < 0) return 'rgba(245,158,11,.08)'; return 'rgba(34,197,94,.18)'; };
  let h = `<div class="tw"><table style="font-size:11px;border-collapse:separate;border-spacing:2px;min-width:560px"><thead><tr><th style="font-size:10px">Load \\ RPM</th>${RB.map(r => `<th class="n" style="font-size:10px;padding:2px">${r / 1000}k</th>`).join('')}</tr></thead><tbody>`;
  for (let li = LB.length - 1; li >= 0; li--) {
    h += `<tr><th style="font-size:10px;white-space:nowrap;padding:2px 4px">${LB[li]}${li < LB.length - 1 ? '–' + LB[li + 1] : '+'}%</th>`;
    RB.forEach((_, ri) => { const c = cells[ri + '_' + li]; h += `<td style="background:${color(c)};text-align:center;padding:5px 2px;border-radius:4px;border:0" title="${c ? `${c.n} samples, ${c.hit}× ≤ ${T.corrN}°, slechtste ${c.worst.toFixed(1)}°` : 'geen data'}">${c ? (c.worst < 0 ? c.worst.toFixed(1) : '·') : ''}</td>`; });
    h += '</tr>';
  }
  h += `</tbody></table></div><p class="small mut">Getal = slechtste correctie in dat gebied. <span style="color:var(--bad)">Rood</span> ≤ ${T.corrR}°, <span style="color:var(--warn)">oranje</span> ≤ ${T.corrO}°, lichtoranje ≤ ${T.corrN}° (sterkere kleur = vaker), groen = gemeten zonder correctie, leeg = geen data. Load = engine load (Load act.).</p>`;
  return h;
}

/* ---------- 8. Gear matching for comparisons ---------- */
function matchPull(L, ref) {
  const cur = curPull(L);
  if (!ST.settings.matchGear || !ref || !isNum(ref.gear) || !L.pulls.length) return cur;
  if (cur && cur.gear === ref.gear) return cur;
  const same = L.pulls.filter(p => p.gear === ref.gear).sort((a, b) => Math.min(b.rpmEnd, ref.rpmEnd) - Math.max(b.rpmStart, ref.rpmStart) - (Math.min(a.rpmEnd, ref.rpmEnd) - Math.max(a.rpmStart, ref.rpmStart)));
  return same[0] || cur;
}
