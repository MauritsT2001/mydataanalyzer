/* =========================================================
   Graphs, power, comparison, progress, reports, settings
   ========================================================= */
const CYLC = ['#ff3b44', '#f59e0b', '#22c55e', '#38bdf8', '#a78bfa', '#f472b6'];
const LOGC = ['#e3121b', '#38bdf8', '#22c55e', '#f59e0b', '#a78bfa', '#f472b6', '#eab308', '#14b8a6'];
const COL = { boost_mani: '#f59e0b', boost_dev_log: '#a78bfa', ewg: '#38bdf8', egt: '#f97316', torque_lim_idx: '#a78bfa', torque_lim: '#38bdf8', boost_act: '#e3121b', boost_tgt: '#f4f4f5', wgdc: '#f59e0b', lambda_act: '#38bdf8', lambda_act2: '#a78bfa', lambda_tgt: '#f4f4f5', hpfp_act: '#e3121b', hpfp_tgt: '#f4f4f5', lpfp_act: '#38bdf8', lpfp_tgt: '#93c5fd', iat: '#e3121b', cat: '#f59e0b', coolant: '#38bdf8', oil: '#eab308', amb_temp: '#22c55e', airmass: '#22c55e', load_act: '#e3121b', load_req: '#f4f4f5', throttle: '#38bdf8', pedal: '#9b9ba6', torque: '#f59e0b', ign_avg: '#f4f4f5', rpm: '#9b9ba6' };
function bUnit() { return ST.settings.boostUnit === 'psi' ? 'psi' : 'bar'; }
function lUnit() { return ST.settings.lambdaUnit === 'lambda' ? 'λ' : 'AFR'; }
function dispVal(k, v) { if (k.startsWith('boost') && bUnit() === 'psi') return v * PSI_PER_BAR; if (k.startsWith('lambda') && lUnit() === 'AFR') return v * stoich(); return v; }
function unitFor(k) { return k.startsWith('boost') ? bUnit() : k.startsWith('lambda') ? lUnit() : (P[k] ? P[k].u : ''); }
function fmtFor(k) {
  if (k.startsWith('boost')) return v => bUnit() === 'psi' ? `${v.toFixed(1)} psi (${(v / PSI_PER_BAR).toFixed(2)} bar)` : `${v.toFixed(2)} bar (${(v * PSI_PER_BAR).toFixed(1)} psi)`;
  if (k.startsWith('lambda')) return v => lUnit() === 'AFR' ? `${v.toFixed(2)} AFR (λ ${(v / stoich()).toFixed(3)})` : `λ ${v.toFixed(3)} (${(v * stoich()).toFixed(2)} AFR)`;
  const d = /lambda/.test(k) ? 3 : /lpfp|amb_press/.test(k) ? 2 : /rpm|airmass|hpfp|torque/.test(k) ? 0 : 1;
  const u = P[k] ? P[k].u : '';
  return v => v.toFixed(d) + (u ? ' ' + u : '');
}
function mkDS(s, k, opt = {}) {
  const rpm = s.rpm; const a = s[k]; const pts = [];
  const step = Math.max(1, Math.floor(s._n / 4000));
  for (let i = 0; i < s._n; i += step) if (isNum(rpm[i]) && isNum(a[i])) pts.push({ x: rpm[i], y: dispVal(k, a[i]) });
  const tgt = opt.tgt || /_tgt|load_req/.test(k);
  const c = opt.color || COL[k] || '#e3121b';
  return { label: opt.label || P[k].l, data: pts, borderColor: c, backgroundColor: c, borderWidth: tgt ? 1.6 : 2, borderDash: tgt ? [6, 4] : [], pointRadius: opt.scatter ? 1.3 : 0, showLine: !opt.scatter, tension: 0, yAxisID: opt.axis || 'y', _fmt: fmtFor(k), spanGaps: true };
}
function chartOpts({ y, y2, x = 'RPM', light, xMin, xMax }) {
  const tc = light ? '#333' : '#9b9ba6', gc = light ? '#e5e5e5' : '#24242a';
  return {
    responsive: !light, maintainAspectRatio: false, animation: false, normalized: true,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: light ? '#222' : '#d4d4da', boxWidth: 18, boxHeight: 2, font: { size: 11 } } },
      tooltip: { backgroundColor: 'rgba(20,20,24,.95)', borderColor: '#3a3a44', borderWidth: 1, titleColor: '#fff', bodyColor: '#e4e4e7', padding: 10, callbacks: {
        title: it => it.length ? (x === 'RPM' ? 'RPM ' + Math.round(it[0].parsed.x) : it[0].label) : '',
        label: c => ` ${c.dataset.label}: ${c.dataset._fmt ? c.dataset._fmt(c.parsed.y) : (isNum(c.parsed.y) ? c.parsed.y.toFixed(2) : '—')}` } },
      zoom: light ? undefined : { limits: { x: { min: 'original', max: 'original' } }, pan: { enabled: true, mode: 'x' }, zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' } }
    },
    scales: {
      x: x === 'RPM' ? { type: 'linear', min: xMin, max: xMax, title: { display: true, text: 'RPM', color: tc }, ticks: { color: tc, maxTicksLimit: 8 }, grid: { color: gc } } : { type: 'category', ticks: { color: tc }, grid: { color: gc } },
      y: { title: { display: !!y, text: y, color: tc }, ticks: { color: tc }, grid: { color: gc } },
      y2: { display: !!y2, position: 'right', title: { display: !!y2, text: y2, color: tc }, ticks: { color: tc }, grid: { drawOnChartArea: false } }
    }
  };
}
function addChart(page, canvas, cfg) { if(page==='graphs')cfg.plugins=[{id:'rpmFlags',afterDatasetsDraw(chart){
    const {ctx,chartArea:a,scales:{x}}=chart;
    ctx.save();ctx.setLineDash([4,3]);
    for(const f of ST.markers||[]){
      const u=x.getPixelForValue(f.rpm);if(u<a.left||u>a.right)continue;
      ctx.strokeStyle=f.sev==='red'?'#ff525c':'#f59e0b';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(u,a.top);ctx.lineTo(u,a.bottom);ctx.stroke();
    }
    ctx.restore();
  }}];
  const c = new Chart(canvas, cfg); (ST.charts[page] = ST.charts[page] || []).push(c); return c; }
function lazyChart(page, box, build) {
  ST._io = ST._io || {};
  if (!('IntersectionObserver' in window)) { build(); return; }
  if (!ST._io[page] || ST._io[page]._dead) { ST._io[page] = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target._build) { const b = e.target._build; e.target._build = null; b(); ST._io[page].unobserve(e.target); } }), { rootMargin: '300px' }); }
  box._build = build; ST._io[page].observe(box);
}

/* ---------- Graphs ---------- */
const GRAPHS = [
  { id: 'boost', t: 'Boost actual vs target', y: () => 'Boost [' + bUnit() + ']', ds: [['boost_act'], ['boost_tgt'], ['boost_mani'], ['boost_dev_log']], need: ['boost_act'] },
  { id: 'ewg', t: 'Wastegate: WGDC en EWG-positie', y: () => 'WGDC [%]', y2: () => 'EWG-positie [mm]', ds: [['wgdc'], ['ewg', 'y2']], need: [], any: ['ewg'] },
  { id: 'wgdc', t: 'WGDC vs RPM', y: () => 'WGDC [%]', y2: () => 'Boost [' + bUnit() + ']', ds: [['wgdc'], ['boost_act', 'y2'], ['boost_tgt', 'y2']], need: ['wgdc'] },
  { id: 'ign', t: 'Ignition timing per cilinder', y: () => 'Ontsteking [°]', cyl: 'ign_cyl', alt: 'ign_avg', need: [] },
  { id: 'corr', t: 'Timing corrections per cilinder', y: () => 'Correctie [°]', cyl: 'cor_cyl', need: [] },
  { id: 'lambda', t: 'AFR / Lambda actual vs target', y: () => lUnit() === 'AFR' ? 'AFR' : 'Lambda [λ]', ds: [['lambda_act'], ['lambda_act2'], ['lambda_tgt']], need: ['lambda_act'] },
  { id: 'fuel', t: 'Fuel rail pressure (HPFP) en LPFP', y: () => 'Rail pressure [bar]', y2: () => 'LPFP [bar]', ds: [['hpfp_act'], ['hpfp_tgt'], ['lpfp_act', 'y2'], ['lpfp_tgt', 'y2']], need: [], any: ['hpfp_act', 'lpfp_act'] },
  { id: 'temps', t: 'IAT en temperaturen', y: () => 'Temperatuur [°C]', ds: [['iat'], ['cat'], ['coolant'], ['oil'], ['amb_temp']], need: [], any: ['iat', 'cat', 'coolant', 'oil'] },
  { id: 'airmass', t: 'Air mass vs RPM', y: () => 'Luchtmassa [kg/h]', ds: [['airmass']], need: ['airmass'] },
  { id: 'load', t: 'Engine load vs RPM', y: () => 'Load [%]', y2: () => 'Gasklep / pedaal [%]', ds: [['load_act'], ['load_req'], ['throttle', 'y2'], ['pedal', 'y2']], need: ['load_act'] },
  { id: 'torque', t: 'Calculated torque vs RPM', y: () => 'Koppel [Nm]', y2: () => 'Torque limit', ds: [['torque'], ['torque_lim_idx', 'y2'], ['torque_lim', 'y2']], need: ['torque'] },
  { id: 'egt', t: 'Uitlaatgastemperatuur (berekend door DME)', y: () => 'EGT [°C]', ds: [['egt']], need: ['egt'] }
];
function graphDatasets(g, s, scatter) {
  const out = [];
  if (g.cyl) {
    CYL.forEach((n, i) => { const k = g.cyl + n; if (has(s, k)) out.push(mkDS(s, k, { color: CYLC[i], label: 'Cil. ' + n, scatter })); });
    if (!out.length && g.alt && has(s, g.alt)) out.push(mkDS(s, g.alt, { scatter }));
  } else g.ds.forEach(([k, ax]) => { if (has(s, k)) out.push(mkDS(s, k, { axis: ax, scatter })); });
  return out;
}
function graphMissing(g, d) {
  if (g.cyl) { const any = CYL.some(n => has(d, g.cyl + n)) || (g.alt && has(d, g.alt)); return any ? null : (g.cyl === 'ign_cyl' ? 'Ignition timing (per cilinder)' : 'Timing corrections per cilinder'); }
  const m = g.need.filter(k => !has(d, k)).map(k => P[k].l);
  if (g.any && !g.any.some(k => has(d, k))) m.push(g.any.map(k => P[k].l).join(' / '));
  if (!has(d, 'rpm')) m.push('RPM');
  return m.length ? m.join(', ') : null;
}
RENDER.graphs = async el => {
  const L = ST.activeId ? await getLog(ST.activeId) : null;
  if (!L) { el.innerHTML = '<h2>Graphs</h2>' + noLogCard(); bindCommon(el); return; }
  const full = L.rec.graphFull === true; const pull = full ? null : curPull(L);
  const s = pullSlice(L, pull); const scatter = !pull;
  const avail = Object.keys(P).filter(k => k !== 'time' && k !== 'rpm' && has(L.data, k));
  ST.custom = (ST.custom || []).filter(k => avail.includes(k));
  if (!ST.custom.length) ST.custom = ['boost_act', 'wgdc', 'iat'].filter(k => avail.includes(k));
  let h = `<h2>Graphs</h2><div class="card"><div class="row"><div style="flex:1;min-width:200px">${L.pulls.length ? pullSelect(L, 'gPull') : ''}</div>
    <label class="row small" style="gap:6px"><input type="checkbox" id="gFull" ${full ? 'checked' : ''}> Volledige log (scatter)</label>
    <select id="gUnit" class="mapsel" style="width:auto"><option value="bar" ${bUnit() === 'bar' ? 'selected' : ''}>Boost in bar</option><option value="psi" ${bUnit() === 'psi' ? 'selected' : ''}>Boost in psi</option></select>
    <select id="gLam" class="mapsel" style="width:auto"><option value="afr" ${lUnit() === 'AFR' ? 'selected' : ''}>Mengsel in AFR</option><option value="lambda" ${lUnit() === 'λ' ? 'selected' : ''}>Mengsel in λ</option></select></div>
    <p class="small mut" style="margin:8px 0 0">Knijp om in te zoomen, sleep horizontaal om te verschuiven, tik voor exacte waarden. Doorgetrokken = gemeten, gestreept = target.</p></div>`;
  ST.markers=pull?findingsOf(L,pull).filter(f=>['red','orange'].includes(f.sev)&&isNum(f.rpm)):[];
  if(ST.markers.length)h+=`<div class="notice small">${ST.markers.map(f=>`<span style="color:var(--${f.sev==='red'?'bad':'warn'})">┊ ${fmtInt(f.rpm)} rpm</span> · ${esc(f.title)}`).join('<br>')}</div>`;
  h += replayHTML(L, full ? null : pull);
  h += `<div class="card"><div class="chead"><h4>Parameters combineren</h4><button class="btn sm" data-reset="custom">Reset zoom</button></div><div class="chips" id="cChips" style="margin-bottom:10px">${avail.map(k => `<span class="chip ${ST.custom.includes(k) ? 'on' : ''}" data-k="${k}">${esc(P[k].l)}</span>`).join('')}</div><div class="chartbox"><canvas id="cv-custom"></canvas></div><div class="legend-note" id="cNote"></div></div>`;
  GRAPHS.forEach(g => {
    const miss = graphMissing(g, s);
    h += `<div class="card"><div class="chead"><h4>${esc(g.t)}</h4>${miss ? '' : `<button class="btn sm" data-reset="${g.id}">Reset zoom</button>`}</div>` + (miss ? `<div class="notice small" style="margin:0">Niet beschikbaar in deze log — ontbrekend: ${esc(miss)}</div>` : `<div class="chartbox" data-g="${g.id}"><canvas id="cv-${g.id}"></canvas></div>`) + '</div>';
  });
  h += corrCardHTML(L, s);
  el.innerHTML = h;
  bindPullSelect(el, L, 'gPull');
  bindReplay(el, L, full ? null : pull);
  $('#gFull', el).onchange = async e => { L.rec.graphFull = e.target.checked; await saveRec(L.rec); refresh(); };
  $('#gUnit', el).onchange = async e => { ST.settings.boostUnit = e.target.value; await saveSettings(); refresh(); };
  $('#gLam', el).onchange = async e => { ST.settings.lambdaUnit = e.target.value; await saveSettings(); refresh(); };
  const charts = {};
  const drawCustom = () => {
    if (charts.custom) { charts.custom.destroy(); ST.charts.graphs = ST.charts.graphs.filter(c => c !== charts.custom); }
    const units = [...new Set(ST.custom.map(unitFor))];
    const ds = ST.custom.map((k, i) => mkDS(s, k, { axis: units.indexOf(unitFor(k)) === 0 ? 'y' : 'y2', color: LOGC[i % LOGC.length], scatter }));
    $('#cNote', el).textContent = units.length > 2 ? `Let op: ${units.length} verschillende eenheden — alle eenheden behalve “${units[0]}” staan op de rechteras.` : '';
    charts.custom = addChart('graphs', $('#cv-custom', el), { type: 'line', data: { datasets: ds }, options: chartOpts({ y: units[0] ? '[' + units[0] + ']' : '', y2: units.slice(1).map(u => '[' + u + ']').join(' ') }) });
  };
  $$('#cChips .chip', el).forEach(c => c.onclick = () => {
    const k = c.dataset.k; const i = ST.custom.indexOf(k);
    if (i >= 0) ST.custom.splice(i, 1); else { if (ST.custom.length >= 6) { toast('Maximaal 6 parameters tegelijk'); return; } ST.custom.push(k); }
    c.classList.toggle('on', i < 0); drawCustom();
  });
  drawCustom();
  GRAPHS.forEach(g => {
    const box = $(`.chartbox[data-g="${g.id}"]`, el); if (!box) return;
    lazyChart('graphs', box, () => { const ds = graphDatasets(g, s, scatter); charts[g.id] = addChart('graphs', $('#cv-' + g.id, el), { type: 'line', data: { datasets: ds }, options: chartOpts({ y: g.y(), y2: g.y2 && ds.some(d => d.yAxisID === 'y2') && g.y2() }) }); });
  });
  $$('[data-reset]', el).forEach(b => b.onclick = () => { const c = charts[b.dataset.reset]; if (c && c.resetZoom) c.resetZoom(); });
  bindCorr(el, L, s);
};

