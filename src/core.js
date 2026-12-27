'use strict';
/* =========================================================
   B58 MHD Log Analyzer — core: helpers, storage, parameters
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isNum = v => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PSI_PER_BAR = 14.5038;
const SEV_ORDER = { red: 3, orange: 2, gray: 1, green: 0 };
const SEV_LABEL = { green: 'GROEN', orange: 'ORANJE', red: 'ROOD', gray: 'NIET BEOORDEELBAAR' };

function fmt(v, d = 1) { return isNum(v) ? v.toFixed(d) : '—'; }
function fmtInt(v) { return isNum(v) ? Math.round(v).toLocaleString('nl-NL') : '—'; }
function fmtDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('nl-NL', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
}
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast on' + (err ? ' err' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.className = 'toast', err ? 5200 : 2600);
}
function stoich() { return (typeof ST !== 'undefined' && ST.settings && ST.settings.stoichAFR) || 14.7; }
// fuel blend: ethanol % (volume) → stoichiometric AFR (linear in mass fraction: gasoline 14.7, ethanol 9.0) and density (kg/L)
function fuelOf(prof) {
  let e = parseFloat(prof && prof.ethanol);
  if (!isNum(e)) { const m = String((prof && prof.fuel) || '').match(/\bE\s?(\d{1,3})\b/i); e = m ? +m[1] : 5; }
  e = Math.max(0, Math.min(100, e)); const v = e / 100, w = v * 0.789 / (v * 0.789 + (1 - v) * 0.745);
  return { eth: e, afr: w * 9.0 + (1 - w) * 14.7, rho: v * 0.789 + (1 - v) * 0.745 };
}
function lamStr(l) { return isNum(l) ? `${(l * stoich()).toFixed(2)} AFR (λ ${l.toFixed(3)})` : '—'; }
function boostStr(bar) { return isNum(bar) ? `${bar.toFixed(2)} bar / ${(bar * PSI_PER_BAR).toFixed(1)} psi` : '—'; }

/* ---------------- IndexedDB storage ---------------- */
const STORES = ['logs', 'raws', 'profiles', 'settings', 'reports', 'comparisons'];
const DB = {
  db: null, mem: null,
  open() {
    return new Promise(res => {
      let r;
      try { r = indexedDB.open('b58-mhd-analyzer', 1); } catch (e) { this.useMem(); return res(false); }
      r.onupgradeneeded = () => {
        const d = r.result;
        STORES.forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: n === 'settings' ? 'key' : 'id' }); });
      };
      r.onsuccess = () => { this.db = r.result; res(true); };
      r.onerror = () => { this.useMem(); res(false); };
      r.onblocked = () => { this.useMem(); res(false); };
    });
  },
  useMem() { this.mem = {}; STORES.forEach(s => this.mem[s] = new Map()); },
  _req(store, mode, fn) {
    if (this.mem) return Promise.resolve(fn(null));
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, mode); const os = tx.objectStore(store);
      const rq = fn(os);
      tx.oncomplete = () => res(rq && 'result' in rq ? rq.result : undefined);
      tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Opslag afgebroken (mogelijk opslaglimiet bereikt)'));
    });
  },
  all(s) { if (this.mem) return Promise.resolve([...this.mem[s].values()].map(v => structuredClone(v))); return this._req(s, 'readonly', os => os.getAll()); },
  get(s, k) { if (this.mem) return Promise.resolve(this.mem[s].has(k) ? structuredClone(this.mem[s].get(k)) : undefined); return this._req(s, 'readonly', os => os.get(k)); },
  put(s, v) { if (this.mem) { this.mem[s].set(v[s === 'settings' ? 'key' : 'id'], structuredClone(v)); return Promise.resolve(); } return this._req(s, 'readwrite', os => os.put(v)); },
  del(s, k) { if (this.mem) { this.mem[s].delete(k); return Promise.resolve(); } return this._req(s, 'readwrite', os => os.delete(k)); },
  clear(s) { if (this.mem) { this.mem[s].clear(); return Promise.resolve(); } return this._req(s, 'readwrite', os => os.clear()); }
};

