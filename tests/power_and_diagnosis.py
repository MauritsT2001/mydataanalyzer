import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1].as_posix()  # repo root
ROOT_URI = pathlib.Path(ROOT).as_uri()
pathlib.Path(ROOT, 'shots').mkdir(exist_ok=True)
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':390,'height':844},device_scale_factor=2); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(ROOT_URI+'/index.html'); pg.wait_for_timeout(500)
    pg.set_input_files('#fileIn',[''+ROOT+'/realdata/real.csv',''+ROOT+'/realdata/v3.csv']); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    for n in ['v3','real']:
        print(n,'DIAG:'); [print('  ',x) for x in pg.evaluate("n=>{const L=ST.cache.get(ST.logs.find(l=>l.name===n).id);return diagnose(L,curPull(L)).map(d=>d.title+' || '+d.evidence.join(' | '))}",n)]
        print(n,'POWER:', pg.evaluate("n=>{const L=ST.cache.get(ST.logs.find(l=>l.name===n).id);const pw=powerOf(L,curPull(L));return pw.methods.map(m=>m.id+' '+Math.round(m.peakHp)+'pk/'+Math.round(m.peakWhp)+'whp/'+Math.round(m.peakNm)+'Nm unc'+m.unc).join(' ; ')+' | pull '+pullLabel(curPull(L))}",n))
    pg.evaluate("setActive(ST.logs.find(l=>l.name==='v3').id)"); pg.wait_for_timeout(300)
    for t in ['dashboard','power','diagnose']:
        pg.click(f'#tabs button[data-p="{t}"]'); pg.wait_for_timeout(600); pg.screenshot(path=f'{ROOT}/shots/v3_{t}.png',full_page=True)
    print('scrollW', pg.evaluate('document.documentElement.scrollWidth'))
    b.close()
print('ERR',errs)
