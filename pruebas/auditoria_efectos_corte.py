# Auditoría de los efectos de corte: lo de fuera del pedacito debe quedar IDÉNTICO y en su lugar.
from playwright.sync_api import sync_playwright
from _comun import URL, abrir_menu, revisar, terminar, voz_ejemplo
# El audio se queda en el navegador (son millones de números): aquí solo llega el resultado de comparar.
JS_RENDER = """async(k)=>{const A=window.__arcadia;const b=await A.engine.renderMix(A.S().project,48000);(window.__audio||={})[k]=b.getChannelData(0).slice();return k}"""
# La muestra exacta de la unión en el segundo 10 la vigila uniones_sin_huecos.py (la mezcla sale 12 ms después).
UNION=10.012
JS_COMPARAR = """([x,y,T0,T1,margen,union])=>{const X=__audio[x],Y=__audio[y],n=Math.min(X.length,Y.length);let fuera=0,dentro=0,en=null;
  for(let i=0;i<n;i++){if(Math.abs(i-union*48000)<1.5)continue;const t=i/48000,d=Math.abs(X[i]-Y[i]);
    if(t<T0-margen||t>T1+margen){if(!(d<=fuera)){fuera=d;en=+t.toFixed(3)}}else if(t>=T0&&t<=T1&&!(d<=dentro))dentro=d}
  return [fuera,dentro,X.length,Y.length,en]}"""
