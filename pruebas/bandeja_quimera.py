# Bandeja de Quimera: conectar con el link, ver el proyecto nuevo, bajarlo por pedazos (con un corte de red), guardarlo sin pisar
# nada y retirarlo de la bandeja. Quimera se simula aquí: nada sale a internet.
# Uso: python3 pruebas/correr.py bandeja_quimera  (levanta el servidor solo)
import json, pathlib, re, struct, urllib.parse
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar, voz_ejemplo
Q='https://uknowmjau--amia-web.us-east.modal.run'; T='ab12'*10; TROZO=300_000
voz=pathlib.Path(voz_ejemplo()).read_bytes()
def paquete(audio='a0',vol=.7,**mas):
    P=dict(**mas,id='q-1',title='PHSYCO · Netón',bpm=128,createdAt=1,updatedAt=1,deletedAt=None,syncStatus='LOCAL',color='#B400FF',masterVolume=1,tracks=[
      dict(id=f't{i}',type=t,name=n,color='#B400FF',volume=vol,pan=0,muted=False,solo=False,effects=[],regions=[dict(id=f'r{i}',name=n,audioId=audio,start=0,offset=0,length=20)]) for i,(n,t) in enumerate([('Instrumental','INSTRUMENTAL'),('Voz · Netón','VOCAL'),('Segunda aguda','CHOIR')])])
    h=json.dumps(dict(v=1,at=1,projects=[P],audio=[dict(id='a0',name='voz.wav',type='audio/wav',size=len(voz),offset=0)])).encode()
    return b'ARCADIA1'+struct.pack('<I',len(h))+h+voz
