/* =========================================================
   Automatic analysis: log quality, findings, power estimation
   ========================================================= */
const has = (d, k) => !!d[k] && Array.from(d[k]).some(isNum);
const corrKeysOf = d => CYL.map(n => 'cor_cyl' + n).filter(k => has(d, k));
const ignKeysOf = d => CYL.map(n => 'ign_cyl' + n).filter(k => has(d, k));

function logQuality(L, pulls) {
  const d = L.data; let score = 0; const notes = [];
  const sr = L.meta.sampleRate;
  if (d.time && isNum(sr)) {
    if (sr >= 10) { score += 20; notes.push(`Samplefrequentie ${sr.toFixed(1)} Hz (goed)`); }
    else if (sr >= 5) { score += 12; notes.push(`Samplefrequentie ${sr.toFixed(1)} Hz (matig — korte pieken kunnen gemist worden)`); }
    else { score += 4; notes.push(`Samplefrequentie ${sr.toFixed(1)} Hz (laag — log minder parameters voor hogere resolutie)`); }
  } else notes.push('Geen tijdkolom — tijdsafhankelijke analyses (respons, vermogen via acceleratie) niet mogelijk');
  if (L.meta.gaps?.length) { score -= 10; notes.push(`${L.meta.gaps.length} gat(en) in de log: samen ${L.meta.gapSec.toFixed(1)} s niet vastgelegd. Een pull wordt daar afgeknipt.`); }
  const best = pulls.find(p => p.best);
  if (best) {
    const span = best.rpmEnd - best.rpmStart;
    if (span >= 3500) { score += 25; notes.push(`Vollast-pull van ${fmtInt(best.rpmStart)} tot ${fmtInt(best.rpmEnd)} rpm`); }
    else if (span >= 2000) { score += 15; notes.push(`Korte pull (${fmtInt(span)} rpm bereik)`); }
    else { score += 6; notes.push(`Zeer korte pull (${fmtInt(span)} rpm)`); }
    if (isNum(best.gear)) { score += 5; if (best.gearEst) notes.push(`Versnelling ${best.gear} geschat uit RPM/snelheid`); }
    else notes.push('Versnelling onbekend');
  } else notes.push('Geen vollast-pull herkend — veel controles zijn dan niet beoordeelbaar');
  const keyParams = [['rpm', 6], ['boost_act', 5], ['boost_tgt', 5], ['wgdc', 3], ['pedal', 3], ['throttle', 2], ['airmass', 3], ['torque', 3], ['ign_avg', 2], ['lambda_act', 5], ['lambda_tgt', 4], ['hpfp_act', 4], ['lpfp_act', 3], ['iat', 3]];
  const missing = [];
  keyParams.forEach(([k, w]) => { if (has(d, k) || (k === 'ign_avg' && ignKeysOf(d).length)) score += w; else missing.push(P[k].l); });
  const cc = corrKeysOf(d).length; score += Math.round(cc / 6 * 7); if (cc < 6) missing.push(cc ? `Timing corrections (${cc}/6 cil.)` : 'Timing corrections per cilinder');
  if (missing.length) notes.push('Ontbreekt: ' + missing.join(', '));
  // NaN ratio
  let nan = 0, tot = 0; Object.values(d).forEach(a => { for (let i = 0; i < a.length; i += 3) { tot++; if (!isNum(a[i])) nan++; } });
  if (tot && nan / tot > .05) { score -= 8; notes.push(`${(nan / tot * 100).toFixed(0)}% lege/ongeldige waarden`); }
  if (L.meta.badRows) notes.push(`${L.meta.badRows} onleesbare regels overgeslagen`);
  score = clamp(Math.round(score), 0, 100);
  const level = score >= 75 ? 'green' : score >= 50 ? 'orange' : 'red';
  return { score, level, label: score >= 75 ? 'Goed' : score >= 50 ? 'Matig' : 'Beperkt', notes, missing };
}

/** Summary statistics for one pull (or full log) */
function pullStats(L, pull) {
  const s = pullSlice(L, pull); const st = {};
  const keys = Object.keys(s).filter(k => k[0] !== '_');
  keys.forEach(k => { const a = s[k]; st[k] = { min: minOf(a), max: maxOf(a), avg: mean(a), start: firstNum(a), end: lastNum(a) }; });
  // timing corrections worst
  const ck = corrKeysOf(s);
  if (ck.length) st.corrWorst = Math.min(...ck.map(k => st[k].min));
  if (has(s, 'boost_act') && has(s, 'boost_tgt')) {
    const dev = []; for (let i = 0; i < s._n; i++) dev.push(s.boost_act[i] - s.boost_tgt[i]);
    st.boostDevAbsAvg = mean(dev.map(Math.abs));
  }
  // spool: rpm where boost reaches 90% of peak target (or of peak actual)
  if (has(s, 'boost_act') && has(s, 'rpm')) {
    const peak = has(s, 'boost_tgt') ? maxOf(s.boost_tgt) : maxOf(s.boost_act);
    for (let i = 0; i < s._n; i++) if (s.boost_act[i] >= peak * 0.9) { st.spoolRpm = s.rpm[i]; if (s.time) st.spoolTime = s.time[i] - s.time[0]; break; }
    st.spoolRef = peak;
  }
  return st;
}
/** First sample where the spool-up is over: boost has caught up with the target (only below 4000 rpm, otherwise it is not normal spool). */
function spoolEnd(s, T) {
  if (!has(s, 'boost_act') || !has(s, 'boost_tgt')) return 0;
  for (let i = 0; i < s._n && s.rpm[i] < 4000; i++) if (s.boost_tgt[i] > 0.3 && s.boost_tgt[i] - s.boost_act[i] < T.boostUnderO / 2) return i;
  return 0;
}
/** The DME lowers the boost target by more than 25% before 6000 rpm while the pedal stays down (more than a normal taper). */
function targetFade(s) {
  if (!has(s, 'boost_tgt') || !has(s, 'pedal')) return null;
  let pk = -1;
  for (let i = 0; i < s._n; i++) {
    if (!isNum(s.boost_tgt[i]) || s.rpm[i] > 6000) continue;
    if (pk < 0 || s.boost_tgt[i] > s.boost_tgt[pk]) pk = i;
  }
  if (pk < 0 || s.boost_tgt[pk] < 0.5) return null;
  let e = -1; for (let i = pk + 1; i < s._n; i++) if (s.rpm[i] <= 6000 && s.boost_tgt[i] < 0.75 * s.boost_tgt[pk] && (e < 0 || s.boost_tgt[i] < s.boost_tgt[e])) e = i;
  return e < 0 ? null : { pk, e, from: s.boost_tgt[pk], to: s.boost_tgt[e] };
}
function firstNum(a) { for (let i = 0; i < a.length; i++) if (isNum(a[i])) return a[i]; return NaN; }