# Para comparar antes y después de recargar la página, el audio se guarda en el almacén temporal del navegador.
JS_GUARDAR = """async(k)=>{const c=await caches.open('prueba');await c.put('/_prueba_audio',new Response(__audio[k].buffer))}"""
JS_TRAER = """async(k)=>{const r=await(await caches.open('prueba')).match('/_prueba_audio');(window.__audio||={})[k]=new Float32Array(await r.arrayBuffer());await caches.delete('prueba')}"""
LOC=[]
def diff_report(x,y,T0,T1,margin=0.012):
    fuera,dentro,lx,ly,en=pg.evaluate(JS_COMPARAR,[x,y,T0,T1,margin,UNION]); LOC.append(en); return fuera,dentro,lx,ly
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(2000)
    # una "voz" real a 48 kHz (como tus audios), importada como pista nueva
    pg.set_input_files('#file-input', voz_ejemplo()); pg.wait_for_timeout(2500)
    VT=pg.evaluate("__arcadia.S().project.tracks.length-1")
    print('pista de voz', VT, pg.evaluate(f"__arcadia.S().project.tracks[{VT}].regions.map(r=>[r.start,r.length])"))
    # dividir la voz en dos regiones en el segundo 10 para probar los bordes
    pg.evaluate(f"""(()=>{{const t=__arcadia.S().project.tracks[{VT}];const r=t.regions[0];const L=r.length;t.regions.push({{...r,id:'r2',start:r.start+10,offset:r.offset+10,length:L-10}});r.length=10;__arcadia.render()}})()""")
    def regions(ti=0): return pg.evaluate(f"__arcadia.S().project.tracks[{ti}].regions.map(r=>[+r.start.toFixed(4),+r.length.toFixed(4),+r.offset.toFixed(4),r.name]).sort((a,b)=>a[0]-b[0])")
    def setup_cut(ti, ri, a, b):
        pg.evaluate(f"""(()=>{{const S=__arcadia.S();const t=S.project.tracks[{ti}];const r=t.regions.slice().sort((x,y)=>x.start-y.start)[{ri}];S.sel.regionId=r.id;S.sel.trackId=t.id;__arcadia.render();}})()""")
        pg.click('#rewind'); pg.wait_for_timeout(100)
        # llevar la región a la vista, como lo harías con el dedo antes de tocarla
        pg.evaluate(f"(()=>{{const S=__arcadia.S();const r=S.project.tracks[{ti}].regions.find(x=>x.id===S.sel.regionId);__arcadia.engine.startPos=r.start;__arcadia.render();document.querySelector('#timeline').scrollLeft=r.start*S.pps}})()"); pg.wait_for_timeout(200)
        # entrar al modo pedacito como lo hace Abraham: Menú flotante › ⋮ › Efectos de corte
        abrir_menu(pg); pg.click('[data-act="more"]'); pg.click('[data-more="fx"]'); pg.wait_for_timeout(500)
        pg.evaluate(f"(()=>{{const S=__arcadia.S();S.cut.a={a};S.cut.b={b};}})()")
        return pg.evaluate(f"(()=>{{const S=__arcadia.S();const t=S.project.tracks[{ti}];const r=t.regions.find(x=>x.id===S.cut.regionId);return [r.start+{a}, r.start+{b}]}})()")
    def apply(k):
        pg.click(f'[data-cfx="{k}"]'); pg.wait_for_function("!document.querySelector('.busy')", timeout=30000); pg.wait_for_timeout(300)
    results=[]
    def run_case(name, ti, ri, a, b, kind, swell=False):
        base=pg.evaluate(JS_RENDER,'base'); regs_base=regions(ti)
        A,B=setup_cut(ti,ri,a,b)
        T0=max(0,A-(60/96*2 if swell else 0)) if swell else A
        apply(kind)
        after=pg.evaluate(JS_RENDER,'after')
        om,im,l1,l2=diff_report(base,after,T0,B)
        ok = om<1e-3 and im>1e-3 and l1==l2
        results.append((name, 'OK' if ok else 'FALLA', f'fuera={om:.2e} dentro={im:.3f} largo {l1}->{l2}'))
        # deshacer debe regresar idéntico
        pg.click('#undo'); pg.wait_for_timeout(400)
        und=pg.evaluate(JS_RENDER,'und'); om2,im2,_,_=diff_report(base,und,0,0,margin=0)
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
    base=pg.evaluate(JS_RENDER,'base'); A,B=setup_cut(VT,0,6.0,6.4); apply('reverse'); apply('swell')
    after=pg.evaluate(JS_RENDER,'after'); om,im,_,_=diff_report(base,after,A-1.25,B)
    results.append(('apilar reversa + reverb al revés', 'OK' if om<1e-3 and im>1e-3 else 'FALLA', f'fuera={om:.2e}'))
    regs=regions(VT); gaps=[(regs[i][0]+regs[i][1], regs[i+1][0]) for i in range(len(regs)-1) if abs(regs[i][0]+regs[i][1]-regs[i+1][0])>1e-3 ]
    results.append(('regiones pegaditas sin huecos ni encimadas', 'OK' if not gaps else 'FALLA', str(regs)[:200]))
    (pg.locator('#cut-done:visible').count() and pg.click('#cut-done')); pg.wait_for_timeout(200)
    # se puede seguir estirando: el pedazo de después conserva el audio original escondido
    r_after=[r for r in regions(VT) if r[0]>6.3 and r[0]<7][0]
    results.append(('el pedazo de después sigue siendo audio original (offset>0)', 'OK' if r_after[2]>6 else 'FALLA', str(r_after)))
    # guardar y recargar: se oye igual
    pg.wait_for_timeout(1500)
    before_reload=pg.evaluate(JS_RENDER,'before_reload')
    pg.evaluate(JS_GUARDAR,'before_reload'); pg.reload(); pg.wait_for_timeout(3000); pg.evaluate(JS_TRAER,'before_reload')
    after_reload=pg.evaluate(JS_RENDER,'after_reload'); om,im,_,_=diff_report(before_reload,after_reload,0,0,margin=0)
    results.append(('recargar la página: se oye igual', 'OK' if max(om,im)<2e-3 else 'FALLA', f'max={max(om,im):.2e} (16 bits)'))
    for r in results: revisar(r[0], r[1]=='OK', r[2])
    b.close()
terminar(errs)
