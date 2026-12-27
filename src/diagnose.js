/* =========================================================
   Diagnosis engine: combines findings + raw data into likely causes,
   with evidence, explanation, steps and parts to inspect.
   Rule-based and conservative: it names what the data points to and
   what to check — it never prescribes tune changes.
   ========================================================= */
const DIAG_SEV = { critical: 4, red: 3, orange: 2, info: 1 };
function diagnose(L, pull) {
  const D = [];
  const S = ST.settings, T = S.th;
  if (!pull) {
    D.push({ id: 'nopull', sev: 'info', conf: 'zeker', title: 'Geen diagnose mogelijk: geen vollast-pull', evidence: ['In deze log is geen periode met gaspedaal ≥ ' + S.wotPedal + '% gevonden.'],
      explain: 'De diagnose kijkt naar het gedrag van de motor onder vollast. Zonder vollast-pull is er niets te beoordelen.', steps: ['Log een pull in de 3e of 4e versnelling van ±2000 rpm tot de begrenzer, op een veilige, afgesloten of rustige weg.'], parts: [], tuner: '' });
    return D;
  }
  const s = pullSlice(L, pull), n = s._n, rpm = s.rpm;
  const F = findingsOf(L, pull); const fk = k => F.find(f => f.key === k);
  const st = pullStats(L, pull);
  const r0 = i => isNum(rpm[i]) ? Math.round(rpm[i]) : null;
  const add = d => D.push(Object.assign({ parts: [], steps: [], evidence: [], tuner: '' }, d));
  const lam = has(s, 'lambda_act') ? s.lambda_act : null;

  /* ---------- 1. Timing corrections: single cylinder vs many ---------- */
  const ck = corrKeysOf(s);
  if (ck.length) {
    const per = ck.map(k => { let cnt = 0, mn = 0, at = 0; for (let i = 0; i < n; i++) { if (s[k][i] <= T.corrN) cnt++; if (s[k][i] < mn) { mn = s[k][i]; at = i; } } return { cyl: P[k].cyl, cnt, mn, at }; }).sort((a, b) => b.cnt - a.cnt || a.mn - b.mn);
    const hit = per.filter(p => p.cnt > 0);
    const totalCnt = hit.reduce((a, p) => a + p.cnt, 0);
    if (hit.length && fk('timing_corr')) {
      const top = hit[0], share = top.cnt / totalCnt;
      const tOut = fk('timing_out'), severe = fk('timing_corr')?.sev==='red' || (tOut?.sev==='red' && tOut.cyl===top.cyl);
      const leanToo = fk('lambda_lean');
      const iatHigh = st.iat && st.iat.max >= T.iatO;
      let zlo = Infinity, zhi = -Infinity, ztot = 0, zlow = 0; ck.forEach(k => { for (let i = 0; i < n; i++) if (s[k][i] <= T.corrN) { zlo = Math.min(zlo, rpm[i]); zhi = Math.max(zhi, rpm[i]); ztot++; if (rpm[i] < 3500) zlow++; } });
      const lowZone = ztot > 0 && zlow / ztot >= 0.6;
      const zoneTxt = `Correcties tussen ${fmtInt(zlo)} en ${fmtInt(zhi)} rpm${lowZone ? ` — ${Math.round(zlow / ztot * 100)}% onder 3.500 rpm` : ''}`;
      // dominant cylinder in other logs (helps tell hardware from tune)
      let otherTxt = '';
      try { const others = realLogs().filter(r=>eligible(L,r)).map(r=>ST.cache.get(r.id)).filter(x=>x&&comparability(L,pull,x,curPull(x)).level===0); const dom = others.map(X => { const xp = curPull(X); if (!xp) return null; const xs = pullSlice(X, xp); const xk = corrKeysOf(xs); if (!xk.length) return null; const c = xk.map(k => { let cn = 0; for (let i = 0; i < xs._n; i++) if (xs[k][i] <= T.corrN) cn++; return [P[k].cyl, cn]; }).sort((a, b) => b[1] - a[1]); return c[0][1] ? `${X.rec.version}: vooral cil. ${c[0][0]}` : null; }).filter(Boolean); if (dom.length) otherTxt = 'Andere logs — ' + dom.join('; '); } catch (e) { }
      if (share >= 0.6 && top.cnt >= 3) {
        const otherCyl = otherTxt && !otherTxt.includes(`cil. ${top.cyl}`);
        add({ id: 'cyl_single', sev: severe ? 'red' : 'orange', conf: otherCyl ? 'mogelijk' : top.cnt >= 8 ? 'waarschijnlijk' : 'mogelijk',
          title: `Ontsteking trekt vooral terug op cilinder ${top.cyl}`,
          evidence: [`Cilinder ${top.cyl}: ${top.cnt}× een correctie ≤ ${T.corrN}°, slechtste ${top.mn.toFixed(2)}° bij ${fmtInt(r0(top.at))} rpm`, ...hit.slice(1).map(p => `Cilinder ${p.cyl}: ${p.cnt}× (slechtste ${p.mn.toFixed(2)}°)`), `${Math.round(share * 100)}% van alle correcties zit op cilinder ${top.cyl}`, ...(tOut && tOut.cyl === top.cyl ? [`Buiten deze pull: ${tOut.measured} bij ${fmtInt(tOut.rpm)} rpm`] : []), ...(otherTxt ? [otherTxt] : []), (() => { const k = 'cor_cyl' + top.cyl; let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) if (s[k][i] <= T.corrN) { lo = Math.min(lo, rpm[i]); hi = Math.max(hi, rpm[i]); } return `Correcties tussen ${fmtInt(lo)} en ${fmtInt(hi)} rpm`; })()],
          explain: `Als de klopregeling steeds op dezelfde cilinder ingrijpt, ligt de oorzaak meestal bij die cilinder zelf en niet bij de tune als geheel. De meest voorkomende oorzaken op een getunede B58 zijn een versleten of verkeerd afgestelde bougie, of een bobine die onder hoge cilinderdruk zwak wordt. Een injector die minder goed verstuift kan hetzelfde beeld geven.` + (otherCyl ? ' Let op: in je andere logs zit de klopregeling vooral op een andere cilinder. Dat maakt een defect onderdeel op deze cilinder minder waarschijnlijk en wijst eerder op de tune of de brandstof.' : ''),
          steps: [`Lees foutcodes uit (misfire-codes voor cilinder ${top.cyl}).`, `Wissel de bobine van cilinder ${top.cyl} met een naastgelegen cilinder en maak een nieuwe log onder dezelfde omstandigheden.`, `Verhuist de correctie mee naar de andere cilinder → de bobine is de oorzaak. Blijft hij op cilinder ${top.cyl} → bougie of injector.`, 'Controleer de bougies: leeftijd, elektrodeafstand en warmtegraad (vraag je tuner welke bougie en afstand bij deze map horen).', 'Blijft het na nieuwe bougies en bobinewissel op dezelfde cilinder: laat de injector van die cilinder controleren (sproeibeeld/lekkage).'],
          parts: [{ p: `Bougie cilinder ${top.cyl} (bij voorkeur hele set)`, a: 'nakijken / vervangen', w: 'meest voorkomende oorzaak; bij een getunede motor slijten bougies sneller' }, { p: `Bobine cilinder ${top.cyl}`, a: 'wisseltest, vervangen indien de fout meeverhuist', w: 'een zwakke bobine geeft vonkproblemen onder hoge cilinderdruk' }, { p: `Injector cilinder ${top.cyl}`, a: 'laten controleren', w: 'als bougie en bobine het niet oplossen' }],
          tuner: `De klopregeling grijpt vooral in op cilinder ${top.cyl} (tot ${top.mn.toFixed(1)}°). Welke bougie en elektrodeafstand adviseer je bij deze map?` });
      } else if (hit.length >= 2) {
        add({ id: 'cyl_multi', sev: severe || leanToo ? 'red' : 'orange', conf: 'mogelijk',
          title: 'Ontsteking trekt terug op meerdere cilinders',
          evidence: hit.map(p => `Cilinder ${p.cyl}: ${p.cnt}× (slechtste ${p.mn.toFixed(2)}° bij ${fmtInt(r0(p.at))} rpm)`).concat([zoneTxt]).concat(iatHigh ? [`IAT tot ${st.iat.max.toFixed(0)} °C`] : [`IAT laag (max ${st.iat ? st.iat.max.toFixed(0) : '?'} °C) — warmte is hier geen verklaring`]).concat(leanToo ? ['Mengsel tegelijk aan de arme kant'] : []).concat(otherTxt ? [otherTxt] : []),
          explain: 'Als meerdere cilinders tegelijk terugregelen, is de oorzaak meestal iets dat alle cilinders raakt: brandstofkwaliteit, (te) hoge inlaattemperatuur, een te agressieve ontstekingstabel voor de omstandigheden, of een mengsel dat te arm is.' + (lowZone ? ' Hier zit het vooral in het lage toerentalgebied waar de boost net is opgebouwd: daar is de cilinderdruk (en het koppel) het hoogst en de klopgrens het krapst. Dat wijst eerder op de ontsteking/boost in dat gebied van de map dan op een defect onderdeel.' : ''),
          steps: ['Tank verse Euro 98 bij een vertrouwd tankstation en log opnieuw (tankvulling is een veelvoorkomende oorzaak).', 'Log met koele motor-/inlaattemperaturen (niet direct na stilstand of meerdere pulls achter elkaar).', 'Controleer de staat van alle bougies.', leanToo ? 'Laat het mengsel controleren: de combinatie van arm mengsel en klopregeling is ongunstig.' : 'Bespreek met je tuner of de ontsteking in dit gebied bij deze omstandigheden te scherp is.'],
          parts: [{ p: 'Bougies (set)', a: 'nakijken', w: 'slijtage of verkeerde warmtegraad geeft klopneiging' }, { p: 'Brandstof (tankvulling)', a: 'verse Euro 98 tanken', w: 'slechte of oude brandstof verlaagt de klopgrens' }],
          tuner: 'Er zijn timing corrections op meerdere cilinders. Is de ontsteking in dit toerentalgebied te scherp voor Euro 98 bij deze temperaturen?' });
      }
      // critical only with a logged lambda target, lean beyond the red limit, at the same moment as heavy knock control
      let overlap = null;
      if (severe && lam && has(s, 'lambda_tgt')) for (let i = 0; i < n && !overlap; i++) { const dv = lam[i] - s.lambda_tgt[i]; if (dv >= T.lamLeanR && ck.some(k => s[k][i] <= T.corrR)) overlap = i; }
      if (overlap !== null) add({ id: 'lean_knock', sev: 'critical', conf: 'waarschijnlijk', title: 'Arm mengsel én klopregeling op hetzelfde moment',
        evidence: [`Bij ${fmtInt(r0(overlap))} rpm: ${lamStr(lam[overlap])} tegen target ${lamStr(s.lambda_tgt[overlap])}`, 'Tegelijk timing corrections ≤ ' + T.corrR + '°'],
        explain: 'Een arm mengsel verhoogt de verbrandingstemperatuur en de klopneiging. In combinatie met forse klopregeling is dit de situatie waarin motorschade kan ontstaan.',
        steps: ['Vermijd vollast totdat de oorzaak gevonden is.', 'Laat de brandstoftoevoer (raildruk, lagedruk) en de mengselregeling controleren.', 'Neem contact op met je tuner en stuur deze log mee.'],
        parts: [{ p: 'Brandstofsysteem (HPFP / LPFP / injectoren)', a: 'laten controleren', w: 'arm mengsel onder vollast' }, { p: 'Bougies', a: 'nakijken', w: 'klopregeling' }],
        tuner: 'In deze log zie ik tegelijk een arm mengsel en forse klopregeling. Kun je dit met voorrang bekijken?' });
    }
  }

  /* ---------- 1b. Drivetrain slip under full load (needs logged speed) ---------- */
  try { const pw = powerOf(L, pull); const sl = pw.slip;
    if (sl && isNum(sl.net) && sl.net >= 0.04) { const prof = profileOf(L.rec); const tcu = prof.tcu && !/^Geen/.test(prof.tcu);
      add({ id: 'slip', sev: 'orange', conf: 'te onderzoeken', title: 'Motor draait onder vollast duidelijk sneller dan de wielen',
        evidence: [`Gemiddeld ${(sl.net * 100).toFixed(1)}% meer toerental per km/h dan bij rustig rijden in dezelfde versnelling (piek ${(sl.peak * 100).toFixed(1)}%)`, has(s, 'torque') ? `Gerapporteerd koppel max ${fmtInt(maxOf(s.torque))} Nm` : ''].filter(Boolean),
        explain: 'Dit is slip tussen motor en weg: de lock-up-koppeling van de automaat en/of de achterbanden. Een paar procent bandenslip onder vollast is normaal. Meer wijst op een lock-up die niet volledig sluit. De automaat bepaalt zijn klemdruk mede op het koppel dat de DME rapporteert; als de tune minder koppel rapporteert dan de motor maakt, kan de klemdruk te laag zijn. Zonder snelheid van de achterwielen is band- en koppelingsslip niet te scheiden.',
        steps: ['Herhaal de log op droog asfalt met goede banden en dezelfde versnelling.', `Bespreek met je tuner of het gerapporteerde koppel en de transmissie-instellingen${tcu ? ' (' + prof.tcu + ')' : ' (een TCU-flash zoals xHP kan de klemdruk aanpassen)'} passen bij het werkelijke koppel.`, 'Laat bij twijfel de automaatolie en adaptaties controleren.'],
        parts: [{ p: 'Automaat: lock-up / olie / adaptaties', a: 'laten controleren bij aanhoudende slip', w: 'slip onder vollast' }], tuner: 'De motor draait onder vollast enkele procenten sneller dan de wielen. Is de lock-up van de automaat voldoende geklemd bij dit koppel, en klopt het gerapporteerde koppel richting de TCU?' }); }
  } catch (e) { }

  /* ---------- 2. Boost: leak / turbo limit / wastegate / spool ---------- */
  const bu = fk('boost_under'), bo = fk('boost_over');
  if (bu) {
    const isSpool = /Spool/.test(bu.title), isLim = /Begrenzing/.test(bu.title);
    const wgMax = st.wgdc && st.wgdc.max >= T.wgdcO;
    let ewgStuck = false, ewgRange = NaN;
    if (has(s, 'ewg') && has(s, 'wgdc')) { ewgRange = st.ewg.max - st.ewg.min; const wgRange = st.wgdc.max - st.wgdc.min; ewgStuck = wgRange >= 15 && ewgRange < 1; }
    if (ewgStuck) add({ id: 'ewg_stuck', sev: 'red', conf: 'mogelijk', title: 'Wastegate beweegt niet mee met de sturing',
      evidence: [`WGDC varieert ${fmt(st.wgdc.min, 0)}–${fmt(st.wgdc.max, 0)}%, maar de EWG-positie maar ${ewgRange.toFixed(2)} mm`, bu.extra],
      explain: 'De DME stuurt de elektronische wastegate (EWG) wel aan, maar de gemeten positie verandert nauwelijks. Dat wijst op een mechanisch probleem aan de wastegate of de actuator.',
      steps: ['Lees foutcodes uit (EWG-/wastegate-codes).', 'Laat de EWG-actuator en de koppelstang controleren op vastzitten, speling of rammel.', 'Laat de actuator zo nodig opnieuw inleren (adaptatie) met diagnoseapparatuur.'],
      parts: [{ p: 'Elektronische wastegate-actuator (EWG)', a: 'nakijken, inleren, vervangen indien defect', w: 'positie volgt de sturing niet' }, { p: 'Wastegate-koppelstang / klep', a: 'nakijken op speling', w: 'bekende slijtageplek' }],
      tuner: 'De EWG-positie volgt de WGDC niet. Moet de actuator opnieuw ingeleerd worden na de turbowissel?' });
    if (isSpool) add({ id: 'spool', sev: 'orange', conf: 'waarschijnlijk', title: 'Turbo bouwt de druk later op dan de target vraagt',
      evidence: [bu.extra, `Pull van ${fmtInt(pull.rpmStart)} tot ${fmtInt(pull.rpmEnd)} rpm${isNum(pull.gear) ? ` in de ${ord(pull.gear)} versnelling` : ''}`],
      explain: 'De boost stijgt nog gestaag en komt steeds dichter bij de target: dit is geen lek, maar spool-gedrag. Een grotere turbo zoals de Pure600 bouwt later druk op dan de stock turbo. Hoe snel dat gaat, hangt ook af van de wastegate-sturing tijdens het opbouwen.' + (wgMax ? '' : ' De WGDC staat tijdens deze fase niet op het maximum; er lijkt dus nog regelruimte in de tune.'),
      steps: ['Geen onderdeel vervangen: dit is in de eerste plaats een kalibratiepunt.', 'Log een volledige pull tot de begrenzer in de 3e én de 4e versnelling, zodat je ziet waar de target wordt gehaald.', 'Bespreek de spool en de WGDC-voorsturing met je tuner.'],
      parts: [],
      tuner: wgMax ? 'Is deze spool normaal voor de Pure600, of is de boost-target in dit gebied te hoog gezet?' : `De WGDC staat tijdens de spool op ±${fmt(st.wgdc.max, 0)}%. Kan de voorsturing tijdens spool omhoog voor snellere opbouw?` });
    else if (isLim) add({ id: 'limit', sev: 'orange', conf: 'waarschijnlijk', title: 'Lagere boost door een actieve begrenzing',
      evidence: [bu.extra], explain: 'De DME beperkt bewust het koppel; de lage boost is daar een gevolg van. Geen onderdeelprobleem.',
      steps: ['Laat je tuner kijken welke limiet actief is (koppel per versnelling, transmissiebescherming, overboost).'], parts: [],
      tuner: 'Welke koppelbegrenzing is hier actief, en is die bewust?' });
    else if (!ewgStuck) add({ id: 'boost_leak', sev: bu.sev, conf: wgMax ? 'waarschijnlijk' : 'mogelijk', title: wgMax ? 'Boostlek of turbo aan zijn grens' : 'Boost blijft onder target zonder duidelijke reden',
      evidence: [bu.extra, wgMax ? `WGDC tot ${fmt(st.wgdc.max, 0)}% (wastegate vrijwel dicht)` : `WGDC max ${fmt(st.wgdc ? st.wgdc.max : NaN, 0)}%`],
      explain: wgMax ? 'De wastegate staat (bijna) volledig dicht en toch wordt de target niet gehaald. Dan ontsnapt er ergens druk (lek), of de turbo levert op dit toerental niet meer lucht. Een lek is de eerste verdachte, zeker na werk aan de charge pipe, inlet en PCV-slangen.' : 'De wastegate staat niet volledig dicht, dus de turbo zou meer kunnen. Dit wijst eerder op de regeling (tune) of een wastegate die niet doet wat gevraagd wordt.',
      steps: wgMax ? ['Laat een rook- of druktest (boostlektest) van het inlaatsysteem doen.', 'Controleer alle klemmen en koppelingen van de charge pipe, intercooler en gasklephuis.', 'Controleer de PCV-kit en de high-side hose (correcte montage, scheurtjes).', 'Lijkt alles dicht: bespreek met je tuner of de target past bij wat de turbo hier kan leveren.'] : ['Laat je tuner de WGDC-tabellen en PID-regeling bekijken.', 'Log de EWG-positie mee om te zien of de wastegate de sturing volgt.'],
      parts: wgMax ? [{ p: 'Upgraded charge pipe + koppelingen/klemmen', a: 'nakijken op lekkage', w: 'veel voorkomende lekplek bij hogere boost' }, { p: 'Intercoolerslangen en -koppelingen', a: 'nakijken', w: 'kunnen losschieten of lekken onder druk' }, { p: 'Ross Racing PCV kit / high-side hose', a: 'nakijken op montage en scheuren', w: 'een PCV-lek geeft boostverlies' }, { p: 'Gasklephuis-koppeling', a: 'nakijken', w: 'O-ring/klem' }] : [{ p: 'EWG-actuator', a: 'nakijken', w: 'alleen als de positie de sturing niet volgt' }],
      tuner: bu.tuner });
  }
  const tf = fk('target_fade');
  if (tf) add({ id: 'target_fade', sev: 'orange', conf: 'te onderzoeken', title: 'DME vraagt tijdens de pull steeds minder boost', evidence: [tf.extra, `Boost-target: ${tf.measured} (${tf.target})`],
    explain: tf.explanation, steps: ['Lees foutcodes uit, ook opgeslagen meldingen zonder lampje.', 'Controleer of dezelfde stand van de map actief was als in je andere logs.', 'Vergelijk met een pull op droog asfalt in dezelfde versnelling.', 'Stuur deze log samen met een normale pull naar je tuner.'], parts: [], tuner: tf.tuner });
  if (bo) add({ id: 'overboost', sev: bo.sev, conf: 'mogelijk', title: 'Boost schiet over de target',
    evidence: [bo.extra || bo.measured], explain: 'Een overshoot betekent dat de wastegate-regeling te laat ingrijpt. De DME kan dan de gasklep dichtsturen (overboost-beveiliging).',
    steps: ['Bespreek de WGDC-voorsturing en PID-regeling met je tuner.', 'Laat de EWG-actuator controleren als de overshoot ook bij rustig accelereren optreedt.'], parts: [{ p: 'EWG-actuator', a: 'nakijken bij twijfel', w: 'trage of haperende wastegate' }], tuner: bo.tuner });

  /* ---------- 3. Fuel supply ---------- */
  const hp = fk('hpfp_drop') || fk('hpfp_low'), lp = fk('lpfp_low');
  if (hp || lp) {
    const both = hp && lp;
    add({ id: 'fuel', sev: [hp, lp].some(f => f && f.sev === 'red') ? 'red' : 'orange', conf: both || !has(s, 'lpfp_act') ? 'mogelijk' : 'waarschijnlijk',
      title: lp ? 'Te weinig brandstoftoevoer vanuit de tank (lagedruk)' : 'Hogedrukpomp haalt de raildruk niet',
      evidence: [hp && `Fuel rail pressure: ${hp.measured}${hp.target ? ' (target ' + hp.target + ')' : ''} bij ${fmtInt(hp.rpm)} rpm`, lp && `Lagedruk: ${lp.measured} bij ${fmtInt(lp.rpm)} rpm`, !has(s, 'lpfp_act') && 'Lagedruk (LPFP) niet gelogd — oorzaak niet te scheiden'].filter(Boolean),
      explain: lp ? 'De hogedrukpomp (HPFP) heeft voldoende voordruk nodig. Zakt de lagedruk, dan zakt daarna vaak ook de raildruk.' : hpfpInfo(profileOf(L.rec)).note + ' Zonder lagedruk-log valt niet uit te sluiten dat de toevoer vanuit de tank de oorzaak is.',
      steps: [!has(s, 'lpfp_act') && 'Log de lagedruk mee (parameter "Fuel low pressure") om te zien welke pomp het probleem is.', 'Lees foutcodes uit (brandstofdruk-codes).', lp ? 'Laat de lagedrukpomp, het filter en de pompaansturing (EKP-module) controleren.' : 'Bespreek met je tuner of de brandstofvraag van deze map binnen de capaciteit van de Gen 1 HPFP past.'].filter(Boolean),
      parts: [lp && { p: 'Lagedruk-brandstofpomp (LPFP, in de tank)', a: 'laten testen, vervangen/upgraden indien te zwak', w: 'lage voordruk' }, lp && { p: 'Pompaansturing (EKP-module) en stekker', a: 'nakijken', w: 'spanningsverlies geeft minder pompcapaciteit' }, { p: 'Hogedrukpomp (HPFP, ' + hpfpInfo(profileOf(L.rec)).name + ')', a: lp ? 'pas na lagedruk-controle beoordelen' : (hpfpInfo(profileOf(L.rec)).weak ? 'laten controleren; upgrade bespreken met tuner' : 'laten controleren (al geüpgraded — kijk eerst naar lagedrukzijde en vraag)'), w: 'raildruk onder target' }].filter(Boolean),
      tuner: (hp || lp).tuner });
  }

  /* ---------- 4. Mixture ---------- */
  const ll = fk('lambda_lean'), lw = fk('lambda_wot'), lb = fk('lambda_banks');
  if ((ll || lw) && !D.find(d => d.id === 'lean_knock')) add({ id: 'lean', sev: ll ? ll.sev : 'orange', conf: ll ? 'waarschijnlijk' : 'te onderzoeken',
    title: ll ? 'Mengsel armer dan de tune vraagt' : 'Mengsel relatief arm (target niet gelogd)',
    evidence: [(ll || lw).measured + ((ll || lw).target ? ' — ' + (ll || lw).target : '') + ' bij ' + fmtInt((ll || lw).rpm) + ' rpm', !hp && has(s, 'hpfp_act') ? 'Raildruk ziet er normaal uit' : null].filter(Boolean),
    explain: ll ? 'De gemeten AFR ligt boven (armer dan) de gevraagde waarde. Ligt de raildruk goed, dan zit het verschil meestal in het brandstof- of luchtmassamodel van de tune, of in een injector.' : 'Zonder lambda-target is niet te zeggen of dit bewust is. Een B58 draait bij lagere toerentallen onder vollast vaak armer dan bij hoge toerentallen.',
    steps: ll ? ['Controleer of de raildruk en lagedruk in orde zijn (zie brandstoftoevoer).', 'Bespreek de brandstofschaling met je tuner.', 'Controleer op lekkage in het inlaatsysteem na de luchtmassameting.'] : ['Zet "Lambda target" aan in de MHD-logger en log opnieuw.'],
    parts: ll ? [{ p: 'Injectoren', a: 'laten controleren als één bank of cilinder afwijkt', w: 'verminderde opbrengst' }] : [], tuner: (ll || lw).tuner });
  if (lb) add({ id: 'banks', sev: 'orange', conf: 'mogelijk', title: 'Lambdasondes geven verschillende waarden', evidence: [lb.measured], explain: 'Twee sondes die uiteenlopen wijzen vaak op een uitlaatlek vóór een sonde (bijv. bij de montage van de downpipe) of een verouderde sonde.',
    steps: ['Controleer de downpipe-verbinding en pakkingen op lekkage.', 'Lees de sondewaarden stationair uit.'], parts: [{ p: 'Downpipe-pakking / klem', a: 'nakijken op lekkage', w: 'open downpipe, lek vóór de sonde' }, { p: 'Lambdasonde', a: 'nakijken', w: 'veroudering' }], tuner: lb.tuner });

  /* ---------- 5. Fuel trims (part load, whole log) ---------- */
  if (has(L.data, 'stft')) {
    const d = L.data, vals = [];
    const ped = d.pedal || d.throttle;
    for (let i = 0; i < L.rows; i++) if (isNum(d.stft[i]) && (!ped || ped[i] < 40) && (!d.rpm || d.rpm[i] > 900)) vals.push(d.stft[i]);
    if (vals.length > 20) {
      const med = percentile(vals, 0.5);
      if (Math.abs(med) >= 8) add({ id: 'trims', sev: 'orange', conf: 'te onderzoeken', title: med > 0 ? 'Brandstofcorrectie structureel positief (motor krijgt te weinig brandstof)' : 'Brandstofcorrectie structureel negatief (motor krijgt te veel brandstof)',
        evidence: [`Mediane STFT bij deellast: ${med > 0 ? '+' : ''}${med.toFixed(1)}% (${vals.length} samples)`],
        explain: med > 0 ? 'De DME moet structureel brandstof bijgeven. Dat wijst op valse lucht (vacuümlek) of te weinig brandstofaanvoer.' : 'De DME moet structureel brandstof wegnemen. Mogelijke oorzaken: een lekkende injector, of olie/brandstof via de ontluchting.',
        steps: med > 0 ? ['Laat een rooktest doen (ook PCV- en inlaatzijde).', 'Controleer de lagedruk.'] : ['Laat de injectoren controleren op lekkage.', 'Controleer de PCV/ontluchting.'],
        parts: med > 0 ? [{ p: 'Inlaatsysteem en PCV-slangen', a: 'rooktest', w: 'valse lucht' }] : [{ p: 'Injectoren', a: 'lektest', w: 'te veel brandstof' }], tuner: '' });
    }
  }

  /* ---------- 6. Temperatures ---------- */
  const ia = fk('iat_high');
  if (ia) add({ id: 'heat', sev: ia.sev, conf: 'waarschijnlijk', title: 'Inlaatlucht te warm', evidence: [ia.measured + ' · ' + (ia.extra || '')],
    explain: 'Warme inlaatlucht verlaagt de klopgrens. De DME neemt dan ontsteking terug, en logs zijn slecht te vergelijken.',
    steps: ['Log na een rustig rijdeel, niet direct na stilstand of meerdere pulls.', 'Bij structureel hoge IAT bij hogere boost: bespreek een grotere intercooler.'], parts: [((profileOf(L.rec).mods || []).includes('Upgraded intercooler') ? { p: 'Intercooler (al geüpgraded)', a: 'nakijken op vervuiling/lekkage; heat soak beperken', w: 'hoge IAT ondanks upgrade' } : { p: 'Intercooler', a: 'upgrade overwegen bij structureel hoge IAT', w: 'meer boost = meer warmte' })], tuner: ia.tuner });
  const eg = fk('egt_high');
  if (eg) add({ id: 'egt', sev: eg.sev, conf: 'mogelijk', title: 'Hoge berekende uitlaatgastemperatuur', evidence: [eg.measured], explain: eg.explanation, steps: ['Bespreek met je tuner of de componentbescherming ingrijpt.'], parts: [], tuner: eg.tuner });
  const oil = st.oil ? st.oil.max : NaN, clt = st.coolant ? st.coolant.max : NaN;
  if ((isNum(oil) && oil >= 125) || (isNum(clt) && clt >= 112)) add({ id: 'cooling', sev: 'orange', conf: 'te onderzoeken', title: 'Hoge motortemperatuur',
    evidence: [isNum(oil) && `Olietemperatuur max ${oil.toFixed(0)} °C`, isNum(clt) && `Koelvloeistof max ${clt.toFixed(0)} °C`].filter(Boolean),
    explain: 'Indicatieve grens (125 °C olie / 112 °C koelvloeistof). Hoge temperaturen leiden tot vermogensbeperking en klopneiging.',
    steps: ['Controleer het koelvloeistofpeil en de radiateur op vervuiling.', 'Log opnieuw na rustig rijden.'], parts: [{ p: 'Koelsysteem (peil, radiateur, thermostaat)', a: 'nakijken', w: 'hoge temperatuur' }], tuner: '' });

  /* ---------- 7. Throttle / load ---------- */
  const tc = fk('throttle_close');
  if (tc) add({ id: 'throttle', sev: 'orange', conf: 'waarschijnlijk', title: 'DME knijpt de gasklep onder vollast', evidence: [`Gasklep ${tc.measured} bij ${fmtInt(tc.rpm)} rpm terwijl het pedaal vol ingetrapt is`],
    explain: 'Dit is een bewuste ingreep van de DME (koppelbegrenzing, overboost-beveiliging of tractieregeling), geen defect onderdeel.', steps: ['Controleer de ingreep samen met je tuner.', 'Laat je tuner kijken welke limiet de gasklep dichtstuurt.'], parts: [], tuner: tc.tuner });

  /* ---------- 8. Missing data ---------- */
  const miss = [];
  if (!has(s, 'lambda_tgt')) miss.push('Lambda target'); if (!has(s, 'lpfp_act')) miss.push('Fuel low pressure (LPFP)'); if (ck.length < 6) miss.push('Timing corrections per cilinder'); if (!has(s, 'boost_tgt')) miss.push('Boost target');
  if (miss.length) add({ id: 'missing', sev: 'info', conf: 'zeker', title: 'Diagnose beperkt door ontbrekende parameters', evidence: miss.map(m => 'Niet gelogd: ' + m),
    explain: 'Zonder deze waarden kan de diagnose bepaalde oorzaken niet van elkaar onderscheiden (bijvoorbeeld hoge- of lagedrukpomp, of bewust of onbedoeld arm mengsel).', steps: ['Zet deze parameters aan in de MHD-logger (zie de logchecklist bij Log Analysis) en maak een nieuwe log.'], parts: [], tuner: '' });

  return D.sort((a, b) => DIAG_SEV[b.sev] - DIAG_SEV[a.sev]);
}
function diagSummary(D) {
  const c = D.filter(d => d.sev === 'critical').length, r = D.filter(d => d.sev === 'red').length, o = D.filter(d => d.sev === 'orange').length;
  if (c) return { lvl: 'red', txt: 'Kritiek: vermijd vollast tot dit is nagekeken' };
  if (r) return { lvl: 'red', txt: `${r} ${r > 1 ? 'serieuze aandachtspunten' : 'serieus aandachtspunt'} — laten nakijken` };
  if (o) return { lvl: 'orange', txt: `${o} ${o > 1 ? 'aandachtspunten' : 'aandachtspunt'} om te bespreken of te controleren` };
  if (D.some(d=>d.id==='missing'||d.id==='nopull')) return {lvl:'gray',txt:'Onvolledige gegevens'};
  return { lvl: 'green', txt: 'Geen duidelijke afwijkingen gevonden' };
}
const DIAG_BADGE = { critical: ['red', 'KRITIEK'], red: ['red', 'SERIEUS'], orange: ['orange', 'AANDACHT'], info: ['gray', 'INFO'] };
function diagCardHTML(d, open) {
  const [bc, bt] = DIAG_BADGE[d.sev];
  return `<details class="finding ${bc === 'gray' ? '' : bc}" ${open ? 'open' : ''}${d.sev === 'critical' ? ' style="border-color:var(--bad);box-shadow:0 0 0 1px var(--bad)"' : ''}><summary>${badge(bc, bt)}<div class="ft"><b>${esc(d.title)}</b><small>Zekerheid: ${esc(d.conf)}</small></div></summary><div class="fb">
    ${d.evidence.length ? `<b class="small mut">WAT DE LOG LAAT ZIEN</b><ul>${d.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    <b class="small mut">UITLEG</b><p style="margin:4px 0 10px">${esc(d.explain)}</p>
    ${counterpoint(d)}
    ${d.steps.length ? `<b class="small mut">WAT TE DOEN</b><ol style="margin:4px 0 10px;padding-left:20px">${d.steps.map(x => `<li style="margin-bottom:3px">${esc(x)}</li>`).join('')}</ol>` : ''}
    ${d.parts.length ? `<b class="small mut">ONDERDELEN NAKIJKEN / VERVANGEN</b><div class="tw" style="margin:4px 0 10px"><table><thead><tr><th>Onderdeel</th><th>Actie</th></tr></thead><tbody>${d.parts.map(x => `<tr><td><b>${esc(x.p)}</b><div class="mut small">${esc(x.w)}</div></td><td class="small">${esc(x.a)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${d.tuner ? `<div class="tq"><b class="small">VRAAG VOOR DE TUNER</b><br>${esc(d.tuner)}</div>` : ''}</div></details>`;
}
