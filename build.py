import pathlib, re
R = pathlib.Path(__file__).parent
src = R / 'src'
nm = R / 'node_modules'
def rd(p): return pathlib.Path(p).read_text(encoding='utf-8')
def safe(js): return js.replace('</script', '<\\/script')
html = rd(src / 'index.html')
import subprocess, json
FILES = ['core.js', 'parse.js', 'analysis.js', 'diagnose.js', 'ui1.js', 'ui2.js', 'features.js', 'features2.js']
# wrap every string/template literal in __t()/__tt`` so the UI can switch language (tools/i18n.js)
tr = lambda f: subprocess.run(['node', str(R / 'tools' / 'i18n.js'), 'transform', str(src / f)], capture_output=True, text=True, check=True).stdout
dic = json.dumps(json.loads(rd(src / 'lang_en.json')), ensure_ascii=False)
app = rd(src / 'i18n.js').replace('/*__LANG_EN__*/{}', dic) + '\n' + '\n'.join(tr(f) for f in FILES)
parts = {
    '/*__CSS__*/': rd(src / 'style.css'),
    '/*__HAMMER__*/': safe(rd(nm / 'hammerjs/hammer.min.js')),
    '/*__CHARTJS__*/': safe(rd(nm / 'chart.js/dist/chart.umd.min.js')),
    '/*__ZOOM__*/': safe(rd(nm / 'chartjs-plugin-zoom/dist/chartjs-plugin-zoom.min.js')),
    '/*__APP__*/': safe(app),
}
for k, v in parts.items():
    assert k in html, k
    html = html.replace(k, v)
out = R / 'B58_Log_Analyzer.html'
out.write_text(html, encoding='utf-8')
print(out, round(out.stat().st_size / 1024), 'KB')