/** Run all checks. Returns array of findings. */
function analyze(L, pull, S) {
  const T = S.th; const F = [];
  const add = f => F.push(Object.assign({ target: null, unit: '', causes: [], tuner: '' }, f));
  const s = pull ? pullSlice(L, pull) : null;
  const hpI = hpfpInfo(profileOf(L.rec));
  if (!pull) {
    add({ key: 'nopull', cat: 'Algemeen', sev: 'gray', title: 'Geen vollast-pull gevonden', rpm: null, measured: '—', explanation: 'De automatische analyse beoordeelt vollastmomenten (gaspedaal ≥ ' + S.wotPedal + '%). In deze log is geen geschikte pull gevonden, dus de controles zijn niet beoordeelbaar.', causes: ['Log bevat geen vollast-acceleratie', 'Gaspedaal-/gasklepparameter ontbreekt', 'Drempel voor vollast staat te hoog (Instellingen)'], tuner: 'Maak een nieuwe log met een volledige 3e- of 4e-versnelling pull van ±2000 rpm tot de begrenzer.' });
    return F;
  }
  const n = s._n, rpm = s.rpm;
  const miss = (key, title, cat, params) => add({ key, cat, sev: 'gray', title: title + ' — niet beoordeelbaar', rpm: null, measured: '—', explanation: 'Benodigde parameter(s) ontbreken in deze log: ' + params.join(', ') + '. Ontbrekende gegevens worden nooit als groen beoordeeld.', causes: ['Parameter niet geselecteerd in de MHD-logger'], tuner: `Kunnen we ${params.join(' en ')} toevoegen aan de logconfiguratie?` });
  const atRpm = i => isNum(rpm[i]) ? Math.round(rpm[i]) : null;

  /* ---- Boost target vs actual ---- */
  if (has(s, 'boost_act') && has(s, 'boost_tgt')) {
    const run = (cond) => { // returns worst run {i,len,val}
      let best = null, start = -1, worstI = -1;
      for (let i = 0; i <= n; i++) {
        const ok = i < n && rpm[i] >= T.boostMinRpm && cond(i);
        if (ok) { if (start < 0) { start = i; worstI = i; } else if (Math.abs(s.boost_act[i] - s.boost_tgt[i]) > Math.abs(s.boost_act[worstI] - s.boost_tgt[worstI])) worstI = i; }
        else if (start >= 0) { const len = i - start; if (len >= T.boostMinSamples) { const v = s.boost_act[worstI] - s.boost_tgt[worstI]; if (!best || Math.abs(v) > Math.abs(best.val)) best = { i: worstI, len, val: v, a: start, b: i - 1 }; } start = -1; }
      }
      return best;
    };
    const under = run(i => s.boost_tgt[i] - s.boost_act[i] >= T.boostUnderO);
    const over = run(i => s.boost_act[i] - s.boost_tgt[i] >= T.boostOverO);
    if (under) {
      const wg = has(s, 'wgdc') ? s.wgdc[under.i] : NaN;
      const ew = has(s, 'ewg') ? s.ewg[under.i] : NaN;
      // --- classify: spool phase vs limitation vs control/leak
      const ra = under.a, rb = under.b;
      const dB = s.boost_act[rb] - s.boost_act[ra];
      const rate = s.time ? dB / Math.max(0.05, s.time[rb] - s.time[ra]) : dB / Math.max(1, (rpm[rb] - rpm[ra]) / 1000);
      const devStart = s.boost_tgt[ra] - s.boost_act[ra], devEnd = s.boost_tgt[rb] - s.boost_act[rb];
      const spooling = rate >= T.spoolRate && devEnd < devStart * 0.8;
      let thrMin = Infinity; if (has(s, 'throttle')) for (let i = ra; i <= rb; i++) thrMin = Math.min(thrMin, s.throttle[i]);
      const thrLimited = isNum(thrMin) && thrMin < T.thrO;
      let idxChange = false, limActive = false;
      if (has(s, 'torque_lim_idx')) { const v0 = s.torque_lim_idx[ra]; for (let i = ra; i <= rb; i++) if (s.torque_lim_idx[i] !== v0) idxChange = true; }
      if (has(s, 'torque_lim')) for (let i = ra; i <= rb; i++) if (Math.abs(s.torque_lim[i]) >= 0.5) limActive = true;
      const limited = thrLimited || idxChange || limActive;
      const wgMax = isNum(wg) && wg >= T.wgdcO;
      const kind = limited ? 'limit' : spooling ? 'spool' : 'control';
      let sev = -under.val >= T.boostUnderR ? 'red' : 'orange';
      if (kind === 'spool' && sev === 'red') sev = 'orange'; // still building boost: attention point, not a fault by itself
      const kindTxt = { spool: 'Spool-fase: boost loopt nog op', limit: 'Begrenzing actief', control: 'Regeling / mogelijk lek' }[kind];
      const rateTxt = s.time ? `${rate.toFixed(2)} bar/s` : `${rate.toFixed(2)} bar per 1000 rpm`;
      const expl = {
        spool: `De boost stijgt tijdens dit stuk nog met ${rateTxt} (${boostStr(s.boost_act[ra])} → ${boostStr(s.boost_act[rb])}) en het verschil met de target wordt kleiner. De turbo is dus nog druk aan het opbouwen; de target wordt binnen dit toerentalbereik nog niet gehaald. ` + (wgMax ? 'De wastegate-sturing staat al (bijna) maximaal, dus sneller opbouwen kan alleen via de hardware of een lagere/latere target.' : `De wastegate-sturing (WGDC) staat hier op ${isNum(wg) ? wg.toFixed(0) + '%' : 'onbekend'}, dus niet maximaal — er lijkt regelruimte om sneller op te bouwen.`),
        limit: 'Tijdens de undershoot is een begrenzing actief: ' + [thrLimited && `gasklep sluit tot ${thrMin.toFixed(0)}%`, idxChange && 'de Torque Limit Index wisselt', limActive && 'Torque lim. is actief'].filter(Boolean).join(', ') + '. De DME vraagt dan bewust minder; de lage boost is dan een gevolg, geen oorzaak.',
        control: 'De boost stijgt nauwelijks meer en blijft onder de target. ' + (wgMax ? 'Omdat de wastegate tegelijk (bijna) volledig gesloten is, kan de turbo de target op dit toerental mogelijk niet halen.' : 'De wastegate is niet volledig gesloten, dus de regeling of de target-curve verdient aandacht.')
      }[kind];
      const causes = { spool: ['Grotere turbo (Pure600) bouwt later druk op dan stock', 'WGDC/voorsturing tijdens spool lager dan mogelijk', 'Versnelling (in een hogere versnelling spoolt de turbo onder meer belasting)'],
        limit: ['Koppelbegrenzing (per versnelling / transmissiebescherming)', 'Overboost-beveiliging', 'Tractieregeling'],
        control: ['Boostlek (charge pipe, intercoolerkoppelingen, PCV/high-side hose)', 'Turbo aan efficiëntiegrens bij dit toerental', 'WGDC-tabellen / PID-regeling nog niet afgestemd', 'Hoge IAT of lage omgevingsdruk'] }[kind];
      const tuner = { spool: `Boost bouwt tussen ${fmtInt(rpm[ra])} en ${fmtInt(rpm[rb])} rpm nog op (${rateTxt}) en blijft ${boostStr(-under.val)} onder target. ` + (wgMax ? 'Is deze spool normaal voor de Pure600 in deze versnelling?' : `WGDC staat op ${isNum(wg) ? wg.toFixed(0) : '?'}% — kan de voorsturing tijdens spool omhoog voor snellere opbouw?`),
        limit: `Boost blijft onder target bij ±${atRpm(under.i)} rpm terwijl een begrenzing actief is. Welke limiet is dit en is die bewust?`,
        control: `Boost ligt bij ±${atRpm(under.i)} rpm ${boostStr(-under.val)} onder target zonder dat hij nog stijgt. Is de target realistisch voor de Pure600, moet de WGDC/PID-regeling worden aangepast, of is een boostlektest zinvol?` }[kind];
      add({ key: 'boost_under', cat: 'Boost', sev, title: `Boost onder target — ${kindTxt}`, rpm: atRpm(under.i), measured: boostStr(s.boost_act[under.i]), target: boostStr(s.boost_tgt[under.i]),
        extra: `Afwijking ${boostStr(under.val)} over ${under.len} samples (${fmtInt(rpm[ra])}–${fmtInt(rpm[rb])} rpm) · boost-stijging ${rateTxt}` + (isNum(wg) ? ` · WGDC ${wg.toFixed(0)}%` : '') + (isNum(ew) ? ` · EWG-positie ${ew.toFixed(2)} mm` : '') + (has(s, 'torque_lim_idx') ? ` · Torque Limit Index ${idxChange ? 'wisselt' : 'constant (' + s.torque_lim_idx[ra] + ')'}` : ''),
        explanation: expl, causes, tuner });
    }
    if (over) {
      const sev = over.val >= T.boostOverR ? 'red' : 'orange';
      add({ key: 'boost_over', cat: 'Boost', sev, title: 'Boost overshoot (actual boven target)', rpm: atRpm(over.i), measured: boostStr(s.boost_act[over.i]), target: boostStr(s.boost_tgt[over.i]), extra: `Afwijking +${boostStr(over.val)} over ${over.len} samples`,
        explanation: 'De gemeten laaddruk ligt duidelijk boven de target. Overshoot kan leiden tot ingrijpen van overboost-beveiliging (gasklep dicht) en extra belasting van turbo en motor.',
        causes: ['Te agressieve WGDC-voorsturing (feed-forward)', 'PID-regeling reageert te traag', 'Wastegate-actuator/-ventiel'],
        tuner: `Er is boost overshoot van ${boostStr(over.val)} bij ±${atRpm(over.i)} rpm. Kan de WGDC-voorsturing of de PID-regeling hier worden verfijnd?` });
    }
    if (!under && !over) {
      const st = pullStats(L, pull); const dv = []; for (let i = 0; i < n; i++) if (rpm[i] >= T.boostMinRpm) dv.push(Math.abs(s.boost_act[i] - s.boost_tgt[i]));
      add({ key: 'boost_ok', cat: 'Boost', sev: 'green', title: 'Boost volgt de target', rpm: null, measured: `Gem. afwijking ${boostStr(mean(dv))} (boven ${T.boostMinRpm} rpm)`, target: `Piek target ${boostStr(st.boost_tgt.max)}`, explanation: `Geen aaneengesloten afwijking groter dan ${T.boostUnderO} bar boven ${T.boostMinRpm} rpm gevonden.`, causes: [], tuner: '' });
    }
  } else miss('boost', 'Boost target vs actual', 'Boost', [!has(s, 'boost_act') && 'Boost actual', !has(s, 'boost_tgt') && 'Boost target'].filter(Boolean));

  const fade = targetFade(s);
  if (fade) add({ key: 'target_fade', cat: 'Boost', sev: 'orange', title: 'DME verlaagt de boost-target tijdens vollast', rpm: atRpm(fade.e), measured: boostStr(fade.to), target: `piek ${boostStr(fade.from)}`,
    extra: `Target daalt ${Math.round((1 - fade.to / fade.from) * 100)}% tussen ${fmtInt(rpm[fade.pk])} en ${fmtInt(rpm[fade.e])} rpm` + (has(s, 'load_req') ? ` · Load req. ${s.load_req[fade.pk].toFixed(0)} → ${s.load_req[fade.e].toFixed(0)} %` : ''),
    explanation: 'De motor krijgt minder boost omdat de DME minder vraagt, niet omdat de turbo tekortschiet. Een lichte daling bij hoog toerental is normaal; zo veel vóór 6.000 rpm meestal niet. De log bewijst niet welke ingreep dit is. Het vermogen van deze pull is niet het maximum van de map.',
    causes: ['Tractie- of stabiliteitsregeling', 'Beschermingsfunctie van de DME (temperatuur, klop of brandstof)', 'Een andere stand van de map (map switch)'], tuner: `De boost-target zakt van ${boostStr(fade.from)} naar ${boostStr(fade.to)} bij ±${atRpm(fade.e)} rpm met het pedaal vol ingetrapt. Welke begrenzing grijpt hier in, en is dat bewust?` });

  /* ---- WGDC ---- */
  const sp0 = spoolEnd(s, T); // a closed wastegate and load behind request are normal until the turbo has caught up
  if (has(s, 'wgdc') && rpm.some((r,i)=>r>=T.boostMinRpm && isNum(s.wgdc[i]))) {
    let mi = -1; for (let i = 0; i < n; i++) if (rpm[i] >= T.boostMinRpm && isNum(s.wgdc[i]) && (mi < 0 || s.wgdc[i] > s.wgdc[mi])) mi = i;
    if (mi < 0) mi = 0;
    const v = s.wgdc[mi];
    let cnt = 0; for (let i = 0; i < n; i++) if (rpm[i] >= T.boostMinRpm && s.wgdc[i] >= T.wgdcO) cnt++;
    let bad = 0, badI = -1;
    for (let i = 0; i < n; i++) { if (i < sp0 || rpm[i] < T.boostMinRpm || s.wgdc[i] < T.wgdcO) continue; const under = has(s, 'boost_tgt') && has(s, 'boost_act') && s.boost_tgt[i] - s.boost_act[i] >= T.boostUnderO / 2; if (under || rpm[i] >= 5000) { bad++; if (badI < 0 || s.wgdc[i] > s.wgdc[badI]) badI = i; } }
    if (v >= T.wgdcO && !bad) add({ key: 'wgdc_ok', cat: 'Boost', sev: 'green', title: 'WGDC: kort bijna dicht tijdens het opbouwen van druk', rpm: atRpm(mi), measured: `max ${v.toFixed(1)} %`, explanation: `De wastegate stond bij ±${atRpm(mi)} rpm (bijna) dicht terwijl de boost de target haalde. Dat is normaal voor een grotere turbo bij lager toerental. Hoog toerental (≥ 5.000 rpm) en boost onder target — waar een dichte wastegate wél op een grens wijst — komen in deze pull niet samen met hoge WGDC voor.`, causes: [], tuner: '' });
    else if (v >= T.wgdcO) {
      const sev = v >= T.wgdcR ? 'red' : 'orange';
      add({ key: 'wgdc_high', cat: 'Boost', sev, title: 'Hoge wastegate duty cycle', rpm: atRpm(mi), measured: v.toFixed(1) + ' %', unit: '%', extra: `${cnt} samples ≥ ${T.wgdcO}%` + (has(s, 'ewg') ? ` · EWG-positie ${s.ewg[mi].toFixed(2)} mm` : '') + (has(s, 'boost_tgt') ? ` · boost ${boostStr(s.boost_act ? s.boost_act[mi] : NaN)} vs target ${boostStr(s.boost_tgt[mi])}` : ''),
        explanation: 'Een WGDC rond 100% betekent dat de wastegate (vrijwel) volledig dicht is: er is geen regelreserve meer. In combinatie met boost onder target wijst dit erop dat de turbo aan zijn grens zit; zonder undershoot kan het ook een lek of conservatieve voorsturing zijn.',
        causes: ['Turbo aan de grens van zijn capaciteit bij dit toerental', 'Boostlek', 'Te hoge boost-target voor de hardware', 'Lage omgevingsdruk/hoge IAT'],
        tuner: `WGDC bereikt ${v.toFixed(0)}% bij ±${atRpm(mi)} rpm. Is er nog regelreserve, en past de boost-target bij de Pure600 op dit toerental?` });
    } else add({ key: 'wgdc_ok', cat: 'Boost', sev: 'green', title: 'WGDC binnen ingestelde grens', rpm: atRpm(mi), measured: `max ${v.toFixed(1)} %`, explanation: `Maximale WGDC boven ${T.boostMinRpm} rpm blijft onder ${T.wgdcO}% (de spool-fase daaronder wordt niet beoordeeld).`, causes: [], tuner: '' });
  } else miss('wgdc', 'WGDC', 'Boost', ['WGDC']);

  /* ---- Timing corrections per cylinder ---- */
  const ck = corrKeysOf(s);
  if (ck.length) {
    const per = ck.map(k => { let mi = 0; for (let i = 0; i < n; i++) if (isNum(s[k][i]) && (!isNum(s[k][mi]) || s[k][i] < s[k][mi])) mi = i; let cnt = 0; for (let i = 0; i < n; i++) if (s[k][i] <= T.corrO) cnt++; return { k, cyl: P[k].cyl, v: s[k][mi], i: mi, cnt }; });
    const bad = per.filter(p => p.v <= T.corrO);
    if (bad.length) {
      const worst = bad.reduce((a, b) => b.v < a.v ? b : a);
      // simultaneous? (all cylinders at once points at fuel/tune; same cylinder in every log points at hardware)
      let simul = 0; for (let i = 0; i < n; i++) { let c = 0; ck.forEach(k => { if (s[k][i] <= T.corrO) c++; }); simul = Math.max(simul, c); }
      const sev = worst.v <= T.corrR || simul >= (T.corrSimR || 4) ? 'red' : 'orange';
      add({ key: 'timing_corr', cat: 'Ontsteking', sev, title: `Timing corrections (${bad.map(b => 'cil. ' + b.cyl).join(', ')})`, rpm: atRpm(worst.i), measured: `${worst.v.toFixed(2)}° op cil. ${worst.cyl}`, target: '0°', extra: bad.map(b => `cil. ${b.cyl}: ${b.v.toFixed(2)}° @ ${atRpm(b.i)} rpm (${b.cnt}×)`).join(' · ') + ` · max. ${simul} cilinders tegelijk`,
        explanation: `Vuistregel van B58-tuners: losse correcties tot −3° op wisselende cilinders zijn normaal; meer dan −5°, of correcties op (bijna) alle cilinders tegelijk, zijn een reden om in te grijpen. Hier: slechtste ${worst.v.toFixed(1)}°, maximaal ${simul} cilinder(s) tegelijk. ` + (bad.length === 1 ? 'De terugregeling concentreert zich op één cilinder. Dat wijst eerder op een lokaal probleem (bougie, bobine, injector) dan op de tune als geheel. ' : 'Meerdere cilinders regelen ontsteking terug. Dat kan wijzen op te agressieve ontsteking voor de huidige brandstof/IAT, of brandstofkwaliteit. ') + (ck.length < 6 ? `Let op: slechts ${ck.length} van 6 cilinders gelogd.` : ''),
        causes: bad.length === 1 ? [`Bougie/bobine cil. ${worst.cyl}`, 'Injector of lokale menging', 'Koolaanslag'] : ['Ontstekingstabel te agressief voor Euro 98 / huidige IAT', 'Brandstofkwaliteit (tankvulling)', 'Hoge IAT / heat soak', 'Bougies (warmtegraad / elektrodeafstand)'],
        tuner: `Er zijn timing corrections tot ${worst.v.toFixed(1)}° (cil. ${worst.cyl}, ±${atRpm(worst.i)} rpm). Is dit binnen jouw verwachting voor deze map, of moet de ontsteking in dit gebied worden aangepast?` });
    } else add({ key: 'timing_ok', cat: 'Ontsteking', sev: 'green', title: 'Geen noemenswaardige timing corrections', measured: `slechtste ${Math.min(...per.map(p => p.v)).toFixed(2)}°`, rpm: null, explanation: `Geen correcties ≤ ${T.corrO}° gemeten op ${ck.length} gelogde cilinder(s).` + (() => { const sm = per.filter(p => p.v <= T.corrN).length; return sm ? ` Wel kleine correcties (≤ ${T.corrN}°) op ${sm} cilinder(s) — losse kleine stappen zijn normaal.` : ''; })() + (ck.length < 6 ? ` Let op: ${6 - ck.length} cilinder(s) niet gelogd.` : ''), causes: [], tuner: '' });
    if (ck.length < 6) miss('corr_partial', 'Timing corrections overige cilinders', 'Ontsteking', CYL.filter(c => !ck.includes('cor_cyl' + c)).map(c => `cil. ${c}`));
    // full throttle outside this pull (e.g. a short piece in the next gear) must not hide a stronger correction
    const D = L.data, inPull = Math.min(0, ...per.map(p => p.v).filter(isNum)), gapRow = new Set(L.meta.gaps || []); let out = null;
    if (has(D, 'pedal')) for (let i = 0; i < L.rows; i++) {
      if ((i >= pull.a && i <= pull.b) || D.pedal[i] < S.wotPedal || gapRow.has(i)) continue;
      ck.forEach(k => { const v = D[k][i]; if (v <= T.corrO && v < inPull && (!out || v < out.v)) out = { v, i, cyl: P[k].cyl }; });
    }
    if (out) { const g = has(D, 'gear') && isNum(D.gear[out.i]) ? `, ${ord(D.gear[out.i])} versn.` : '';
      add({ key: 'timing_out', cyl: out.cyl, cat: 'Ontsteking', sev: out.v <= T.corrR ? 'red' : 'orange', title: `Sterkere timing correction buiten deze pull (cil. ${out.cyl})`, rpm: isNum(D.rpm[out.i]) ? Math.round(D.rpm[out.i]) : null, measured: `${out.v.toFixed(2)}° op cil. ${out.cyl}${g}`, target: '0°', extra: D.time ? `op ${D.time[out.i].toFixed(1)} s in de log` : undefined,
        explanation: 'In een ander vollastdeel van dezelfde log, bijvoorbeeld na het opschakelen, regelt de DME de ontsteking sterker terug dan in de beoordeelde pull. Dat deel hoort niet bij deze pull, maar de correctie telt wel mee.', causes: ['Zie timing corrections'], tuner: `Buiten de hoofdpull staat een correctie van ${out.v.toFixed(1)}° op cilinder ${out.cyl}. Wil je dat deel van de log ook bekijken?` }); }
  } else miss('timing_corr', 'Timing corrections', 'Ontsteking', ['Timing corrections per cilinder']);

  /* ---- Irregular ignition (spread between cylinders) ---- */
  const ik = ignKeysOf(s); const spreadKeys = ik.length >= 2 ? ik : (ck.length >= 2 ? ck : []);
  if (spreadKeys.length >= 2) {
    let wi = -1, ws = 0;
    for (let i = 0; i < n; i++) { if (rpm[i] < 2500) continue; let mn = Infinity, mx = -Infinity; spreadKeys.forEach(k => { const v = s[k][i]; if (isNum(v)) { mn = Math.min(mn, v); mx = Math.max(mx, v); } }); if (mx - mn > ws) { ws = mx - mn; wi = i; } }
    const basis = ik.length >= 2 ? 'ontstekingshoek per cilinder' : 'timing corrections per cilinder';
    // spread that is fully explained by per-cylinder knock retard is not a separate problem (avoid double-counting)
    let explained = false;
    if (ws >= T.spreadO && ik.length >= 2 && ck.length >= 2) {
      const pairs = ik.map(k => [k, 'cor_cyl' + P[k].cyl]).filter(([, c]) => has(s, c)); let ws2 = 0;
      if (pairs.length >= 2) { for (let i = 1; i < n; i++) { if (rpm[i] < 2500) continue; const b0 = pairs.map(([a, c]) => s[a][i] - s[c][i]).filter(isNum); if (b0.length < 2) continue; const med = percentile(b0, 0.5); let mn = Infinity, mx = -Infinity; pairs.forEach(([a, c]) => { /* the correction channel can lead the timing channel by one sample */ const o = [s[a][i] - s[c][i], s[a][i] - s[c][i - 1]].filter(isNum); if (!o.length) return; const v = o.reduce((x, y) => Math.abs(y - med) < Math.abs(x - med) ? y : x); mn = Math.min(mn, v); mx = Math.max(mx, v); }); if (mx - mn > ws2) ws2 = mx - mn; } explained = ws2 < T.spreadO; }
    }
    if (ws >= T.spreadO && explained) add({ key: 'ign_spread_knock', cat: 'Ontsteking', sev: 'green', title: 'Verschil in ontsteking komt van de klopregeling', rpm: atRpm(wi), measured: `spreiding ${ws.toFixed(1)}°`, explanation: 'Zonder de timing corrections is de ontsteking per cilinder gelijk. Het verschil tussen de cilinders is dus volledig de klopregeling — zie de melding over timing corrections.', causes: [], tuner: '' });
    else if (ws >= T.spreadO) {
      add({ key: 'ign_spread', cat: 'Ontsteking', sev: ws >= T.spreadR ? 'red' : 'orange', title: 'Onregelmatige ontsteking tussen cilinders', rpm: atRpm(wi), measured: `spreiding ${ws.toFixed(1)}°`, extra: 'Op basis van ' + basis + ': ' + spreadKeys.map(k => `cil. ${P[k].cyl} ${s[k][wi].toFixed(1)}°`).join(', '),
        explanation: 'Het verschil in ontsteking tussen de cilinders is op één moment groot. Dit is meestal het gevolg van cilinderspecifieke klopregeling.',
        causes: ['Cilinderspecifiek probleem (bougie/bobine/injector)', 'Ongelijke cilindertemperaturen', 'Klopsensorgevoeligheid'], tuner: `De ontsteking tussen cilinders verschilt ${ws.toFixed(1)}° bij ±${atRpm(wi)} rpm. Zie je dit vaker in mijn logs, en is het reden om bougies/bobines te controleren?` });
    } else add({ key: 'ign_ok', cat: 'Ontsteking', sev: 'green', title: 'Ontsteking gelijkmatig over cilinders', rpm: null, measured: `max spreiding ${ws.toFixed(1)}°`, explanation: 'Op basis van ' + basis + '.', causes: [], tuner: '' });
  } else miss('ign_spread', 'Ontsteking per cilinder', 'Ontsteking', ['Ignition timing of timing corrections per cilinder']);

  /* ---- Knock column ---- */
  if (has(s, 'knock')) {
    const mx = maxOf(s.knock), mn = minOf(s.knock);
    if (Math.abs(mx) > 0 || Math.abs(mn) > 0) add({ key: 'knock', cat: 'Ontsteking', sev: 'orange', title: 'Knock-gerelateerde parameter actief', rpm: null, measured: `${mn.toFixed(2)} … ${mx.toFixed(2)}`, explanation: 'De knock-kolom bevat niet-nul waarden tijdens de pull. De betekenis hangt af van de MHD-parameterdefinitie.', causes: ['Klopdetectie', 'Zie timing corrections'], tuner: 'Kun je de knock-parameter in deze log toelichten?' });
  }

  /* ---- Lambda ---- */
  if (has(s, 'lambda_act')) {
    const tgtOK = has(s, 'lambda_tgt');
    let li = -1, lv = 0, ri = -1, rv = 0, maxL = -Infinity, maxI = 0;
    for (let i = 0; i < n; i++) {
      const a = s.lambda_act[i]; if (!isNum(a) || rpm[i] < 2500 || (has(s, 'boost_act') && s.boost_act[i] < 0.3)) continue; // before boost builds the target itself still moves
      if (a > maxL) { maxL = a; maxI = i; }
      if (tgtOK && isNum(s.lambda_tgt[i])) { const dv = a - s.lambda_tgt[i]; if (dv > lv) { lv = dv; li = i; } if (-dv > rv) { rv = -dv; ri = i; } }
    }
    if (tgtOK) {
      if (lv >= T.lamLeanO) add({ key: 'lambda_lean', cat: 'Brandstof', sev: lv >= T.lamLeanR ? 'red' : 'orange', title: 'AFR / lambda armer dan target', rpm: atRpm(li), measured: lamStr(s.lambda_act[li]), target: lamStr(s.lambda_tgt[li]), extra: `afwijking +${lv.toFixed(3)} λ`,
        explanation: 'Onder vollast wordt het mengsel armer dan gevraagd. Een armer mengsel verhoogt verbrandingstemperatuur en klopgevoeligheid.',
        causes: ['Brandstofdruk (HPFP/LPFP) zakt in', 'Injectorcapaciteit of -schaling', 'Luchtmassameting/-model wijkt af door hardware (intake, downpipe)', 'Sensorvertraging bij snelle transities'],
        tuner: `Lambda is bij ±${atRpm(li)} rpm ${lv.toFixed(3)} armer dan target. Klopt de brandstofschaling met de huidige hardware, en is de brandstofdruk hier voldoende?` });
      if (rv >= T.lamRichO) add({ key: 'lambda_rich', cat: 'Brandstof', sev: 'orange', title: 'AFR / lambda rijker dan target', rpm: atRpm(ri), measured: lamStr(s.lambda_act[ri]), target: lamStr(s.lambda_tgt[ri]), extra: `afwijking −${rv.toFixed(3)} λ`,
        explanation: 'Het mengsel is duidelijk rijker dan gevraagd. Niet direct schadelijk, maar wijst op een afwijking in brandstofmodel of luchtmassa.', causes: ['Brandstofmodel/schaling', 'Luchtmassamodel'], tuner: `Lambda ligt bij ±${atRpm(ri)} rpm ${rv.toFixed(3)} rijker dan target. Is dat bewust?` });
      if (lv < T.lamLeanO && rv < T.lamRichO) add({ key: 'lambda_ok', cat: 'Brandstof', sev: 'green', title: 'AFR / lambda volgt de target', rpm: null, measured: `max. arm +${lv.toFixed(3)} / rijk −${rv.toFixed(3)}`, explanation: 'Afwijkingen blijven binnen de ingestelde grenzen (vanaf 2500 rpm en 0,3 bar boost).', causes: [], tuner: '' });
    } else {
      if (maxL > T.lamWotMax) add({ key: 'lambda_wot', cat: 'Brandstof', sev: 'orange', title: 'AFR relatief arm onder vollast (geen target gelogd)', rpm: atRpm(maxI), measured: lamStr(maxL), target: `ingestelde grens ${lamStr(T.lamWotMax)}`, explanation: 'Zonder lambda-target kan niet worden bepaald of dit gewenst is. Deze grens is een configureerbare indicatie, geen universele waarde.', causes: ['Gewenste target van de tune', 'Brandstoftoevoer'], tuner: 'Kunnen we Lambda Target meeloggen om de werkelijke afwijking te beoordelen?' });
      miss('lambda_tgt', 'Lambda actual vs target', 'Brandstof', ['Lambda target']);
    }
    if (has(s, 'lambda_act2')) {
      let wi = 0, wd = 0; for (let i = 0; i < n; i++) { const dv = Math.abs(s.lambda_act[i] - s.lambda_act2[i]); if (rpm[i] > 2500 && dv > wd) { wd = dv; wi = i; } }
      if (wd >= 0.05) add({ key: 'lambda_banks', cat: 'Brandstof', sev: 'orange', title: 'Verschil tussen lambda-sondes', rpm: atRpm(wi), measured: `Δλ ${wd.toFixed(3)}`, explanation: 'De twee lambdawaarden lopen uiteen.', causes: ['Sonde-veroudering', 'Uitlaatlek vóór sonde (open downpipe-montage)'], tuner: 'Er is verschil tussen de lambdasondes. Reden om uitlaat/sondes te controleren?' });
    }
  } else miss('lambda', 'Lambda', 'Brandstof', ['Lambda actual']);

  /* ---- Fuel pressure ---- */
  if (has(s, 'hpfp_act')) {
    if (has(s, 'hpfp_tgt')) {
      let wi = -1, wd = 0; for (let i = 0; i < n; i++) { const t = s.hpfp_tgt[i]; if (!(t > 20)) continue; const d = (t - s.hpfp_act[i]) / t * 100; if (d > wd) { wd = d; wi = i; } }
      if (wd >= T.hpfpDropO) add({ key: 'hpfp_drop', cat: 'Brandstof', sev: wd >= T.hpfpDropR ? 'red' : 'orange', title: 'Fuel rail pressure (HPFP) onder target', rpm: atRpm(wi), measured: s.hpfp_act[wi].toFixed(0) + ' bar', target: s.hpfp_tgt[wi].toFixed(0) + ' bar', extra: `${wd.toFixed(1)}% onder target`,
        explanation: 'De hogedrukpomp haalt de gevraagde raildruk niet. ' + hpI.note, causes: [(hpI.weak ? 'HPFP-capaciteit bereikt (Gen 1)' : 'Zeer hoge brandstofvraag voor de HPFP'), 'LPFP levert te weinig toevoer', 'Hoge brandstofvraag door meer luchtmassa'], tuner: `HPFP zakt tot ${wd.toFixed(0)}% onder target bij ±${atRpm(wi)} rpm. Is de brandstofvraag in deze map nog binnen de capaciteit van de ${hpI.name}?` });
      else add({ key: 'hpfp_ok', cat: 'Brandstof', sev: 'green', title: 'Fuel rail pressure volgt target', rpm: null, measured: `max. ${wd.toFixed(1)}% onder target`, explanation: `Raildruk blijft binnen ${T.hpfpDropO}% van target.`, causes: [], tuner: '' });
    } else {
      let mi = 0; for (let i = 0; i < n; i++) if (rpm[i] > 2500 && isNum(s.hpfp_act[i]) && (!isNum(s.hpfp_act[mi])||s.hpfp_act[i]<s.hpfp_act[mi])) mi = i;
      const v = s.hpfp_act[mi];
      if (v < T.hpfpMinO) add({ key: 'hpfp_low', cat: 'Brandstof', sev: v < T.hpfpMinR ? 'red' : 'orange', title: 'Lage fuel rail pressure onder vollast', rpm: atRpm(mi), measured: v.toFixed(0) + ' bar', target: `ingestelde minimumgrens ${T.hpfpMinO} bar`, explanation: 'Zonder HPFP-target wordt een configureerbare minimumgrens gebruikt.', causes: ['HPFP-capaciteit', 'LPFP-toevoer'], tuner: 'Kunnen we ook de HPFP-target loggen?' });
      else add({ key: 'hpfp_ok', cat: 'Brandstof', sev: 'green', title: 'Fuel rail pressure boven minimumgrens', rpm: null, measured: `min. ${v.toFixed(0)} bar`, explanation: 'Geen target gelogd; beoordeeld tegen de ingestelde minimumgrens.', causes: [], tuner: '' });
    }
  } else miss('hpfp', 'HPFP-druk', 'Brandstof', ['HPFP pressure']);
  if (has(s, 'hpfp_angle')) {
    // Bosch HDP: the MSV (quantity control valve) delivery angle is the pump's demand; 126° = fully open (EcuTek, B58 Gen1+ injection monitoring)
    let mi = -1, mv = -Infinity; for (let i = 0; i < n; i++) if (rpm[i] >= 2500 && s.hpfp_angle[i] > mv) { mv = s.hpfp_angle[i]; mi = i; }
    if (mi >= 0) {
      if (mv >= T.angleR) add({ key: 'hpfp_angle_max', cat: 'Brandstof', sev: 'red', title: 'Hogedrukpomp staat op maximaal debiet', rpm: atRpm(mi), measured: mv.toFixed(0) + '°', target: 'max. 126°', explanation: 'De regelklep (MSV) van de HPFP staat (bijna) volledig open: de pomp kan niet méér brandstof leveren. De DME gaat dan de cilindervulling (load) begrenzen of de raildruk zakt in. Normaal piekt de hoek rond 100–110°.', causes: ['HPFP-capaciteit bereikt', 'Hoge brandstofvraag (veel luchtmassa, rijk mengsel of ethanol)', 'Lage voordruk van de LPFP'], tuner: `De HPFP-hoek bereikt ${mv.toFixed(0)}° bij ±${atRpm(mi)} rpm. Zit de pomp hier op zijn maximum en begrenst de DME daardoor?` });
      else if (mv >= T.angleO) add({ key: 'hpfp_angle_high', cat: 'Brandstof', sev: 'orange', title: 'Hogedrukpomp dicht bij maximum', rpm: atRpm(mi), measured: mv.toFixed(0) + '°', target: 'max. 126°', explanation: 'De HPFP-regelhoek nadert het maximum van 126°. Er is weinig reserve over voor meer vermogen of ethanol.', causes: ['HPFP-capaciteit bijna bereikt'], tuner: `De HPFP-hoek komt tot ${mv.toFixed(0)}°. Hoeveel reserve wil je houden?` });
      else add({ key: 'hpfp_angle_ok', cat: 'Brandstof', sev: 'green', title: 'Hogedrukpomp heeft reserve', rpm: atRpm(mi), measured: `max. ${mv.toFixed(0)}°`, explanation: `MSV < ${T.angleO}°`, causes: [], tuner: '' });
    }
  }
  if (!F.some(f=>f.key.startsWith('hpfp_angle'))) miss('hpfp_angle','HPFP / MSV','Brandstof',['MSV']);
  if (has(s, 'lpfp_act')) {
    let mi = 0; for (let i = 0; i < n; i++) if (isNum(s.lpfp_act[i]) && (!isNum(s.lpfp_act[mi])||s.lpfp_act[i]<s.lpfp_act[mi])) mi = i;
    const v = s.lpfp_act[mi];
    if (v < T.lpfpMinO) add({ key: 'lpfp_low', cat: 'Brandstof', sev: v < T.lpfpMinR ? 'red' : 'orange', title: 'Lage LPFP-druk', rpm: atRpm(mi), measured: v.toFixed(2) + ' bar', target: has(s, 'lpfp_tgt') ? s.lpfp_tgt[mi].toFixed(2) + ' bar' : `grens ${T.lpfpMinO} bar`, explanation: 'De lagedrukpomp levert onvoldoende voordruk voor de HPFP.', causes: ['LPFP-capaciteit', 'Brandstoffilter', 'Spanning brandstofpomp'], tuner: `LPFP zakt tot ${v.toFixed(1)} bar bij ±${atRpm(mi)} rpm. Is een LPFP-upgrade of andere pompaansturing nodig?` });
    else add({ key: 'lpfp_ok', cat: 'Brandstof', sev: 'green', title: 'LPFP-druk boven minimumgrens', rpm: null, measured: `min. ${v.toFixed(2)} bar`, explanation: '', causes: [], tuner: '' });
  } else miss('lpfp', 'LPFP-druk', 'Brandstof', ['LPFP pressure']);

  /* ---- IAT ---- */
  if (has(s, 'iat')) {
    let mi = 0; for (let i = 0; i < n; i++) if (isNum(s.iat[i]) && (!isNum(s.iat[mi])||s.iat[i]>s.iat[mi])) mi = i;
    const v = s.iat[mi], rise = v - firstNum(s.iat);
    const sev = v >= T.iatR ? 'red' : (v >= T.iatO || rise >= T.iatRiseO) ? 'orange' : 'green';
    if (sev !== 'green') add({ key: 'iat_high', cat: 'Temperatuur', sev, title: v >= T.iatO ? 'Hoge inlaatluchttemperatuur' : 'Sterke IAT-stijging tijdens pull', rpm: atRpm(mi), measured: v.toFixed(1) + ' °C', extra: `stijging tijdens pull ${rise.toFixed(1)} °C`,
      explanation: 'Hoge IAT verlaagt de klopmarge; de DME zal ontsteking terugnemen en vermogen kan afnemen. Ook vergelijkingen tussen logs worden minder betrouwbaar.', causes: ['Heat soak (stilstand, opeenvolgende pulls)', 'Intercooler-capaciteit bij hogere boost', 'Hoge omgevingstemperatuur'], tuner: `IAT bereikt ${v.toFixed(0)} °C. Is een intercooler-upgrade zinvol voor deze tune, of compenseert de map voldoende?` });
    else add({ key: 'iat_ok', cat: 'Temperatuur', sev: 'green', title: 'IAT binnen ingestelde grens', rpm: null, measured: `max. ${v.toFixed(1)} °C (+${rise.toFixed(1)})`, explanation: '', causes: [], tuner: '' });
  } else miss('iat', 'IAT', 'Temperatuur', ['Intake air temperature']);

  /* ---- EGT (calculated) ---- */
  if (has(s, 'egt')) {
    let mi = 0; for (let i = 0; i < n; i++) if (isNum(s.egt[i]) && (!isNum(s.egt[mi])||s.egt[i]>s.egt[mi])) mi = i;
    const v = s.egt[mi];
    if (v >= T.egtO) add({ key: 'egt_high', cat: 'Temperatuur', sev: v >= T.egtR ? 'red' : 'orange', title: 'Hoge uitlaatgastemperatuur (berekend)', rpm: atRpm(mi), measured: v.toFixed(0) + ' °C (DME-model)', target: `grens ${T.egtO} °C (instelbaar)`,
      explanation: 'Dit is de door de DME berekende uitlaatgastemperatuur, geen meting met een sensor. Bij hoge waarden gaat de DME het mengsel verrijken (componentbescherming) of vermogen beperken.', causes: ['Te arm mengsel onder vollast', 'Late ontsteking (veel timing corrections)', 'Hoge belasting op hoog toerental'], tuner: `De berekende EGT bereikt ${v.toFixed(0)} °C bij ±${atRpm(mi)} rpm. Grijpt de componentbescherming hier al in?` });
    else add({ key: 'egt_ok', cat: 'Temperatuur', sev: 'green', title: 'Uitlaatgastemperatuur (berekend) binnen grens', rpm: atRpm(mi), measured: `max. ${v.toFixed(0)} °C (DME-model)`, explanation: `Onder de ingestelde grens van ${T.egtO} °C. Let op: berekende waarde, geen sensor.`, causes: [], tuner: '' });
  }

  /* ---- Throttle closing during WOT ---- */
  if (has(s, 'throttle') && has(s, 'pedal')) {
    let mi = -1, mv = Infinity;
    const t0 = s.time ? s.time[0] : 0;
    for (let i = 0; i < n; i++) { if (s.pedal[i] < S.wotPedal) continue; if (s.time ? s.time[i] - t0 < 0.4 : i < 3) continue; if (s.throttle[i] < mv) { mv = s.throttle[i]; mi = i; } }
    if (mi >= 0 && mv < T.thrO) add({ key: 'throttle_close', cat: 'Motor', sev: mv < T.thrR ? 'red' : 'orange', title: 'Gasklep sluit tijdens vollast', rpm: atRpm(mi), measured: mv.toFixed(1) + ' %', target: `pedaal ${s.pedal[mi].toFixed(0)} %`,
      explanation: 'Terwijl het gaspedaal volledig is ingetrapt, sluit de gasklep gedeeltelijk. De DME beperkt dan het koppel.', causes: ['Overboost-beveiliging', 'Koppelbegrenzing (per versnelling / transmissie)', 'Tractie-/stabiliteitsregeling', 'Load-target hoger dan wat de turbo levert (gasklep regelt)'], tuner: `De gasklep zakt naar ${mv.toFixed(0)}% bij ±${atRpm(mi)} rpm onder vollast. Is dit koppelbegrenzing of overboost-beveiliging, en is dat bewust?` });
    else if (mi >= 0) add({ key: 'throttle_ok', cat: 'Motor', sev: 'green', title: 'Gasklep blijft open bij vollast', rpm: null, measured: `min. ${mv.toFixed(1)} %`, explanation: '', causes: [], tuner: '' });
  } else miss('throttle', 'Gasklepbewegingen', 'Motor', [!has(s, 'throttle') && 'Throttle position', !has(s, 'pedal') && 'Accelerator pedal'].filter(Boolean));

  /* ---- Load irregularities ---- */
  if (has(s, 'load_act')) {
    const sm = smooth(s.load_act, 3);
    let runMax = -Infinity, wd = 0, wi = -1;
    for (let i = 0; i < n; i++) { if (rpm[i] < 3000) { runMax = Math.max(runMax, sm[i]); continue; } runMax = Math.max(runMax, sm[i]); const d = (runMax - sm[i]) / runMax * 100; if (d > wd && (i < n - 2)) { // ignore natural taper: require recovery afterwards
        let rec = false; for (let k = i + 1; k < Math.min(n, i + 8); k++) if (sm[k] > sm[i] + (runMax - sm[i]) * 0.5) { rec = true; break; } if (rec) { wd = d; wi = i; } } }
    if (wd >= T.loadDropO) add({ key: 'load_dip', cat: 'Motor', sev: 'orange', title: 'Onregelmatige motorbelasting (dip)', rpm: atRpm(wi), measured: sm[wi].toFixed(0) + ' %', extra: `tijdelijke daling ${wd.toFixed(0)}%`, explanation: 'De motorbelasting zakt tijdelijk en herstelt daarna. Dit wijst op een kortstondige ingreep.', causes: ['Koppelbegrenzing', 'Boostregeling (oscillatie)', 'Ontstekingsterugregeling', 'Tractieregeling'], tuner: `Er is een load-dip van ${wd.toFixed(0)}% bij ±${atRpm(wi)} rpm. Wat veroorzaakt deze ingreep?` });
    if (has(s, 'load_req')) {
      let wi2 = -1, wd2 = 0; const onTgt = i => has(s, 'boost_tgt') && has(s, 'boost_act') && s.boost_act[i] >= s.boost_tgt[i] - T.boostUnderO / 2 && (!has(s, 'throttle') || s.throttle[i] >= T.thrO); for (let i = 0; i < n; i++) { if (i < sp0 || rpm[i] < 3000 || !(s.load_req[i] > 10) || onTgt(i)) continue; const d = (s.load_req[i] - s.load_act[i]) / s.load_req[i] * 100; if (d > wd2) { wd2 = d; wi2 = i; } }
      if (wd2 >= T.loadDevO) add({ key: 'load_dev', cat: 'Motor', sev: wd2 >= T.loadDevR ? 'red' : 'orange', title: 'Engine load onder requested load', rpm: atRpm(wi2), measured: s.load_act[wi2].toFixed(0) + ' %', target: s.load_req[wi2].toFixed(0) + ' %', extra: `${wd2.toFixed(0)}% onder requested`, explanation: 'De werkelijke motorbelasting blijft achter bij de gevraagde. Meestal gevolg van boost undershoot of begrenzing.', causes: ['Boost undershoot', 'Begrenzing (koppel/temperatuur)'], tuner: `Load blijft ${wd2.toFixed(0)}% onder requested bij ±${atRpm(wi2)} rpm. Is de requested load haalbaar met deze turbo?` });
      else if (wd < T.loadDropO) add({ key: 'load_ok', cat: 'Motor', sev: 'green', title: 'Motorbelasting regelmatig', rpm: null, measured: `max. ${wd2.toFixed(0)}% onder requested (buiten momenten waarop de boost-target al gehaald is)`, explanation: 'Load req. ligt bij een getunede B58 vaak hoger dan wat de boost-target toelaat; zolang de boost op target zit en de gasklep open staat is dat geen afwijking.', causes: [], tuner: '' });
    } else if (wd < T.loadDropO) add({ key: 'load_ok', cat: 'Motor', sev: 'green', title: 'Motorbelasting zonder opvallende dips', rpm: null, measured: `max. dip ${wd.toFixed(0)}%`, explanation: 'Requested load niet gelogd — alleen dips beoordeeld.', causes: [], tuner: '' });
  } else miss('load', 'Motorbelasting', 'Motor', ['Engine load']);

  if(L.meta?.boostUncertain) add({key:'pressure_type',cat:'Boost',sev:'gray',title:'Druktype onbekend',measured:'—',explanation:L.meta.boostReason});
  checkCoverage(F,s,T,pull);
  return F.sort((a, b) => SEV_ORDER[b.sev] - SEV_ORDER[a.sev]);
}
function sevSummary(F) { const c = { red: 0, orange: 0, green: 0, gray: 0 }; F.forEach(f => c[f.sev]++); c.overall = c.red ? 'red' : c.orange ? 'orange' : c.gray ? 'gray' : c.green ? 'green' : 'gray'; return c; }

