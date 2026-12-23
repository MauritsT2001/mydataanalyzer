/* =========================================================
   App state, navigation, import, dashboard, analysis page
   ========================================================= */
const ST = { settings: null, profiles: [], activeProfileId: null, logs: [], activeId: null, cache: new Map(), page: 'dashboard', charts: {}, cmp: { ids: [], base: null, metric: 'boost_act' } };
const ICON = {
  dashboard: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  analysis: '<path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  graphs: '<path d="M3 3v18h18M7 15l4-4 4 4 5-6"/>',
  diagnose: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  power: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  compare: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  progress: '<path d="M12 8v4l3 3M3 12a9 9 0 1 0 9-9"/><path d="M3 3v5h5"/>',
  reports: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  records: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  maint: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  up: '<path d="M18 15l-6-6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', del: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>', star: '<path d="M12 2l3 7 7 .6-5.3 4.6 1.6 7L12 17.6 5.7 21.2l1.6-7L2 9.6 9 9z"/>'
};
const svg = (k, sz = 16) => `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
const PAGES = [['dashboard', 'Dashboard'], ['analysis', 'Log Analysis'], ['diagnose', 'Diagnose'], ['graphs', 'Graphs'], ['power', 'Power Estimation'], ['compare', 'Log Comparison'], ['progress', 'Tuning Progress'], ['records', 'Records'], ['maint', 'Onderhoud'], ['reports', 'Reports'], ['settings', 'Settings']];

/* ---------- persistence helpers ---------- */
async function saveSettings() { await DB.put('settings', { key: 'app', value: ST.settings }); }
async function saveRec(rec) { await DB.put('logs', rec); const i = ST.logs.findIndex(l => l.id === rec.id); if (i >= 0) ST.logs[i] = rec; else ST.logs.push(rec); ST.logs.sort((a, b) => a.order - b.order); }
function profileOf(rec) { return ST.profiles.find(p => p.id === (rec && rec.profileId)) || activeProfile(); }
function activeProfile() { return ST.profiles.find(p => p.id === ST.activeProfileId) || ST.profiles[0] || DEFAULT_PROFILE; }
function recById(id) { return ST.logs.find(l => l.id === id); }
function hwString(p) { return [p.model, p.engine, 'Turbo: ' + p.turbo, ...(p.mods || []), [p.transmission, p.drive].filter(Boolean).join(' · '), p.tcu && !/^Geen/.test(p.tcu) ? 'Transmissie-flash: ' + p.tcu : ''].filter(Boolean).join('\n'); }

async function getLog(id) {
  if (!id) return null;
  if (ST.cache.has(id)) return ST.cache.get(id);
  const rec = recById(id); if (!rec) return null;
  const raw = await DB.get('raws', id);
  if (!raw) throw new Error('Ruwe CSV-data van deze log ontbreekt in de opslag.');
  const L = parseCSV(raw.text, { settings: ST.settings, overrides: rec.overrides || {} });
  L.id = id; L.rec = rec;
  L.pulls = detectPulls(L, ST.settings, profileOf(rec));
  L.quality = logQuality(L, L.pulls);
  L._f = {}; L._p = {};
  ST.cache.set(id, L);
  return L;
}
function curPull(L) {
  if (!L || !L.pulls.length) return null;
  const sel = L.rec.pullIdx;
  if (sel === -1) return null;
  return L.pulls.find(p => p.idx === sel) || L.pulls.find(p => p.best);
}
function findingsOf(L, pull) { const k = pull ? pull.idx : 'none'; if (!L._f[k]) L._f[k] = analyze(L, pull, ST.settings); return L._f[k]; }
function powerOf(L, pull) { const k = pull ? pull.idx : 'none'; if (!L._p[k]) L._p[k] = estimatePower(L, pull, profileOf(L.rec)); return L._p[k]; }
function invalidate(id) { if (id) ST.cache.delete(id); else ST.cache.clear(); }

/* ---------- UI shell ---------- */
function renderTabs() {
  $('#tabs').innerHTML = PAGES.map(([k, t]) => `<button data-p="${k}" class="${ST.page === k ? 'on' : ''}">${svg(k)}${t}</button>`).join('');
  $$('#tabs button').forEach(b => b.onclick = () => go(b.dataset.p));
}
function renderLogSel() {
  const s = $('#logSel');
  s.innerHTML = ST.logs.length ? ST.logs.map(l => `<option value="${l.id}" ${l.id === ST.activeId ? 'selected' : ''}>${esc(l.version)} · ${esc(l.name)}</option>`).join('') : '<option>Geen logs</option>';
  s.disabled = !ST.logs.length;
}
function destroyCharts(page) { (ST.charts[page] || []).forEach(c => { try { c.destroy(); } catch (e) { } }); ST.charts[page] = []; if (ST._io && ST._io[page]) { ST._io[page].disconnect(); } }
async function go(page, keepScroll) {
  ST.page = page; renderTabs();
  $$('.page').forEach(p => p.classList.toggle('on', p.id === 'p-' + page));
  const btn = $(`#tabs button[data-p="${page}"]`); if (btn) btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  if (!keepScroll) window.scrollTo(0, 0);
  const el = $('#p-' + page);
  destroyCharts(page);
  try { await RENDER[page](el);
    if(ST.activeId&&synthetic(recById(ST.activeId))&&['analysis','diagnose','power','graphs','dashboard','reports'].includes(page))
      el.insertAdjacentHTML('afterbegin','<div class="notice warn">TEST_SYNTHETIC · Geen voertuigmeting</div>');
  }
  catch (e) { console.error(e); el.innerHTML = `<div class="notice bad"><b>Er ging iets mis bij het weergeven.</b><br>${esc(e.message || e)}</div>`; }
}
function refresh() { return go(ST.page, true); }
function ask(msg, okLabel) {
  return new Promise(res => {
    openModal(`<h3>Bevestigen</h3><p style="white-space:pre-line">${esc(msg)}</p><div class="row"><span class="sp"></span><button class="btn ghost" id="qNo">Annuleren</button><button class="btn pri" id="qYes">${esc(okLabel || 'Doorgaan')}</button></div>`, el => {
      $('#qNo', el).onclick = () => { closeModal(); res(false); };
      $('#qYes', el).onclick = () => { closeModal(); res(true); };
    });
    ST._modalCancel = () => res(false);
  });
}
function askText(msg, def) {
  return new Promise(res => {
    openModal(`<h3>${esc(msg)}</h3><input type="text" id="qTxt" value="${esc(def || '')}"><div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn ghost" id="qNo">Annuleren</button><button class="btn pri" id="qYes">Opslaan</button></div>`, el => {
      $('#qNo', el).onclick = () => { closeModal(); res(null); };
      $('#qYes', el).onclick = () => { const v = $('#qTxt', el).value.trim(); closeModal(); res(v || null); };
    });
    ST._modalCancel = () => res(null);
  });
}
function openModal(html, onMount) { $('#sheet').innerHTML = html; $('#modal').classList.add('on'); document.body.style.overflow = 'hidden'; if (onMount) onMount($('#sheet')); }
function closeModal() { ST._modalCancel = null; $('#modal').classList.remove('on'); document.body.style.overflow = ''; }
function noLogCard() {
  return `<div class="card"><div class="empty"><b>Nog geen log geïmporteerd</b>Importeer een MHD CSV-log om te beginnen.</div><div class="row" style="justify-content:center"><button class="btn pri" data-act="import">${svg('upload')} CSV importeren</button></div></div>`;
}
function bindCommon(el) {
  $$('[data-act="import"]', el).forEach(b => b.onclick = () => $('#fileIn').click());
  $$('[data-act="go"]', el).forEach(b => b.onclick = () => go(b.dataset.to));
}
function badge(sev, txt) { return `<span class="badge b-${sev}"><span class="dot d-${sev}"></span>${esc(txt || SEV_LABEL[sev])}</span>`; }
function pullLabel(p) { return p ? `Pull ${p.idx + 1}: ${fmtInt(p.rpmStart)}–${fmtInt(p.rpmEnd)} rpm${isNum(p.gear) ? ` · ${ord(p.gear)} versn.${p.gearEst ? ' (geschat)' : ''}` : ''}${isNum(p.dur) ? ` · ${p.dur.toFixed(1)} s` : ''}${p.best ? ' ★' : ''}` : 'Volledige log'; }
function pullSelect(L, id) {
  if (!L.pulls.length) return '<span class="mut small">Geen vollast-pull herkend</span>';
  const cur = curPull(L);
  return `<select id="${id}" class="mapsel" style="max-width:100%">${L.pulls.map(p => `<option value="${p.idx}" ${cur && cur.idx === p.idx ? 'selected' : ''}>${esc(pullLabel(p))}</option>`).join('')}</select>`;
}
function bindPullSelect(el, L, id) {
  const s = $('#' + id, el); if (!s) return;
  s.onchange = async () => { L.rec.pullIdx = +s.value; await saveRec(L.rec); refresh(); };
}

