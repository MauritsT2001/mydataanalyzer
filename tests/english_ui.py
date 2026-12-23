"""Zoekt in de Engelse app naar achtergebleven Nederlandse tekst: alle tabbladen, vensters, grafieken en het rapport.
Woorden die in lang_en.json alleen aan de Nederlandse kant staan, gelden als Nederlands."""
import json, re
from playwright.sync_api import sync_playwright
from common import ROOT_PATH, SHOTS, URL, logs, neutral, watch, done
D = json.loads((ROOT_PATH / 'src/lang_en.json').read_text(encoding='utf-8'))
W = lambda s: set(re.findall(r'[a-zà-ÿ]{3,}', s.lower()))
EN = set().union(*map(W, D.values()))
NL = (set().union(*map(W, D)) | {'versnelling', 'geschat', 'het', 'een', 'niet', 'wordt'}) - EN
OK = [r'^Nederlands$', r'Taal / Language',  # taalkeuze staat bewust in beide talen
      r'^BMW .*\n[\s\S]*Turbo: ']  # bewerkveld met opgeslagen hardware; opgeslagen waarden blijven Nederlands
COLLECT = r"""()=>{const o=new Set(window.__drawn);window.__drawn=new Set();
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 while(w.nextNode()){const n=w.currentNode;if(!/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)&&n.data.trim())o.add(n.data.trim());}
 document.querySelectorAll('[title],[placeholder],[aria-label],[alt]').forEach(e=>['title','placeholder','aria-label','alt'].forEach(a=>e.getAttribute(a)&&o.add(e.getAttribute(a))));
 return [...o]}"""
errs, found, seen, FILES = [], {}, set(), logs()
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(locale='en-US', viewport={'width': 390, 'height': 844}); watch(pg, errs)
    pg.add_init_script("window.__drawn=new Set();{const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){__drawn.add(String(t));return f.call(this,t,...a)}}")
    def scan(where):
        for t in pg.evaluate(COLLECT):
            seen.add(t); hit = W(t) & NL
            if hit and not any(re.search(r, t) for r in OK): found.setdefault(t, (where, sorted(hit)))
    def tab(t):
        pg.click(f'#tabs button[data-p="{t}"]'); pg.wait_for_timeout(500)
        if t == 'dashboard' and pg.locator('[data-mode="1"]').count(): pg.click('[data-mode="1"]')
        pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        if t == 'graphs':
            for y in range(0, 9000, 600): pg.evaluate(f'scrollTo(0,{y})'); pg.wait_for_timeout(40)
        pg.wait_for_timeout(250); scan(t)
        if pg.evaluate('document.documentElement.scrollWidth') > 392: errs.append('OVERFLOW ' + t)
    TABS = ['dashboard', 'analysis', 'diagnose', 'graphs', 'power', 'compare', 'progress', 'records', 'maint', 'reports', 'settings']
    pg.goto(URL); pg.wait_for_timeout(400)
    if pg.evaluate('document.documentElement.lang') != 'en': errs.append('taal is niet Engels')
    for t in TABS: tab(t)
    def load(files):
        pg.set_input_files('#fileIn', files); pg.wait_for_selector('#imClose'); pg.wait_for_timeout(300); scan('import'); pg.click('#imClose'); pg.wait_for_timeout(200)
    # het puntkommabestand heeft geen gear-kolom; het laatste bestand is geen log
    load(FILES + neutral([('TEST_SYNTHETIC_launch_2026-12-02.csv', 'launch.csv'), ('TEST_SYNTHETIC_v2_semicolon.csv', 'semi.csv'), ('not_a_log.csv', 'not_a_log.csv')]))
    for name in ['real', 'v3', 'launch', 'semi']:
        pg.evaluate("n=>setActive(ST.logs.find(l=>l.name===n).id)", name); pg.wait_for_timeout(200)
        for t in TABS if name in ('v3', 'semi') else TABS[:5]: tab(t)
    pg.evaluate("setActive(ST.logs.find(l=>l.name==='v3').id)")
    tab('analysis'); pg.click('#mapBtn'); pg.wait_for_timeout(200); scan('kolomtoewijzing'); pg.click('#mCancel')
    tab('progress'); pg.locator('#p-progress [data-la="edit"]').first.click(); pg.wait_for_timeout(200); scan('log bewerken'); pg.click('#eCancel')
    pg.locator('#p-progress [data-la="del"]').first.click(); pg.wait_for_selector('#qNo'); scan('verwijderen'); pg.click('#qNo')
    tab('power'); pg.click('#dynoBtn'); pg.wait_for_selector('#dsClose'); scan('dynosheet'); pg.click('#dsClose')
    if pg.locator('[data-avg]').count(): pg.locator('[data-avg]').first.click(); pg.wait_for_timeout(500); scan('gemiddelde')
    tab('reports'); pg.click('#rGen'); pg.wait_for_selector('#rPrev .repview', timeout=20000); pg.wait_for_timeout(300); scan('rapport')
    b.close()
print(len(seen), 'teksten bekeken')
for t, (where, hit) in found.items(): print(f'  [{where}] {t[:220]!r}  <- {", ".join(hit)}')
errs = [e for e in errs if 'No valid CSV header' not in e]  # verwacht: not_a_log.csv
glued = [t for t in seen if re.search(r'attentionand', t)]  # los meervoud 'en' werd ooit als 'and' vertaald
if glued: errs.append(f'aan elkaar geplakt: {glued}')
if found: errs.append(f'{len(found)} Nederlandse teksten in de Engelse app')
done(errs)
