from common import URL, logs
from playwright.sync_api import sync_playwright
LOGS=logs()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(locale='nl-NL')
    pg.goto(URL); pg.wait_for_timeout(400)
    pg.set_input_files('#fileIn',LOGS[1:]); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    for m in [1640,1690,1720]:
        print(m, pg.evaluate("""m=>{ST.profiles.forEach(p=>p.mass=m);const L=ST.cache.get(ST.logs[0].id);L._p={};const v=powerOf(L,curPull(L)).methods[0];return [Math.round(v.peakHp),Math.round(v.peakWhp),Math.round(v.peakNm)]}""",m))
    b.close()