/* ---------- Import ---------- */
function guessVersion(name) {
  const n = name.toLowerCase();
  if (/stock|original|origineel|\bori\b|\bots\b/.test(n)) return 'Stock / Original';
  if (/final/.test(n)) return 'Final Tune';
  const m = n.match(/(?:^|[^a-z])v\s?(\d+)(?!\d)/) || n.match(/custom.?tune.?(\d+)/); if (m) return 'Custom Tune V' + m[1];
  if (/base/.test(n)) return 'Base Map';
  return null;
}
function guessDate(name, lm) {
  let m = name.match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[ T_-]*(\d{2})?[-_.:h]?(\d{2})?[-_.:m]?(\d{2})?/);
  if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0), +(m[6] || 0)); if (!isNaN(d) && +m[2] >= 1 && +m[2] <= 12 && +m[3] <= 31) return d.getTime(); }
  m = name.match(/(\d{2})[-_.](\d{2})[-_.](20\d{2})/);
  if (m) { const d = new Date(+m[3], +m[2] - 1, +m[1]); if (!isNaN(d)) return d.getTime(); }
  return lm || Date.now();
}
async function importFiles(files) {
  files = Array.from(files || []); if (!files.length) return;
  const results = []; let lastId = null;
  for (const f of files) {
    try {
      if (f.size > 80 * 1024 * 1024) throw new Error('Bestand is groter dan 80 MB.');
      const text = await f.text();
      const L = parseCSV(text, { settings: ST.settings });
      const prof = activeProfile();
      if (await duplicateCSV(text,prof.id,f.name)) {
        results.push({ok:false,name:f.name,err:'Dubbele meting overgeslagen.'}); continue;
      }
      const id = uid('log');
      const maxOrder = ST.logs.reduce((m, l) => Math.max(m, l.order), 0);
      const base = f.name.replace(/\.(csv|txt)$/i, '');
      const rec = { id, name: base, fileName: f.name, fileSize: f.size, importedAt: Date.now(), logDate: guessDate(f.name, f.lastModified),
        version: guessVersion(f.name) || guessVersion(L.meta.header.at(-1)) || (/base/i.test(prof.map) ? 'Base Map' : prof.map || 'Base Map'), fuel: prof.fuel, profileId: prof.id, hardware: hwString(prof),
        notes: '', ambientTemp: '', dyno: {}, order: maxOrder + 1, overrides: {}, pullIdx: undefined, rows: L.rows, nMapped: Object.keys(L.assigned).length };
      await restoreStores({raws:[{id,text}],logs:[rec]});
      ST.logs.push(rec);
      L.id = id; L.rec = rec; L.pulls = detectPulls(L, ST.settings, prof); L.quality = logQuality(L, L.pulls); L._f = {}; L._p = {};
      ST.cache.set(id, L);
      results.push({ ok: true, name: f.name, L }); lastId = id;
    } catch (e) { console.error(e); results.push({ ok: false, name: f.name, err: e.message || String(e) }); }
  }
  if (lastId) { ST.activeId = lastId; await DB.put('settings', { key: 'activeLog', value: lastId }); }
  renderLogSel();
  showImportResult(results);
  refresh();
  if (lastId && !synthetic(recById(lastId)) && !findingsOf(ST.cache.get(lastId),curPull(ST.cache.get(lastId))).some(f=>f.sev==="red")) recordToast(lastId);
}
function showImportResult(results) {
  const ok = results.filter(r => r.ok), bad = results.filter(r => !r.ok);
  let h = `<h3>Import ${ok.length ? 'voltooid' : 'mislukt'}</h3>`;
  bad.forEach(r => h += `<div class="notice bad"><b>${esc(r.name)}</b><br>${esc(r.err)}</div>`);
  ok.forEach(r => {
    const L = r.L, q = L.quality, best = L.pulls.find(p => p.best);
    h += `<div class="notice ${q.level === 'green' ? 'ok' : q.level === 'orange' ? 'warn' : 'bad'}"><b>${esc(r.name)}</b><br>
      ${fmtInt(L.rows)} datapunten · ${Object.keys(L.assigned).length} van ${L.meta.nCol} kolommen herkend · scheidingsteken “${L.meta.delimiter === '\t' ? 'tab' : esc(L.meta.delimiter)}”, decimaal “${esc(L.meta.decimal)}”<br>
      ${L.pulls.length} pull(s) herkend${best ? ' · beste: ' + esc(pullLabel(best)) : ''}<br>Logkwaliteit: <b>${q.label} (${q.score}/100)</b>
      ${q.missing.length ? `<br><span class="small">Ontbrekend: ${esc(q.missing.join(', '))}</span>` : ''}</div>`;
  });
  h += `<div class="row">${ok.length === 1 ? `<button class="btn" id="imEdit">${svg('edit')} Tuneversie & gegevens instellen</button>` : ''}<span class="sp"></span><button class="btn pri" id="imClose">OK</button></div>`;
  openModal(h, el => {
    $('#imClose', el).onclick = closeModal;
    const e = $('#imEdit', el); if (e) e.onclick = () => editLog(ok[0].L.id);
  });
}