E={'arch':paquete(),'hay':True,'cortes':1,'clave':T,'pedidos':[],'retirados':0,'red':True}
def quimera(r):
    q=r.request; ruta=urllib.parse.urlparse(q.url).path; cab={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'X-Bandeja'}
    if q.method=='OPTIONS': return r.fulfill(status=204,headers=cab)
    E['pedidos'].append((q.method,q.url))
    if not E['red']: return r.abort()
    if q.headers.get('x-bandeja')!=E['clave']: return r.fulfill(status=401,headers=cab,json={'detail':'Clave inválida.'})
    n=-(-len(E['arch'])//TROZO)
    if ruta=='/api/bandeja': return r.fulfill(headers=cab,json={'proyectos':[dict(id='conv1',titulo='PHSYCO · Netón',pistas=['Instrumental','Voz · Netón','Segunda aguda'],bytes=len(E['arch']),partes=n,fecha=1.8e9)] if E['hay'] else []})
    m=re.match(r'/api/bandeja/conv1/parte/(\d+)$',ruta)
    if m:
        i=int(m[1])
        if i==1 and E['cortes']: E['cortes']-=1; return r.abort()
        return r.fulfill(headers=cab,body=E['arch'][i*TROZO:(i+1)*TROZO],content_type='application/octet-stream')
    if ruta=='/api/bandeja/conv1/recibido' and q.method=='POST': E['hay']=False; E['retirados']+=1; return r.fulfill(headers=cab,json={'ok':True})
    r.fulfill(status=404,headers=cab,json={})
link=lambda u=Q,t=T: '#recibir='+urllib.parse.quote(json.dumps(dict(u=u,bandeja=t,id='')))
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True,is_mobile=True)
    cx.route(Q+'/**',quimera); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    titulos=lambda: pg.evaluate("__arcadia.S().projects.map(x=>x.title)")
    pg.goto(URL+'?debug'); pg.wait_for_timeout(2500)
    revisar('sin conectar no pregunta nada a Quimera', not E['pedidos'])
    pg.tap('#inbox'); pg.wait_for_timeout(500); revisar('sin conectar explica cómo', 'Conectar Arcadia' in pg.inner_text('.inbox-body')); pg.screenshot(path=captura('bandeja_a.png'))
    pg.evaluate(f"location.hash={json.dumps(link('https://otra-pagina.com'))}"); pg.wait_for_timeout(500)
    revisar('un link de otra página no conecta', pg.evaluate("localStorage.getItem('arcadia.quimera')") is None and not E['pedidos'])
    pg.evaluate(f"location.hash={json.dumps(link())}"); pg.wait_for_selector('.inbox-item')
    revisar('el permiso no se queda en la dirección', T not in pg.url); revisar('ni viaja en las direcciones que pide', not any(T in u for _,u in E['pedidos']))
    revisar('sale el proyecto con sus pistas', 'PHSYCO · Netón' in pg.inner_text('.inbox-item') and '3 pistas' in pg.inner_text('.inbox-item'))
    pg.wait_for_timeout(500); pg.screenshot(path=captura('bandeja_b.png'))
    pg.tap('.sheet [data-x]') if pg.locator('.sheet [data-x]').count() else pg.locator('[data-x]').first.tap()
    pg.wait_for_timeout(600); revisar('el letrero de la Biblioteca avisa', 'Proyecto nuevo' in pg.inner_text('#inbox')); pg.screenshot(path=captura('bandeja_c.png'))
    E['pedidos'].clear(); pg.tap('#inbox'); pg.wait_for_timeout(700); pg.tap('[data-a="add"]'); pg.wait_for_selector('#studio:not(.hidden)',timeout=20000); pg.wait_for_timeout(1500)
    pr=pg.evaluate("(()=>{const p=__arcadia.S().project;return {t:p.title,bpm:p.bpm,n:p.tracks.map(x=>x.name),id:p.id}})()")
    revisar('se abre el proyecto completo', pr['t']=='PHSYCO · Netón' and pr['bpm']==128 and len(pr['n'])==3, pr); revisar('aguantó el corte de red', E['cortes']==0)
    revisar('el audio quedó guardado completo', pg.evaluate("""async()=>{const id=__arcadia.S().project.tracks[0].regions[0].audioId;const db=await new Promise(r=>{const q=indexedDB.open('arcadia');q.onsuccess=()=>r(q.result)});
      const x=await new Promise(r=>{const q=db.transaction('audio').objectStore('audio').get(id);q.onsuccess=()=>r(q.result)});return x.blob.size}""")==len(voz))
    revisar('Quimera retira la copia una vez', E['retirados']==1); pg.screenshot(path=captura('bandeja_d.png'))
    # mismo proyecto otra vez, después de editar el primero: entra aparte
    pg.evaluate("(()=>{const p=__arcadia.S().project;p.tracks[0].volume=.11})()"); pg.tap('#back'); pg.wait_for_timeout(800); E['hay']=True
    pg.tap('#inbox'); pg.wait_for_selector('.inbox-item'); pg.wait_for_timeout(500); pg.tap('[data-a="add"]'); pg.wait_for_selector('#studio:not(.hidden)',timeout=20000); pg.wait_for_timeout(800)
    t=titulos(); revisar('mandado dos veces entra como (2)', 'PHSYCO · Netón' in t and 'PHSYCO · Netón (2)' in t, t)
    revisar('lo que ya editaste no cambia', pg.evaluate("__arcadia.S().projects.find(x=>x.title==='PHSYCO · Netón').tracks[0].volume")==.11)
    pg.tap('#back'); pg.wait_for_timeout(600)
    # con enlace: actualiza el mismo proyecto; si Abraham ya lo movió, su versión queda aparte
    def manda(vol):
        E['hay']=True; E['arch']=paquete(vol=vol,enlace='cancion-1'); pg.tap('#inbox'); pg.wait_for_selector('.inbox-item'); pg.wait_for_timeout(500); pg.tap('[data-a="add"]'); pg.wait_for_selector('#studio:not(.hidden)',timeout=20000); pg.wait_for_timeout(800); pg.tap('#back'); pg.wait_for_timeout(700)
        return pg.evaluate("__arcadia.S().projects.filter(p=>p.enlace==='cancion-1').map(p=>[p.id,p.title,p.tracks[0].volume])")
    a=manda(.5); n0=len(titulos()); c=manda(.6)
    revisar('la actualización cae en el mismo proyecto', len(a)==len(c)==1 and a[0][:2]==c[0][:2] and c[0][2]==.6 and len(titulos())==n0,(a,c))
    pg.evaluate("location.hash='p-'+__arcadia.S().projects.find(p=>p.enlace==='cancion-1').id"); pg.wait_for_selector('#studio:not(.hidden)'); pg.wait_for_timeout(900)
    pg.evaluate("(async()=>{const p=__arcadia.S().project;p.tracks[0].volume=.22;p.updatedAt=Date.now();await (await import('./js/store.js')).saveProject(p)})()"); pg.wait_for_timeout(300); pg.tap('#back'); pg.wait_for_timeout(700); d=manda(.8)
    mia=pg.evaluate("__arcadia.S().projects.filter(p=>p.title.includes('(mi versión)')).map(p=>[p.tracks[0].volume,!!p.enlace])")
    revisar('si ya lo moviste, tu versión se guarda aparte', d[0][2]==.8 and d[0][0]==a[0][0] and mia==[[.22,False]],(d,mia))
    # archivo malo: no deja un proyecto a medias
    E['hay']=True; E['arch']=paquete('perdido'); antes=titulos(); pg.tap('#inbox'); pg.wait_for_selector('.inbox-item'); pg.wait_for_timeout(500); pg.tap('[data-a="add"]'); pg.wait_for_timeout(2500)
    revisar('un proyecto dañado no entra', titulos()==antes); revisar('y se queda en la bandeja', E['hay'] and E['retirados']==5)
    pg.tap('[data-a="drop"]'); revisar('descartar pide confirmar', E['hay']); pg.tap('[data-a="drop"]'); pg.wait_for_timeout(700); revisar('descartar lo retira', not E['hay'])
    # sin internet y permiso vencido
    E['red']=False; pg.tap('#inbox'); pg.wait_for_timeout(900); revisar('sin internet lo dice', 'No se pudo conectar' in pg.inner_text('.inbox-body'))
    E['red']=True; E['clave']='otra'; pg.tap('[data-a="again"]'); pg.wait_for_timeout(900); revisar('permiso vencido: dice que hay que reconectar', 'Vuelve a conectar' in pg.inner_text('.inbox-body'))
    # al abrir la app avisa sola, una vez
    E.update(clave=T,hay=True,arch=paquete()); pg.goto(URL+'?debug&2'); pg.wait_for_selector('.inbox-item',timeout=8000); revisar('al abrir avisa solo', True)
    pg.goto(URL+'?debug&3'); pg.wait_for_timeout(4000); revisar('la segunda vez no se pone enfrente', not pg.locator('.inbox-item').count() and 'Proyecto nuevo' in pg.inner_text('#inbox'))
    revisar('nada se sale a lo ancho', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    b.close()
terminar(errs)
