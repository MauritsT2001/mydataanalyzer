# CLAUDE.md — B58 MHD Log Analyzer

Instructies voor Claude (Claude Code of claude.ai) bij het verder ontwikkelen van deze app. Lees dit eerst helemaal.

> Huidige versie: **v24**. De broncode van v20/v21 was niet bewaard en is op 23-12-2026 teruggehaald uit de gebouwde `index.html`. Een ongewijzigde build was byte voor byte gelijk aan de live v21. Pas altijd `src/` aan, nooit rechtstreeks de `index.html` in de root.

## Wat dit is
Een offline Progressive Web App die MHD-datalogs (CSV) van een BMW B58-motor analyseert: herkenning van kolommen, analyse met groen/oranje/rood, diagnose met oorzaken en onderdelen, grafieken, een vermogensschatting (virtuele dyno), vergelijking van logs, tuningvoortgang, records, onderhoudslog en tunerrapporten (PDF/delen).

- Live: https://mauritst2001.github.io/mydataanalyzer/ (GitHub Pages, repo `MauritsT2001/mydataanalyzer`, branch `main`)
- De gebruiker gebruikt de app op iPhone (Safari, "Zet op beginscherm")
- Taal: de broncode is **Nederlands**; de app heeft ook **Engels** (volgt de telefoontaal, of vast te zetten onder Settings → Taal / Language). Technische MHD-termen (boost, WGDC, timing corrections, rail pressure) blijven Engels.

## Auto van de gebruiker (voor tests en standaardwaarden)
- BMW 340i **Touring (F31)**, B58 Gen 1, eerste toelating 22-03-2016
- RDW: massa rijklaar **1690 kg** (incl. 75 kg bestuurder + 90% tank), massa ledig 1590 kg
- Pure600-turbo, **B58TU HPFP** (upgrade), MHD custom tune met tuner (versies: Base Map, Custom Tune V1–V3)
- ZF 8HP (B58: 8HP50), eindoverbrenging 2.81, overbrengingen 5.000 / 3.200 / 2.143 / 1.720 / 1.314 / 1.000 / 0.822 / 0.640
- Banden 225/45 R18 voor, 255/40 R18 achter; Cd 0.29, frontaal oppervlak 2.2 m² (sedanwaarden; de Touring verschilt een paar pk)
- Laatste resultaat V3-log (4e versnelling, 2.056–6.354 rpm) bij 1690 kg: ±414 pk / 352 whp / 600 Nm; het ECU-koppel rapporteert ±12–15% te laag (koppel bewust gemaskeerd onder de TCU-grens)

## Harde regels (niet breken)
1. **Volledig offline.** Geen externe servers, CDN's, fonts, analytics of fetch-aanroepen. De CSP in `src/index.html` (`connect-src 'none'`) moet blijven. Alle libraries worden in de HTML ingebed via `build.py`.
2. **Eén bestand.** De app is één `index.html` (CSS + JS + Chart.js + zoom-plugin + hammer.js inline). Plus `sw.js`, het manifest en de iconen voor de PWA.
3. **Nooit data verzinnen.** Ontbrekende data is nooit groen; die wordt grijs ("niet beoordeelbaar"). Maak altijd onderscheid tussen **gemeten** en **berekend** (bijv. EGT is een DME-model, vermogen is een schatting).
4. **Geen willekeurige vermogensformules** uit alleen boost of luchtmassa. Is er onvoldoende data, toon dan: "Onvoldoende gegevens voor een betrouwbare vermogensschatting." De brandstofcontrole (BSFC) is alleen een controle, geen schatting.
5. **Geen onveilig tuningadvies.** De app signaleert en legt uit; aanpassingen aan de map horen bij de tuner ("bespreek met je tuner").
6. **Testdata**: synthetische bestanden heten `TEST_SYNTHETIC_*` en mogen nooit voor echte conclusies gebruikt worden.
7. Alles blijft lokaal (IndexedDB) op het apparaat van de gebruiker.

