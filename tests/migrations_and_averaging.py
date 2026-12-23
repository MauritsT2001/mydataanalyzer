from common import URL, neutral, done
from playwright.sync_api import sync_playwright
errs=[]
# Middelen kan alleen met vergelijkbare logs van dezelfde map-versie; daarom altijd dit synthetische paar.
LOGS=neutral([('TEST_SYNTHETIC_base_2026-11-20 14-05-10.csv','real.csv'),('TEST_SYNTHETIC_v1_2026-11-28 15-22-40.csv','v3.csv')])
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(locale='nl-NL',viewport={'width':390,'height':844}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500)
    pg.evaluate("""async()=>{const s=structuredClone(ST.settings);delete s.setVer;s.th.corrO=-1.5;s.th.corrR=-3;s.th.hpfpDropO=10;s.th.hpfpDropR=20;await DB.put('settings',{key:'app',value:s});
      const p=ST.profiles[0];p.crr=0.012;p.rho=1.2;p.physVer=3;await DB.put('profiles',p);}""")
    pg.reload(); pg.wait_for_timeout(800)
    print(pg.evaluate("JSON.stringify([ST.settings.setVer,ST.settings.th.corrO,ST.settings.th.corrR,ST.settings.th.hpfpDropO,ST.settings.th.corrN,ST.profiles[0].crr,ST.profiles[0].rho,ST.profiles[0].physVer])"))
    pg.set_input_files('#fileIn',LOGS); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    pg.evaluate("(async()=>{const [a,b]=ST.logs;a.version=b.version;await saveRec(a)})()")
    pg.evaluate("setActive(ST.logs.find(l=>l.name==='v3').id)"); pg.wait_for_timeout(300)
    pg.click('#tabs button[data-p="power"]'); pg.wait_for_timeout(700)
    pg.click('[data-avg]'); pg.wait_for_timeout(900)
    t=pg.inner_text('#page') if pg.query_selector('#page') else pg.inner_text('body')
    i=t.lower().find('gemiddelde van meerdere'); print(t[i:i+800])
    pg.fill('#pAmb','5'); pg.dispatch_event('#pAmb','change'); pg.wait_for_timeout(900)
    print(pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);const pw=powerOf(L,curPull(L));return [Math.round(pw.methods[0].peakHp),pw.rho.toFixed(3),pw.cf&&pw.cf.cf.toFixed(3),Math.round(pw.methods[0].peakHpC)]})()"))
    b.close()
done(errs)