/* ---------- Log edit ---------- */
function editLog(id) {
  const r = recById(id); if (!r) return;
  const dl = new Date(r.logDate); const local = isNaN(dl) ? '' : new Date(dl.getTime() - dl.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal(`<h3>Log bewerken</h3>
    <label class="f"><span>Naam</span><input type="text" id="eName" value="${esc(r.name)}"></label>
    <label class="f"><span>Tuneversie</span><input type="text" id="eVer" list="verList" value="${esc(r.version)}"></label>
    <datalist id="verList">${VERSION_PRESETS.map(v => `<option value="${esc(v)}">`).join('')}</datalist>
    <div class="chips" style="margin:-4px 0 10px">${VERSION_PRESETS.map(v => `<span class="chip ${v === r.version ? 'on' : ''}" data-v="${esc(v)}">${esc(v)}</span>`).join('')}</div>
    <div class="fg"><label class="f"><span>Datum & tijd</span><input type="datetime-local" id="eDate" value="${local}"></label>
    <label class="f"><span>Brandstof</span><input type="text" id="eFuel" value="${esc(r.fuel)}"></label></div>
    <div class="fg"><label class="f"><span>Omgevingstemp. (°C, handmatig)</span><input type="number" step="0.1" id="eAmb" value="${esc(r.ambientTemp)}" placeholder="optioneel"></label>
    <label class="f"><span>Voertuigprofiel</span><select id="eProf">${ST.profiles.map(p => `<option value="${p.id}" ${p.id === r.profileId ? 'selected' : ''}>${esc(optLabel(p.name))}</option>`).join('')}</select></label></div>
    <label class="f"><span>Hardwareconfiguratie (bij deze log)</span><textarea id="eHw">${esc(r.hardware)}</textarea></label>
    <label class="f"><span>Notities</span><textarea id="eNotes" placeholder="Bijv. weg, weer, tankvulling, opmerkingen tuner">${esc(r.notes)}</textarea></label>
    <div class="row"><button class="btn ghost" id="eCancel">Annuleren</button><span class="sp"></span><button class="btn pri" id="eSave">Opslaan</button></div>`, el => {
    $$('.chip', el).forEach(c => c.onclick = () => { $('#eVer', el).value = c.dataset.v; $$('.chip', el).forEach(x => x.classList.toggle('on', x === c)); });
    $('#eCancel', el).onclick = closeModal;
    $('#eSave', el).onclick = async () => {
      r.name = $('#eName', el).value.trim() || r.name; r.version = $('#eVer', el).value.trim() || r.version;
      const dv = $('#eDate', el).value; if (dv) r.logDate = new Date(dv).getTime();
      r.fuel = $('#eFuel', el).value.trim(); r.ambientTemp = $('#eAmb', el).value; r.hardware = $('#eHw', el).value; r.notes = $('#eNotes', el).value;
      const np = $('#eProf', el).value; if (np !== r.profileId) { r.profileId = np; invalidate(r.id); }
      await saveRec(r); closeModal(); renderLogSel(); toast('Log opgeslagen'); refresh();
    };
  });
}
async function deleteLog(id) {
  const r = recById(id); if (!r) return;
  if (!await ask(`Log “${r.name}” (${r.version}) definitief verwijderen?`)) return;
  await DB.del('logs', id); await DB.del('raws', id); invalidate(id);
  ST.logs = ST.logs.filter(l => l.id !== id);
  ST.cmp.ids = ST.cmp.ids.filter(x => x !== id);
  if (ST.activeId === id) { ST.activeId = ST.logs.length ? ST.logs[ST.logs.length - 1].id : null; await DB.put('settings', { key: 'activeLog', value: ST.activeId }); }
  renderLogSel(); toast('Log verwijderd'); refresh();
}
async function moveLog(id, dir) {
  const i = ST.logs.findIndex(l => l.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= ST.logs.length) return;
  const a = ST.logs[i], b = ST.logs[j]; const t = a.order; a.order = b.order; b.order = t;
  if (a.order === b.order) { ST.logs.forEach((l, k) => l.order = k + 1); const t2 = a.order; a.order = b.order; b.order = t2; }
  await DB.put('logs', a); await DB.put('logs', b); ST.logs.sort((x, y) => x.order - y.order);
  for (const l of ST.logs) await DB.put('logs', l);
  renderLogSel(); refresh();
}
function logListHTML(withMove) {
  return `<div class="loglist">${ST.logs.map((l, i) => `<div class="li">
    <button class="iconbtn" data-la="act" data-id="${l.id}" title="Actief maken" style="${l.id === ST.activeId ? 'color:var(--red);border-color:var(--red)' : ''}">${svg('star')}</button>
    <div class="meta"><b>${esc(l.version)}</b><span class="mut small">${esc(l.name)} · ${fmtDate(l.logDate)}</span></div>
    ${withMove ? `<button class="iconbtn" data-la="up" data-id="${l.id}" ${i === 0 ? 'disabled' : ''} title="Omhoog">${svg('up')}</button><button class="iconbtn" data-la="down" data-id="${l.id}" ${i === ST.logs.length - 1 ? 'disabled' : ''} title="Omlaag">${svg('down')}</button>` : ''}
    <button class="iconbtn" data-la="edit" data-id="${l.id}" title="Bewerken">${svg('edit')}</button>
    <button class="iconbtn" data-la="del" data-id="${l.id}" title="Verwijderen" style="color:#ff8a8a">${svg('del')}</button></div>`).join('')}</div>`;
}
function bindLogList(el) {
  $$('[data-la]', el).forEach(b => b.onclick = async () => {
    const id = b.dataset.id, a = b.dataset.la;
    if (a === 'act') { await setActive(id); }
    else if (a === 'edit') editLog(id);
    else if (a === 'del') deleteLog(id);
    else if (a === 'up') moveLog(id, -1);
    else if (a === 'down') moveLog(id, 1);
  });
}
async function setActive(id) { ST.activeId = id; await DB.put('settings', { key: 'activeLog', value: id }); renderLogSel(); refresh(); }

/* ---------- Dashboard ---------- */
const RENDER = {};
RENDER.dashboard = async el => {
  const L=ST.activeId?await getLog(ST.activeId):null;
  const prof=L?profileOf(L.rec):activeProfile();
  if(L)await earlier(L);
  let h=dashTop(L,prof);
  if (L) {
    const r = L.rec, pull = curPull(L), q = L.quality, d = L.data;
    const F = findingsOf(L, pull); const sm = sevSummary(F);
    const st = pullStats(L, pull);
    const rpmMin = d.rpm ? minOf(d.rpm) : NaN, rpmMax = d.rpm ? maxOf(d.rpm) : NaN;
    const gears = pull ? (isNum(pull.gear) ? pull.gear + (pull.gearEst ? ' (geschat)' : '') : 'onbekend') : '—';
    const pw = powerOf(L, pull);
    h += `<div class="card"><div class="row" style="margin-bottom:10px"><div style="min-width:0;flex:1"><h3 style="margin:0">Actieve log</h3><div style="font-size:19px;font-weight:800">${esc(r.version)}</div><div class="mut small" style="word-break:break-all">${esc(r.fileName)}</div></div>
      <div style="text-align:right">${badge(sm.overall, sm.overall === 'green' ? 'Geen afwijking' : sm.overall === 'gray' ? 'Niet beoordeelbaar' : sm.overall === 'red' ? `${sm.red} kritiek` : `${sm.orange} ${sm.orange > 1 ? 'aandachtspunten' : 'aandachtspunt'}`)}</div></div>
      <div class="kpis">
        <div class="kpi"><span>Datum / tijd</span><b style="font-size:15px">${fmtDate(r.logDate)}</b></div>
        <div class="kpi"><span>Datapunten</span><b>${fmtInt(L.rows)}</b><i>${isNum(L.meta.sampleRate) ? L.meta.sampleRate.toFixed(1) + ' Hz · ' + fmt(L.meta.duration, 1) + ' s' : 'geen tijdkolom'}</i></div>
        <div class="kpi"><span>RPM-bereik log</span><b style="font-size:16px">${fmtInt(rpmMin)}–${fmtInt(rpmMax)}</b><i>${pull ? 'pull ' + fmtInt(pull.rpmStart) + '–' + fmtInt(pull.rpmEnd) : 'geen pull'}</i></div>
        <div class="kpi"><span>Versnelling</span><b>${esc(gears)}</b><i>${L.pulls.length} pull(s)</i></div>
        <div class="kpi"><span>Brandstof</span><b style="font-size:16px">${esc(r.fuel || '—')}</b></div>
        <div class="kpi"><span>Logkwaliteit</span><b style="color:var(--${q.level === 'green' ? 'ok' : q.level === 'orange' ? 'warn' : 'bad'})">${q.label}</b><i>${q.score}/100</i></div>
        <div class="kpi"><span>Bevindingen</span><b style="display:flex;gap:9px"><span style="color:var(--bad)">${sm.red}</span><span style="color:var(--warn)">${sm.orange}</span><span style="color:var(--ok)">${sm.green}</span><span style="color:var(--na)">${sm.gray}</span></b><i>rood/oranje/groen/n.v.t.</i></div>
        <div class="kpi"><span>Vermogensschatting</span><b>${pw.ok ? '≈ ' + fmtInt(pw.methods[0].peakHp) + ' pk' : '—'}</b><i>${pw.ok ? '± ' + (pw.methods[0].unc * 100).toFixed(0) + '% · ' + pw.methods[0].kind : 'onvoldoende gegevens'}</i></div>
      </div>
      ${L.meta.info['Map-bestand'] || L.meta.info['Ecu PRGID'] ? `<div class="small mut" style="margin-top:10px">${L.meta.info['Map-bestand'] ? 'Map: <b style="color:var(--txt)">' + esc(L.meta.info['Map-bestand']) + '</b>' : ''}${L.meta.info['MHD versie'] ? ' · MHD ' + esc(L.meta.info['MHD versie']) : ''}${L.meta.info['Ecu PRGID'] ? ' · PRGID ' + esc(L.meta.info['Ecu PRGID']) : ''}</div>` : ''}
      ${L.pulls.length ? `<div style="margin-top:10px"><span class="mut small">Geanalyseerde pull</span>${pullSelect(L, 'dPull')}</div>` : ''}
    </div>`;
    // key values
    const kv = [];
    const add = (lab, v) => kv.push(`<div class="kpi"><span>${lab}</span><b style="font-size:16px">${v}</b></div>`);
    if (st.boost_act) add('Piek boost', `${fmt(st.boost_act.max, 2)} bar<i> · ${fmt(st.boost_act.max * PSI_PER_BAR, 1)} psi</i>`);
    if (st.boost_tgt) add('Piek target', `${fmt(st.boost_tgt.max, 2)} bar<i> · ${fmt(st.boost_tgt.max * PSI_PER_BAR, 1)} psi</i>`);
    if (st.wgdc) add('Max WGDC', fmt(st.wgdc.max, 1) + ' %');
    if (st.airmass) add('Max luchtmassa', fmtInt(st.airmass.max) + ' kg/h');
    if (st.torque) add('Max ECU-koppel', fmtInt(st.torque.max) + ' Nm');
    if (isNum(st.corrWorst)) add('Slechtste timing corr.', fmt(st.corrWorst, 2) + '°');
    if (st.ign_avg) add('Ontsteking (gem.)', fmt(st.ign_avg.avg, 1) + '°');
    if (st.lambda_act) add('AFR min / max', fmt(st.lambda_act.min * stoich(), 2) + ' / ' + fmt(st.lambda_act.max * stoich(), 2) + `<i> · λ ${fmt(st.lambda_act.min, 3)} / ${fmt(st.lambda_act.max, 3)}</i>`);
    if (st.hpfp_act) add('Fuel rail pressure', fmtInt(st.hpfp_act.min) + '–' + fmtInt(st.hpfp_act.max) + ' bar<i> · min–max</i>');
    if (st.lpfp_act) add('LPFP min', fmt(st.lpfp_act.min, 2) + ' bar');
    if (st.iat) add('IAT start → max', fmt(st.iat.start, 0) + ' → ' + fmt(st.iat.max, 0) + ' °C');
    if (st.coolant) add('Koelvloeistof', fmt(st.coolant.max, 0) + ' °C');
    if (st.egt) add('EGT max (berekend)', fmt(st.egt.max, 0) + ' °C');
    if (st.ewg) add('EWG-positie', fmt(st.ewg.min, 2) + ' → ' + fmt(st.ewg.max, 2) + ' mm');
    if (isNum(st.spoolRpm)) add('Spool (90% target)', fmtInt(st.spoolRpm) + ' rpm' + (isNum(st.spoolTime) ? `<i> · ${st.spoolTime.toFixed(2)} s</i>` : ''));
    h += `<div class="card"><h3>Belangrijkste meetwaarden ${pull ? '(pull)' : '(volledige log)'}</h3>${kv.length ? `<div class="kpis">${kv.join('')}</div>` : '<p class="mut">Geen kernparameters gevonden.</p>'}
      <div class="row" style="margin-top:12px"><button class="btn sm" data-act="go" data-to="analysis">Volledige analyse →</button><button class="btn sm" data-act="go" data-to="graphs">Grafieken →</button><button class="btn sm" data-act="go" data-to="reports">Rapport →</button></div></div>`;
    // top findings
    const top = F.filter(f => f.sev === 'red' || f.sev === 'orange').slice(0, 4);
    await earlier(L);
    const DG = diagnose(L, pull), dsum = diagSummary(DG), dtop = DG.filter(d => d.sev !== 'info').slice(0, 3);
    h += `<div class="card ${dsum.lvl === 'red' ? 'accent' : ''}"><div class="row"><h3 style="flex:1;margin:0">Diagnose</h3>${badge(dsum.lvl, dsum.lvl === 'gray' ? '—' : dsum.lvl === 'green' ? 'OK' : dsum.lvl === 'red' ? 'ACTIE' : 'AANDACHT')}</div><p style="margin:8px 0">${esc(dsum.txt)}</p>${dtop.map(d => `<div class="row" style="padding:6px 0;border-top:1px solid var(--line)">${badge(DIAG_BADGE[d.sev][0], DIAG_BADGE[d.sev][1])}<span style="flex:1;min-width:0">${esc(d.title)}</span></div>`).join('')}<div class="row" style="margin-top:10px"><button class="btn sm" data-act="go" data-to="diagnose">Diagnose & oplossingen →</button></div></div>`;
    if (top.length) h += `<div class="card"><h3>Belangrijkste aandachtspunten</h3>${top.map(f => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)">${badge(f.sev, f.sev === 'red' ? 'ROOD' : 'ORANJE')}<span style="flex:1;min-width:0">${esc(f.title)}${f.rpm ? ` <span class="mut small">@ ${fmtInt(f.rpm)} rpm</span>` : ''}</span></div>`).join('')}</div>`;
  }
  // profile
  h += `<div class="grid g2"><div class="card"><div class="row"><h3 style="flex:1;margin:0">Voertuigprofiel</h3><button class="btn sm" data-act="go" data-to="settings">Aanpassen</button></div>
    ${L&&prof.model.includes('Touring')?touringArt():''}
    <dl class="kv" style="margin-top:10px"><dt>Auto</dt><dd>${esc(prof.model)}</dd><dt>Motor</dt><dd>${esc(prof.engine)}</dd><dt>Turbo</dt><dd>${esc(prof.turbo)}</dd><dt>Transmissie</dt><dd>${esc(optLabel(prof.transmission))}${prof.tcu && !/^Geen/.test(prof.tcu) ? ' · ' + esc(optLabel(prof.tcu)) : ''}</dd><dt>Aandrijving</dt><dd>${esc(optLabel(prof.drive || 'Achterwielaandrijving'))}</dd><dt>Brandstof</dt><dd>${esc(optLabel(prof.fuel))}</dd><dt>Brandstofpomp</dt><dd>${esc(hpfpInfo(prof).name)}</dd><dt>Software</dt><dd>${esc(optLabel(prof.software))}</dd><dt>Huidige map</dt><dd>${esc(optLabel(prof.map))}</dd></dl>
    <div class="chips" style="margin-top:10px">${(prof.mods || []).map(m => `<span class="chip" style="cursor:default">${esc(m)}</span>`).join('')}</div></div>
    <div class="card"><h3>Logs (${ST.logs.length})</h3>${ST.logs.length ? logListHTML(false) : '<p class="mut">Nog geen logs.</p>'}</div></div>`;
  el.innerHTML = h;
  bindModes(el);bindCommon(el); bindLogList(el);
  if (L) bindPullSelect(el, L, 'dPull');
  const drop = $('#drop', el);
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => importFiles(e.dataTransfer.files));
};

/* ---------- Log analysis page ---------- */
function findingHTML(f, open) {
  return `<details class="finding ${f.sev}" ${open ? 'open' : ''}><summary>${badge(f.sev, f.sev === 'gray' ? 'N.V.T.' : SEV_LABEL[f.sev])}
    <div class="ft"><b>${esc(f.title)}</b><small>${esc(f.cat)}${f.rpm ? ' · @ ' + fmtInt(f.rpm) + ' rpm' : ''}${f.measured && f.measured !== '—' ? ' · ' + esc(f.measured) : ''}</small></div></summary>
    <div class="fb"><dl class="kv" style="margin-bottom:8px">
      <dt>Ernst</dt><dd>${SEV_LABEL[f.sev]}</dd>
      <dt>RPM</dt><dd>${f.rpm ? fmtInt(f.rpm) + ' rpm' : '—'}</dd>
      <dt>Gemeten</dt><dd>${esc(f.measured || '—')}</dd>
      <dt>Target</dt><dd>${esc(f.target || 'niet beschikbaar')}</dd>
      ${f.extra ? `<dt>Details</dt><dd>${esc(f.extra)}</dd>` : ''}</dl>
      ${f.explanation ? `<p style="margin:6px 0">${esc(f.explanation)}</p>` : ''}
      ${f.causes && f.causes.length ? `<b class="small mut">MOGELIJKE OORZAKEN</b><ul>${f.causes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${f.tuner ? `<div class="tq"><b class="small">BESPREEKPUNT VOOR DE TUNER</b><br>${esc(f.tuner)}</div>` : ''}</div></details>`;
}
RENDER.analysis = async el => {
  const L = ST.activeId ? await getLog(ST.activeId) : null;
  if (!L) { el.innerHTML = '<h2>Log Analysis</h2>' + noLogCard(); bindCommon(el); return; }
  const pull = curPull(L), F = findingsOf(L, pull), sm = sevSummary(F), q = L.quality;
  const st = pullStats(L, pull);
  let h = `<h2>Log Analysis</h2><div class="card"><div class="row"><div style="flex:1 1 100%;min-width:0"><b>${esc(L.rec.version)}</b> <span class="mut small">${esc(L.rec.name)}</span></div>${badge(sm.overall, sm.overall === 'green' ? 'Geen duidelijke afwijking' : sm.overall === 'red' ? 'Mogelijk serieus probleem' : sm.overall === 'orange' ? 'Aandachtspunten' : 'Niet beoordeelbaar')}</div>
    <div style="margin-top:10px">${pullSelect(L, 'aPull')}</div>
    <div class="notice" style="margin:10px 0 0"><b>Logkwaliteit: ${q.label} (${q.score}/100)</b><div class="bar-score"><i style="width:${q.score}%;background:var(--${q.level === 'green' ? 'ok' : q.level === 'orange' ? 'warn' : 'bad'})"></i></div><ul style="margin:8px 0 0;padding-left:18px" class="small">${q.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div></div>
    <div class="notice small">Drempelwaarden zijn configureerbaar onder Settings. GROEN = geen duidelijke afwijking gevonden binnen de ingestelde grenzen — dit betekent niet automatisch dat de auto veilig is. Ontbrekende gegevens worden als <b>niet beoordeelbaar</b> weergegeven.</div>
    <div class="card"><h3>Bevindingen (${F.length})</h3><div class="row" style="margin-bottom:10px">${badge('red', sm.red + ' rood')}${badge('orange', sm.orange + ' oranje')}${badge('green', sm.green + ' groen')}${badge('gray', sm.gray + ' n.v.t.')}</div>
    ${F.map(f => findingHTML(f, f.sev === 'red')).join('')}</div>`;
  h += checklistHTML(L);
  if(has(L.data,'ethanol'))h+=`<div class="notice">Ethanol · ${fmt(percentile(Array.from(L.data.ethanol),.5),1)}% · Controleer de brandstof in je profiel.</div>`;
  // parameters per category
  h += `<div class="card"><div class="row"><h3 style="flex:1;margin:0">Beschikbare parameters ${pull ? '(in pull)' : ''}</h3><button class="btn sm" id="mapBtn">Kolomtoewijzing</button></div>`;
  CATS.forEach(cat => {
    const keys = Object.keys(P).filter(k => P[k].c === cat && L.data[k] && k !== 'time');
    if (!keys.length) return;
    h += `<h4 style="margin-top:14px">${cat}</h4><div class="tw"><table><thead><tr><th>Parameter</th><th class="n">Min</th><th class="n">Gem.</th><th class="n">Max</th></tr></thead><tbody>`;
    keys.forEach(k => {
      const s = st[k]; if (!s) return;
      const isB = k.startsWith('boost');
      const dg = ['lambda_act', 'lambda_act2', 'lambda_tgt'].includes(k) ? 3 : isB || k.startsWith('lpfp') || k === 'amb_press' ? 2 : k === 'rpm' || k === 'airmass' || k.startsWith('hpfp') || k === 'torque' ? 0 : 1;
      const u = isB ? 'bar' : P[k].u;
      h += `<tr><td>${esc(P[k].l)}${u ? ` <span class="mut small">[${esc(u)}]</span>` : ''}${isB ? `<div class="mut small">${fmt(s.min * PSI_PER_BAR, 1)} / ${fmt(s.avg * PSI_PER_BAR, 1)} / ${fmt(s.max * PSI_PER_BAR, 1)} psi</div>` : ''}${k.startsWith('lambda') ? `<div class="small" style="color:var(--txt)">AFR: ${fmt(s.min * stoich(), 2)} / ${fmt(s.avg * stoich(), 2)} / ${fmt(s.max * stoich(), 2)}</div>` : ''}</td><td class="n">${fmt(s.min, dg)}</td><td class="n">${fmt(s.avg, dg)}</td><td class="n">${fmt(s.max, dg)}</td></tr><tr><td colspan="4" class="mut" style="font-size:11px;padding-top:0;word-break:break-word">Bron: ${esc(L.conv[k].name)} · ${esc(L.conv[k].note)}</td></tr>`;
    });
    h += `</tbody></table></div>`;
  });
  if (isNum(st.spoolRpm)) h += `<h4 style="margin-top:14px">Turbo spool-up & respons</h4><dl class="kv"><dt>90% van piekboost bereikt</dt><dd>${fmtInt(st.spoolRpm)} rpm</dd><dt>Tijd vanaf start pull</dt><dd>${isNum(st.spoolTime) ? st.spoolTime.toFixed(2) + ' s' : 'geen tijdkolom'}</dd><dt>Referentie</dt><dd>${boostStr(st.spoolRef)}</dd></dl>`;
  const notes = [];
  if (L.meta.boostMode) notes.push(`Boost geïnterpreteerd als ${L.meta.boostMode === 'absolute' ? 'absolute druk (omgerekend naar relatief)' : 'relatieve druk (overdruk)'} — ${L.meta.boostReason}.`);
  if (L.meta.corrSign) notes.push(`Timing corrections: ${L.meta.corrReason}. In deze app betekent een negatieve waarde terugregeling.`);
  if (notes.length) h += `<div class="notice small" style="margin-top:12px">${notes.map(esc).join('<br>')}</div>`;
  h += '</div>';
  el.innerHTML = h;
  bindPullSelect(el, L, 'aPull');
  $('#mapBtn', el).onclick = () => mappingModal(L);
};
const CHECKLIST = [
  ['Basis', [['rpm', 'RPM', 1], ['pedal', 'Accel Ped. Pos.', 1], ['throttle', 'Throttle Position', 1], ['gear', 'Gear', 1], ['speed', 'Speed (voor nauwkeurige vermogensschatting)', 1], ['time', 'Time', 1]]],
  ['Boost', [['boost_act', 'Boost (pre-throttle)', 1], ['boost_tgt', 'Boost target', 1], ['wgdc', 'WGDC', 1], ['ewg', 'Raw pos. EWG', 0], ['boost_mani', 'Boost (mani)', 0], ['boost_dev_log', 'Boost deviation', 0]]],
  ['Motor', [['load_act', 'Load act.', 1], ['load_req', 'Load req.', 1], ['airmass', 'MAF', 1], ['torque', 'Torque act.', 1], ['torque_lim_idx', 'Torque Limit Index', 0], ['amb_press', 'Amb. pressure', 0]]],
  ['Ontsteking', [['ign_cyl', 'Timing Cyl. 1–6', 1], ['cor_cyl', 'Cyl1–6 Timing Cor', 1]]],
  ['Brandstof', [['lambda_act', 'Lambda (AFR)', 1], ['lambda_tgt', 'Lambda target', 1], ['hpfp_act', 'Rail pressure', 1], ['hpfp_tgt', 'Rail pressure target', 0], ['lpfp_act', 'Low pressure fuel (LPFP)', 1], ['hpfp_angle', 'HPFP-hoek / MSV angle', 0], ['stft', 'STFT', 0]]],
  ['Temperatuur', [['iat', 'IAT', 1], ['coolant', 'Coolant temp', 0], ['oil', 'Oil temp', 0], ['egt', 'Exhaust gas calculated temp.', 0], ['amb_temp', 'Ambient temp', 0]]]
];
function checklistHTML(L) {
  const ok = k => k === 'ign_cyl' || k === 'cor_cyl' ? CYL.filter(n => has(L.data, k + n)).length : (has(L.data, k) ? 6 : 0);
  let miss = 0, missEss = 0, tot = 0;
  const rows = CHECKLIST.map(([g, items]) => `<h4 style="margin:12px 0 4px">${g}</h4>` + items.map(([k, label, ess]) => {
    const c = ok(k); const full = c === 6, part = c > 0 && c < 6; tot++; if (!full) { miss++; if (ess) missEss++; }
    return `<div class="row" style="padding:4px 0;gap:8px;flex-wrap:nowrap"><span style="width:20px;text-align:center;color:var(--${full ? 'ok' : part ? 'warn' : ess ? 'bad' : 'na'})">${full ? '✓' : part ? '◐' : '✗'}</span><span style="flex:1">${esc(label)}${part ? ` <span class="mut small">(${c}/6 cil.)</span>` : ''}</span><span class="small ${ess ? '' : 'mut'}">${ess ? 'belangrijk' : 'handig'}</span></div>`;
  }).join('')).join('');
  return `<div class="card"><details class="acc" ${missEss ? 'open' : ''}><summary>MHD logchecklist — ${tot - miss}/${tot} aanwezig${missEss ? ` · <span style="color:var(--bad)">${missEss} belangrijke ontbreken</span>` : ''}</summary>
    <p class="small mut" style="margin:6px 0 0">Zet de ontbrekende parameters aan in de MHD-logger (Logger → parameters) voor een volledige analyse. Belangrijk = nodig voor de automatische controles; handig = extra inzicht (bijv. snelheid voor de vermogensschatting via acceleratie).</p>${rows}</details></div>`;
}
RENDER.diagnose = async el => {
  const L = ST.activeId ? await getLog(ST.activeId) : null;
  if (!L) { el.innerHTML = '<h2>Diagnose</h2>' + noLogCard(); bindCommon(el); return; }
  const history=await historyHTML(L);
  const pull = curPull(L), D = diagnose(L, pull), sm = diagSummary(D);
  const parts = []; D.forEach(d => d.parts.forEach(p => { if (!parts.find(x => x.p === p.p)) parts.push(Object.assign({ from: d.title, sev: d.sev }, p)); }));
  el.innerHTML = `<h2>Diagnose</h2>
    <div class="card ${sm.lvl === 'red' ? 'accent' : ''}"><div class="row"><div style="flex:1 1 100%;min-width:0"><b>${esc(L.rec.version)}</b> <span class="mut small">${esc(L.rec.name)}</span></div></div><div style="margin-top:8px">${pullSelect(L, 'dgPull')}</div>
      <div class="notice ${sm.lvl === 'red' ? 'bad' : sm.lvl === 'orange' ? 'warn' : sm.lvl === 'gray' ? '' : 'ok'}" style="margin:12px 0 0"><b>${esc(sm.txt)}</b></div></div>
    <div class="card">${logPlan(L)}</div>${history}${priorEvent(L)}
    ${D.map((d, i) => diagCardHTML(d, i === 0 || d.sev === 'critical')).join('')}
    ${parts.length ? `<div class="card"><h3>Checklist onderdelen (${parts.length})</h3><p class="small mut" style="margin-top:0">Alle onderdelen die uit de diagnoses hierboven komen, met de belangrijkste eerst. Vink af wat is nagekeken.</p>${parts.sort((a, b) => DIAG_SEV[b.sev] - DIAG_SEV[a.sev]).map((p, i) => `<label class="row" style="padding:8px 0;border-top:1px solid var(--line);flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-pc="${i}" ${(L.rec.partsDone || []).includes(p.p) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--red);flex:0 0 auto;margin-top:2px"><span style="flex:1;min-width:0"><b>${esc(p.p)}</b><br><span class="small">${esc(p.a)}</span><br><span class="small mut">${esc(p.from)}</span></span></label>`).join('')}</div>` : ''}
    <div class="notice small">De diagnose wordt automatisch gemaakt op basis van patronen in de log. Hij wijst naar de meest waarschijnlijke oorzaken en wat je moet controleren, maar kan een werkplaats of je tuner niet vervangen. Laat werk aan het brandstof- of ontstekingssysteem en aan de tune over aan een vakman. Bij een kritieke diagnose: vermijd vollast tot het is nagekeken.</div>`;
  bindPullSelect(el, L, 'dgPull');
  const sorted = parts.sort((a, b) => DIAG_SEV[b.sev] - DIAG_SEV[a.sev]);
  $$('[data-pc]', el).forEach(c => c.onchange = async () => { const name = sorted[+c.dataset.pc].p; const set = new Set(L.rec.partsDone || []); if (c.checked) set.add(name); else set.delete(name); L.rec.partsDone = [...set]; await saveRec(L.rec); });
};
function mappingModal(L) {
  const opts = ci => `<option value="-1">— niet gebruiken —</option>` + L.meta.header.map((hname, i) => `<option value="${i}" ${ci === i ? 'selected' : ''}>${esc(hname)}</option>`).join('');
  const keys = ASSIGN_ORDER;
  openModal(`<h3>Kolomtoewijzing</h3><p class="small mut">Automatisch herkend op basis van kolomnamen. Pas een toewijzing aan als een parameter verkeerd of niet herkend is. Er worden nooit kolommen verzonnen: alleen bestaande CSV-kolommen kunnen worden gekozen.</p>
    <div class="tw"><table><thead><tr><th>Parameter</th><th>CSV-kolom</th></tr></thead><tbody>${keys.map(k => `<tr><td class="small">${esc(P[k].l)}${L.conv[k] ? `<div class="mut" style="font-size:11px">${esc(L.conv[k].note)}</div>` : ''}</td><td><select class="mapsel" data-k="${k}">${opts(L.assigned[k] ?? -1)}</select></td></tr>`).join('')}</tbody></table></div>
    ${L.unmapped.length ? `<details class="acc" style="margin-top:10px"><summary>Niet toegewezen kolommen (${L.unmapped.length})</summary><p class="small mut">${L.unmapped.map(u => esc(u.h)).join(' · ')}</p></details>` : ''}
    <div class="row" style="margin-top:12px"><button class="btn ghost" id="mReset">Automatisch herstellen</button><span class="sp"></span><button class="btn ghost" id="mCancel">Annuleren</button><button class="btn pri" id="mSave">Toepassen</button></div>`, el => {
    $('#mCancel', el).onclick = closeModal;
    $('#mReset', el).onclick = async () => { L.rec.overrides = {}; await saveRec(L.rec); invalidate(L.id); closeModal(); toast('Automatische herkenning hersteld'); refresh(); };
    $('#mSave', el).onclick = async () => {
      const ov = {};
      $$('select[data-k]', el).forEach(s => { const k = s.dataset.k, v = +s.value; if ((L.assigned[k] ?? -1) !== v) ov[k] = v; });
      L.rec.overrides = Object.assign({}, L.rec.overrides || {}, ov);
      // remove duplicate usage
      await saveRec(L.rec); invalidate(L.id); closeModal(); toast('Kolomtoewijzing toegepast'); refresh();
    };
  });
}