## Projectstructuur
```
src/
  index.html     sjabloon met placeholders (/*__CSS__*/, /*__APP__*/, ...) en CSP
  style.css      donker thema, mobiel eerst (iPhone-breedte 390 px, geen horizontaal scrollen)
  i18n.js        taalwissel: __t()/__tt``, woordenboek, ord() voor 1st/2nd, setLanguage()
  lang_en.json   Engels woordenboek: Nederlandse tekst (exact, per tekstdeel tussen HTML-tags) → Engels
  core.js        helpers, IndexedDB (DB), DEFAULT_PROFILE, DEFAULT_SETTINGS (drempels), parameterwoordenboek P (regex per MHD-kolom), fuelOf()
  parse.js       CSV-parser (komma/puntkomma, decimale varianten, units PSI→bar enz.), pull-detectie (knipt bij schakelen), gear-schatting, rpmSeries/interp
  analysis.js    analyze() → bevindingen per categorie; estimatePower() → virtuele dyno + ECU-methode + weercorrectie + BSFC-controle
  diagnose.js    diagnose() → oorzaken, stappen, onderdelen, tunervragen (cyl_single, cyl_multi, slip, boost/leak/ewg, brandstof, hitte ...)
  ui1.js         state ST, tabs, import, dialoogvensters, MHD-checklist, dashboard, diagnose-pagina
  ui2.js         grafieken, Power-pagina, vergelijken, voortgang, rapporten, settings, initData() met migraties
  features.js    acceleratietijden, records, dynosheet, replay, onderhoud, klop-heatmap, matchPull
  features2.js   HPFP-types/capaciteit, correlatie-verkenner, brandstofreserve, klop-tijdlijn, PROF_OPTS (dropdowns), gemiddelde van meerdere pulls, hardware-capaciteit
                 + v17–v21: synthetic()/realLogs(), restoreStores(), duplicateCSV(), checkCoverage(), sensitivity(), scenarioHTML(), setCalibration(),
                 coastFit(), earlier()/historyHTML()/zones(), logPlan(), priorEvent(), counterpoint(), touringArt() (ingebedde foto), digest(), dashTop(), trendTable()
index.html, sw.js, manifest.webmanifest, icon-*.png   (root) de gebouwde app = wat GitHub Pages toont
realdata/        (niet in git, alleen lokaal) echte logs van de gebruiker (real.csv = 1 dec Base Map, v3.csv = 12 dec Custom Tune V3)
testdata/        synthetische testlogs + een niet-log (negatieve test)
build.py         bouwt B58_Log_Analyzer.html uit src/ + node_modules (wikkelt alle teksten via tools/i18n.js)
tools/i18n.js    taaltool: `node tools/i18n.js extract` (alle teksten opsommen) en `transform` (gebruikt door build.py)
test_app.py      volledige regressietest (Playwright)
tests/           extra controles (alle tabbladen, V3-review, migraties, vermogen, massagevoeligheid)
gen_test.py      genereert de synthetische testlogs
```
De JS-bestanden worden in deze volgorde samengevoegd: i18n (met woordenboek), core, parse, analysis, diagnose, ui1, ui2, features, features2. Alles is globaal (geen modules).

## Bouwen, testen, publiceren
```bash
npm install                      # chart.js, chartjs-plugin-zoom, hammerjs, acorn, acorn-walk (alleen nodig om te bouwen)
pip install playwright && playwright install chromium
python3 build.py                 # → B58_Log_Analyzer.html
cp B58_Log_Analyzer.html index.html
sh tests/run_all.sh              # alle tests tegelijk (±1 min); PYTHON=... kiest een andere Python
python3 test_app.py              # of los: moet eindigen met "EXTERNAL REQUESTS: []" en zonder PAGEERROR
python3 tests/smoke_all_tabs.py  # elk tabblad, rapport, geen OVERFLOW, ERR []
python3 tests/power_and_diagnosis.py
python3 tests/review_v3_log.py
python3 tests/migrations_and_averaging.py
python3 tests/english_ui.py      # geen Nederlands in de Engelse app
python3 tests/gaps_and_fade.py   # gaten in de log, correcties buiten de pull, wegzakkende boost-target
python3 tests/offline.py         # installeren, updaten en openen zonder server
```
Snelle syntaxcheck: `node -e "new Function(require('fs').readFileSync('src/analysis.js','utf8'))"`.