/* ---------------- Defaults ---------------- */
const DEFAULT_PROFILE = {
  id: 'prof_default', name: 'Mijn BMW 340i', model: 'BMW 340i Touring (F31)', engine: 'B58 Gen 1', turbo: 'Pure600',
  mods: ['Open downpipe', 'High-flow turbo inlet', 'Upgraded charge pipe', 'Ross Racing PCV Vented Kit', 'Ross Racing high-side hose', 'Upgraded intake hose'],
  fuel: 'Euro 98', software: 'MHD Custom Tune', map: 'Base Map van tuner',
  transmission: 'ZF 8HP automaat', drive: 'Achterwielaandrijving', tcu: 'xHP Stage 3', hpfpType: 'tu', injLimit: 92,
  // physics assumptions (editable) for power estimation
  mass: 1690, cd: 0.29, frontal: 2.2, crr: 0.010, drivetrainLoss: 15, tireSize: '255/40 R18', physVer: 5,
  finalDrive: 2.81, gearRatios: '5.000, 3.200, 2.143, 1.720, 1.314, 1.000, 0.822, 0.640', tireCirc: ''
};
const VERSION_PRESETS = ['Stock / Original', 'Base Map', 'Custom Tune V1', 'Custom Tune V2', 'Custom Tune V3', 'Custom Tune V4', 'Custom Tune V5', 'Custom Tune V6', 'Custom Tune V7', 'Custom Tune V8', 'Final Tune'];
const DEFAULT_SETTINGS = {
  setVer: 2, boostUnit: 'bar', lambdaUnit: 'afr', powerStd: 'din', matchGear: true, stoichAFR: 14.7, wotPedal: 90, minPullSec: 1.5, minPullRpmSpan: 1200,
  boostMode: 'auto', corrSign: 'auto', compareStep: 100,
  th: {
    boostUnderO: 0.15, boostUnderR: 0.30, boostOverO: 0.15, boostOverR: 0.30, boostMinRpm: 3000, boostMinSamples: 3,
    wgdcO: 90, wgdcR: 98,
    corrN: -1.5, corrO: -3.0, corrR: -5.0, corrSimR: 4, spreadO: 3.0, spreadR: 5.0,
    lamLeanO: 0.04, lamLeanR: 0.08, lamRichO: 0.08, lamWotMax: 0.92,
    angleO: 116, angleR: 124, hpfpDropO: 8, hpfpDropR: 15, hpfpMinO: 150, hpfpMinR: 110,
    lpfpMinO: 4.0, lpfpMinR: 3.0,
    iatO: 50, iatR: 60, iatRiseO: 10, egtO: 950, egtR: 1000, spoolRate: 0.05,
    thrO: 85, thrR: 60,
    loadDevO: 15, loadDevR: 30, loadDropO: 12,
    cmpIat: 10, cmpIatBad: 20, cmpAmb: 10, cmpAmbBad: 20, cmpOverlap: 2000, cmpOverlapBad: 1000
  }
};
const TH_META = [
  ['Boost', [['boostUnderO', 'Undershoot oranje', 'bar'], ['boostUnderR', 'Undershoot rood', 'bar'], ['boostOverO', 'Overshoot oranje', 'bar'], ['boostOverR', 'Overshoot rood', 'bar'], ['boostMinRpm', 'Beoordelen vanaf', 'rpm'], ['boostMinSamples', 'Min. aaneengesloten samples', '#'], ['spoolRate', 'Spool: boost stijgt nog met ≥', 'bar/s']]],
  ['WGDC', [['wgdcO', 'Hoge WGDC oranje', '%'], ['wgdcR', 'Hoge WGDC rood', '%']]],
  ['Ontsteking', [['corrN', 'Correctie meetellen in patronen vanaf', '° (≤)'], ['corrO', 'Timing correction oranje', '° (≤)'], ['corrR', 'Timing correction rood', '° (≤)'], ['corrSimR', 'Rood als zoveel cilinders tegelijk ≤ oranje-grens', '#'], ['spreadO', 'Spreiding cilinders oranje', '°'], ['spreadR', 'Spreiding cilinders rood', '°']]],
  ['Lambda', [['lamLeanO', 'Armer dan target oranje', 'λ'], ['lamLeanR', 'Armer dan target rood', 'λ'], ['lamRichO', 'Rijker dan target oranje', 'λ'], ['lamWotMax', 'Max λ vollast (zonder target)', 'λ']]],
  ['Brandstofdruk', [['angleO','MSV oranje','°'],['angleR','MSV rood','°'],['hpfpDropO', 'HPFP onder target oranje', '%'], ['hpfpDropR', 'HPFP onder target rood', '%'], ['hpfpMinO', 'HPFP minimum oranje (zonder target)', 'bar'], ['hpfpMinR', 'HPFP minimum rood (zonder target)', 'bar'], ['lpfpMinO', 'LPFP minimum oranje', 'bar'], ['lpfpMinR', 'LPFP minimum rood', 'bar']]],
  ['Temperatuur', [['iatO', 'IAT oranje', '°C'], ['iatR', 'IAT rood', '°C'], ['iatRiseO', 'IAT-stijging tijdens pull', '°C'], ['egtO', 'EGT (berekend) oranje', '°C'], ['egtR', 'EGT (berekend) rood', '°C']]],
  ['Gasklep & belasting', [['thrO', 'Gasklep sluit oranje (<)', '%'], ['thrR', 'Gasklep sluit rood (<)', '%'], ['loadDevO', 'Load act vs req oranje', '%'], ['loadDevR', 'Load act vs req rood', '%'], ['loadDropO', 'Load-dip tijdens pull', '%']]],
  ['Logvergelijking', [['cmpIat', 'IAT-verschil beperkt', '°C'], ['cmpIatBad', 'IAT-verschil onbetrouwbaar', '°C'], ['cmpAmb', 'Omgevingstemp. verschil beperkt', '°C'], ['cmpAmbBad', 'Omgevingstemp. onbetrouwbaar', '°C'], ['cmpOverlap', 'RPM-overlap minimaal (eerlijk)', 'rpm'], ['cmpOverlapBad', 'RPM-overlap minimaal (beperkt)', 'rpm']]]
];

