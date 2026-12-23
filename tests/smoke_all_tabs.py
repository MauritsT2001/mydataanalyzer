from common import URL, logs, done
from playwright.sync_api import sync_playwright
errs=[]
LOGS=logs()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(locale='nl-NL',viewport={'width':390,'height':844}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(500)
    pg.set_input_files('#fileIn',LOGS); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    pg.evaluate("window.print=()=>{}")
    for t in ['dashboard','analysis','diagnose','graphs','power','compare','progress','records','maint','reports','settings']:
        pg.click(f'#tabs button[data-p="{t}"]'); pg.wait_for_timeout(700)
        if t=='graphs':
            for y in range(0,12000,600): pg.evaluate(f'scrollTo(0,{y})'); pg.wait_for_timeout(50)
            print('graph charts:', pg.evaluate("ST.charts.graphs.length"), '| boost chart y-max (bar):', pg.evaluate("(()=>{const c=ST.charts.graphs.find(c=>c.canvas.id==='cv-boost');return c?Math.max(...c.data.datasets[0].data.map(p=>p.y)).toFixed(2):null})()"))
        if t=='reports':
            pg.click('#rGen'); pg.wait_for_selector('#rPrev .repview',timeout=20000); r=pg.inner_text('#rPrev .repview'); i=r.find('Vermogensschatting'); print('REPORT power:', r[i:i+260].replace('\n',' '))
        if pg.evaluate('document.documentElement.scrollWidth')>392: errs.append('OVERFLOW '+t)
    print('progress hp:', pg.evaluate("Promise.all(ST.logs.map(r=>getLog(r.id).then(L=>{const v=versionSummary(L);return L.rec.version+': '+Math.round(v.hp)})))"))
    b.close()
done(errs)
