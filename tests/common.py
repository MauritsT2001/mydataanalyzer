"""Gedeelde hulpfuncties voor de tests: paden, logs en een pagina op iPhone-breedte."""
import pathlib, shutil, sys, tempfile
ROOT_PATH = pathlib.Path(__file__).resolve().parents[1]
ROOT = ROOT_PATH.as_posix()
SHOTS = ROOT_PATH / 'shots'; SHOTS.mkdir(exist_ok=True)
TD = ROOT_PATH / 'testdata'
URL = (ROOT_PATH / 'index.html').as_uri()
_tmp = []

def neutral(mapping):
    """Kopieert synthetische logs naar een tijdelijke map onder een andere naam. De app houdt TEST_SYNTHETIC_*
    buiten vergelijking, voortgang en records; zonder die naam zijn die onderdelen toch te testen.
    De kopieën bestaan alleen tijdens de test."""
    d = tempfile.TemporaryDirectory(); _tmp.append(d)
    out = []
    for src, name in mapping: shutil.copy(TD / src, pathlib.Path(d.name) / name); out.append(str(pathlib.Path(d.name) / name))
    return out

def logs():
    """[Base Map, Custom Tune V3]: echte logs uit realdata/ als die er zijn, anders synthetische vervangers."""
    real = [ROOT_PATH / 'realdata' / n for n in ('real.csv', 'v3.csv')]
    if all(p.exists() for p in real): return [str(p) for p in real]
    print('LET OP: realdata/ ontbreekt; synthetische logs gebruikt. De uitkomsten zeggen niets over de echte auto.')
    return neutral([('TEST_SYNTHETIC_base_2026-11-20 14-05-10.csv', 'real.csv'), ('TEST_SYNTHETIC_v1_2026-11-28 15-22-40.csv', 'v3.csv')])

def watch(page, errs):
    page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)

def done(errs):
    print('ERR', errs)
    if errs: sys.exit(1)
