import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1].as_posix()  # repo root
ROOT_URI = pathlib.Path(ROOT).as_uri()
pathlib.Path(ROOT, 'shots').mkdir(exist_ok=True)
import json
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':390,'height':844}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(ROOT_URI+'/index.html'); pg.wait_for_timeout(500)
    pg.evaluate("(async()=>{const p=activeProfile();p.hpfpType='tu';await DB.put('profiles',p);})()")
    pg.set_input_files('#fileIn',[''+ROOT+'/realdata/real.csv',''+ROOT+'/realdata/v3.csv']); pg.wait_for_selector('#modal.on'); pg.wait_for_timeout(300)
    print('IMPORT:', pg.inner_text('#sheet')[:1200]); pg.click('#imClose'); pg.wait_for_timeout(300)
    pg.evaluate("setActive(ST.logs.find(l=>l.name==='v3').id)"); pg.wait_for_timeout(300)
    out=pg.evaluate("""(()=>{const L=ST.cache.get(ST.activeId);const p=curPull(L);
      const conv=Object.fromEntries(Object.entries(L.conv).map(([k,v])=>[k,v.name+' | '+v.note]));
      const st=pullStats(L,p); const S={}; for(const k of ['boost_act','boost_tgt','boost_mani','boost_dev_log','amb_press','hpfp_act','hpfp_tgt','lambda_act','lambda_tgt','iat','egt','airmass','speed','torque','wgdc','ewg','load_act','throttle','pedal']) if(st[k]) S[k]=[+st[k].min.toFixed(3),+st[k].avg.toFixed(3),+st[k].max.toFixed(3)];
      return {meta:{boost:L.meta.boostMode+' '+L.meta.boostReason,corr:L.meta.corrReason,sr:L.meta.sampleRate,dur:L.meta.duration,info:L.meta.info},pulls:L.pulls.map(pullLabel),q:L.quality,conv,unm:L.unmapped.map(u=>u.h),S,spool:[st.spoolRpm,st.spoolTime]}})()""")
    print(json.dumps(out,indent=1,ensure_ascii=False))
    print('\nFINDINGS:'); [print(' ',f) for f in pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);return findingsOf(L,curPull(L)).map(f=>[f.sev,f.title,f.rpm,f.measured,f.target||'',(f.extra||'').slice(0,160)])})()")]
    print('\nDIAG:'); [print(' ',d) for d in pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);return diagnose(L,curPull(L)).map(d=>[d.sev,d.conf,d.title,d.evidence.join(' | ').slice(0,200)])})()")]
    print('\nPOWER:', pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);const pw=powerOf(L,curPull(L));return JSON.stringify({m:pw.methods.map(m=>[m.id,Math.round(m.peakHp),Math.round(m.peakWhp),Math.round(m.peakNm),m.peakHpRpm,m.unc]),cf:pw.cf&&[pw.cf.cf,pw.cf.tC,pw.cf.tSrc],notes:pw.notes.map(n=>n.slice(0,150)),ratio:pw.ratioCheck})})()"))
    print('\nFUELFLOW:', pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);const f=fuelFlowStats(L,curPull(L));return JSON.stringify(f&&{peak:f.peak,peakRpm:f.peakRpm,proven:f.proven,drop:f.drop,basis:f.basis,worst:f.worst})})()"))
    print('ACCEL:', pg.evaluate("(()=>{const L=ST.cache.get(ST.activeId);return accelTimes(L).map(a=>a.label+' '+a.dt.toFixed(2))})()"))
    print('KNOCK EVENTS:', pg.evaluate("knockEvents('active','all').then(e=>e.map(x=>'c'+x.cyl+' '+x.worst+'@'+x.rpm))"))
    print('CMP real->v3:', pg.evaluate("""(async()=>{const A=await getLog(ST.logs.find(l=>l.name==='real').id),B=await getLog(ST.logs.find(l=>l.name==='v3').id);const r=compareTwo(A,curPull(A),B,matchPull(B,curPull(A)));return JSON.stringify({lvl:r.comp.level,reasons:r.comp.reasons.map(x=>x.txt),rows:r.rows.filter(x=>!x.missing).map(x=>[x.m.k,+x.b.toFixed(3),+x.v.toFixed(3),x.verdict])})})()"""))
    b.close()
print('ERR',errs)
