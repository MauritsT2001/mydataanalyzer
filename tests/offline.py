"""Installeert de app via een lokale server, zet de server uit en opent hem opnieuw. Test ook de update vanaf een oudere cache."""
import functools, http.server, re, shutil, tempfile, threading, pathlib
from playwright.sync_api import sync_playwright
from common import ROOT_PATH, logs, watch, done
errs, FILES = [], logs()
VER = re.search(r"b58-analyzer-v\d+", (ROOT_PATH / 'sw.js').read_text())[0]
def check(ok, msg):
    print('OK  ' if ok else 'FOUT', msg)
    if not ok: errs.append(msg)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(d, port=0):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=d)); s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start(); return s
with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
    for f in ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']: shutil.copy(ROOT_PATH / f, d)
    sw = pathlib.Path(d, 'sw.js'); new = sw.read_text(); sw.write_text(new.replace(VER, 'b58-analyzer-v1'))  # eerst een "oude" versie
    s = serve(d); port = s.server_address[1]
    b = p.chromium.launch(); ctx = b.new_context(locale='nl-NL', viewport={'width': 390, 'height': 844}); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    foreign = []; ctx.on('request', lambda r: foreign.append(r.url) if r.url.startswith('http') and f'127.0.0.1:{port}' not in r.url else None)
    url = f'http://127.0.0.1:{port}/'
    pg.goto(url); pg.evaluate('navigator.serviceWorker.ready.then(()=>1)'); pg.wait_for_timeout(500)
    pg.set_input_files('#fileIn', FILES); pg.wait_for_selector('#imClose'); pg.click('#imClose'); pg.wait_for_timeout(300)
    check(pg.evaluate('caches.keys()') == ['b58-analyzer-v1'], 'oude versie geïnstalleerd')
    sw.write_text(new); pg.reload(); pg.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>1)')
    for _ in range(50):
        if pg.evaluate('caches.keys()') == [VER]: break
        pg.wait_for_timeout(100)
    check(pg.evaluate('caches.keys()') == [VER], f'update naar {VER} ruimt de oude cache op')
    check(pg.evaluate(f"caches.open('{VER}').then(c=>c.keys()).then(k=>k.length)") >= 6, 'alle bestanden in de cache')
    pg.close(); s.shutdown(); s.server_close()  # server echt weg
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(url); pg.wait_for_timeout(700)
    check(pg.evaluate('ST.logs.length') == 2, 'app opent zonder server, met de opgeslagen logs')
    check(pg.goto(url + 'index.html').status == 200, 'index.html werkt offline'); pg.wait_for_timeout(500)
    for t in ['dashboard', 'analysis', 'diagnose', 'graphs', 'power', 'compare', 'progress', 'records', 'maint', 'reports', 'settings']:
        pg.click(f'#tabs button[data-p="{t}"]'); pg.wait_for_timeout(250)
        check(len(pg.inner_text(f'#p-{t}').strip()) > 20, 'offline tabblad ' + t)
    check(pg.evaluate("Promise.all(['manifest.webmanifest','icon-180.png'].map(f=>caches.match(new URL(f,location).href))).then(a=>a.every(Boolean))"), 'manifest en icoon in cache')
    check(pg.is_visible('#appVer') and pg.inner_text('#appVer') == 'Versie ' + VER.split('-v')[1], 'versie in Settings gelijk aan sw.js')
    check(not foreign, f'geen externe verzoeken {foreign}')
    b.close()
done(errs)
