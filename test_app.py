import pathlib, json, sys
from playwright.sync_api import sync_playwright
R = pathlib.Path(__file__).parent; TD = R / 'testdata'; SH = R / 'shots'; SH.mkdir(exist_ok=True)
URL = (R / 'B58_Log_Analyzer.html').as_uri()
errors, requests = [], []
sys.path.insert(0, str(R / 'tests'))
from common import neutral
def shot(page, name, full=False): page.screenshot(path=str(SH / f'{name}.png'), full_page=full)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(locale='nl-NL', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True,
                        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    page.on('request', lambda r: requests.append(r.url) if not r.url.startswith(('file:', 'data:', 'blob:')) else None)
    page.on('dialog', lambda d: d.accept(d.default_value or 'Test vergelijking'))
    page.goto(URL); page.wait_for_timeout(500)
    shot(page, '01_empty')
    # import two comma logs
    page.set_input_files('#fileIn', neutral([('TEST_SYNTHETIC_base_2026-11-20 14-05-10.csv', 'base_2026-11-20 14-05-10.csv'), ('TEST_SYNTHETIC_v1_2026-11-28 15-22-40.csv', 'v1_2026-11-28 15-22-40.csv')]))
    page.wait_for_selector('#modal.on'); page.wait_for_timeout(300); shot(page, '02_import_result')
    print('IMPORT MODAL:', page.inner_text('#sheet')[:900])
    page.click('#imClose'); page.wait_for_timeout(300)
    shot(page, '03_dashboard', True)
    # analysis
    page.click('#tabs button[data-p="analysis"]'); page.wait_for_timeout(400); shot(page, '04_analysis', True)
    print('FINDINGS v1:', page.eval_on_selector_all('#p-analysis .finding summary .ft b', 'e=>e.map(x=>x.textContent)'))
    page.click('#mapBtn'); page.wait_for_timeout(300); shot(page, '05_mapping')
    print('MAPPED:', page.evaluate("(()=>{const L=ST.cache.get(ST.activeId);return Object.fromEntries(Object.entries(L.conv).map(([k,v])=>[k,v.name+' | '+v.note]))})()"))
    page.click('#mCancel')
    # graphs
    page.click('#tabs button[data-p="graphs"]'); page.wait_for_timeout(400)
    for y in range(0, 6000, 500): page.evaluate(f'window.scrollTo(0,{y})'); page.wait_for_timeout(80)
    print('CHARTS on graphs:', page.evaluate('ST.charts.graphs.length'))
    page.evaluate('window.scrollTo(0,0)'); shot(page, '06_graphs', True)
    # tooltip interaction on custom chart
    bx = page.locator('#cv-custom').bounding_box(); page.mouse.move(bx['x'] + bx['width'] * .6, bx['y'] + bx['height'] * .5); page.wait_for_timeout(200)
    shot(page, '07_tooltip')
    # zoom: programmatic via plugin API
    print('ZOOM API:', page.evaluate("(()=>{const c=ST.charts.graphs[0]; c.zoom(1.5); const z=c.getZoomLevel(); c.resetZoom(); return z})()"))
    # power
    page.click('#tabs button[data-p="power"]'); page.wait_for_timeout(400); shot(page, '08_power', True)
    print('POWER:', page.evaluate("(()=>{const L=ST.cache.get(ST.activeId);const pw=powerOf(L,curPull(L));return pw.methods.map(m=>[m.id,Math.round(m.peakHp),Math.round(m.peakWhp),Math.round(m.peakNm),m.unc])})()"))
    # import semicolon + bad
    page.set_input_files('#fileIn', neutral([('TEST_SYNTHETIC_v2_semicolon.csv', 'v2_semicolon.csv'), ('not_a_log.csv', 'not_a_log.csv')]))
    page.wait_for_selector('#modal.on'); page.wait_for_timeout(300); shot(page, '09_import_semicolon')
    print('IMPORT2:', page.inner_text('#sheet')[:900])
    page.click('#imEdit'); page.wait_for_timeout(200)
    page.click('.chip[data-v="Custom Tune V2"]'); page.fill('#eAmb', '14'); page.click('#eSave'); page.wait_for_timeout(300)
    print('SEMI meta:', page.evaluate("(()=>{const L=ST.cache.get(ST.activeId);return {mode:L.meta.boostMode,why:L.meta.boostReason,corr:L.meta.corrReason,dec:L.meta.decimal,del:L.meta.delimiter,pulls:L.pulls.map(pullLabel),boostMax:maxOf(L.data.boost_act),hpfpMax:maxOf(L.data.hpfp_act),air:maxOf(L.data.airmass),q:L.quality.score}})()"))
    # compare
    page.click('#tabs button[data-p="compare"]'); page.wait_for_timeout(500); shot(page, '10_compare', True)
    print('COMPARE badges:', page.eval_on_selector_all('#p-compare .card.accent .badge', 'e=>e.map(x=>x.textContent)'))
    page.click('#cSave'); page.wait_for_selector('#qYes'); page.click('#qYes'); page.wait_for_timeout(400)
    print('saved cmps:', page.evaluate("DB.all('comparisons').then(a=>a.length)"))
    # progress + reorder
    page.click('#tabs button[data-p="progress"]'); page.wait_for_timeout(600)
    before = page.evaluate('ST.logs.map(l=>l.version)')
    page.locator('#p-progress [data-la="up"]').last.click(); page.wait_for_timeout(500)
    print('ORDER:', before, '->', page.evaluate('ST.logs.map(l=>l.version)'))
    page.locator('#p-progress [data-la="down"]').nth(1).click(); page.wait_for_timeout(500)
    print('ORDER2:', page.evaluate('ST.logs.map(l=>l.version)'), 'charts', page.evaluate('ST.charts.progress.length'))
    shot(page, '11_progress', True)
    # reports
    page.evaluate("window.__printed=0; window.print=()=>{window.__printed++};0")
    page.evaluate("setActive(ST.logs.find(l=>l.version==='Custom Tune V1').id)"); page.wait_for_timeout(300)
    page.click('#tabs button[data-p="reports"]'); page.wait_for_timeout(300)
    page.click('#rGen'); page.wait_for_selector('#rPrev .repview', timeout=15000); page.wait_for_timeout(300)
    shot(page, '12_report', True)
    print('REPORT imgs:', page.evaluate("document.querySelectorAll('#rPrev .repview img').length"), 'len', len(page.inner_html('#rPrev .repview')))
    page.click('#rPdf'); page.wait_for_timeout(300)
    print('print called:', page.evaluate('window.__printed'), 'printArea filled:', page.evaluate("document.querySelector('#printArea').innerHTML.length>1000"))
    page.emulate_media(media='print'); page.pdf(path=str(SH / 'report_print_test.pdf')) if False else None
    page.emulate_media(media='screen')
    with page.expect_download() as d: page.click('#rDl')
    print('report download:', d.value.suggested_filename)
    # settings: backup export, wipe, import, persistence
    page.click('#tabs button[data-p="settings"]'); page.wait_for_timeout(400); shot(page, '13_settings', True)
    with page.expect_download() as d: page.click('#bExp')
    bk = SH / 'backup.json'; d.value.save_as(str(bk)); j = json.loads(bk.read_text())
    print('backup logs/raws/reports/cmp:', len(j['logs']), len(j['raws']), len(j['reports']), len(j['comparisons']))
    # threshold change re-analysis
    page.evaluate("document.querySelectorAll('#p-settings details').forEach(d=>d.open=true)"); page.fill('[data-th="corrO"]', '-0.5'); page.click('#sSave'); page.wait_for_timeout(400)
    print('th saved:', page.evaluate('ST.settings.th.corrO'))
    page.click('#wipe'); page.click('#qYes'); page.wait_for_timeout(200); page.click('#qYes'); page.wait_for_timeout(500)
    print('after wipe logs:', page.evaluate('ST.logs.length'))
    page.set_input_files('#backupIn', str(bk)); page.wait_for_selector('#qYes'); page.click('#qYes'); page.wait_for_timeout(1200)
    print('after restore logs:', page.evaluate('ST.logs.length'))
    page.reload(); page.wait_for_timeout(800)
    print('after reload logs:', page.evaluate('ST.logs.length'), 'active', page.evaluate('recById(ST.activeId).version'))
    # export all logs (downloads)
    page.click('#tabs button[data-p="settings"]'); page.wait_for_timeout(300)
    with page.expect_download() as d: page.click('#lExp')
    print('log export first file:', d.value.suggested_filename)
    # landscape
    page.set_viewport_size({'width': 844, 'height': 390}); page.click('#tabs button[data-p="graphs"]'); page.wait_for_timeout(500); shot(page, '14_landscape')
    # desktop
    page.set_viewport_size({'width': 1280, 'height': 900}); page.click('#tabs button[data-p="dashboard"]'); page.wait_for_timeout(400); shot(page, '15_desktop', True)
    # horizontal overflow check on phone
    page.set_viewport_size({'width': 390, 'height': 844})
    for pg in ['dashboard', 'analysis', 'diagnose', 'graphs', 'power', 'compare', 'progress', 'reports', 'settings']:
        page.click(f'#tabs button[data-p="{pg}"]'); page.wait_for_timeout(350)
        ow = page.evaluate('document.documentElement.scrollWidth')
        if ow > 392: errors.append(f'OVERFLOW {pg} {ow}')
    b.close()
errors = [e for e in errors if 'Geen geldige CSV-kop' not in e]  # verwacht: not_a_log.csv
print('ERRORS:', errors)
print('EXTERNAL REQUESTS:', requests)
if errors or requests: sys.exit(1)
