# Auditoría de los efectos de corte: lo de fuera del pedacito debe quedar IDÉNTICO y en su lugar.
from playwright.sync_api import sync_playwright
import json
JS_RENDER = """async()=>{const A=window.__arcadia;const b=await A.engine.renderMix(A.S().project,48000);const d=b.getChannelData(0);return Array.from(d)}"""
LOC=[]
def diff_report(x,y,T0,T1,sr=48000,margin=0.012):
    n=min(len(x),len(y)); out_max=0; in_max=0; loc=None
    for i in range(0,n):
        t=i/sr; dv=abs(x[i]-y[i])
        if t<T0-margin or t>T1+margin:
            if dv>out_max: out_max=dv; loc=round(t,3)
        elif T0<=t<=T1: in_max=max(in_max,dv)
    LOC.append(loc); return out_max,in_max,len(x),len(y)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(2000)
    # una "voz" real a 48 kHz (como tus audios), importada como pista nueva
    pg.set_input_files('#file-input', '/tmp/voz48.wav'); pg.wait_for_timeout(2500)
    VT=pg.evaluate("__arcadia.S().project.tracks.length-1")
    print('pista de voz', VT, pg.evaluate(f"__arcadia.S().project.tracks[{VT}].regions.map(r=>[r.start,r.length])"))
    # dividir la voz en dos regiones en el segundo 10 para probar los bordes
    pg.evaluate(f"""(()=>{{const t=__arcadia.S().project.tracks[{VT}];const r=t.regions[0];const L=r.length;t.regions.push({{...r,id:'r2',start:r.start+10,offset:r.offset+10,length:L-10}});r.length=10;__arcadia.render()}})()""")
    def regions(ti=0): return pg.evaluate(f"__arcadia.S().project.tracks[{ti}].regions.map(r=>[+r.start.toFixed(4),+r.length.toFixed(4),+r.offset.toFixed(4),r.name]).sort((a,b)=>a[0]-b[0])")
    def setup_cut(ti, ri, a, b):
        pg.evaluate(f"""(()=>{{const S=__arcadia.S();const t=S.project.tracks[{ti}];const r=t.regions.slice().sort((x,y)=>x.start-y.start)[{ri}];S.sel.regionId=r.id;S.sel.trackId=t.id;__arcadia.render();}})()""")
        pg.click('#rewind'); pg.wait_for_timeout(100)
        pg.evaluate("document.querySelector('#r-close') && 0")
        # entrar al modo pedacito con la UI
        pg.evaluate("(()=>{const S=__arcadia.S();})()")
        pg.locator('#r-fx').click(); pg.wait_for_timeout(500)
        pg.evaluate(f"(()=>{{const S=__arcadia.S();S.cut.a={a};S.cut.b={b};}})()")
        return pg.evaluate(f"(()=>{{const S=__arcadia.S();const t=S.project.tracks[{ti}];const r=t.regions.find(x=>x.id===S.cut.regionId);return [r.start+{a}, r.start+{b}]}})()")
    def apply(k):
        pg.click(f'[data-cfx="{k}"]'); pg.wait_for_function("!document.querySelector('.busy')", timeout=30000); pg.wait_for_timeout(300)
    results=[]
    def run_case(name, ti, ri, a, b, kind, swell=False):
        base=pg.evaluate(JS_RENDER); regs_base=regions(ti)
        A,B=setup_cut(ti,ri,a,b)
        T0=max(0,A-(60/96*2 if swell else 0)) if swell else A
        apply(kind)
        after=pg.evaluate(JS_RENDER)
        om,im,l1,l2=diff_report(base,after,T0,B)
        ok = om<1e-3 and im>1e-3 and l1==l2
        results.append((name, 'OK' if ok else 'FALLA', f'fuera={om:.2e} dentro={im:.3f} largo {l1}->{l2}'))
        # deshacer debe regresar idéntico
        pg.click('#undo'); pg.wait_for_timeout(400)
        und=pg.evaluate(JS_RENDER); om2,im2,_,_=diff_report(base,und,0,0,margin=0)
        regs_now=regions(ti)
        results.append((name+' · deshacer', 'OK' if max(om2,im2)<1e-6 and regs_now==regs_base else 'FALLA', f'max={max(om2,im2):.2e} en {LOC[-1]} regs={regs_now if regs_now!=regs_base else "iguales"}'))
        (pg.locator('#cut-done:visible').count() and pg.click('#cut-done')); pg.wait_for_timeout(200)
    for k in ['reverse','underwater','stutter','tapestop']:
        run_case(f'{k} a mitad de región', VT, 0, 6.0, 6.4, k)
    run_case('swell a mitad', VT, 0, 6.0, 6.4, 'swell', swell=True)
    run_case('swell pegado al inicio (segundo 0.3)', VT, 0, 0.3, 0.6, 'swell', swell=True)
    run_case('swell al inicio de la 2a región (usa la cola de la 1a)', VT, 1, 0.2, 0.5, 'swell', swell=True)
    run_case('reverse al final de la región', VT, 0, 9.7, 10.0, 'reverse')
    run_case('trabado de 30 ms', VT, 0, 8.0, 8.03, 'stutter')
    # apilar: reverse y luego swell en la misma sílaba
    base=pg.evaluate(JS_RENDER); A,B=setup_cut(VT,0,6.0,6.4); apply('reverse'); apply('swell')
    after=pg.evaluate(JS_RENDER); om,im,_,_=diff_report(base,after,A-1.25,B)
    results.append(('apilar reversa + reverb al revés', 'OK' if om<1e-3 and im>1e-3 else 'FALLA', f'fuera={om:.2e}'))
    regs=regions(VT); gaps=[(regs[i][0]+regs[i][1], regs[i+1][0]) for i in range(len(regs)-1) if abs(regs[i][0]+regs[i][1]-regs[i+1][0])>1e-3 ]
    results.append(('regiones pegaditas sin huecos ni encimadas', 'OK' if not gaps else 'FALLA', str(regs)[:200]))
    (pg.locator('#cut-done:visible').count() and pg.click('#cut-done')); pg.wait_for_timeout(200)
    # se puede seguir estirando: el pedazo de después conserva el audio original escondido
    r_after=[r for r in regions(VT) if r[0]>6.3 and r[0]<7][0]
    results.append(('el pedazo de después sigue siendo audio original (offset>0)', 'OK' if r_after[2]>6 else 'FALLA', str(r_after)))
    # guardar y recargar: se oye igual
    pg.wait_for_timeout(1500)
    before_reload=pg.evaluate(JS_RENDER)
    pg.reload(); pg.wait_for_timeout(3000)
    after_reload=pg.evaluate(JS_RENDER); om,im,_,_=diff_report(before_reload,after_reload,0,0,margin=0)
    results.append(('recargar la página: se oye igual', 'OK' if max(om,im)<2e-3 else 'FALLA', f'max={max(om,im):.2e} (16 bits)'))
    for r in results: print(f'{r[1]:5} {r[0]:58} {r[2]}')
    print('errores JS:', errs); b.close()