/* ---------------- Power estimation ---------------- */
/* ---------- helpers for power estimation ---------- */
// derivative dy/dt at index i from a local quadratic least-squares fit (robust against integer-rpm steps and uneven sample times)
function qDeriv(t, y, i, half) { return qFit(t, y, i, half)[1]; }
function qFit(t, y, i, half) {
  const a = Math.max(0, i - half), b = Math.min(t.length - 1, i + half);
  let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
  for (let j = a; j <= b; j++) { const x = t[j] - t[i], yy = y[j]; if (!isNum(x) || !isNum(yy)) continue; const x2 = x * x; S0++; S1 += x; S2 += x2; S3 += x2 * x; S4 += x2 * x2; T0 += yy; T1 += x * yy; T2 += x2 * yy; }
  if (S0 < 4) return [NaN, NaN];
  // solve 3x3 normal equations [S0 S1 S2;S1 S2 S3;S2 S3 S4]·c = [T0 T1 T2], return c1
  const M = [[S0, S1, S2, T0], [S1, S2, S3, T1], [S2, S3, S4, T2]];
  for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) return [NaN, NaN]; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; } }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1]];
}
// dynamic rolling circumference from a tyre size like "255/40 R18" (≈ 0.97·π·d, loaded tyre)
function tyreCircFromSize(sz) { const m = String(sz || '').match(/(\d{3})\s*\/\s*(\d{2})\s*Z?R?\s*(\d{2})/i); if (!m) return NaN; const d = (+m[3] * 25.4 + 2 * +m[1] * +m[2] / 100) / 1000; return d * Math.PI * 0.97; }
function tyreCircOf(prof) { const man = parseFloat(prof.tireCirc); if (man > 1.4 && man < 2.6) return { c: man, src: 'handmatig ingevuld' }; const c = tyreCircFromSize(prof.tireSize || '255/40 R18'); return { c: isNum(c) ? c : 2.017, src: `berekend uit ${prof.tireSize || '255/40 R18'}` }; }
// ambient conditions for air density and weather correction: logged → manual → IAT (upper bound)
function ambientOf(L, s) {
  let pBar = NaN, pSrc = '', tC = NaN, tSrc = '';
  if (has(s, 'amb_press')) { pBar = mean(s.amb_press); pSrc = 'omgevingsdruk uit log'; }
  if (has(s, 'amb_temp')) { tC = mean(s.amb_temp); tSrc = 'omgevingstemperatuur uit log'; }
  else if (isNum(parseFloat(L.rec && L.rec.ambientTemp))) { tC = parseFloat(L.rec.ambientTemp); tSrc = 'buitentemperatuur (handmatig ingevuld)'; }
  else if (has(s, 'iat')) { tC = firstNum(s.iat); tSrc = 'IAT bij start pull — ligt meestal boven de buitentemperatuur; vul de buitentemperatuur in voor een nauwkeuriger resultaat'; }
  return { pBar, pSrc, tC, tSrc, iatBased: !has(s, 'amb_temp') && !isNum(parseFloat(L.rec && L.rec.ambientTemp)) };
}
// air density (dry air, ideal gas): ρ = p / (R·T), R = 287.05 J/(kg·K)
function airDensity(pBar, tC) { return (isNum(pBar) && pBar > 0.6 && isNum(tC)) ? pBar * 1e5 / (287.05 * (tC + 273.15)) : NaN; }
// speed-dependent rolling resistance (Honda R&D tyre model: f = f0 + f1·(V/100) + f4·(V/100)^4, V in km/h)
const CRR_F1 = 0.0016, CRR_F4 = 0.0003;
function crrAt(f0, vMs) { const V = vMs * 3.6 / 100; return f0 + CRR_F1 * V + CRR_F4 * V * V * V * V; }
// LOESS: tricube-weighted local linear fit of y over x (window ±w); robust against single noisy samples
function loessAt(xs, ys, x0, w) {
  let S0 = 0, S1 = 0, S2 = 0, T0 = 0, T1 = 0;
  for (let j = 0; j < xs.length; j++) { const d = xs[j] - x0, u = Math.abs(d) / w; if (u >= 1 || !isNum(ys[j])) continue; const wt = Math.pow(1 - u * u * u, 3); S0 += wt; S1 += wt * d; S2 += wt * d * d; T0 += wt * ys[j]; T1 += wt * d * ys[j]; }
  const det = S0 * S2 - S1 * S1; if (S0 <= 0) return NaN; if (Math.abs(det) < 1e-9) return T0 / S0;
  return (S2 * T0 - S1 * T1) / det;
}
function gearRatiosOf(prof) { return String(prof.gearRatios || '').split(/[,;\s]+/).map(Number).filter(x => x > 0); }