**Release** (altijd alle drie):
1. Verhoog in `sw.js` de cachenaam: `b58-analyzer-v24` → `v25`. Zonder deze stap krijgt de iPhone de update niet. Verhoog ook het zichtbare versienummer: `<small>v24</small>` in `src/index.html`; Settings → Over en het dashboard lezen het daaruit via `appVersion()`.
2. Bouw, kopieer `B58_Log_Analyzer.html` naar `index.html` in de root, commit en push naar `main`.
3. Controleer na ±1–2 minuten `https://mauritst2001.github.io/mydataanalyzer/sw.js` op de nieuwe versie. De gebruiker opent de app dan één keer online, sluit hem en opent hem opnieuw.

## Talen (Nederlands / Engels)
- Schrijf nieuwe teksten gewoon in het **Nederlands** in de code. `build.py` wikkelt elke string en template literal in `__t()` / `__tt```. In Engelse modus wordt elk tekstdeel tussen HTML-tags (en title/placeholder/aria-label/alt) exact opgezocht in `src/lang_en.json`. Onbekende teksten blijven Nederlands.
- **Na nieuwe of gewijzigde teksten**: draai `node tools/i18n.js extract` (schrijft tools/i18n_runs.json) en voeg de ontbrekende Nederlandse tekstdelen met hun Engelse vertaling toe aan `src/lang_en.json`. Controleer daarna met een Playwright-run in locale `en-US` dat er geen Nederlands meer zichtbaar is.
- Getallen en datums volgen de taal: de string `'nl-NL'` wordt in het Engels `'en-GB'`. Gebruik `ord(n)` voor rangtelwoorden (4e / 4th).
- **Niet vertalen**: CSS-selectors, id's, opslagsleutels en opgeslagen keuzewaarden (profiel-dropdowns zoals 'Geen (standaard)', 'Racebrandstof'). Die blijven Nederlands voor compatibiliteit; alleen het label wordt vertaald via `optLabel()` / `OPT_EN` in features2.js. Code als `/^Geen/.test(prof.tcu)` rekent hierop.
- Objectsleutels worden nooit vertaald; een vertaalde waarde mag dus niet als sleutel in een object met Nederlandse sleutels worden opgezocht.
- Wisselen van taal herlaadt de app (`setLanguage()`), omdat teksten in constanten bij het laden worden vastgelegd. De keuze staat in `localStorage['b58_lang']` (auto/nl/en).
- Testen draaien standaard in de taal van de browser: geef `locale='nl-NL'` mee aan Playwright als een test op Nederlandse teksten selecteert.

- **Nieuwe parameter?** Voeg hem toe aan `P` én aan `ASSIGN_ORDER` in core.js, anders wordt de kolom nooit gekoppeld.

## Migraties (oude gegevens in IndexedDB)
Wijzig je standaardwaarden, voeg dan een migratie toe in `initData()` (ui2.js) en vervang alleen **onaangeraakte oude standaardwaarden**, nooit wat de gebruiker zelf instelde.
- Profielen: `physVer` (nu 5). v2: massa/band, v3: Cd 0.29 / A 2.2, v4: Crr 0.010 en `rho` verwijderd, v5: F31 Touring, 1690 kg, B58TU HPFP en xHP Stage 3 (oude waarden in `preTouring`).
- Instellingen: `setVer` (nu 2). v2: timing −3/−5°, raildruk −8/−15%.

## Vermogensschatting (analysis.js → estimatePower)
- **Virtuele dyno**: v = rpm/60/(versnelling × eindoverbrenging) × bandomtrek. Met gelogde snelheid wordt de verhouding snelheid/v over 3 s gladgestreken. Dat corrigeert de slip van koppelomvormer en banden, en de snelheid in hele km/h veroorzaakt geen schijnpieken meer.
- Acceleratie uit een lokale kwadratische fit (venster 1,2 s). F = m·k·a + ½·ρ·CdA·v² + Crr(v)·m·g.
  - k = 1,04 + 0,0025·(totale overbrenging)²
  - ρ uit omgevingsdruk + temperatuur (log → handmatig → IAT)
  - Crr(v) = Crr0 + 0,0016·(V/100) + 0,0003·(V/100)⁴ (V in km/h)
