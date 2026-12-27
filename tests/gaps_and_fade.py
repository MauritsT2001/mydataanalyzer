"""Gaten in de log, correcties buiten de pull en een wegzakkende boost-target (v24). Bewerkt synthetische logs in het geheugen."""
import csv, pathlib, tempfile
from playwright.sync_api import sync_playwright
from common import TD, URL, watch, done
errs = []
def check(ok, msg):
    print('OK  ' if ok else 'FOUT', msg)
    if not ok: errs.append(msg)
R = list(csv.reader(open(TD / 'TEST_SYNTHETIC_v1_2026-11-28 15-22-40.csv'))); H, R = R[0], R[1:]
c = {n: H.index(n) for n in H}; T, RPM, PED, SPD = c['Time[s]'], c['RPM[1/min]'], c['Accel. Pedal[%]'], c['Vehicle Speed[km/h]']
def variant(name, d, f):
    p = pathlib.Path(d, name)
    with open(p, 'w', newline='') as o: w = csv.writer(o); w.writerow(H); w.writerows(f([r[:] for r in R]))
    return str(p)
def gap(rows):
    # 3 s kwijt rond 3000-4500 rpm; eerste rij na het gat heeft nog het oude toerental. Later een tweede gat met daarna -6 op cil. 1.
    out, first, late = [], None, False
    for r in rows:
        wot, rpm = float(r[PED]) > 95, float(r[RPM])
        if wot and 3000 < rpm < 4500: first = first or (r[RPM], r[SPD]); continue
        if wot and rpm >= 6200:
            if not late: late = True; continue
            r[T] = f'{float(r[T]) + 2:.3f}'; r[c['Cyl1 Timing Cor[-]']] = '-6.000'
        elif first and out and rpm >= 4500 and first != 'x': r[RPM], r[SPD] = first; first = 'x'
        if not wot and late: r[T] = f'{float(r[T]) + 2:.3f}'
        out.append(r)
    return out
def fade(rows):
    for r in rows:
        if float(r[PED]) > 95 and float(r[RPM]) > 4500:
            k = max(.35, 1 - (float(r[RPM]) - 4500) / 2000)
            for n in ('Boost (Pre-Throttle)[psi]', 'Boost (Target)[psi]'): r[c[n]] = f'{float(r[c[n]]) * k:.3f}'
    return rows
with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
    F = [variant('gap.csv', d, gap), variant('fade.csv', d, fade), variant('normal.csv', d, lambda r: r)]
    b = p.chromium.launch(); pg = b.new_page(locale='nl-NL', viewport={'width': 390, 'height': 844}); watch(pg, errs)
    pg.goto(URL); pg.wait_for_timeout(300); pg.set_input_files('#fileIn', F); pg.wait_for_selector('#imClose'); pg.click('#imClose')
    J = """async n=>{const L=await getLog(ST.logs.find(l=>l.name===n).id),q=curPull(L),pw=powerOf(L,q),t=L.data.time;let step=0;for(let i=q.a+1;i<=q.b;i++)step=Math.max(step,t[i]-t[i-1]);
      return {gaps:L.meta.gaps.length,step,start:q.rpmStart,hp:pw.methods[0].peakHp,partial:!!pw.partial,f:Object.fromEntries(findingsOf(L,q).map(f=>[f.key,f.sev])),d:diagnose(L,q).map(x=>x.id),acc:accelTimes(L).filter(a=>[a.i0-1,a.i0].some(i=>L.meta.gaps.includes(i))||L.meta.gaps.some(g=>g>a.i0&&g<=a.i1)).length}}"""
    g, f, n = (pg.evaluate(J, x) for x in ('gap', 'fade', 'normal')); b.close()
check(g['gaps'] == 2 and g['step'] < .4, f"pull loopt niet over een gat (grootste stap {g['step']:.2f} s)")
check(g['start'] > 4500, f"gemengde rij na het gat telt niet mee (start {g['start']:.0f} rpm)")
check(abs(g['hp'] / n['hp'] - 1) < .1, f"vermogen blijft reëel: {g['hp']:.0f} tegen {n['hp']:.0f} pk")
check(g['acc'] == 0, 'geen acceleratietijd over een gat')
check(g['f'].get('timing_out') == 'red', 'correctie van -6 graden buiten de pull is rood')
check(f['f'].get('target_fade') == 'orange' and 'target_fade' in f['d'] and f['partial'], 'wegzakkende boost-target wordt gemeld')
check(n['gaps'] == 0 and not {'target_fade', 'timing_out'} & set(n['f']), 'normale log geeft geen van deze meldingen')
done(errs)