function estimatePower(L, pull, prof) {
  const res = { methods: [], ok: false, notes: [] };
  if (!pull) { res.reason = 'Geen vollast-pull gevonden.'; return res; }
  const s = pullSlice(L, pull); const n = s._n; const loss = clamp(isNum(prof.drivetrainLoss)?prof.drivetrainLoss:15, 0, 40) / 100;
  const sr = L.meta.sampleRate, dur = s.time ? s.time[n - 1] - s.time[0] : NaN;
  const ratios = gearRatiosOf(prof), fd = +prof.finalDrive || 2.81;
  const manualGear = parseInt(L.rec && L.rec.manualGear);
  const gear = isNum(pull.gear) ? pull.gear : (manualGear > 0 ? manualGear : NaN);
  res.gear = gear; res.gearSrc = isNum(pull.gear) ? (pull.gearEst ? 'geschat uit snelheid' : 'gelogd') : (manualGear > 0 ? 'handmatig gekozen' : null);
  const m = +prof.mass, cda = (+prof.cd) * (+prof.frontal), crr = isNum(+prof.crr) && +prof.crr > 0 ? +prof.crr : 0.010;
  const amb = ambientOf(L, s); let rho = airDensity(amb.pBar, amb.tC), rhoSrc = 'berekend uit ' + (amb.pSrc || '') + ' en ' + (amb.tSrc || '').split(' — ')[0];
  if (!isNum(rho)) { rho = 1.20; rhoSrc = 'standaardwaarde (omgevingsdruk/-temperatuur niet beschikbaar)'; }
  res.rho = rho; res.rhoSrc = rhoSrc; res.amb = amb;
  const tyre = tyreCircOf(prof);

  /* ---- Method 1: virtual dyno from the rpm rise (vehicle acceleration) ---- */
  let vd = null;
  if (!(s.time && isNum(sr) && sr >= 4 && n >= 10 && dur >= 2)) res.notes.push('Virtuele dyno vereist een tijdkolom (≥ 4 Hz) en een pull van minstens 2 seconden.');
  else if (!isNum(gear) || !ratios[gear - 1]) res.notes.push('Virtuele dyno: de versnelling van deze pull is onbekend. Kies hieronder de versnelling (of log "Gear") om het vermogen uit de acceleratie te berekenen.');
  else if (!(m > 500 && cda > 0)) res.notes.push('Virtuele dyno: vul het voertuiggewicht en de luchtweerstand in bij Settings.');
  else {
    const ov = ratios[gear - 1] * fd, rotF = 1.04 + 0.0025 * ov * ov;
    const vR = Float64Array.from(s.rpm, r => r / 60 / ov * tyre.c);
    let v = vR, speedCal = false; res.slip = null;
    // When vehicle speed is logged: calibrate the fine-grained rpm signal to the real road speed.
    // This removes torque-converter / tyre slip and tyre-size errors (the integer km/h signal alone is too coarse to differentiate).
    if (has(s, 'speed')) {
      const ratio = new Float64Array(n).fill(NaN); let cnt = 0;
      for (let i = 0; i < n; i++) if (s.speed[i] > 20 && vR[i] > 5) { ratio[i] = s.speed[i] / 3.6 / vR[i]; cnt++; }
      if (cnt >= n * 0.6) {
        const halfR = Math.max(4, Math.round(3.0 * sr / 2)); const k = new Float64Array(n); /* slip changes slowly → 3 s window (integer km/h steps otherwise show up as fake acceleration) */
        for (let i = 0; i < n; i++) k[i] = qFit(s.time, ratio, i, halfR)[0];
        const kMed = percentile(Array.from(k).filter(isNum), 0.5); for (let i = 0; i < n; i++) if (!isNum(k[i]) || k[i] < 0.7 || k[i] > 1.3) k[i] = kMed;
        v = Float64Array.from(vR, (x, i) => x * k[i]); speedCal = true;
        // light-load reference in the same gear (outside the pull) → separates slip from calibration
        const D = L.data, ref = [];
        for (let i = 0; i < L.rows; i++) { if (i >= pull.a && i <= pull.b) continue; const pd = D.pedal ? D.pedal[i] : (D.throttle ? D.throttle[i] : NaN); if (!(pd < 40) || !(D.speed[i] > 30) || !(D.rpm[i] > 1000)) continue; if (D.gear && D.gear[i] !== gear) continue; ref.push(D.speed[i] / 3.6 / (D.rpm[i] / 60 / ov * tyre.c)); }
        const wotK = percentile(Array.from(k).filter((x, i) => s.time[i] - s.time[0] >= 0.3), 0.5);
        const base = ref.length >= 5 ? percentile(ref, 0.5) : NaN;
        res.slip = { wot: 1 - wotK, base: isNum(base) ? 1 - base : NaN, net: isNum(base) ? base - wotK : NaN, peak: isNum(base) ? base - Math.min(...Array.from(k)) : NaN };
        res.ratioCheck = isNum(base) ? 1 / base - 1 : 1 / wotK - 1;
      }
    }
    const half = Math.max(3, Math.round(1.2 * sr / 2));
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (s.time[i] - s.time[0] < 0.3 || s.time[n - 1] - s.time[i] < 0.2 || !(v[i] > 3)) continue; // skip throttle tip-in and the edge before the shift
      const a = qDeriv(s.time, v, i, half); if (!isNum(a)) continue;
      const F = m * rotF * a + 0.5 * rho * cda * v[i] * v[i] + crrAt(crr, v[i]) * m * 9.81;
      const kwW = F * v[i] / 1000;
      pts.push({ v:v[i], rawHp:kwW/(1-loss)*1.35962, rpm: s.rpm[i], whp: kwW * 1.35962, hp: kwW / (1 - loss) * 1.35962, kw: kwW / (1 - loss), nm: kwW / (1 - loss) * 9549.3 / s.rpm[i] });
    }
    // robust curve: LOESS over rpm (±250 rpm) instead of picking the max of a noisy curve
    if (pts.length > 6) { const xs = pts.map(p => p.rpm), ys = pts.map(p => p.whp); const lw = Math.max(250, (Math.max(...xs) - Math.min(...xs)) * 0.06); const sm = xs.map(x => loessAt(xs, ys, x, lw)); pts.forEach((p, i) => { if (isNum(sm[i])) p.whp = sm[i]; p.hp = p.whp / (1 - loss); p.kw = p.hp / 1.35962; p.nm = p.kw * 9549.3 / p.rpm; }); }
    if (!speedCal && has(s, 'speed')) res.notes.push('Snelheid is gelogd maar te weinig bruikbaar (≥ 20 km/h) voor kalibratie.');
    if (speedCal && isNum(res.ratioCheck) && Math.abs(res.ratioCheck) > 0.04) res.notes.push(`Bij rustig rijden wijkt de verhouding toerental/snelheid ${(res.ratioCheck * 100).toFixed(1)}% af van de ingestelde overbrenging en band. Omdat de app met de gelogde snelheid rekent heeft dat weinig invloed, maar controleer de bandenmaat in Settings.`);
    if (speedCal && res.slip && isNum(res.slip.net) && res.slip.net > 0.012) res.notes.push(`Onder vollast draaide de motor gemiddeld ${(res.slip.net * 100).toFixed(1)}% sneller dan bij rustig rijden in dezelfde versnelling (piek ${(res.slip.peak * 100).toFixed(1)}%). Dat is slip van de lock-up-koppeling van de automaat en/of van de achterbanden. De app rekent met de echte snelheid, dus hiervoor is gecorrigeerd — zonder correctie zou het vermogen ongeveer ${Math.round(res.slip.net * 200)}% te hoog uitvallen.`);
    if (!has(s, 'speed')) res.notes.push('Geen voertuigsnelheid in deze log: de virtuele dyno rekent dan alleen met het toerental. Slip van de koppelomvormer en banden onder vollast telt dan als acceleratie mee, waardoor het vermogen enkele procenten (bij jouw auto gemeten ±5–8%) te hoog kan uitvallen. Zet "Speed" aan in de MHD-logger.');
    if (pts.length >= 6) {
      const pk = pts.reduce((a, b) => b.hp > a.hp ? b : a), tpk = pts.reduce((a, b) => b.nm > a.nm ? b : a);
      const {unc,parts}=sensitivity({pk,pts,m,cda,rho,loss,sr,speedCal,logged:isNum(pull.gear)&&!pull.gearEst});
      vd = { id: 'vdyno', parts, speedCal, name: speedCal ? 'Virtuele dyno — acceleratie uit toerental, gekalibreerd op de gelogde snelheid' : 'Virtuele dyno — acceleratie uit het toerentalverloop (geen snelheid gelogd)', kind: 'geschat', basis: 'wheel', pts, peakHp: pk.hp, peakHpRpm: pk.rpm, peakWhp: pk.whp, peakNm: tpk.nm, peakNmRpm: tpk.rpm, unc,
        desc: `Snelheid = toerental ÷ (${ratios[gear - 1]} × ${fd}) × bandomtrek ${tyre.c.toFixed(3)} m (${tyre.src}); versnelling ${gear} (${res.gearSrc})${speedCal ? '. Daarna per moment gekalibreerd op de gelogde voertuigsnelheid (lokale fit over 3 s), zodat slip van automaat en banden niet als acceleratie meetelt' : ''}. De laatste 0,2 s vóór het schakelen en de eerste 0,3 s na het intrappen tellen niet mee. Acceleratie = afgeleide van een lokale kwadratische fit over ${(2 * half / sr).toFixed(1)} s. Kracht = m·k·a + ½·ρ·CdA·v² + Crr(v)·m·g met m = ${m} kg, k (draaiende massa's, 1,04 + 0,0025 × totale overbrenging²) = ${rotF.toFixed(3)}, CdA = ${cda.toFixed(2)} m², luchtdichtheid ρ = ${rho.toFixed(3)} kg/m³ (${rhoSrc}), rolweerstand Crr = ${crr} + 0,0016·(V/100) + 0,0003·(V/100)⁴ (stijgt met de snelheid). De curve wordt daarna gladgestreken met een LOESS-fit over ±250 rpm, zodat één ruizige meting de piek niet opblaast. Wielvermogen = kracht × snelheid; motorvermogen = wielvermogen ÷ (1 − ${(loss * 100).toFixed(0)}% aandrijflijnverlies).`,
        warn: 'Dezelfde natuurkunde als een rollenbank (die meet ook acceleratie), maar dan op de weg. Grootste invloeden: het ingevulde gewicht (±50 kg ≈ ±3%), helling van de weg (1% helling ≈ 3–4%), wind, en de juiste versnelling/overbrenging/bandmaat. Rij de pull op een vlakke weg, bij voorkeur in beide richtingen.' };
    } else res.notes.push('Virtuele dyno: te weinig bruikbare meetpunten in deze pull.');
  }

  /* ---- Plausibility check: fuel used per kWh (BSFC). Not a power estimate — only a sanity check of the virtual dyno ---- */
  if (vd && has(s, 'airmass') && has(s, 'lambda_act')) {
    const st = fuelOf(prof).afr, hiR = pull.rpmStart + (pull.rpmEnd - pull.rpmStart) * 0.5, b = [];
    vd.pts.forEach(p => { if (p.rpm < hiR || !(p.kw > 30)) return; let bi = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = Math.abs(s.rpm[i] - p.rpm); if (d < bd) { bd = d; bi = i; } } const lam = s.lambda_act[bi], am = s.airmass[bi]; if (lam > 0.6 && am > 0) b.push(am / (lam * st) / p.kw); });
    if (b.length >= 4) {
      const q = percentile(b, 0.5) * 1000; res.bsfc = q; // g/kWh
      res.notes.push(q < 260 ? `Controle brandstofverbruik: de virtuele dyno komt uit op ${fmtInt(q)} g brandstof per kWh. Dat is zuiniger dan een benzinemotor onder vollast realistisch haalt (beste waarden ±225–260 g/kWh, onder vollast met verrijking eerder 280–380). Het vermogen valt hier dus waarschijnlijk te HOOG uit: weg licht bergaf, wind mee of een te hoog ingevuld gewicht.`
        : q > 420 ? `Controle brandstofverbruik: de virtuele dyno komt uit op ${fmtInt(q)} g brandstof per kWh. Dat is veel voor een motor onder vollast (verwacht ±280–380 g/kWh met verrijking). Het vermogen valt hier mogelijk te LAAG uit: weg licht bergop, wind tegen of een te laag ingevuld gewicht — of de luchtmassameting wijkt af.`
        : `Controle brandstofverbruik: ${fmtInt(q)} g brandstof per kWh in de bovenste helft van de pull. Dat past bij een benzinemotor onder vollast met verrijking (±280–380 g/kWh), dus de vermogensschatting is aannemelijk.`);
    }
  }

  /* ---- Method 2: ECU-reported torque × rpm ---- */
  let ecu = null;
  if (has(s, 'torque') && has(s, 'rpm')) {
    const tq = smooth(s.torque, 3); const pts = [];
    for (let i = 0; i < n; i++) if (isNum(tq[i]) && isNum(s.rpm[i]) && s.rpm[i] > 1000) { const kw = tq[i] * s.rpm[i] / 9549.3; pts.push({ rpm: s.rpm[i], nm: tq[i], kw, hp: kw * 1.35962, whp: kw * 1.35962 * (1 - loss) }); }
    // masking / clipping: torque should follow air per revolution; if air/rev keeps rising but reported torque stays flat, the value is capped
    let masked = false, maskTxt = '';
    if (has(s, 'airmass')) {
      const lo = pull.rpmStart + (pull.rpmEnd - pull.rpmStart) * 0.6; let i0 = -1;
      for (let i = 0; i < n; i++) if (s.rpm[i] >= lo) { i0 = i; break; }
      if (i0 >= 0 && n - i0 >= 5) {
        const apr = i => s.airmass[i] / s.rpm[i];
        const aprG = mean([apr(n - 1), apr(n - 2), apr(n - 3)]) / mean([apr(i0), apr(i0 + 1), apr(i0 + 2)]) - 1;
        const tqG = mean([s.torque[n - 1], s.torque[n - 2], s.torque[n - 3]]) / mean([s.torque[i0], s.torque[i0 + 1], s.torque[i0 + 2]]) - 1;
        if (aprG >= 0.08 && tqG < 0.5 * aprG) { masked = true; maskTxt = `In het laatste deel van de pull steeg de luchtmassa per omwenteling met ${(aprG * 100).toFixed(0)}%, maar het gerapporteerde koppel maar ${(tqG * 100).toFixed(0)}%. Het ECU-koppel lijkt dus begrensd of bewust laag gerapporteerd (veel tunes doen dat om de automaat te ontzien).`; }
      }
    }
    const mx = maxOf(s.torque); let flat = 0; for (let i = 0; i < n; i++) if (Math.abs(s.torque[i] - mx) < 0.5) flat++;
    const clipped = flat / n > 0.25;
    if (pts.length >= 5) {
      const pk = pts.reduce((a, b) => b.hp > a.hp ? b : a), tpk = pts.reduce((a, b) => b.nm > a.nm ? b : a);
      ecu = { id: 'ecu', name: 'ECU-koppel × toerental (koppel zoals de DME het rapporteert)', kind: 'berekend', basis: 'crank', pts, peakHp: pk.hp, peakHpRpm: pk.rpm, peakWhp: pk.whp, peakNm: tpk.nm, peakNmRpm: tpk.rpm, unc: masked || clipped ? 0.25 : 0.15, masked: masked || clipped,
        desc: `P [kW] = koppel [Nm] × toerental / 9549, met het koppel uit "${esc(L.conv.torque.name)}". Dit is een rekenmodel in de DME (op basis van lucht, ontsteking en tabellen van de tune), geen meting. Wielvermogen = motorvermogen × (1 − ${(loss * 100).toFixed(0)}%).`,
        warn: maskTxt || (clipped ? 'Het ECU-koppel ligt een groot deel van de pull vlak op het maximum — waarschijnlijk begrensd. Het werkelijke koppel ligt hoger.' : 'Bij getunede motoren met een grotere turbo wijkt het ECU-koppel vaak flink af van de werkelijkheid, omdat de koppeltabellen van de tune niet op de nieuwe hardware zijn afgestemd of bewust laag worden gehouden voor de automaat.') };
    }
  } else res.notes.push('ECU-koppel niet gelogd.');

  if (vd) res.methods.push(vd);
  if (ecu) res.methods.push(ecu);
  // compare the two
  if (vd && ecu) {
    const hi = pull.rpmStart + (pull.rpmEnd - pull.rpmStart) * 0.5;
    const r = []; vd.pts.forEach(p => { if (p.rpm < hi) return; const e = ecu.pts.reduce((a, b) => Math.abs(b.rpm - p.rpm) < Math.abs(a.rpm - p.rpm) ? b : a); if (e && e.nm > 50) r.push(p.nm / e.nm); });
    if (r.length >= 3) { const q = percentile(r, 0.5); res.ecuRatio = q; if (q > 1.10) res.notes.push(`De virtuele dyno meet in de bovenste helft van de pull ongeveer ${Math.round((q - 1) * 100)}% méér koppel dan de DME rapporteert. Het ECU-koppel is hier dus geen goede maat voor het echte vermogen. Dat is gebruikelijk: tunes houden het gerapporteerde koppel vaak bewust onder de koppelgrens van de standaard B58-transmissiesoftware (±550 Nm), zodat de automaat niet ingrijpt.`); else if (q < 0.9) res.notes.push(`De virtuele dyno meet ongeveer ${Math.round((1 - q) * 100)}% minder dan het ECU-koppel. Controleer het ingevulde gewicht, de versnelling en de bandenmaat, en of de weg vlak was.`); else res.notes.push('Virtuele dyno en ECU-koppel komen binnen 10% overeen.'); }
  }
  // completeness of the pull
  if (res.methods.length) {
    const reasons = [];
    if (pull.rpmEnd < 5500) reasons.push(`de pull stopt bij ${fmtInt(pull.rpmEnd)} rpm`);
    if (has(s, 'boost_act') && has(s, 'boost_tgt')) { const ba = mean([s.boost_act[n - 1], s.boost_act[n - 2], s.boost_act[n - 3]]), bt = mean([s.boost_tgt[n - 1], s.boost_tgt[n - 2], s.boost_tgt[n - 3]]); const fd = targetFade(s); if (fd) reasons.push(`de DME verlaagde de boost-target van ${fd.from.toFixed(2)} naar ${fd.to.toFixed(2)} bar`); else if (bt > 0.2 && ba < 0.85 * bt) reasons.push(`de boost had aan het eind pas ${ba.toFixed(2)} van ${bt.toFixed(2)} bar target bereikt`); }
    if (reasons.length) { res.partial = true; res.notes.unshift(`Dit is NIET het piekvermogen van de auto: ${reasons.join(' en ')}. De getallen gelden alleen voor het gelogde stuk. Log een volledige pull (bijv. 3e versnelling van ±2.500 tot 6.500+ rpm) om het echte maximum te zien.`); }
  }
  // --- weather correction (DIN 70020 / SAE J1349) ---
  const std = (ST && ST.settings && ST.settings.powerStd) || 'din';
  if (std !== 'none' && res.methods.length) {
    const { pBar, pSrc, tC, tSrc } = ambientOf(L, s);
    if (isNum(pBar) && pBar > 0.6 && isNum(tC)) {
      const pHpa = pBar * 1000; let cf;
      if (std === 'sae') cf = 1.18 * (990 / pHpa) * Math.sqrt((tC + 273.15) / 298) - 0.18;
      else cf = (1013 / pHpa) * Math.sqrt((tC + 273.15) / 293);
      res.cf = { std, cf, pHpa, tC, pSrc, tSrc, name: std === 'sae' ? 'SAE J1349' : 'DIN 70020' };
      res.methods.forEach(mm => { mm.peakHpC = mm.peakHp * cf; mm.peakWhpC = mm.peakWhp * cf; mm.peakNmC = mm.peakNm * cf; mm.pts.forEach(pt => { pt.hpC = pt.hp * cf; pt.whpC = pt.whp * cf; pt.nmC = pt.nm * cf; }); });
    } else res.notes.push('Weercorrectie niet mogelijk: ' + (!isNum(pBar) ? 'omgevingsdruk ontbreekt in de log' : 'geen temperatuur beschikbaar') + '.');
  }
  res.ok = res.methods.length > 0;
  if (!res.ok) res.reason = 'Onvoldoende gegevens voor een betrouwbare vermogensschatting.';
  return res;
}