/* ---------- Power estimation ---------- */
RENDER.power = async el => {
  const L = ST.activeId ? await getLog(ST.activeId) : null;
  if (!L) { el.innerHTML = '<h2>Power Estimation</h2>' + noLogCard(); bindCommon(el); return; }
  const pull = curPull(L), pw = powerOf(L, pull), prof = profileOf(L.rec), dy = L.rec.dyno || {};
  let h = `<h2>Power Estimation</h2><div class="card"><div class="row"><div style="flex:1;min-width:0"><b>${esc(L.rec.version)}</b> <span class="mut small">${esc(L.rec.name)}</span></div></div><div style="margin-top:8px">${pullSelect(L, 'pPull')}</div>
    ${pull && !has(L.data, 'amb_temp') ? `<div class="row small" style="margin-top:8px;gap:8px"><span class="mut">Buitentemperatuur tijdens de log:</span><input type="number" step="0.5" id="pAmb" class="mapsel" style="width:90px" value="${esc(L.rec.ambientTemp)}" placeholder="°C"><span class="mut">${L.rec.ambientTemp === '' || L.rec.ambientTemp == null ? 'niet ingevuld — nu wordt de IAT gebruikt' : '°C'}</span></div>` : ''}${pull ? `<div class="row small" style="margin-top:8px;gap:8px"><span class="mut">Versnelling van deze pull:</span>${isNum(pull.gear) ? `<b>${ord(pull.gear)}</b> <span class="mut">(${pull.gearEst ? 'geschat uit snelheid' : 'uit de log'})</span>` : `<select id="pGear" class="mapsel" style="width:auto"><option value="">onbekend — kies</option>${gearRatiosOf(prof).map((r, i) => `<option value="${i + 1}" ${+L.rec.manualGear === i + 1 ? 'selected' : ''}>${ord(i + 1)} (${r})</option>`).join('')}</select>`}</div>` : ''}</div>`;
  if (pw.ok && pw.partial) h += `<div class="notice warn"><b>Let op: dit is niet je piekvermogen.</b><br><span class="small">${esc(pw.notes[0].replace(/^Dit is NIET het piekvermogen van de auto:\s*/, '').replace(/^./, c => c.toUpperCase()))}</span></div>`;
  if (pw.ok && pw.methods[0].id === 'ecu' && !pw.methods.find(m => m.id === 'vdyno')) h += `<div class="notice small">Alleen het ECU-koppel is beschikbaar. ${isNum(pull && pull.gear) || +L.rec.manualGear ? '' : 'Kies hierboven de versnelling van de pull: dan berekent de app het vermogen ook uit de echte acceleratie (virtuele dyno), wat bij getunede auto’s meestal veel betrouwbaarder is.'}</div>`;
  if (!pw.ok) {
    h += `<div class="notice bad"><b>Onvoldoende gegevens voor een betrouwbare vermogensschatting.</b>${pw.notes.length ? '<ul class="small" style="margin:6px 0 0;padding-left:18px">' + pw.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>' : ''}<p class="small" style="margin:6px 0 0">Vereist: ECU calculated torque + RPM, óf voertuigsnelheid + tijd (≥ 4 Hz) tijdens een vollast-pull in één versnelling. Er wordt nooit vermogen afgeleid uit alleen boost of luchtmassa.</p></div>`;
  } else {
    const m0 = pw.methods[0];
    h += `<div class="card accent"><h3>Resultaat</h3><div class="kpis">
      <div class="kpi"><span>Geschat motorvermogen</span><b>${fmtInt(m0.peakHp)} pk</b><i>± ${fmtInt(m0.peakHp * m0.unc)} pk · @ ${fmtInt(m0.peakHpRpm)} rpm</i></div>
      <div class="kpi"><span>Geschat wielvermogen</span><b>${fmtInt(m0.peakWhp)} whp</b><i>± ${fmtInt(m0.peakWhp * m0.unc)} · verlies ${prof.drivetrainLoss}%</i></div>
      <div class="kpi"><span>Geschat koppel</span><b>${fmtInt(m0.peakNm)} Nm</b><i>± ${fmtInt(m0.peakNm * m0.unc)} · @ ${fmtInt(m0.peakNmRpm)} rpm</i></div>
      <div class="kpi"><span>Onzekerheidsmarge</span><b>± ${(m0.unc * 100).toFixed(0)}%</b><i>${esc(m0.kind)}</i></div></div>
      <p class="small mut" style="margin:10px 0 0">Primaire methode: ${esc(m0.name)}. Waarden hierboven zijn <b>ongecorrigeerd</b>.</p><div class="row" style="margin-top:10px"><button class="btn sm pri" id="dynoBtn">📈 Dyno-sheet maken</button></div></div>`;
    h+=scenarioHTML(m0,prof,pw,L);
    if (pw.cf) h += `<div class="card"><h3>Weercorrectie (${esc(pw.cf.name)})</h3><div class="kpis">
      <div class="kpi"><span>Motor gecorrigeerd</span><b>${fmtInt(m0.peakHpC)} pk</b><i>ongecorrigeerd ${fmtInt(m0.peakHp)} pk</i></div>
      <div class="kpi"><span>Wiel gecorrigeerd</span><b>${fmtInt(m0.peakWhpC)} whp</b><i>ongecorrigeerd ${fmtInt(m0.peakWhp)}</i></div>
      <div class="kpi"><span>Koppel gecorrigeerd</span><b>${fmtInt(m0.peakNmC)} Nm</b></div>
      <div class="kpi"><span>Correctiefactor</span><b>${pw.cf.cf.toFixed(3)}</b><i>${pw.cf.cf >= 1 ? '+' : ''}${((pw.cf.cf - 1) * 100).toFixed(1)}%</i></div></div>
      <dl class="kv" style="margin-top:10px"><dt>Luchtdruk</dt><dd>${pw.cf.pHpa.toFixed(0)} hPa (${esc(pw.cf.pSrc)})</dd><dt>Temperatuur</dt><dd>${pw.cf.tC.toFixed(1)} °C (${esc(pw.cf.tSrc)})</dd><dt>Formule</dt><dd>${pw.cf.std === 'sae' ? 'CF = 1,18 × (990 / p) × √((T + 273) / 298) − 0,18' : 'CF = (1013 / p) × √((T + 273) / 293)'}</dd></dl>
      <div class="notice small" style="margin:10px 0 0">Rekent het vermogen om naar standaardcondities, zodat pulls op verschillende dagen eerlijker te vergelijken zijn. Deze normen zijn bedoeld voor motoren zonder turbo; een turbomotor compenseert deels zelf voor luchtdruk en temperatuur, dus de correctie kan bij jouw auto te groot zijn. Luchtvochtigheid wordt niet meegenomen. Wijzig de norm onder Settings.</div></div>`;
    h += `<div class="card"><div class="chead"><h4>Vermogens- en koppelcurve</h4><button class="btn sm" id="pReset">Reset zoom</button></div><div class="chartbox"><canvas id="cv-power"></canvas></div><div class="legend-note">Gearceerde band = onzekerheidsmarge van de primaire methode.</div></div>`;
    pw.methods.forEach(m => h += `<div class="card"><h3>${m.id === 'ecu' ? 'ECU-koppel (wat de DME rapporteert)' : 'Virtuele dyno (uit de acceleratie)'}${m === pw.methods[0] ? ' — primair' : ' — ter vergelijking'}</h3>
      <dl class="kv"><dt>Type</dt><dd>${m.id === 'ecu' ? 'Rekenmodel van de DME, geen meting' : 'Natuurkundig berekend uit gemeten toerental en tijd'}</dd><dt>Piek motor</dt><dd>${fmtInt(m.peakHp)} pk @ ${fmtInt(m.peakHpRpm)} rpm</dd><dt>Piek wiel</dt><dd>${fmtInt(m.peakWhp)} whp</dd><dt>Piek koppel</dt><dd>${fmtInt(m.peakNm)} Nm @ ${fmtInt(m.peakNmRpm)} rpm</dd><dt>Onzekerheid</dt><dd>± ${(m.unc * 100).toFixed(0)}%</dd></dl>
      <p class="small" style="margin:10px 0 4px"><b>Berekeningsmethode:</b> ${esc(m.desc)}</p><div class="notice warn small" style="margin:6px 0 0">${esc(m.warn)}</div></div>`);
    { const nn = pw.partial ? pw.notes.slice(1) : pw.notes; if (nn.length) h += `<div class="notice small">${nn.map(esc).join('<br><br>')}</div>`; }
  }

  h += `<div class="card"><h3>Rollenbankvermogen (gemeten)</h3><p class="small mut" style="margin-top:0">Voer hier een echte rollenbankmeting in. Deze waarden worden apart weergegeven en nooit verward met schattingen.</p>
    <div class="fg"><label class="f"><span>Motorvermogen (pk)</span><input type="number" id="dyHp" value="${esc(dy.hp || '')}"></label><label class="f"><span>Wielvermogen (whp)</span><input type="number" id="dyWhp" value="${esc(dy.whp || '')}"></label>
    <label class="f"><span>Koppel (Nm)</span><input type="number" id="dyNm" value="${esc(dy.nm || '')}"></label><label class="f"><span>Datum meting</span><input type="date" id="dyDate" value="${esc(dy.date || '')}"></label></div>
    <label class="f"><span>Rollenbank / correctienorm</span><input type="text" id="dyNote" value="${esc(dy.note || '')}" placeholder="bijv. Dynojet, DIN 70020"></label>
    <div class="row"><span class="sp"></span><button class="btn pri" id="dySave">Opslaan</button></div>
    ${(dy.hp || dy.whp) && pw.ok ? `<div class="notice small" style="margin-top:10px">Verschil schatting vs. rollenbank: ${dy.hp ? `motor ${((pw.methods[0].peakHp - dy.hp) / dy.hp * 100).toFixed(1)}%` : ''} ${dy.whp ? ` · wiel ${((pw.methods[0].peakWhp - dy.whp) / dy.whp * 100).toFixed(1)}%` : ''}</div>` : ''}</div>`;
  if (pw.ok) h += await avgPullsHTML(L, pull);
  h += hwCapacityHTML(L, pull);
  h += fuelHeadroomHTML(L, pull);
  h += await fuelFlowHTML(L, pull);
  h += `<div class="notice small">Aannames voor de berekening (instelbaar onder Settings → Voertuigprofiel): massa ${prof.mass} kg, Cd ${prof.cd}, frontaal oppervlak ${prof.frontal} m², rolweerstand ${prof.crr} (stijgt met snelheid), luchtdichtheid ${pw.rho ? pw.rho.toFixed(3) + ' kg/m³ (uit de log berekend)' : 'automatisch'}, aandrijflijnverlies ${prof.drivetrainLoss}%, eindoverbrenging ${prof.finalDrive}.</div>`;
  el.innerHTML = h;
  for(const id of ['cal','uncal']) {const b=$('#'+id,el);if(b)b.onclick=()=>setCalibration(prof,L,pw.methods[0],id==='uncal');}
  bindPullSelect(el, L, 'pPull'); bindAvgPulls(el, L);
  const pa = $('#pAmb', el); if (pa) pa.onchange = async () => { L.rec.ambientTemp = pa.value; await saveRec(L.rec); L._p = {}; refresh(); };
  const pg = $('#pGear', el); if (pg) pg.onchange = async () => { L.rec.manualGear = pg.value ? +pg.value : ''; await saveRec(L.rec); L._p = {}; refresh(); };
  const db_ = $('#dynoBtn', el); if (db_) db_.onclick = () => dynoSheet(L);
  $('#dySave', el).onclick = async () => { L.rec.dyno = { hp: $('#dyHp', el).value, whp: $('#dyWhp', el).value, nm: $('#dyNm', el).value, date: $('#dyDate', el).value, note: $('#dyNote', el).value }; await saveRec(L.rec); toast('Rollenbankmeting opgeslagen'); refresh(); };
  if (pw.ok) {
    const c = addChart('power', $('#cv-power', el), powerChartCfg(pw, L.rec.dyno, false));
    $('#pReset', el).onclick = () => c.resetZoom && c.resetZoom();
  }
};
function powerChartCfg(pw, dy, light) {
  const ds = []; const m0 = pw.methods[0];
  const P_ = (m, key) => m.pts.map(p => ({ x: p.rpm, y: p[key] }));
  ds.push({ label: `± ${(m0.unc * 100).toFixed(0)}%`, data: m0.pts.map(p => ({ x: p.rpm, y: p.hp * (1 + m0.unc) })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(227,18,27,.0)', fill: false, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' pk' });
  ds.push({ label: 'onzekerheid', data: m0.pts.map(p => ({ x: p.rpm, y: p.hp * (1 - m0.unc) })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(227,18,27,.16)', fill: '-1', yAxisID: 'y', _fmt: v => v.toFixed(0) + ' pk' });
  pw.methods.forEach((m, i) => {
    const c = i === 0 ? '#e3121b' : '#38bdf8';
    ds.push({ label: `pk motor (${m.id === 'ecu' ? 'ECU-koppel' : 'virtuele dyno'})`, data: P_(m, 'hp'), borderColor: c, backgroundColor: c, borderWidth: 2.2, pointRadius: 0, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' pk' });
    if (m.id !== 'ecu') ds.push({ label: `whp (${m.id === 'ecu' ? 'ECU-koppel' : 'virtuele dyno'})`, data: P_(m, 'whp'), borderColor: c, backgroundColor: c, borderWidth: 1.4, borderDash: [5, 4], pointRadius: 0, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' whp' });
    ds.push({ label: `Nm (${m.id === 'ecu' ? 'ECU-koppel' : 'virtuele dyno'})`, data: P_(m, 'nm'), borderColor: i === 0 ? '#f59e0b' : '#a78bfa', backgroundColor: i === 0 ? '#f59e0b' : '#a78bfa', borderWidth: 1.8, pointRadius: 0, yAxisID: 'y2', _fmt: v => v.toFixed(0) + ' Nm' });
  });
  if (pw.cf) ds.push({ label: `pk gecorrigeerd (${pw.cf.name})`, data: m0.pts.map(p => ({ x: p.rpm, y: p.hpC })), borderColor: '#22c55e', backgroundColor: '#22c55e', borderWidth: 1.8, borderDash: [3, 3], pointRadius: 0, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' pk (gecorr.)' });
  const o = chartOpts({ y: 'Vermogen [pk / whp]', y2: 'Koppel [Nm]', light });
  o.plugins.legend.labels.filter = it => it.text !== 'onzekerheid';
  if (dy && (dy.hp || dy.whp)) {
    const xs = m0.pts.map(p => p.rpm); const x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (dy.hp) ds.push({ label: `Rollenbank ${dy.hp} pk (gemeten)`, data: [{ x: x0, y: +dy.hp }, { x: x1, y: +dy.hp }], borderColor: '#22c55e', borderDash: [2, 3], borderWidth: 1.5, pointRadius: 0, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' pk (rollenbank)' });
    if (dy.whp) ds.push({ label: `Rollenbank ${dy.whp} whp (gemeten)`, data: [{ x: x0, y: +dy.whp }, { x: x1, y: +dy.whp }], borderColor: '#86efac', borderDash: [2, 3], borderWidth: 1.5, pointRadius: 0, yAxisID: 'y', _fmt: v => v.toFixed(0) + ' whp (rollenbank)' });
  }
  return { type: 'line', data: { datasets: ds }, options: o };
}

/* ---------- Comparison engine ---------- */
const CMP_METRICS = [
  { k: 'boost_act', l: 'Boost actual', u: 'bar', dir: 0, tol: 0.03, d: 2 },
  { k: 'boost_tgt', l: 'Boost target', u: 'bar', dir: 0, tol: 0.03, d: 2 },
  { k: 'boost_dev', l: 'Boost deviation |act − target|', u: 'bar', dir: -1, tol: 0.02, d: 2, derive: s => has(s, 'boost_act') && has(s, 'boost_tgt') ? s.boost_act.map((v, i) => Math.abs(v - s.boost_tgt[i])) : null },
  { k: 'wgdc', l: 'WGDC', u: '%', dir: 0, tol: 2, d: 1 },
  { k: 'airmass', l: 'Air mass', u: 'kg/h', dir: 1, tolPct: 2, d: 0 },
  { k: 'ign_mean', l: 'Ignition timing (gem. cil.)', u: '°', dir: 0, tol: 0.3, d: 2, derive: s => { const ik = ignKeysOf(s); if (ik.length) return Float64Array.from({ length: s._n }, (_, i) => mean(ik.map(k => s[k][i]))); return has(s, 'ign_avg') ? s.ign_avg : null; } },
  ...CYL.map(n => ({ k: 'ign_cyl' + n, l: `Ignition timing cil. ${n}`, u: '°', dir: 0, tol: 0.3, d: 2, sub: true })),
  { k: 'corr_worst', l: 'Timing corrections (slechtste cil.)', u: '°', dir: 1, tol: 0.3, d: 2, stat: 'min', derive: s => { const ck = corrKeysOf(s); return ck.length ? Float64Array.from({ length: s._n }, (_, i) => Math.min(...ck.map(k => isNum(s[k][i]) ? s[k][i] : 0))) : null; } },
  { k: 'lambda_act', l: 'Lambda actual', u: 'λ', dir: 0, tol: 0.01, d: 3 },
  { k: 'afr_act', l: 'AFR actual', u: 'AFR', dir: 0, tol: 0.15, d: 2, derive: s => has(s, 'lambda_act') ? s.lambda_act.map(v => v * stoich()) : null },
  { k: 'lambda_dev', l: 'Lambda afwijking |act − target|', u: 'λ', dir: -1, tol: 0.005, d: 3, derive: s => has(s, 'lambda_act') && has(s, 'lambda_tgt') ? s.lambda_act.map((v, i) => Math.abs(v - s.lambda_tgt[i])) : null },
  { k: 'hpfp_act', l: 'Fuel rail pressure (min.)', u: 'bar', dir: 1, tolPct: 3, d: 0, stat: 'min' },
  { k: 'lpfp_act', l: 'LPFP pressure (min.)', u: 'bar', dir: 1, tol: 0.15, d: 2, stat: 'min' },
  { k: 'iat', l: 'IAT', u: '°C', dir: -1, tol: 2, d: 1 },
  { k: 'load_act', l: 'Engine load', u: '%', dir: 1, tolPct: 2, d: 1 },
  { k: 'torque', l: 'Calculated torque', u: 'Nm', dir: 1, tolPct: 2, d: 0 },
  { k: 'power', l: 'Vermogensschatting (motor, gecorrigeerd indien mogelijk)', u: 'pk', dir: 1, tolPct: 2, d: 0, power: true }
];
function seriesFor(L, pull, m) {
  const s = pullSlice(L, pull); let a;
  if (m.power) { const pw = powerOf(L, pull); if (!pw.ok) return null; const meth = pw.methods[0]; return { series: meth.pts.map(p => [p.rpm, isNum(p.hpC) ? p.hpC : p.hp]).sort((x, y) => x[0] - y[0]), method: meth.id + (meth.speedCal ? '+snelheid' : '') + (pw.cf ? pw.cf.std : '') }; }
  a = m.derive ? m.derive(s) : (has(s, m.k) ? s[m.k] : null);
  if (!a || !has(s, 'rpm')) return null;
  return { series: rpmSeries(s.rpm, a) };
}
function ambTempOf(L, pull) { if (has(L.data, 'amb_temp')) return pullStats(L, pull).amb_temp.avg; const v = parseFloat(L.rec.ambientTemp); return isNum(v) ? v : NaN; }
function comparability(B, bp, L, lp) {
  const T = ST.settings.th; const r = []; let lvl = 0; const up = (l, txt) => { lvl = Math.max(lvl, l); r.push({ l, txt }); };
  if(B.rec.profileId!==L.rec.profileId || synthetic(B.rec)!==synthetic(L.rec))up(2,'Andere bron of ander profiel');
  if (!bp || !lp) { up(2, 'Geen vollast-pull in ' + (!bp ? 'basislog' : 'deze log')); return { level: 2, reasons: r, lo: NaN, hi: NaN }; }
  const lo = Math.max(bp.rpmStart, lp.rpmStart), hi = Math.min(bp.rpmEnd, lp.rpmEnd), ov = hi - lo;
  if (ov < T.cmpOverlapBad) up(2, `RPM-overlap slechts ${fmtInt(Math.max(0, ov))} rpm`); else if (ov < T.cmpOverlap) up(1, `Beperkte RPM-overlap (${fmtInt(ov)} rpm)`); else r.push({ l: 0, txt: `RPM-overlap ${fmtInt(lo)}–${fmtInt(hi)} rpm` });
  if (isNum(bp.gear) && isNum(lp.gear)) { if (bp.gear !== lp.gear) up(2, `Andere versnelling (${ord(bp.gear)} vs ${ord(lp.gear)})`); else r.push({ l: 0, txt: `Zelfde versnelling (${ord(lp.gear)})${bp.gearEst || lp.gearEst ? ' — geschat' : ''}` }); }
  else up(1, 'Versnelling onbekend in één of beide logs');
  const fb = (B.rec.fuel || '').trim().toLowerCase(), fl = (L.rec.fuel || '').trim().toLowerCase();
  const eth=x=>has(x.data,'ethanol')?percentile(Array.from(x.data.ethanol),.5):NaN;
  if((isNum(eth(B))||isNum(eth(L))) && Math.round(eth(B))!==Math.round(eth(L)))up(1,'Ethanolkanaal verschilt of ontbreekt');
  if (fb && fl && fb !== fl) up(1, `Andere brandstof (${B.rec.fuel} vs ${L.rec.fuel})`);
  const tb = (profileOf(B.rec).transmission || ''), tl = (profileOf(L.rec).transmission || '');
  if (tb && tl && tb !== tl) up(2, `Andere versnellingsbak (${tb} vs ${tl})`);
  if (has(B.data, 'iat') && has(L.data, 'iat')) {
    const ib = pullStats(B, bp).iat.start, il = pullStats(L, lp).iat.start, d = Math.abs(ib - il);
    if (d > T.cmpIatBad) up(2, `IAT bij start verschilt ${d.toFixed(0)} °C`); else if (d > T.cmpIat) up(1, `IAT bij start verschilt ${d.toFixed(0)} °C`); else r.push({ l: 0, txt: `IAT vergelijkbaar (Δ ${d.toFixed(1)} °C)` });
  } else up(1, 'IAT ontbreekt in één of beide logs');
  const ab = ambTempOf(B, bp), al = ambTempOf(L, lp);
  if (isNum(ab) && isNum(al)) { const d = Math.abs(ab - al); if (d > T.cmpAmbBad) up(2, `Omgevingstemperatuur verschilt ${d.toFixed(0)} °C`); else if (d > T.cmpAmb) up(1, `Omgevingstemperatuur verschilt ${d.toFixed(0)} °C`); else r.push({ l: 0, txt: `Omgevingstemperatuur vergelijkbaar (Δ ${d.toFixed(1)} °C)` }); }
  else r.push({ l: 0, txt: 'Omgevingstemperatuur niet bekend (voer handmatig in bij de log voor een betere beoordeling)' });
  if (has(B.data, 'amb_press') && has(L.data, 'amb_press')) { const d = Math.abs(pullStats(B, bp).amb_press.avg - pullStats(L, lp).amb_press.avg); if (d > 0.05) up(1, `Omgevingsdruk verschilt ${(d * 1000).toFixed(0)} mbar`); }
  if (!bp.wot || !lp.wot) up(1, 'Gaspedaal ontbreekt — vollast niet zeker vastgesteld');
  if (has(B.data, 'pedal') && has(L.data, 'pedal')) { const pb = pullStats(B, bp).pedal.avg, pl = pullStats(L, lp).pedal.avg; if (Math.abs(pb - pl) > 8) up(1, `Gemiddelde pedaalstand verschilt (${pb.toFixed(0)}% vs ${pl.toFixed(0)}%)`); }
  return { level: lvl, reasons: r, lo, hi };
}
const CMP_LVL = [['green', 'Eerlijke vergelijking'], ['orange', 'Beperkt vergelijkbaar'], ['red', 'Niet betrouwbaar vergelijkbaar']];
function compareTwo(B, bp, L, lp) {
  const c = comparability(B, bp, L, lp); const step = ST.settings.compareStep || 100;
  const res = { comp: c, rows: [], grid: [] };
  if (!(c.hi > c.lo)) return res;
  const g0 = Math.ceil(c.lo / step) * step, g1 = Math.floor(c.hi / step) * step;
  for (let x = g0; x <= g1; x += step) res.grid.push(x);
  if (res.grid.length < 2) return res;
  CMP_METRICS.forEach(m => {
    const sb = seriesFor(B, bp, m), sl = seriesFor(L, lp, m);
    if (!sb || !sl) { res.rows.push({ m, missing: !sb && !sl ? 'beide' : !sb ? 'basis' : 'deze log' }); return; }
    if (m.power && sb.method !== sl.method) { res.rows.push({ m, missing: /snelheid/.test(sb.method + sl.method) ? 'één log met en één zonder snelheidscorrectie — niet eerlijk te vergelijken' : 'andere berekeningsmethode' }); return; }
    const vb = res.grid.map(x => interp(sb.series, x)), vl = res.grid.map(x => interp(sl.series, x));
    const stat = m.stat || 'mean'; const agg = a => stat === 'min' ? Math.min(...a.filter(isNum)) : mean(a);
    const b = agg(vb), v = agg(vl), pk = [Math.max(...vb.filter(isNum)), Math.max(...vl.filter(isNum))];
    if (!isNum(b) || !isNum(v)) { res.rows.push({ m, missing: 'geen overlap' }); return; }
    const delta = v - b, tol = m.tolPct ? Math.abs(b) * m.tolPct / 100 : m.tol;
    let verdict = Math.abs(delta) <= tol ? 'same' : m.dir === 0 ? 'change' : (delta * m.dir > 0 ? 'better' : 'worse');
    if (m.power && c.level === 2) verdict = 'change';
    res.rows.push({ m, b, v, delta, pct: b ? delta / Math.abs(b) * 100 : NaN, pk, verdict, vb, vl, stat });
  });
  // findings diff
  const key = f => f.key + '|' + f.title.replace(/\(.*\)/, '');
  const fb = findingsOf(B, bp).filter(f => f.sev === 'red' || f.sev === 'orange'), fl = findingsOf(L, lp).filter(f => f.sev === 'red' || f.sev === 'orange');
  const kb = new Set(fb.map(f => f.key)), kl = new Set(fl.map(f => f.key));
  res.gone = fb.filter(f => !kl.has(f.key)); res.added = fl.filter(f => !kb.has(f.key));
  res.persist = fl.filter(f => kb.has(f.key)).map(f => ({ f, prev: fb.find(x => x.key === f.key) }));
  return res;
}
const VERD = { better: ['verdict-better', 'Verbeterd', '▲ Beter'], worse: ['verdict-worse', 'Verslechterd', '▼ Slechter'], same: ['verdict-same', 'Gelijk gebleven', '= Gelijk'], change: ['verdict-change', 'Gewijzigd (neutraal)', '◆ Gewijzigd'] };
function cmpTableHTML(res, light) {
  if (!res.rows.length) return '<p class="mut">Geen overlappend RPM-bereik — er wordt niets vergeleken.</p>';
  const rows = res.rows.filter(r => !r.missing && !(r.m.sub && r.verdict === 'same'));
  const miss = res.rows.filter(r => r.missing && !r.m.sub);
  let h = `<div class="tw"><table><thead><tr><th>Parameter</th><th class="n">Basis</th><th class="n">Deze</th><th class="n">Δ</th><th></th></tr></thead><tbody>`;
  rows.forEach(r => {
    const u = r.m.u, d = r.m.d; const psi = u === 'bar' && r.m.k.startsWith('boost') ? `<div class="mut small">${fmt(r.b * PSI_PER_BAR, 1)} → ${fmt(r.v * PSI_PER_BAR, 1)} psi</div>` : '';
    h += `<tr><td>${esc(r.m.l)} <span class="mut small">${r.stat === 'min' ? 'min.' : 'gem.'} [${esc(u)}]</span>${psi}</td><td class="n">${fmt(r.b, d)}</td><td class="n">${fmt(r.v, d)}</td><td class="n">${r.delta > 0 ? '+' : ''}${fmt(r.delta, d)}${isNum(r.pct) && Math.abs(r.pct) < 1000 ? `<div class="mut small">${r.pct > 0 ? '+' : ''}${r.pct.toFixed(1)}%</div>` : ''}</td><td class="${VERD[r.verdict][0]}" style="white-space:nowrap"><b>${VERD[r.verdict][2]}</b></td></tr>`;
  });
  h += '</tbody></table></div>';
  if (miss.length) h += `<p class="small mut">Niet vergeleken (ontbrekend): ${miss.map(r => `${esc(r.m.l)} (${esc(r.missing)})`).join(', ')}</p>`;
  h += `<p class="small mut">Gemiddelden over het overlappende bereik ${fmtInt(res.grid[0])}–${fmtInt(res.grid[res.grid.length - 1])} rpm (interpolatie per ${ST.settings.compareStep} rpm). “Gewijzigd (neutraal)” = verschil zonder eenduidig beter/slechter (bijv. hogere boost-target is een tunekeuze).</p>`;
  return h;
}
function findDiffHTML(res) {
  let h = '';
  h += `<h4 style="margin-top:12px">Verdwenen afwijkingen (${res.gone.length})</h4>` + (res.gone.length ? res.gone.map(f => `<div class="row" style="padding:4px 0">${badge('green', 'OPGELOST')}<span>${esc(f.title)}</span></div>`).join('') : '<p class="small mut">Geen.</p>');
  h += `<h4 style="margin-top:12px">Nieuwe aandachtspunten (${res.added.length})</h4>` + (res.added.length ? res.added.map(f => `<div class="row" style="padding:4px 0">${badge(f.sev, f.sev === 'red' ? 'ROOD' : 'ORANJE')}<span>${esc(f.title)}${f.rpm ? ` <span class="mut small">@ ${fmtInt(f.rpm)} rpm</span>` : ''}</span></div>`).join('') : '<p class="small mut">Geen.</p>');
  if (res.persist.length) h += `<h4 style="margin-top:12px">Nog steeds aanwezig (${res.persist.length})</h4>` + res.persist.map(p => `<div class="row" style="padding:4px 0">${badge(p.f.sev, p.f.sev === 'red' ? 'ROOD' : 'ORANJE')}<span>${esc(p.f.title)} <span class="mut small">(was ${p.prev.sev === 'red' ? 'rood' : 'oranje'})</span></span></div>`).join('');
  return h;
}
RENDER.compare = async el => {
  if (realLogs().length < 2) { el.innerHTML = `<h2>Log Comparison</h2><div class="card"><div class="empty"><b>Minimaal twee logs nodig</b>Importeer logs van verschillende tuneversies (bijv. Base Map en Custom Tune V1).</div><div class="row" style="justify-content:center"><button class="btn pri" data-act="import">${svg('upload')} CSV importeren</button></div></div>`; bindCommon(el); return; }
  ST.cmp.ids = ST.cmp.ids.filter(id => recById(id)&&!synthetic(recById(id)));
  if (ST.cmp.ids.length < 2) ST.cmp.ids = realLogs().slice(-2).map(l => l.id);
  ST.cmp.ids.sort((a, b) => recById(a).order - recById(b).order);
  if (!ST.cmp.ids.includes(ST.cmp.base)) ST.cmp.base = ST.cmp.ids[0];
  const Ls = []; for (const id of ST.cmp.ids) Ls.push(await getLog(id));
  const B = Ls.find(l => l.id === ST.cmp.base), bp = curPull(B);
  let h = `<h2>Log Comparison</h2><div class="card"><h3>Selecteer logs</h3><div class="loglist">${realLogs().map(l => `<div class="li"><input type="checkbox" data-ci="${l.id}" ${ST.cmp.ids.includes(l.id) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--red)"><div class="meta"><b>${esc(l.version)}</b><span class="mut small">${esc(l.name)} · ${fmtDate(l.logDate)}</span></div>${ST.cmp.ids.includes(l.id) ? `<label class="small row" style="gap:4px"><input type="radio" name="cbase" data-cb="${l.id}" ${l.id === ST.cmp.base ? 'checked' : ''} style="accent-color:var(--red)">basis</label>` : ''}</div>`).join('')}</div>
    <div class="row" style="margin-top:8px"><label class="small row" style="gap:6px;flex:1 1 100%"><input type="checkbox" id="cGear" ${ST.settings.matchGear ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--red)"> Automatisch de pull in dezelfde versnelling als de basislog kiezen</label><span class="small mut" style="flex:1">Volgorde volgt de tuneversie-volgorde (aanpasbaar onder Tuning Progress).</span><button class="btn sm" id="cSave">Vergelijking opslaan</button></div></div>`;
  const results = [];
  Ls.filter(l => l.id !== B.id).forEach((L, i) => {
    const lp = matchPull(L, bp); const res = compareTwo(B, bp, L, lp); results.push({ L, lp, res });
    const [lv, lt] = CMP_LVL[res.comp.level];
    h += `<div class="card accent"><div class="row"><div style="flex:1;min-width:0"><h3 style="margin:0">${esc(B.rec.version)} → ${esc(L.rec.version)}</h3><span class="small mut">${esc(pullLabel(bp))} vs ${esc(pullLabel(lp))}</span></div>${badge(lv, lt)}</div>
      <ul class="small" style="padding-left:18px;margin:10px 0">${res.comp.reasons.map(r => `<li style="color:${r.l === 2 ? 'var(--bad)' : r.l === 1 ? 'var(--warn)' : 'var(--mut)'}">${esc(r.txt)}</li>`).join('')}</ul>
      ${res.comp.level === 2 ? '<div class="notice bad small">De omstandigheden verschillen te veel. Onderstaande verschillen zeggen weinig over de tune zelf — gebruik ze alleen indicatief.</div>' : res.comp.level === 1 ? '<div class="notice warn small">Beperkt vergelijkbaar: houd rekening met de genoemde verschillen bij het interpreteren.</div>' : ''}
      ${cmpTableHTML(res)}${res.grid.length ? findDiffHTML(res) : ''}</div>`;
  });
  const metricsAvail = CMP_METRICS.filter(m => !m.sub && !m.power && results.some(r => r.res.rows.find(x => x.m.k === m.k && !x.missing)));
  if (!metricsAvail.find(m => m.k === ST.cmp.metric) && metricsAvail.length) ST.cmp.metric = metricsAvail[0].k;
  h += `<div class="card"><div class="chead"><h4>Overlay & verschil</h4><button class="btn sm" id="ovReset">Reset zoom</button></div><div class="chips" id="ovMode" style="margin-bottom:8px"><span class="chip ${ST.cmp.mode !== 'abs' ? 'on' : ''}" data-mode="delta">Verschil t.o.v. basis</span><span class="chip ${ST.cmp.mode === 'abs' ? 'on' : ''}" data-mode="abs">Absolute waarden</span></div><div class="chips" id="ovChips" style="margin-bottom:10px">${metricsAvail.map(m => `<span class="chip ${m.k === ST.cmp.metric ? 'on' : ''}" data-m="${m.k}">${esc(m.l)}</span>`).join('')}</div><div class="chartbox"><canvas id="cv-ov"></canvas></div><div id="ovSum"></div><div class="legend-note">Lijnen zijn per ${ST.settings.compareStep} rpm geïnterpoleerd en beperkt tot het gemeenschappelijke bereik van alle geselecteerde logs.</div></div>`;
  const saved = await DB.all('comparisons');
  if (saved.length) h += `<div class="card"><h3>Opgeslagen vergelijkingen</h3>${saved.sort((a, b) => b.date - a.date).map(c => `<div class="li row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:0"><b>${esc(c.name)}</b><div class="mut small">${fmtDate(c.date)} · ${c.ids.length} logs</div></div><button class="btn sm" data-co="${c.id}">Openen</button><button class="iconbtn" data-cd="${c.id}" style="color:#ff8a8a">${svg('del')}</button></div>`).join('')}</div>`;
  el.innerHTML = h;
  $$('[data-ci]', el).forEach(c => c.onchange = () => { const id = c.dataset.ci; if (c.checked) ST.cmp.ids.push(id); else ST.cmp.ids = ST.cmp.ids.filter(x => x !== id); if (ST.cmp.ids.length < 2) { toast('Selecteer minimaal twee logs'); if (!c.checked) ST.cmp.ids.push(id); } refresh(); });
  $$('[data-cb]', el).forEach(c => c.onchange = () => { ST.cmp.base = c.dataset.cb; refresh(); });
  $('#cGear', el).onchange = async e => { ST.settings.matchGear = e.target.checked; await saveSettings(); refresh(); };
  $('#cSave', el).onclick = async () => {
    const name = await askText('Naam voor deze vergelijking:', Ls.map(l => l.rec.version).join(' vs ')); if (!name) return;
    await DB.put('comparisons', { id: uid('cmp'), name, date: Date.now(), ids: [...ST.cmp.ids], base: ST.cmp.base, summary: results.map(r => ({ id: r.L.id, level: r.res.comp.level, rows: r.res.rows.filter(x => !x.missing).map(x => ({ k: x.m.k, b: x.b, v: x.v, verdict: x.verdict })) })) });
    toast('Vergelijking opgeslagen'); refresh();
  };
  $$('[data-co]', el).forEach(b => b.onclick = async () => { const c = await DB.get('comparisons', b.dataset.co); const ids = c.ids.filter(recById); if (ids.length < 2) { toast('Logs van deze vergelijking bestaan niet meer', true); return; } ST.cmp.ids = ids; ST.cmp.base = ids.includes(c.base) ? c.base : ids[0]; refresh(); });
  $$('[data-cd]', el).forEach(b => b.onclick = async () => { if (!await ask('Opgeslagen vergelijking verwijderen?')) return; await DB.del('comparisons', b.dataset.cd); refresh(); });
  // overlay chart: common grid of all selected logs
  let chart;
  const drawOv = () => {
    if (chart) { chart.destroy(); ST.charts.compare = (ST.charts.compare || []).filter(c => c !== chart); }
    const m = CMP_METRICS.find(x => x.k === ST.cmp.metric); if (!m) return;
    const pulls = Ls.map(L => L.id === B.id ? bp : matchPull(L, bp)); if (pulls.some(p => !p)) return;
    const lo = Math.max(...pulls.map(p => p.rpmStart)), hi = Math.min(...pulls.map(p => p.rpmEnd)); const step = ST.settings.compareStep || 100;
    const grid = []; for (let x = Math.ceil(lo / step) * step; x <= hi; x += step) grid.push(x);
    const isB = m.k.startsWith('boost'); const conv = v => isB && bUnit() === 'psi' ? v * PSI_PER_BAR : v; const u = isB ? bUnit() : m.u;
    const series = Ls.map((L, i) => seriesFor(L, pulls[i], m));
    const bi = Ls.findIndex(L => L.id === B.id);
    const delta = ST.cmp.mode !== 'abs';
    const sumEl = $('#ovSum', el);
    if (!delta) {
      sumEl.innerHTML = '';
      const ds = Ls.map((L, i) => { const s = series[i]; const c = LOGC[i % LOGC.length]; return { label: L.rec.version + (L.id === B.id ? ' (basis)' : ''), data: s ? grid.map(x => ({ x, y: conv(interp(s.series, x)) })).filter(p => isNum(p.y)) : [], borderColor: c, backgroundColor: c, borderWidth: L.id === B.id ? 2.6 : 2, pointRadius: 0, _fmt: v => v.toFixed(m.d) + ' ' + u }; });
      chart = addChart('compare', $('#cv-ov', el), { type: 'line', data: { datasets: ds }, options: chartOpts({ y: `${m.l} [${u}]` }) });
      return;
    }
    const sb = series[bi];
    if (!sb) { sumEl.innerHTML = '<p class="small mut">Basislog heeft deze waarde niet.</p>'; return; }
    const tol = m.tolPct ? null : m.tol;
    const good = '#22c55e', bad = '#ef4444';
    const segCol = (c, base) => ctx => { const y = ctx.p1.parsed.y; if (m.dir === 0 || !isNum(y)) return base; const t = tol != null ? conv(tol) : 0; if (Math.abs(y) <= t) return '#9b9ba6'; return y * m.dir > 0 ? good : bad; };
    const ds = [{ label: `${B.rec.version} (basis = 0)`, data: [{ x: grid[0], y: 0 }, { x: grid[grid.length - 1], y: 0 }], borderColor: '#f4f4f5', borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, _fmt: () => '0 (basis)' }];
    const sums = [];
    Ls.forEach((L, i) => {
      if (i === bi || !series[i]) return;
      const c = LOGC[i % LOGC.length];
      const pts = grid.map(x => { const a = interp(series[i].series, x), b0 = interp(sb.series, x); return { x, y: isNum(a) && isNum(b0) ? conv(a) - conv(b0) : NaN }; }).filter(p => isNum(p.y));
      if (!pts.length) return;
      ds.push({ label: `${L.rec.version} − basis`, data: pts, borderColor: c, backgroundColor: c + '22', fill: 'origin', borderWidth: 2.4, pointRadius: 0, segment: { borderColor: segCol(c, c) }, _fmt: v => (v > 0 ? '+' : '') + v.toFixed(m.d) + ' ' + u });
      const mx = pts.reduce((a, b) => b.y > a.y ? b : a), mn = pts.reduce((a, b) => b.y < a.y ? b : a), avg = mean(pts.map(p => p.y));
      sums.push({ L, mx, mn, avg, c });
    });
    chart = addChart('compare', $('#cv-ov', el), { type: 'line', data: { datasets: ds }, options: chartOpts({ y: `Δ ${m.l} [${u}]` }) });
    const f = v => (v > 0 ? '+' : '') + v.toFixed(m.d) + ' ' + u;
    const verdict = v => m.dir === 0 ? '' : Math.abs(v) <= (tol != null ? conv(tol) : 0) ? ' <span class="verdict-same">(gelijk)</span>' : v * m.dir > 0 ? ' <span class="verdict-better">(beter)</span>' : ' <span class="verdict-worse">(slechter)</span>';
    sumEl.innerHTML = sums.length ? `<div class="tw" style="margin-top:10px"><table><thead><tr><th>Versie</th><th class="n">Gem.</th><th class="n">Grootste +</th><th class="n">Grootste −</th></tr></thead><tbody>${sums.map(x => `<tr><td><span class="dot" style="background:${x.c}"></span> ${esc(x.L.rec.version)}</td><td class="n"><b>${f(x.avg)}</b>${verdict(x.avg)}</td><td class="n">${f(x.mx.y)}<div class="mut small">@ ${fmtInt(x.mx.x)} rpm</div></td><td class="n">${f(x.mn.y)}<div class="mut small">@ ${fmtInt(x.mn.x)} rpm</div></td></tr>`).join('')}</tbody></table></div>${m.dir !== 0 ? '<p class="small mut" style="margin:6px 0 0">Lijnkleur: <span class="verdict-better">groen = beter</span>, <span class="verdict-worse">rood = slechter</span>, grijs = gelijk (binnen tolerantie).</p>' : '<p class="small mut" style="margin:6px 0 0">Bij deze waarde is hoger niet per se beter of slechter (tunekeuze).</p>'}` : '';
  };
  $$('#ovChips .chip', el).forEach(c => c.onclick = () => { ST.cmp.metric = c.dataset.m; $$('#ovChips .chip', el).forEach(x => x.classList.toggle('on', x === c)); drawOv(); });
  $$('#ovMode .chip', el).forEach(c => c.onclick = () => { ST.cmp.mode = c.dataset.mode; $$('#ovMode .chip', el).forEach(x => x.classList.toggle('on', x === c)); drawOv(); });
  $('#ovReset', el).onclick = () => chart && chart.resetZoom && chart.resetZoom();
  drawOv();
};

/* ---------- Tuning progress ---------- */
function versionSummary(L) {
  const p = curPull(L); const st = pullStats(L, p); const pw = powerOf(L, p);
  return { L, p, st, pw, boost: st.boost_act ? st.boost_act.max : NaN, boostT: st.boost_tgt ? st.boost_tgt.max : NaN, air: st.airmass ? st.airmass.max : NaN, corr: st.corrWorst, ign: st.ign_avg ? st.ign_avg.avg : NaN, hpfp: st.hpfp_act ? st.hpfp_act.min : NaN, lpfp: st.lpfp_act ? st.lpfp_act.min : NaN, iat: st.iat ? st.iat.max : NaN, amb: ambTempOf(L, p), hp: pw.ok ? (isNum(pw.methods[0].peakHpC) ? pw.methods[0].peakHpC : pw.methods[0].peakHp) : NaN, whp: pw.ok ? (isNum(pw.methods[0].peakWhpC) ? pw.methods[0].peakWhpC : pw.methods[0].peakWhp) : NaN, pwm: pw.ok ? pw.methods[0].id : null };
}
RENDER.progress = async el => {
  if (!ST.logs.length) { el.innerHTML = '<h2>Tuning Progress</h2>' + noLogCard(); bindCommon(el); return; }
  const prof = activeProfile();
  const V = []; for (const r of realLogs()) { try { V.push(versionSummary(await getLog(r.id))); } catch (e) { V.push({ err: e.message, L: { rec: r } }); } }
  let h = `<h2>Tuning Progress — ${esc(prof.turbo)}</h2><div class="card"><h3>Versies beheren</h3><p class="small mut" style="margin-top:0">Wijzig de volgorde met de pijlen; tik op het potlood om een log opnieuw te labelen.</p>${logListHTML(true)}</div>`;
  h += trendTable(V);
  h += `<h3 style="margin-top:18px">Tijdlijn</h3><div class="timeline">`;
  V.forEach(v => {
    const r = v.L.rec;
    if (v.err) { h += `<div class="tl"><div class="card"><b>${esc(r.version)}</b><div class="notice bad small">${esc(v.err)}</div></div></div>`; return; }
    const q = v.L.quality;
    h += `<div class="tl"><div class="card"><div class="row"><div style="flex:1;min-width:0"><div style="font-weight:800;font-size:16px">${esc(r.version)}</div><div class="small mut">${fmtDate(r.logDate)} · ${esc(r.fuel || '—')}</div></div>${badge(q.level, 'Kwaliteit ' + q.label)}</div>
      <div class="kpis" style="margin-top:10px">
      <div class="kpi"><span>Boost piek</span><b style="font-size:15px">${fmt(v.boost, 2)} bar</b><i>${fmt(v.boost * PSI_PER_BAR, 1)} psi · target ${fmt(v.boostT, 2)}</i></div>
      <div class="kpi"><span>Luchtmassa</span><b style="font-size:15px">${fmtInt(v.air)} kg/h</b></div>
      <div class="kpi"><span>Ontsteking</span><b style="font-size:15px">${fmt(v.ign, 1)}°</b><i>slechtste corr. ${fmt(v.corr, 2)}°</i></div>
      <div class="kpi"><span>Fuel rail pressure min.</span><b style="font-size:15px">${fmtInt(v.hpfp)} bar</b><i>LPFP ${fmt(v.lpfp, 2)} bar</i></div>
      <div class="kpi"><span>IAT max</span><b style="font-size:15px">${fmt(v.iat, 0)} °C</b><i>omgeving ${isNum(v.amb) ? fmt(v.amb, 0) + ' °C' : 'onbekend'}</i></div>
      <div class="kpi"><span>Vermogen (schatting)</span><b style="font-size:15px">${isNum(v.hp) ? '≈ ' + fmtInt(v.hp) + ' pk' : '—'}</b><i>${isNum(v.hp) ? `± ${(v.pw.methods[0].unc * 100).toFixed(0)}% · ${v.pwm === 'ecu' ? 'ECU-koppel' : 'virtuele dyno'}` : 'niet betrouwbaar'}</i></div></div>
      <details class="acc" style="margin-top:8px"><summary class="small">Hardwareconfiguratie</summary><pre class="small mut" style="white-space:pre-wrap;margin:6px 0 0;font-family:inherit">${esc(r.hardware || '—')}</pre></details>
      ${r.notes ? `<p class="small mut" style="margin:6px 0 0">${esc(r.notes)}</p>` : ''}</div></div>`;
  });
  h += `</div>`;
  const PC = [
    { id: 'pb', t: 'Boostontwikkeling per tuneversie', y: 'Boost [bar]', ds: [['boost', 'Boost actual (piek)', '#e3121b'], ['boostT', 'Boost target (piek)', '#f4f4f5', true]] },
    { id: 'pa', t: 'Luchtmassaontwikkeling', y: 'kg/h', ds: [['air', 'Luchtmassa (piek)', '#22c55e']] },
    { id: 'pt', t: 'Ontwikkeling timing corrections', y: '°', ds: [['corr', 'Slechtste correctie', '#f59e0b'], ['ign', 'Gem. ontsteking', '#38bdf8']] },
    { id: 'pf', t: 'Ontwikkeling fuel rail pressure', y: 'Rail pressure [bar]', y2: 'LPFP [bar]', ds: [['hpfp', 'Rail pressure min.', '#e3121b'], ['lpfp', 'LPFP min.', '#38bdf8', false, 'y2']] },
    { id: 'pp', t: 'Ontwikkeling geschat vermogen', y: 'pk / whp', ds: [['hp', 'Motor (pk)', '#e3121b'], ['whp', 'Wiel (whp)', '#f59e0b', true]] },
    { id: 'pi', t: 'IAT-ontwikkeling', y: '°C', ds: [['iat', 'IAT max', '#a78bfa']] }
  ];
  const ok = V.filter(v => !v.err);
  PC.forEach(c => h += `<div class="card"><div class="chead"><h4>${c.t}</h4></div><div class="chartbox" style="height:240px"><canvas id="cv-${c.id}"></canvas></div>${c.id === 'pp' ? '<div class="legend-note">Alleen versies met een betrouwbare schatting worden getoond. Verschillende methoden/omstandigheden maken versies onderling beperkt vergelijkbaar.</div>' : ''}</div>`);
  el.innerHTML = h;
  bindLogList(el);
  const labels = ok.map(v => v.L.rec.version);
  PC.forEach(c => {
    const ds = c.ds.map(([k, l, col, dash, ax]) => ({ label: l, data: ok.map(v => isNum(v[k]) ? v[k] : null), borderColor: col, backgroundColor: col, borderDash: dash ? [6, 4] : [], borderWidth: 2, pointRadius: 4, spanGaps: true, yAxisID: ax || 'y', _fmt: x => x.toFixed(k === 'boost' || k === 'boostT' || k === 'corr' || k === 'lpfp' ? 2 : 0) }));
    const o = chartOpts({ y: c.y, y2: c.y2, x: 'cat' }); o.plugins.zoom = undefined;
    addChart('progress', $('#cv-' + c.id, el), { type: 'line', data: { labels, datasets: ds }, options: o });
  });
};

/* ---------- Reports ---------- */
function chartImage(cfg, w = 900, hgt = 400) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt; cv.style.width = w + 'px'; cv.style.height = hgt + 'px';
  const holder = document.createElement('div'); holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${hgt}px`; holder.appendChild(cv); document.body.appendChild(holder);
  cfg.options.devicePixelRatio = 1.5; cfg.options.responsive = false;
  cfg.plugins = [{ id: 'bg', beforeDraw: c => { const x = c.ctx; x.save(); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.restore(); } }];
  let url = ''; try { const ch = new Chart(cv, cfg); url = ch.toBase64Image('image/png'); ch.destroy(); } catch (e) { console.error(e); }
  holder.remove(); return url;
}
function lightDS(ds) { return ds.map(d => Object.assign({}, d, d.borderColor === '#f4f4f5' ? { borderColor: '#111', backgroundColor: '#111' } : {})); }
async function buildReport(L) {
  await earlier(L);
  const r = L.rec, prof = profileOf(r), pull = curPull(L), F = findingsOf(L, pull), sm = sevSummary(F), st = pullStats(L, pull), pw = powerOf(L, pull), q = L.quality;
  const sevB = s => `<span class="sev s-${s}">${s === 'gray' ? 'N.V.T.' : SEV_LABEL[s]}</span>`;
  const row = (a, b) => `<tr><th style="width:38%">${a}</th><td>${b}</td></tr>`;
  let h = `<div class="rep"><h1>B58 MHD Log Rapport</h1><div class="muted">Gegenereerd ${fmtDate(Date.now())} · B58 MHD Log Analyzer (lokale analyse)</div>`;
  if(synthetic(r))h+='<b>TEST_SYNTHETIC</b>';
  h+=digest(L,true);
  h += `<h2>Voertuiggegevens & hardware</h2><table>${row('Voertuig', esc(prof.model + ' · ' + prof.engine))}${row('Turbo', esc(prof.turbo))}${row('Transmissie', esc(optLabel(prof.transmission)))}${row('Hardware (bij log)', esc(__EN?String(r.hardware||'').replace(/ZF 8HP automaat/g,'ZF 8HP automatic').replace(/Achterwielaandrijving/g,'Rear-wheel drive'):r.hardware).replace(/\n/g, '<br>'))}${row('Brandstof', esc(optLabel(r.fuel)))}${row('Software', esc(optLabel(prof.software)))}${row('Tuneversie', '<b>' + esc(r.version) + '</b>')}</table>`;
  h += `<h2>Loggegevens</h2><table>${row('Bestand', esc(r.fileName))}${L.meta.info && L.meta.info['Map-bestand'] ? row('Map-bestand (MHD)', esc(L.meta.info['Map-bestand']) + (L.meta.info['MHD versie'] ? ' · MHD ' + esc(L.meta.info['MHD versie']) : '')) : ''}${row('Datum / tijd', fmtDate(r.logDate))}${row('Datapunten', fmtInt(L.rows) + (isNum(L.meta.sampleRate) ? ` · ${L.meta.sampleRate.toFixed(1)} Hz · ${L.meta.duration.toFixed(1)} s` : ''))}${row('Geanalyseerde pull', esc(pullLabel(pull)))}${row('Logkwaliteit', `${q.label} (${q.score}/100)<br><span class="muted">${esc(q.notes.join(' · '))}</span>`)}${r.ambientTemp ? row('Omgevingstemp.', esc(r.ambientTemp) + ' °C (handmatig)') : ''}${r.notes ? row('Notities', esc(r.notes)) : ''}</table>`;
  const kv = [];
  if (st.boost_act) kv.push(['Piek boost actual', boostStr(st.boost_act.max)]); if (st.boost_tgt) kv.push(['Piek boost target', boostStr(st.boost_tgt.max)]);
  if (isNum(st.boostDevAbsAvg)) kv.push(['Gem. boost deviation', boostStr(st.boostDevAbsAvg)]); if (st.wgdc) kv.push(['Max WGDC', fmt(st.wgdc.max, 1) + ' %']);
  if (st.airmass) kv.push(['Max luchtmassa', fmtInt(st.airmass.max) + ' kg/h']); if (st.torque) kv.push(['Max ECU calculated torque', fmtInt(st.torque.max) + ' Nm (berekend door DME)']);
  if (st.ign_avg) kv.push(['Ontsteking gem.', fmt(st.ign_avg.avg, 1) + '°']); if (isNum(st.corrWorst)) kv.push(['Slechtste timing correction', fmt(st.corrWorst, 2) + '°']);
  if (st.lambda_act) kv.push(['AFR min / max', `${fmt(st.lambda_act.min * stoich(), 2)} / ${fmt(st.lambda_act.max * stoich(), 2)} AFR (λ ${fmt(st.lambda_act.min, 3)} / ${fmt(st.lambda_act.max, 3)})`]); if (st.hpfp_act) kv.push(['Fuel rail pressure min / max', fmtInt(st.hpfp_act.min) + ' / ' + fmtInt(st.hpfp_act.max) + ' bar']);
  if (st.lpfp_act) kv.push(['LPFP min', fmt(st.lpfp_act.min, 2) + ' bar']); if (st.iat) kv.push(['IAT start → max', fmt(st.iat.start, 1) + ' → ' + fmt(st.iat.max, 1) + ' °C']);
  if (isNum(st.spoolRpm)) kv.push(['Spool (90% van piek)', fmtInt(st.spoolRpm) + ' rpm']);
  h += `<h2>Belangrijkste meetwaarden</h2><table>${kv.map(([a, b]) => row(a, b)).join('')}</table>`;
  const fH = f => `<div class="f ${f.sev}">${sevB(f.sev)} <b>${esc(f.title)}</b>${f.rpm ? ` — ${fmtInt(f.rpm)} rpm` : ''}<br><span class="muted">Gemeten: ${esc(f.measured || '—')}${f.target ? ' · Target: ' + esc(f.target) : ''}${f.extra ? ' · ' + esc(f.extra) : ''}</span>${f.explanation ? `<br>${esc(f.explanation)}` : ''}${f.causes && f.causes.length ? `<br><i>Mogelijke oorzaken:</i> ${esc(f.causes.join('; '))}` : ''}</div>`;
  const reds = F.filter(f => f.sev === 'red'), oranges = F.filter(f => f.sev === 'orange'), greens = F.filter(f => f.sev === 'green'), grays = F.filter(f => f.sev === 'gray');
  h += `<h2>Samenvatting</h2><p>${sm.red} kritieke waarschuwing(en), ${sm.orange} aandachtspunt(en), ${sm.green} positieve bevinding(en), ${sm.gray} niet beoordeelbaar.</p>`;
  { const DG = diagnose(L, pull), ds = diagSummary(DG);
    h += `<h2>Diagnose</h2><p><b>${esc(ds.txt)}</b></p>` + DG.map(d => `<div class="f ${d.sev === 'critical' || d.sev === 'red' ? 'red' : d.sev === 'orange' ? 'orange' : ''}"><span class="sev s-${DIAG_BADGE[d.sev][0]}">${DIAG_BADGE[d.sev][1]}</span> <b>${esc(d.title)}</b> <span class="muted">(zekerheid: ${esc(d.conf)})</span>${d.evidence.length ? `<br><i>Log:</i> ${esc(d.evidence.join(' · '))}` : ''}<br>${esc(d.explain)}${d.steps.length ? `<br><i>Wat te doen:</i> ${d.steps.map((x, i) => (i + 1) + '. ' + esc(x)).join(' ')}` : ''}${d.parts.length ? `<br><i>Onderdelen:</i> ${d.parts.map(p => `${esc(p.p)} (${esc(p.a)})`).join('; ')}` : ''}</div>`).join('');
  }
  h += `<h2>Kritieke waarschuwingen</h2>${reds.length ? reds.map(fH).join('') : '<p class="muted">Geen rode bevindingen binnen de ingestelde drempelwaarden.</p>'}`;
  h += `<h2>Aandachtspunten</h2>${oranges.length ? oranges.map(fH).join('') : '<p class="muted">Geen oranje bevindingen.</p>'}`;
  h += `<h2>Positieve bevindingen</h2>${greens.length ? greens.map(f => `<div class="f green">${sevB('green')} <b>${esc(f.title)}</b> <span class="muted">${esc(f.measured || '')}</span></div>`).join('') : '<p class="muted">Geen.</p>'}`;
  if (grays.length) h += `<h2>Niet beoordeelbaar (ontbrekende gegevens)</h2>${grays.map(f => `<div class="f">${sevB('gray')} <b>${esc(f.title)}</b><br><span class="muted">${esc(f.explanation)}</span></div>`).join('')}`;
  // charts
  if (pull) {
    const s = pullSlice(L, pull); const imgs = [];
    ['boost', 'corr', 'lambda', 'fuel', 'temps'].forEach(id => { const g = GRAPHS.find(x => x.id === id); if (graphMissing(g, s)) return; const dsr = lightDS(graphDatasets(g, s, false)); const o = chartOpts({ y: g.y(), y2: g.y2 && dsr.some(d => d.yAxisID === 'y2') && g.y2(), light: true }); imgs.push([g.t, chartImage({ type: 'line', data: { datasets: dsr }, options: o })]); });
    if (imgs.length) h += `<h2>Grafieken</h2>` + imgs.filter(i => i[1]).map(([t, u]) => `<div style="page-break-inside:avoid"><b>${esc(t)}</b><br><img src="${u}" alt="${esc(t)}"></div>`).join('');
  }
  h += `<h2>Vermogensschatting</h2>`;
  if (pw.ok) {
    pw.methods.forEach(m => h += `<div class="f">${esc(m.name)}<br><b>${fmtInt(m.peakHp)} pk</b> (± ${fmtInt(m.peakHp * m.unc)}) @ ${fmtInt(m.peakHpRpm)} rpm · <b>${fmtInt(m.peakWhp)} whp</b> · <b>${fmtInt(m.peakNm)} Nm</b> @ ${fmtInt(m.peakNmRpm)} rpm · onzekerheid ± ${(m.unc * 100).toFixed(0)}%<br><span class="muted">${esc(m.desc)} ${esc(m.warn)}</span></div>`);
    if (pw.cf) h += `<p><b>Weercorrectie ${esc(pw.cf.name)}:</b> factor ${pw.cf.cf.toFixed(3)} (${pw.cf.pHpa.toFixed(0)} hPa, ${pw.cf.tC.toFixed(1)} °C — ${esc(pw.cf.tSrc)}) → <b>${fmtInt(pw.methods[0].peakHpC)} pk</b> / ${fmtInt(pw.methods[0].peakWhpC)} whp gecorrigeerd. <span class="muted">Correctienormen zijn bedoeld voor motoren zonder turbo; bij een turbomotor indicatief.</span></p>`;
    if (pw.notes.length) h += `<p class="muted">${esc(pw.notes.join(' '))}</p>`;
    const img = chartImage(powerChartCfg(pw, r.dyno, true)); if (img) h += `<img src="${img}" alt="Vermogenscurve">`;
  } else h += `<p><b>Onvoldoende gegevens voor een betrouwbare vermogensschatting.</b></p>`;
  if (r.dyno && (r.dyno.hp || r.dyno.whp)) h += `<p>Rollenbank (gemeten, handmatig ingevoerd): ${r.dyno.hp ? esc(r.dyno.hp) + ' pk' : ''} ${r.dyno.whp ? '· ' + esc(r.dyno.whp) + ' whp' : ''} ${r.dyno.nm ? '· ' + esc(r.dyno.nm) + ' Nm' : ''} ${r.dyno.note ? '(' + esc(r.dyno.note) + ')' : ''}</p>`;
  // compare with previous tune
  const prevRec=(await earlier(L)).at(-1)?.rec;
  h += `<h2>Vergelijking met vorige tune</h2>`;
  let cmpQs = [];
  if (prevRec) {
    const PL = await getLog(prevRec.id); const pp = matchPull(PL, pull); const res = compareTwo(PL, pp, L, pull);
    const [lv, lt] = CMP_LVL[res.comp.level];
    h += `<p>Basis: <b>${esc(prevRec.version)}</b> (${fmtDate(prevRec.logDate)}) → <b>${esc(r.version)}</b> · <span class="sev s-${lv}">${lt}</span></p><p class="muted">${esc(res.comp.reasons.map(x => x.txt).join(' · '))}</p>`;
    if (res.rows.length) {
      h += `<table><tr><th>Parameter</th><th>Basis</th><th>Deze</th><th>Δ</th><th>Oordeel</th></tr>${res.rows.filter(x => !x.missing && !(x.m.sub && x.verdict === 'same')).map(x => `<tr><td>${esc(x.m.l)} [${esc(x.m.u)}]</td><td>${fmt(x.b, x.m.d)}</td><td>${fmt(x.v, x.m.d)}</td><td>${x.delta > 0 ? '+' : ''}${fmt(x.delta, x.m.d)}</td><td>${VERD[x.verdict][1]}</td></tr>`).join('')}</table>`;
      h += `<p><b>Verdwenen afwijkingen:</b> ${res.gone.length ? esc(res.gone.map(f => f.title).join('; ')) : 'geen'}<br><b>Nieuwe aandachtspunten:</b> ${res.added.length ? esc(res.added.map(f => f.title).join('; ')) : 'geen'}</p>`;
      res.added.forEach(f => cmpQs.push(`Sinds ${prevRec.version} is “${f.title}” nieuw. Wat is in de map veranderd dat dit verklaart?`));
      if (res.comp.level > 0) cmpQs.push('De omstandigheden tussen deze logs verschillen. Kunnen we een vergelijkbare log maken (zelfde versnelling, vergelijkbare IAT) voor een eerlijke vergelijking?');
    } else h += '<p class="muted">Geen overlappend RPM-bereik — niet vergeleken.</p>';
  } else h += '<p class="muted">Geen eerdere tuneversie in de lijst.</p>';
  const qs = [...new Set([...F.filter(f => f.tuner && (f.sev === 'red' || f.sev === 'orange')).map(f => f.tuner), ...cmpQs, ...F.filter(f => f.sev === 'gray' && f.tuner).map(f => f.tuner)])];
  h += `<h2>Vragen voor de tuner</h2>${qs.length ? '<ol>' + qs.map(x => `<li>${esc(x)}</li>`).join('') + '</ol>' : '<p class="muted">Geen specifieke vragen op basis van deze log.</p>'}`;
  h += `<div class="disc">Dit rapport is automatisch gegenereerd uit de gelogde CSV-data. Het is een analysehulpmiddel en geen vervanging voor een professionele tuner. Drempelwaarden zijn instelbaar en niet universeel voor iedere B58-tune. Een groene status betekent niet automatisch dat de auto veilig is. Berekende waarden (vermogen, ECU-koppel) zijn geen metingen; onzekerheidsmarges zijn indicatief. Ontbrekende parameters zijn als “niet beoordeelbaar” aangemerkt.</div></div>`;
  return h;
}
function reportDoc(title, body) { return `<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{margin:0;background:#fff}${REPORT_CSS}</style></head><body>${body}</body></html>`; }
let REPORT_CSS = '';
const isHosted = () => !!(window.claude && typeof window.claude.use === 'function');
async function hostedDownloads() { if (!isHosted()) return null; try { return await window.claude.use('downloads'); } catch (e) { return null; } }
async function saveFile(name, blob, share) {
  const dl = await hostedDownloads();
  if (dl) {
    try { await dl.save({ filename: name, data: blob }); toast('Bestand opgeslagen'); return true; }
    catch (e) { const c = e && e.code; if (c === 'declined') return false; toast(c === 'rate_limited' ? 'Er staat al een download open — probeer zo opnieuw' : c === 'host_unavailable' ? 'Deze app kan geen bestanden opslaan — open de link in Safari' : 'Opslaan niet beschikbaar: ' + (e.message || c), true); return false; }
  }
  const file = new File([blob], name, { type: blob.type });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); return true;
}
function printHTML(html) { $('#printArea').innerHTML = html; setTimeout(() => { window.print(); }, 60); }
RENDER.reports = async el => {
  const L = ST.activeId ? await getLog(ST.activeId) : null;
  const reps = (await DB.all('reports')).sort((a, b) => b.date - a.date);
  let h = `<h2>Reports</h2>`;
  if (L) h += `<div class="card accent"><h3>Nieuw tunerrapport</h3><p style="margin-top:0">Voor <b>${esc(L.rec.version)}</b> <span class="mut small">${esc(L.rec.name)} · ${esc(pullLabel(curPull(L)))}</span></p><div class="row"><button class="btn pri" id="rGen">Rapport genereren</button></div><p class="small mut" style="margin-bottom:0">Bevat voertuig, hardware, loggegevens, meetwaarden, bevindingen, grafieken, vermogensschatting, vergelijking met de vorige tuneversie en vragen voor de tuner.</p></div>`;
  else h += noLogCard();
  h += `<div class="card" id="rPrev" style="display:none"></div>`;
  h += `<div class="card"><h3>Opgeslagen rapporten (${reps.length})</h3>${reps.length ? reps.map(x => `<div class="li row" style="padding:8px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:0"><b>${esc(x.title)}</b><div class="mut small">${fmtDate(x.date)}</div></div><button class="btn sm" data-ro="${x.id}">Openen</button><button class="iconbtn" data-rd="${x.id}" style="color:#ff8a8a">${svg('del')}</button></div>`).join('') : '<p class="mut">Nog geen rapporten.</p>'}</div>
  <div class="notice small"><b>PDF op iPhone:</b> tik op “PDF / Afdrukken” → in het afdrukvenster op het deel-icoon (of knijp de preview open) → “Bewaar in Bestanden” of deel direct. Op desktop: kies “Opslaan als PDF” als printer. “Delen” stuurt het rapport als HTML-bestand via het iOS-deelmenu.</div>`;
  el.innerHTML = h; bindCommon(el);
  const show = rep => {
    const box = $('#rPrev', el); box.style.display = 'block';
    box.innerHTML = `<div class="row" style="margin-bottom:10px"><h3 style="flex:1;margin:0">${esc(rep.title)}</h3><button class="btn sm pri" id="rPdf">PDF / Afdrukken</button><button class="btn sm" id="rShare">Delen</button><button class="btn sm" id="rDl">HTML</button></div><div class="repview">${rep.html}</div>`;
    const fname = 'B58_rapport_' + rep.title.replace(/[^\w-]+/g, '_').slice(0, 60) + '.html';
    $('#rPdf', box).onclick = () => { if (isHosted()) { saveFile(fname.replace(/\.html$/, '_print.html'), new Blob([reportDoc(rep.title, rep.html)], { type: 'text/html' }), false).then(ok => { if (ok) toast('Open het bestand en kies Delen → Afdrukken om een PDF te bewaren'); }); } else printHTML(rep.html); };
    $('#rShare', box).onclick = () => saveFile(fname, new Blob([reportDoc(rep.title, rep.html)], { type: 'text/html' }), true);
    $('#rDl', box).onclick = () => saveFile(fname, new Blob([reportDoc(rep.title, rep.html)], { type: 'text/html' }), false);
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const g = $('#rGen', el);
  if (g) g.onclick = async () => {
    g.disabled = true; g.textContent = 'Bezig…';
    try { const html = await buildReport(L); const rep = { id: uid('rep'), logId: L.id, title: `${L.rec.version} — ${new Date().toLocaleDateString('nl-NL')}`, date: Date.now(), html }; await DB.put('reports', rep); toast('Rapport gegenereerd en opgeslagen'); await refresh(); show(rep); }
    catch (e) { console.error(e); toast('Rapport mislukt: ' + e.message, true); g.disabled = false; g.textContent = 'Rapport genereren'; }
  };
  $$('[data-ro]', el).forEach(b => b.onclick = async () => show(await DB.get('reports', b.dataset.ro)));
  $$('[data-rd]', el).forEach(b => b.onclick = async () => { if (!await ask('Rapport verwijderen?')) return; await DB.del('reports', b.dataset.rd); refresh(); });
};

/* ---------- Settings ---------- */
RENDER.settings = async el => {
  const p = activeProfile(), S = ST.settings;
  let est = ''; try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); est = `${(e.usage / 1048576).toFixed(1)} MB gebruikt van ca. ${(e.quota / 1048576).toFixed(0)} MB`; } } catch (e) { }
  let pers = 'onbekend'; try { if (navigator.storage && navigator.storage.persisted) pers = (await navigator.storage.persisted()) ? 'ja (persistent)' : 'nee (browser kan data opruimen bij weinig ruimte)'; } catch (e) { }
  const inp = (id, lab, val, type = 'text', step) => `<label class="f"><span>${lab}</span><input type="${type}" ${step ? `step="${step}"` : ''} data-pf="${id}" value="${esc(val)}"></label>`;
  let h = `<h2>Settings</h2>
  <div class="card accent"><div class="row"><h3 style="flex:1;margin:0">Voertuigprofiel</h3><select id="profSel" class="mapsel" style="width:auto">${ST.profiles.map(x => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(optLabel(x.name))}</option>`).join('')}</select></div>
  <div class="row" style="margin:10px 0"><button class="btn sm" id="pNew">Nieuw profiel</button><button class="btn sm" id="pDup">Dupliceren</button><button class="btn sm dang" id="pDel" ${ST.profiles.length < 2 ? 'disabled' : ''}>Verwijderen</button></div>
  <div class="fg c3">${inp('name', 'Profielnaam', p.name)}${pickHTML('model', 'Auto', p.model)}${pickHTML('engine', 'Motor', p.engine)}${pickHTML('turbo', 'Turbo', p.turbo)}${pickHTML('drive', 'Aandrijving', p.drive || 'Achterwielaandrijving')}${pickHTML('transmission', 'Transmissie', p.transmission)}${pickHTML('tcu', 'Transmissie-flash (xHP)', p.tcu || 'Geen (standaard)')}${pickHTML('fuel', 'Brandstof', p.fuel)}${inp('ethanol', 'Ethanol in tank (%) — leeg = uit brandstofnaam', isNum(+p.ethanol) && p.ethanol !== '' ? p.ethanol : '', 'number', 1)}${pickHTML('software', 'Software', p.software)}${pickHTML('map', 'Huidige map', p.map)}<label class="f"><span>Hogedrukpomp (HPFP)</span><select data-pf="hpfpType">${Object.entries(HPFP_TYPES).map(([k, v]) => `<option value="${k}" ${(p.hpfpType || 'gen1') === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
  ${modsHTML(p)}
  ${roadHTML(p)}
  <details class="acc"><summary>Aannames voor vermogensschatting</summary><p class="small mut" style="margin:8px 0 0">Het gewicht is de belangrijkste invoer (±50 kg ≈ ±3% vermogen). Neem de <b>massa rijklaar</b> van je kentekencard of uit de RDW-kentekencheck (inclusief bestuurder en 90% tank) en tel extra inzittenden of bagage op. Standaardwaarden: BMW 340i automaat — eindoverbrenging 2,81, versnellingen volgens BMW-specificatie.</p><div class="fg c3" style="margin-top:10px">${inp('mass', 'Massa rijklaar incl. bestuurder (kg)', p.mass, 'number', 1)}${inp('cd', 'Cd', p.cd, 'number', 0.01)}${inp('frontal', 'Frontaal opp. (m²)', p.frontal, 'number', 0.01)}${inp('crr', 'Rolweerstand Crr bij lage snelheid', p.crr, 'number', 0.001)}${inp('drivetrainLoss', 'Aandrijflijnverlies (%)', p.drivetrainLoss, 'number', 0.5)}${inp('finalDrive', 'Eindoverbrenging', p.finalDrive, 'number', 0.01)}${inp('injLimit', 'Injector duty limiet (%)', p.injLimit || 92, 'number', 1)}${inp('hpfpDisp', 'HPFP-slagvolume (cc/omw, leeg = op type)', parseFloat(p.hpfpDisp) > 0 ? p.hpfpDisp : '', 'number', 0.001)}${inp('hpfpEff', 'HPFP-pompefficiëntie (%)', parseFloat(p.hpfpEff) > 0 ? p.hpfpEff : 85, 'number', 1)}${pickHTML('tireSize', 'Bandenmaat aangedreven as', p.tireSize || '255/40 R18')}<label class="f"><span>Bandomtrek (m, leeg = uit bandenmaat)</span><input type="number" step="0.001" data-pf="tireCirc" value="${esc(parseFloat(p.tireCirc) > 1.4 ? p.tireCirc : '')}" placeholder="${tyreCircOf(p).c.toFixed(3)}"></label>${inp('gearRatios', 'Versnellingsverhoudingen', p.gearRatios)}</div><p class="small mut">Standaardwaarden zijn indicatief voor een F30 340i met ZF 8HP — controleer ze voor jouw auto.</p></details>
  <div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn pri" id="pSave">Profiel opslaan</button></div></div>
  <div class="card"><h3>Analyse & weergave</h3><div class="fg c3">
   <label class="f"><span>Boost-eenheid grafieken</span><select data-s="boostUnit"><option value="bar" ${S.boostUnit === 'bar' ? 'selected' : ''}>bar</option><option value="psi" ${S.boostUnit === 'psi' ? 'selected' : ''}>psi</option></select></label>
   <label class="f"><span>Weercorrectie vermogen</span><select data-s="powerStd"><option value="din" ${S.powerStd === 'din' || !S.powerStd ? 'selected' : ''}>DIN 70020</option><option value="sae" ${S.powerStd === 'sae' ? 'selected' : ''}>SAE J1349</option><option value="none" ${S.powerStd === 'none' ? 'selected' : ''}>Geen</option></select></label>
   <label class="f"><span>Taal / Language</span><select id="sLang"><option value="auto" ${__LANGPREF === 'auto' ? 'selected' : ''}>Automatisch (telefoon)</option><option value="nl" ${__LANGPREF === 'nl' ? 'selected' : ''}>Nederlands</option><option value="en" ${__LANGPREF === 'en' ? 'selected' : ''}>English</option></select></label>
   <label class="f"><span>Mengsel weergeven</span><select data-s="lambdaUnit"><option value="afr" ${S.lambdaUnit !== 'lambda' ? 'selected' : ''}>AFR</option><option value="lambda" ${S.lambdaUnit === 'lambda' ? 'selected' : ''}>Lambda (λ)</option></select></label>
   <label class="f"><span>Boost in CSV</span><select data-s="boostMode"><option value="auto" ${S.boostMode === 'auto' ? 'selected' : ''}>Automatisch</option><option value="gauge" ${S.boostMode === 'gauge' ? 'selected' : ''}>Relatief (overdruk)</option><option value="absolute" ${S.boostMode === 'absolute' ? 'selected' : ''}>Absoluut</option></select></label>
   <label class="f"><span>Timing correction teken</span><select data-s="corrSign"><option value="auto" ${S.corrSign === 'auto' ? 'selected' : ''}>Automatisch</option><option value="negative" ${S.corrSign === 'negative' ? 'selected' : ''}>Negatief = terugregeling</option><option value="positive" ${S.corrSign === 'positive' ? 'selected' : ''}>Positief = terugregeling</option></select></label>
   <label class="f"><span>Stoich. AFR (AFR→λ)</span><input type="number" step="0.01" data-s="stoichAFR" value="${S.stoichAFR}"></label>
   <label class="f"><span>Vollast vanaf pedaal (%)</span><input type="number" data-s="wotPedal" value="${S.wotPedal}"></label>
   <label class="f"><span>Min. pullduur (s)</span><input type="number" step="0.1" data-s="minPullSec" value="${S.minPullSec}"></label>
   <label class="f"><span>Min. RPM-bereik pull</span><input type="number" step="50" data-s="minPullRpmSpan" value="${S.minPullRpmSpan}"></label>
   <label class="f"><span>Interpolatiestap vergelijking (rpm)</span><input type="number" step="25" min="25" data-s="compareStep" value="${S.compareStep}"></label></div></div>
  <div class="card"><div class="row"><h3 style="flex:1;margin:0">Drempelwaarden</h3><button class="btn sm" id="thReset">Standaard herstellen</button></div><p class="small mut">Startwaarden, geen universele grenzen. Stem ze af met je tuner op jouw hardware en map.</p>
  <p class="mut small">Bron voor alle onderstaande grenzen: v16-projectbrief, aannames op basis van tunerervaring en leveranciersinformatie. Geen bevestigde BMW-limieten.</p>
  ${TH_META.map(([grp, items]) => `<details class="acc" style="margin-bottom:6px"><summary>${grp}</summary><div class="fg c3" style="margin-top:8px">${items.map(([k, l, u]) => `<label class="f"><span>${l} (${u})</span><input type="number" step="any" data-th="${k}" value="${S.th[k]}"></label>`).join('')}</div></details>`).join('')}</div>
  <div class="row" style="margin-bottom:12px"><span class="sp"></span><button class="btn pri" id="sSave">Instellingen opslaan & opnieuw analyseren</button></div>
  <div class="card"><h3>Gegevens & opslag</h3><dl class="kv"><dt>Opslag</dt><dd>${DB.mem ? '<span style="color:var(--bad)">Alleen geheugen (IndexedDB niet beschikbaar) — data verdwijnt bij sluiten</span>' : 'IndexedDB (lokaal)'}</dd><dt>Gebruik</dt><dd>${est || '—'}</dd><dt>Persistent</dt><dd>${pers}</dd><dt>Logs / rapporten</dt><dd>${ST.logs.length} / ${(await DB.all('reports')).length}</dd></dl>
  <div class="row" style="margin-top:12px"><button class="btn" id="bExp">Back-up exporteren</button><button class="btn" id="bImp">Back-up importeren</button><button class="btn" id="lExp">Alle logs exporteren</button><button class="btn dang" id="wipe">Alle gegevens wissen</button></div>
  ${isHosted() ? '<div class="notice warn small" style="margin-top:12px">Je gebruikt de online link. Logs worden alleen in de opslag van deze browser bewaard en kunnen worden gewist (bijv. bij weinig ruimte of als je websitegegevens wist). Maak na elke sessie een back-up.</div>' : ''}<p class="small mut">De back-up (JSON) bevat alle logs (originele CSV), tuneversies, voertuigprofielen, instellingen, vergelijkingen en rapporten. Bewaar hem in Bestanden/iCloud Drive.</p></div>
  ${/iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && location.protocol === 'https:' && !isHosted() ? '<div class="card"><h3>Op beginscherm zetten</h3><p class="small" style="margin:0">Tik in Safari op het deel-icoon → <b>Zet op beginscherm</b>. De app opent dan schermvullend en werkt ook offline. Let op: de app op je beginscherm heeft een eigen opslag, los van Safari. Importeer je logs dus in de beginscherm-app, of zet een back-up over.</p></div>' : ''}
  <div class="card"><h3>Over</h3><p id="appVer" style="margin:0 0 6px"><b>Versie ${appVersion()}</b></p><p class="small mut" style="margin:0">B58 MHD Log Analyzer · werkt volledig offline, maakt nooit verbinding met externe servers (afgedwongen via Content-Security-Policy). Grafieken: Chart.js 4 + chartjs-plugin-zoom + Hammer.js (MIT, lokaal ingebed). Dit is een analysehulpmiddel en geen vervanging voor een professionele tuner.</p></div>`;
  el.innerHTML = h;
  $('#profSel', el).onchange = async e => { ST.activeProfileId = e.target.value; await DB.put('settings', { key: 'activeProfile', value: ST.activeProfileId }); refresh(); };
  const collect = () => { const np = Object.assign({}, p); $$('[data-pf]', el).forEach(i => { const k = i.dataset.pf; let v = i.value; if (i.type === 'number') v = parseFloat(v); np[k] = v; }); return collectPicks(el, np); };
  bindPicks(el);bindRoad(el);
  $('#pSave', el).onclick = async () => { const np = collect(); await DB.put('profiles', np); ST.profiles = ST.profiles.map(x => x.id === np.id ? np : x); invalidate(); toast('Profiel opgeslagen'); refresh(); };
  $('#pNew', el).onclick = async () => { const np = Object.assign({}, DEFAULT_PROFILE, { id: uid('prof'), name: 'Nieuw profiel' }); await DB.put('profiles', np); ST.profiles.push(np); ST.activeProfileId = np.id; await DB.put('settings', { key: 'activeProfile', value: np.id }); refresh(); };
  $('#pDup', el).onclick = async () => { const np = Object.assign({}, collect(), { id: uid('prof'), name: p.name + ' (kopie)' }); await DB.put('profiles', np); ST.profiles.push(np); ST.activeProfileId = np.id; await DB.put('settings', { key: 'activeProfile', value: np.id }); refresh(); };
  $('#pDel', el).onclick = async () => { if (ST.profiles.length < 2 || !await ask(`Profiel “${p.name}” verwijderen? Logs die dit profiel gebruiken vallen terug op het actieve profiel.`)) return; await DB.del('profiles', p.id); ST.profiles = ST.profiles.filter(x => x.id !== p.id); ST.activeProfileId = ST.profiles[0].id; await DB.put('settings', { key: 'activeProfile', value: ST.activeProfileId }); invalidate(); refresh(); };
  $('#thReset', el).onclick = () => { $$('[data-th]', el).forEach(i => i.value = DEFAULT_SETTINGS.th[i.dataset.th]); toast('Standaardwaarden ingevuld — tik op opslaan'); };
  $('#sSave', el).onclick = async () => {
    $$('[data-s]', el).forEach(i => { const k = i.dataset.s; S[k] = i.tagName === 'SELECT' ? i.value : parseFloat(i.value); if (i.tagName !== 'SELECT' && !isNum(S[k])) S[k] = DEFAULT_SETTINGS[k]; });
    $$('[data-th]', el).forEach(i => { const v = parseFloat(i.value); S.th[i.dataset.th] = isNum(v) ? v : DEFAULT_SETTINGS.th[i.dataset.th]; });
    S.compareStep = Math.max(25, S.compareStep);
    await saveSettings(); invalidate(); toast('Instellingen opgeslagen — logs opnieuw geanalyseerd'); refresh();
  };
  $('#sLang', el).onchange = e => setLanguage(e.target.value);
  $('#bExp', el).onclick = exportBackup;
  $('#bImp', el).onclick = () => $('#backupIn').click();
  $('#lExp', el).onclick = exportAllLogs;
  $('#wipe', el).onclick = async () => {
    if (!await ask('ALLE logs, rapporten, vergelijkingen, profielen en instellingen wissen? Dit kan niet ongedaan worden gemaakt.')) return;
    if (!await ask('Weet je het zeker? Maak eventueel eerst een back-up.')) return;
    for (const s of STORES) await DB.clear(s);
    ST.cache.clear(); ST.logs = []; ST.activeId = null; ST.cmp = { ids: [], base: null, metric: 'boost_act' };
    await initData(); renderLogSel(); toast('Alle gegevens gewist'); go('dashboard');
  };
};
async function exportBackup() {
  const out = { app: 'b58-mhd-analyzer', format: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES) out[s] = await DB.all(s);
  const name = `B58_backup_${new Date().toISOString().slice(0, 10)}.json`;
  await saveFile(name, new Blob([JSON.stringify(out)], { type: 'application/json' }), true);
}
async function importBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'b58-mhd-analyzer' || !Array.isArray(j.logs)) throw new Error('Dit is geen geldige B58 Log Analyzer back-up.');
    if (!await ask(`Back-up van ${j.exportedAt ? new Date(j.exportedAt).toLocaleString('nl-NL') : 'onbekende datum'} met ${j.logs.length} log(s) importeren? Bestaande items met dezelfde ID worden overschreven, overige blijven behouden.`)) return;
    await restoreStores(j);
    ST.cache.clear(); await initData(); renderLogSel(); toast(`Back-up hersteld (${j.logs.length} logs)`); refresh();
  } catch (e) { toast('Herstellen mislukt: ' + e.message, true); }
}
async function exportAllLogs() {
  if (!ST.logs.length) { toast('Geen logs om te exporteren'); return; }
  const files = [];
  for (const r of ST.logs) { const raw = await DB.get('raws', r.id); if (raw) files.push(new File([raw.text], `${r.order}_${r.version.replace(/[^\w-]+/g, '_')}_${r.fileName}`, { type: 'text/csv' })); }
  if (!isHosted() && navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title: 'B58 MHD logs' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  for (const f of files) { const ok = await saveFile(f.name, f, false); if (!ok && isHosted()) break; await new Promise(r => setTimeout(r, 400)); }
  toast(`${files.length} log(s) geëxporteerd`);
}

/* ---------- Init ---------- */
async function initData() {
  ST.settings = Object.assign({}, structuredClone(DEFAULT_SETTINGS));
  const s = await DB.get('settings', 'app'); if (s && s.value) { ST.settings = Object.assign(ST.settings, s.value); ST.settings.th = Object.assign({}, DEFAULT_SETTINGS.th, s.value.th || {}); }
  // settings v2: thresholds re-based on B58 tuner practice (timing −3/−5°, rail pressure −8/−15%); only replace untouched old defaults
  if (s && s.value && !(s.value.setVer >= 2)) { const th = ST.settings.th; if (th.corrO === -1.5 && th.corrR === -3) { th.corrO = -3; th.corrR = -5; } if (th.hpfpDropO === 10 && th.hpfpDropR === 20) { th.hpfpDropO = 8; th.hpfpDropR = 15; } ST.settings.setVer = 2; await DB.put('settings', { key: 'app', value: ST.settings }); }
  ST.profiles = await DB.all('profiles');
  if (!ST.profiles.length) { await DB.put('profiles', DEFAULT_PROFILE); ST.profiles = [structuredClone(DEFAULT_PROFILE)]; }
  for (const p of ST.profiles) if (!(p.physVer >= 2)) {
    // v2: researched defaults (340iA ≈ 1640 kg rijklaar, 255/40 R18 rear, Crr 0.012); only replace values that were still the old app defaults
    if (+p.mass === 1720) p.mass = 1640;
    if (+p.tireCirc === 2.03) p.tireCirc = '';
    if (!p.tireSize) p.tireSize = '255/40 R18';
    if (+p.crr === 0.013) p.crr = 0.012;
    p.physVer = 2; await DB.put('profiles', p);
  }
  for (const p of ST.profiles) if (!(p.physVer >= 3)) { if (+p.cd === 0.27 && +p.frontal === 2.22) { p.cd = 0.29; p.frontal = 2.2; } p.physVer = 3; await DB.put('profiles', p); }
  // v4: Crr is now the low-speed base of a speed-dependent model (0.010); air density is computed from the log
  for (const p of ST.profiles) if (!(p.physVer >= 4)) { if (+p.crr === 0.012) p.crr = 0.010; delete p.rho; p.physVer = 4; await DB.put('profiles', p); }
  for (const p of ST.profiles) if (!(p.physVer >= 5)) {
    if (p.id === 'prof_default' && ['BMW 340i','BMW 340i Touring (F31)'].includes(p.model) && p.turbo === 'Pure600') {
      p.preTouring = {mass:p.mass, model:p.model, hpfpType:p.hpfpType, tcu:p.tcu};
      if (+p.mass === 1640) p.mass = DEFAULT_PROFILE.mass;
      if (p.hpfpType === 'gen1') p.hpfpType = 'tu';
      if (/^Geen \(standaard\)$/.test(p.tcu)) p.tcu = DEFAULT_PROFILE.tcu;
      p.model = DEFAULT_PROFILE.model;
    }
    p.physVer = 5; await DB.put('profiles',p);
  }
  const ap = await DB.get('settings', 'activeProfile'); ST.activeProfileId = ap && ST.profiles.find(p => p.id === ap.value) ? ap.value : (ST.profiles.find(p=>p.id==='prof_default')||ST.profiles[0]).id;
  ST.logs = (await DB.all('logs')).sort((a, b) => a.order - b.order);
  const al = await DB.get('settings', 'activeLog'); ST.activeId = al && recById(al.value) ? al.value : (ST.logs.length ? ST.logs[ST.logs.length - 1].id : null);
}
async function init() {
  if (window.Chart) {
    Chart.defaults.font.family = '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';
    Chart.defaults.color = '#9b9ba6';
    if (window.ChartZoom) { try { Chart.register(window.ChartZoom); } catch (e) { } }
  }
  REPORT_CSS = Array.from(document.styleSheets).flatMap(ss => { try { return Array.from(ss.cssRules); } catch (e) { return []; } }).map(r => r.cssText).filter(t => /^\.rep\b/.test(t)).join('\n');
  const okDB = await DB.open();
  await initData();
  if (!okDB) toast('Lokale opslag niet beschikbaar — data blijft alleen tijdens deze sessie bewaard', true);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  renderTabs(); renderLogSel();
  $('#logSel').onchange = e => setActive(e.target.value);
  $('#fileIn').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
  $('#backupIn').onchange = e => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; };
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') { const c = ST._modalCancel; closeModal(); if (c) c(); } });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length && !e.target.closest('#drop')) importFiles(e.dataTransfer.files); });
  window.addEventListener('afterprint', () => { $('#printArea').innerHTML = ''; });
  go('dashboard');
  if ('serviceWorker' in navigator && window.isSecureContext && /^https?:/.test(location.protocol) && !isHosted()) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Nieuwe versie geïnstalleerd — sluit en heropen de app om bij te werken'); }); });
    }).catch(e => console.warn('SW', e));
  }
}
window.addEventListener('error', e => { console.error(e.error || e.message); });
document.addEventListener('DOMContentLoaded', init);