- whp = F·v; motorvermogen = whp/(1 − aandrijflijnverlies 15%); Nm = kW·9549,3/rpm. De curve wordt met LOESS (±250 rpm) gladgestreken; pieken komen uit de gladde curve.
- De eerste 0,3 s en laatste 0,2 s van een pull worden weggelaten; de pull stopt bij het schakelen.
- Onzekerheid (sinds v18, `sensitivity()`): kwadratische som van massa ±50 kg, helling 1%, wind 10 km/h, CdA 10%, aandrijfverlies 3 procentpunt en meetruis (P68), plus 4% versnelling niet gelogd, 5% geen snelheid, 3% onder 8 Hz. Een scenario met aannames, geen statistisch interval. V3-log: ±5,5%.
- **Kalibratie**: `prof.dynoCal.factor` uit een opgeslagen dynometing; wordt apart getoond naast de schatting.
- **ECU-methode**: koppel × rpm. Detecteert gemaskeerd koppel (luchtmassa per omwenteling groeit, koppel niet) → onzekerheid 25%.
- **Controle**: BSFC (g/kWh) uit luchtmassa ÷ (λ × stoichiometrische AFR van de blend) ÷ vermogen; verwacht 280–380 bij vollast.
- **Weercorrectie**: DIN 70020 (standaard) of SAE J1349.
- Gevalideerd: synthetische logs halen het ingevoerde koppel binnen ±1–3%. Gevoeligheid: ±50 kg ≈ ±3%; 1% helling ≈ 3–4% → gebruik het gemiddelde van een pull heen en terug.

## Belangrijke drempels en kennis (met bron, zie CHANGELOG/rapport)
- Timing corrections: losse correcties tot −3° op wisselende cilinders zijn normaal; oranje ≤ −3°, rood ≤ −5° of ≥4 cilinders tegelijk. −1,5°-stappen tellen alleen mee in patronen (`corrN`).
- Dezelfde cilinder in elke log wijst op hardware (bobine/bougie/injector); wisselende cilinders of alle tegelijk wijzen op map of brandstof.
- Raildruk: oranje 8%, rood 15% onder target. HPFP-hoek (MSV): normaal 100–110°, max 126°.
- HPFP-slagvolume: Gen 1 0,954 cc/omw, TU 1,178, Gauntlet 1,603, DS25 +37%. Grenzen: Gen 1 ±450 whp, TU ±520–540 whp.
- Turbo: Pure600 550+ whp, Pure650 600+, Pure800 700+, Pure Stage 1 ±450–500.
- Transmissie: ZF-ontwerpwaarde 500 Nm; de standaard B58-TCU grijpt in rond 550 Nm gerapporteerd koppel; xHP staat tot 1000 Nm toe.
- Brandstof: stoichiometrische AFR is lineair in de massafractie ethanol (benzine 14,7, ethanol 9,0): E5 ≈ 14,4, E10 ≈ 14,1, E30 ≈ 12,9.

- **Gaten in MHD-logs** (`meta.gaps`, parse.js): MHD vult een rij in twee delen. De eerste rij na een gat bevat links nog oude waarden (rpm, snelheid) en rechts al nieuwe. Gebruik die rij nooit.
- Tijdens het opschakelen zakt de raildruk kort (118–145 bar gezien) terwijl ook de lambda-target sterk arm wordt. Dat hoort bij de korte brandstofonderbreking en valt buiten de pull; niet als HPFP-fout melden.
- **MHD-logs bevatten het VIN.** Zet nooit een echte log, of een deel ervan met kopregels, in de openbare repo.

## Werkwijze die goed werkte
- Test elke wijziging met de echte logs in `realdata/` en kijk naar screenshots op 390 px breed.
- Voorkom valse meldingen: een melding moet iets betekenen voor een tuner (bijv. WGDC hoog alleen samen met te weinig boost).
- Nummer wijzigingen in een release (1, 2, 3, ...) zodat de gebruiker losse punten ongedaan kan laten maken.
- Leg uitkomsten aan de gebruiker uit in gewoon Nederlands, zonder jargon waar het kan.

## Ideeën voor later
- Aparte luchtweerstand voor Touring/sedan in de profieldropdown.
- Logboek per tankbeurt (ethanolgehalte) en vergelijking zomer/winter.
- Export/import van één log als deelbaar bestand voor de tuner.
