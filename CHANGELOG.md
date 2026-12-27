# Changelog

## v24 — geleerd van drie V6-logs (27 dec 2026)
1. Gaten in de log worden herkend. Een pull stopt daar, de eerste rij erna (half oud, half nieuw) telt niet mee en acceleratietijden lopen er niet overheen. Eerder gaf zo'n gat een onzinnig vermogen (1.515 pk).
2. Een sterkere timing correction buiten de beoordeelde pull, bijvoorbeeld na het opschakelen, wordt nu gemeld.
3. Nieuwe melding als de DME de boost-target vóór 6.000 rpm meer dan 25% verlaagt terwijl het pedaal vol ingetrapt blijft.
4. Minder valse meldingen tijdens het opbouwen van druk: WGDC en engine load tellen pas mee als de boost de target heeft bereikt, lambda vanaf 0,3 bar boost.
5. Tuneversies Custom Tune V6 t/m V8 in de keuzelijsten.

## v23 — versienummer zichtbaar (24 dec 2026)
1. Het versienummer staat onderaan Settings, bij "Over". In de kop is het op smalle iPhones verborgen.

## v22 — Engels, tests en offline (23 dec 2026)
1. Engels: achtergebleven Nederlandse teksten vertaald, o.a. de uitleg bij correcties per cilinder, "(geschat)" bij de versnelling, "(zekerheid: …)" in het rapport en "KRAP" bij de brandstofreserve. Ook brandstof, software en TCU in kopregels en het rapport.
2. Meervoud hersteld: "4 point of attentionand" is nu "4 points of attention"; in het Nederlands "serieuze aandachtspunten".
3. Tests bijgewerkt voor het huidige dashboard en uitgebreid met `tests/english_ui.py` en `tests/offline.py`. Alles tegelijk draaien: `sh tests/run_all.sh`. Zonder `realdata/` gebruiken ze synthetische logs.

## Broncode hersteld (23 dec 2026, geen wijziging in de app)
- `src/` teruggehaald uit de gebouwde v21. De build is byte voor byte gelijk aan de live app.
- Gebouwde app staat in de root; de map `pwa/` en `herstel.py` zijn vervallen.

## v21 — afbeelding (22 dec 2026)
- Lijntekening van de F31 vervangen door een ingebedde studioafbeelding.

## v17 t/m v20 — samen uitgebracht als v20 (22 dec 2026)
Achteraf beschreven op basis van de code; er was geen changelog bijgehouden.
1. Standaardprofiel: F31 Touring, 1690 kg, B58TU HPFP, xHP Stage 3, met migratie (`physVer` 5).
2. Import en back-up herstellen in één keer of helemaal niet; dubbele metingen worden overgeslagen.
3. `TEST_SYNTHETIC_*` telt niet mee in vergelijking, voortgang, records en trends.
4. Groen wordt grijs bij onvolledige meetpunten; een onzeker druktype wordt gemeld; de pull stopt bij schakelen of een sprong in toerental.
5. HPFP-hoek: grenzen 116° / 124° instelbaar.
6. Vermogen als bereik met de bijdrage per factor; kalibratie op een dynometing; uitroltest voor luchtweerstand en rolweerstand.
7. Diagnose: vergelijkbare eerdere ritten, correcties per cilinder en gebied, situatie vóór de sterkste correctie, tegenargument en logplan.
8. Dashboard met samenvatting, eenvoudige/uitgebreide weergave, tunes in één oogopslag, voorblad in het rapport, markeringen in grafieken.

## v16 — HPFP-hoek hersteld (22 dec 2026)
1. De HPFP-regelhoek (MSV) wordt nu echt herkend en beoordeeld. Hij ontbrak in ASSIGN_ORDER, waardoor punt 9 van v14 nooit werkte.
2. Methodetekst van de virtuele dyno gecorrigeerd: de snelheidskalibratie gebruikt 3 s, niet 1,2 s.

## v15 — Engelse taal (15 dec 2026)
- De hele app is ook in het Engels: alle schermen, analyses, diagnoses, uitleg, grafieken en het tunerrapport.
- Taal volgt automatisch de taal van de telefoon (Nederlands als die op Nederlands staat, anders Engels); vast te zetten onder Settings → Taal / Language.
- Getallen en datums volgen de taal (2.894 rpm / 2,894 rpm; 4e / 4th).
- Opgeslagen keuzes in je profiel blijven ongewijzigd, zodat bestaande gegevens blijven werken.

## v14 — nachtreview (13 dec 2026)
1. Robuustere vermogenscurve: slip over 3 s gladgestreken, acceleratie over 1,2 s, LOESS ±250 rpm.
2. Luchtdichtheid uit de log (druk + temperatuur) in plaats van vast 1,20.
3. Rolweerstand stijgt met de snelheid (Honda R&D-model); basis Crr 0,010 (met migratie).
4. Invulveld voor buitentemperatuur op de Power-pagina.
5. Gemiddelde van meerdere pulls (heen/terug) met verschil tussen de pulls.
6. Controle via brandstofverbruik (BSFC 280–380 g/kWh verwacht).
7. Timing corrections: oranje ≤ −3°, rood ≤ −5° of ≥4 cilinders tegelijk; −1,5° alleen in patronen (met migratie).
8. Raildruk-grenzen 8% / 15% (met migratie).
9. HPFP-hoek (MSV) wordt herkend en beoordeeld; staat in de MHD-checklist.
10. Hardware-capaciteit (turbo, HPFP, transmissie); nieuwe opties Pure650/800/900, Dorch DS25, Gauntlet.
11. Uitleg bij gemaskeerd ECU-koppel (TCU-grens ±550 Nm).
12. Brandstofberekening houdt rekening met ethanol (stoichiometrische AFR en dichtheid); veld "Ethanol in tank (%)".
13. Geen dubbele melding meer over verschil in ontsteking als dat alleen van de klopregeling komt.
14. Snelheid is een belangrijke logparameter in de checklist.
15. Instelling "Luchtdichtheid" verwijderd (wordt nu automatisch berekend).

## v13 — review met V3-log (12 dec 2026)
- Pull stopt bij het schakelen; begin en eind worden bijgesneden.
- Virtuele dyno gekalibreerd op de gelogde snelheid (slip van koppelomvormer en banden).
- Minder valse meldingen (WGDC, load tegenover requested, boost-afwijking pas vanaf het ingestelde toerental).
- Diagnose van timing corrections: toerentalgebied, IAT en dominante cilinder in andere logs; slip-diagnose.
- Cd/A 0,29 × 2,2 m².

## v12 — betere pk/Nm-schatting
- Nieuwe virtuele dyno (fysisch model), detectie van gemaskeerd ECU-koppel, waarschuwing bij een gedeeltelijke pull, gegevens van de 340i, massa rijklaar volgens RDW.

## Eerder (v1–v11)
- Basisapp: import, dashboard, analyse, grafieken, vermogen, vergelijken, voortgang, rapporten, settings, IndexedDB, backup.
- PWA op GitHub Pages; AFR en raildruk; extra parameters (EWG, boost-afwijking, koppelgrenzen, EGT); weercorrectie; MHD-checklist.
- Diagnosepagina; records en acceleratietijden; replay; dynosheet; onderhoudslog; klop-heatmap; vergelijken op gelijke versnelling.
- Correlatie-verkenner; klop-tijdlijn; brandstofreserve; HPFP-types en -capaciteit; dropdowns in settings; deltagrafiek bij vergelijken.
