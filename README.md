# B58 MHD Log Analyzer

Offline app (PWA) voor iPhone die MHD-logs van een BMW B58 analyseert, in het Nederlands of Engels.
Live: https://mauritst2001.github.io/mydataanalyzer/

- `src/`: de broncode (hier pas je dingen aan)
- `index.html`, `sw.js`, manifest en iconen: de gebouwde app zoals die live staat. Pas `index.html` niet met de hand aan.
- `testdata/`: nep-logs om te testen. `realdata/`: eigen logs, alleen lokaal en niet in git.
- `CLAUDE.md`: volledige technische uitleg. `CHANGELOG.md`: wijzigingen per versie.

## Bouwen
```bash
npm install
python3 build.py
cp B58_Log_Analyzer.html index.html
```
Testen en publiceren: zie `CLAUDE.md`.
