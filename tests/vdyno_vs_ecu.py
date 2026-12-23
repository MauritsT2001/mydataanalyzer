from common import URL, logs
from playwright.sync_api import sync_playwright
LOGS=logs()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(locale='nl-NL')
    pg.goto(URL); pg.wait_for_timeout(400)
    pg.set_input_files('#fileIn',LOGS[1:]); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    r=pg.evaluate("""()=>{const L=ST.cache.get(ST.logs[0].id);const pw=powerOf(L,curPull(L));const v=pw.methods[0],e=pw.methods[1];
     return v.pts.filter((_,i)=>i%4==0).map(p=>{const q=e.pts.reduce((a,b)=>Math.abs(b.rpm-p.rpm)<Math.abs(a.rpm-p.rpm)?b:a);return [Math.round(p.rpm),Math.round(p.nm),Math.round(q.nm),(p.nm/q.nm).toFixed(2),Math.round(p.hp),Math.round(p.whp)]})}""")
    for x in r: print(x)
    b.close()
