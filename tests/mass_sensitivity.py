import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1].as_posix()  # repo root
ROOT_URI = pathlib.Path(ROOT).as_uri()
pathlib.Path(ROOT, 'shots').mkdir(exist_ok=True)
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto(ROOT_URI+'/index.html'); pg.wait_for_timeout(400)
    pg.set_input_files('#fileIn',[''+ROOT+'/realdata/v3.csv']); pg.wait_for_selector('#modal.on'); pg.click('#imClose'); pg.wait_for_timeout(300)
    for m in [1640,1690,1720]:
        print(m, pg.evaluate("""m=>{ST.profiles.forEach(p=>p.mass=m);const L=ST.cache.get(ST.logs[0].id);L._p={};const v=powerOf(L,curPull(L)).methods[0];return [Math.round(v.peakHp),Math.round(v.peakWhp),Math.round(v.peakNm)]}""",m))
    b.close()