/* ---------------- Parameter dictionary ----------------
   Each key: label, cat, unit (canonical), patterns (first match wins, priority order), ex (exclusions) */
const CYL = [1, 2, 3, 4, 5, 6];
const P = {
  time: { l: 'Tijd', c: 'Overig', u: 's', re: [/^time\b/, /^tijd/, /^timestamp/, /^elapsed/, /^t$/] },
  rpm: { l: 'RPM', c: 'Motor', u: 'rpm', re: [/^rpm\b/, /^engine ?speed/, /^engine rpm/, /^motortoerental/, /^toerental/, /^n_?mot/, /\brpm$/], ex: [/target|limit|idle|soll|max/] },
  gear: { l: 'Versnelling', c: 'Overig', u: '', re: [/^gear\b/, /^(current|actual|engaged) gear/, /^versnelling/, /^gang\b/], ex: [/ratio|target|req|desired|shift/] },
  speed: { l: 'Snelheid', c: 'Overig', u: 'km/h', re: [/^vehicle ?speed/, /^speed\b/, /^veh\.? ?speed/, /^snelheid/, /^vss/], ex: [/fan|wheel|limit/] },
  pedal: { l: 'Gaspedaal', c: 'Motor', u: '%', re: [/^acc(el)?\.? ?ped/, /acc(el(erator)?)?\.? ?pedal/, /^pedal/, /^app\b/, /^gaspedaal/, /pedal pos/] },
  throttle: { l: 'Gasklepstand', c: 'Motor', u: '%', re: [/^throttle( (position|angle|pos\.?|act(ual)?))?\b/, /^tps\b/, /^gasklep/, /throttle ?plate/], ex: [/target|req|desired|model|pedal|soll/] },
  load_act: { l: 'Engine load', c: 'Motor', u: '%', re: [/^load\.? ?act/, /^load \(rel/, /^load\b(?!.*(req|target|spec|max|des))/, /^engine load/, /^rel(ative)?\.? load/, /^motorbelasting/], ex: [/req|target|spec|max|desired|limit/] },
  load_req: { l: 'Requested load', c: 'Motor', u: '%', re: [/^load.*(req|target|spec|desired)/, /^(req|requested|target) load/] },
  boost_act: { l: 'Boost actual', c: 'Boost', u: 'bar', re: [/^boost(?!.*(target|tgt|setpoint|req|limit|dev|error|soll|spec|max))/, /boost.*act/, /^map\b/, /manifold ?(abs(olute)?)? ?press/, /charge ?press.*(act|ist)/, /^laaddruk(?!.*(target|doel))/], ex: [/target|tgt|setpoint|req|limit|dev|error|soll|spec|ambient|baro|desired|max/] },
  boost_tgt: { l: 'Boost target', c: 'Boost', u: 'bar', re: [/^boost.*(target|tgt|setpoint|soll|spec|desired)/, /^boost.*req/, /^(target|tgt|desired) boost/, /charge ?press.*(target|setpoint|soll)/, /^laaddruk.*(target|doel)/], ex: [/limit|max|dev|error/] },
  wgdc: { l: 'WGDC', c: 'Boost', u: '%', re: [/^wgdc.*\b(after|pid|final|actual)\b/, /^wgdc(?!.*(base|target|ff|feed))/, /waste ?gate.*(duty|dc)/, /^wastegate/, /^wg ?dc/], ex: [/factor|base|target|feed|\bff\b|distribution/] },
  airmass: { l: 'Air mass / MAF', c: 'Motor', u: 'kg/h', re: [/^air ?mass(?!.*(target|req|des))/, /^maf\b/, /mass ?air ?flow/, /^luchtmassa/, /^air ?flow/], ex: [/target|req|desired|model|per cyl/] },
  torque: { l: 'Calculated torque', c: 'Motor', u: 'Nm', exExtra: 1, re: [/^torque.*(calc|act|actual|engine|ist)/, /^(calc|calculated|actual|engine) torque/, /^torque\b(?!.*(req|target|limit|max|driver|trans|des|loss))/, /^koppel/], ex: [/req|target|limit|\blim\b|max|driver|trans|desired|loss|soll/] },
  ign_avg: { l: 'Ignition timing', c: 'Ontsteking', u: '°', re: [/^(ign(ition)?\.? ?)?timing\.? ?(avg|average|act|actual)?$/, /^ign(ition)?\.? ?(timing|angle|adv)(?!.*(cyl|cor|corr|\d))/, /^spark ?adv/, /^ontsteking(?!.*(cyl|cil|corr))/, /timing avg/], ex: [/cyl|cor|corr|knock|retard|target|base/] },
  lambda_act: { l: 'Lambda / AFR actual', c: 'Brandstof', u: 'λ', re: [/^lambda.*(bank ?1|b1|act|actual|ist)/, /^lambda\b(?!.*(target|req|tgt|soll|spec|bank ?2|b2|des))/, /^afr\b(?!.*(target|req|tgt|bank ?2|des))/, /^afr.*bank ?1/, /wideband/, /^o2.*(bank ?1|b1)/], ex: [/target|req|tgt|soll|spec|desired|bank ?2|b2|integrator|trim|adapt/] },
  lambda_act2: { l: 'Lambda / AFR bank 2', c: 'Brandstof', u: 'λ', re: [/^lambda.*(bank ?2|b2)/, /^afr.*(bank ?2|b2)/], ex: [/target|req|tgt|soll|spec|desired|trim|adapt/] },
  lambda_tgt: { l: 'Lambda / AFR target', c: 'Brandstof', u: 'λ', re: [/^lambda.*(target|req|tgt|soll|spec|setpoint|desired|command)/, /^afr.*(target|req|tgt|command|desired)/, /^(target|req|desired|commanded) (lambda|afr)/] },
  hpfp_act: { l: 'Fuel rail pressure (HPFP)', c: 'Brandstof', u: 'bar', re: [/fuel ?press.*high/, /^hpfp/, /^rail ?press/, /high ?press.*fuel/, /^fuel ?rail/, /hogedruk/], ex: [/target|req|tgt|soll|setpoint|desired|angle|winkel|msv|duration|volume|eff/] },
  hpfp_angle: { l: 'HPFP-hoek (MSV)', c: 'Brandstof', u: '°', re: [/msv.*(angle|winkel|active)/, /hpfp.*(angle|winkel)/, /fuel ?pump.*angle/, /^hdp.*(angle|winkel)/, /pump ?angle/], ex: [/target|max|limit|duration/] },
  hpfp_tgt: { l: 'Fuel rail pressure target', c: 'Brandstof', u: 'bar', re: [/fuel ?press.*high.*(target|req|tgt|soll|setpoint)/, /fuel ?press.*(target|req|tgt).*high/, /^hpfp.*(target|req|tgt)/, /rail ?press.*(target|req|tgt|setpoint)/] },
  lpfp_act: { l: 'Low pressure fuel (LPFP)', c: 'Brandstof', u: 'bar', re: [/fuel ?press.*low/, /^fuel ?low ?press/, /^lpfp/, /low ?press.*fuel/, /^(fuel )?pre-?supply ?press/, /^low ?fuel ?press/, /lagedruk/], ex: [/target|req|tgt|soll|setpoint|desired|specified/] },
  lpfp_tgt: { l: 'LPFP target', c: 'Brandstof', u: 'bar', re: [/^fuel ?low ?press.*(target|req|spec|setpoint)/, /^low ?fuel ?press.*(spec|target|req)/, /fuel ?press.*low.*(target|req|tgt|soll|setpoint)/, /fuel ?press.*(target|req|tgt).*low/, /^lpfp.*(target|req|tgt)/] },
  inj_dc: { l: 'Injector duty cycle', c: 'Brandstof', u: '%', re: [/inj(ector|\.)?.*duty/, /^idc\b/, /inj.*\bdc\b/] },
  inj_time: { l: 'Injectietijd', c: 'Brandstof', u: 'ms', re: [/inj(ector|ection|\.)?.*(time|pulse|pw)/] },
  stft: { l: 'Fuel trim (kort)', c: 'Brandstof', u: '%', re: [/^stft/, /short.*(term|trim)/, /fuel ?trim.*short/, /lambda ?integrator/, /^fuel ?trim(?!.*long)/], ex: [/long/] },
  ltft: { l: 'Fuel trim (lang)', c: 'Brandstof', u: '%', re: [/^ltft/, /long.*(term|trim)/, /fuel ?trim.*long/, /lambda ?adapt/] },
  ethanol: { l: 'Ethanolgehalte', c: 'Brandstof', u: '%', re: [/ethanol/, /^flex ?fuel/, /^e ?content/, /^eth\b/] },
  iat: { l: 'Intake air temp (IAT)', c: 'Temperatuur', u: '°C', re: [/^iat\b/, /intake ?air ?temp/, /^intake ?temp/, /^inlaat ?temp/, /^air ?temp ?intake/], ex: [/charge|post|after|ic\b|cat\b/] },
  cat: { l: 'Charge air temp', c: 'Temperatuur', u: '°C', re: [/charge ?air ?temp/, /^cat\b/, /(post|after) ?(ic|intercooler)/, /^tmap/, /laadlucht/] },
  coolant: { l: 'Koelvloeistoftemp.', c: 'Temperatuur', u: '°C', re: [/coolant/, /^ect\b/, /water ?temp/, /^engine ?temp/, /koelvloeistof/] },
  oil: { l: 'Olietemperatuur', c: 'Temperatuur', u: '°C', re: [/^(engine ?)?oil ?temp/, /olietemp/], ex: [/trans|gear/] },
  amb_press: { l: 'Ambient pressure', c: 'Overig', u: 'bar', re: [/^amb\.? ?press/, /ambient.*press/, /^baro/, /atmos.*press/, /omgevingsdruk/] },
  amb_temp: { l: 'Omgevingstemp.', c: 'Temperatuur', u: '°C', re: [/^amb\.? ?temp/, /ambient.*temp/, /outside.*temp/, /^ambient ?air/, /buitentemp/, /omgevingstemp/] },
  boost_dev_log: { l: 'Boost deviation (gelogd)', c: 'Boost', u: 'bar', re: [/^boost ?dev/, /^charge ?press.*dev/] },
  boost_mani: { l: 'Boost manifold (na gasklep)', c: 'Boost', u: 'bar', re: [/^boost ?\(?mani/, /^boost.*manifold/, /^manifold ?boost/], ex: [/target|dev/] },
  ewg: { l: 'Wastegate-positie (EWG)', c: 'Boost', u: 'mm', re: [/\bewg\b/, /waste ?gate.*pos/, /^wg ?pos/], ex: [/target|req/] },
  torque_lim: { l: 'Torque limit (actief)', c: 'Motor', u: '', re: [/^torque ?lim(it)?\.? ?1?\b(?!.*index)/], ex: [/index/] },
  torque_lim_idx: { l: 'Torque Limit Index', c: 'Motor', u: '', re: [/torque ?limit ?index/, /torque ?lim.*idx/] },
  egt: { l: 'Uitlaatgastemp. (berekend)', c: 'Temperatuur', u: '°C', re: [/exhaust ?gas.*temp/, /^egt\b/, /uitlaatgas/] },
  knock: { l: 'Knock (algemeen)', c: 'Ontsteking', u: '', re: [/^knock(?!.*cyl)/], ex: [/cyl ?\d/] }
};
CYL.forEach(n => {
  P['ign_cyl' + n] = { l: `Timing cil. ${n}`, c: 'Ontsteking', u: '°', cyl: n,
    re: [new RegExp(`^(cyl(inder)?|cil(inder)?)\\.? ?${n}\\b.*(timing|ign|spark)`), new RegExp(`(timing|ign(ition)?|spark).*(cyl(inder)?|cil(inder)?)\\.? ?${n}\\b`)],
    ex: [/cor|corr|knock|retard|delta|adj/] };
  P['cor_cyl' + n] = { l: `Timing corr. cil. ${n}`, c: 'Ontsteking', u: '°', cyl: n,
    re: [new RegExp(`^(cyl(inder)?|cil(inder)?)\\.? ?${n}\\b.*(cor|corr|retard|knock ?ret|kr\\b)`), new RegExp(`(timing ?cor+|corr|knock ?(retard|corr)|retard|kr).*(cyl(inder)?|cil(inder)?)\\.? ?${n}\\b`)] };
});
// Assignment priority (targets/specific before generic)
const ASSIGN_ORDER = ['time', 'rpm', 'boost_dev_log', 'boost_tgt', 'boost_act', 'boost_mani', 'ewg', 'wgdc', 'load_req', 'load_act', 'pedal', 'throttle', 'gear', 'speed', 'airmass', 'torque', 'torque_lim_idx', 'torque_lim',
  ...CYL.map(n => 'cor_cyl' + n), ...CYL.map(n => 'ign_cyl' + n), 'ign_avg', 'knock',
  'lambda_tgt', 'lambda_act2', 'lambda_act', 'hpfp_tgt', 'hpfp_angle', 'hpfp_act', 'lpfp_tgt', 'lpfp_act', 'inj_dc', 'inj_time', 'ltft', 'stft', 'ethanol',
  'egt', 'cat', 'iat', 'coolant', 'oil', 'amb_press', 'amb_temp'];
const CATS = ['Boost', 'Motor', 'Ontsteking', 'Brandstof', 'Temperatuur', 'Overig'];
