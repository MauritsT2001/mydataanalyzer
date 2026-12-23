import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1].as_posix()  # repo root
ROOT_URI = pathlib.Path(ROOT).as_uri()
pathlib.Path(ROOT, 'shots').mkdir(exist_ok=True)
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto(ROOT_URI+'/index.html'); pg.wait_for_timeout(400)
    pg.set_input_files('#fileIn',[''+ROOT+'/realdata/v3.csv']); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    r=pg.evaluate("""()=>{const L=ST.cache.get(ST.logs[0].id);const pw=powerOf(L,curPull(L));const v=pw.methods[0],e=pw.methods[1];
     return v.pts.filter((_,i)=>i%4==0).map(p=>{const q=e.pts.reduce((a,b)=>Math.abs(b.rpm-p.rpm)<Math.abs(a.rpm-p.rpm)?b:a);return [Math.round(p.rpm),Math.round(p.nm),Math.round(q.nm),(p.nm/q.nm).toFixed(2),Math.round(p.hp),Math.round(p.whp)]})}""")
    for x in r: print(x)
    b.close()
