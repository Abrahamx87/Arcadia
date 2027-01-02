# Bandeja de Quimera: conectar una vez con el link y que los proyectos entren SOLOS: bajan por pedazos (con un corte de red), se guardan
# sin pisar nada ni interrumpir lo que editas u oyes, no entran dos veces y se retiran de la bandeja. Quimera se simula aquí: nada sale a internet.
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
E={'arch':paquete(),'hay':True,'cortes':1,'clave':T,'pedidos':[],'retirados':0,'red':True,'avisos':True,'fecha':1.8e9}
def quimera(r):
    q=r.request; ruta=urllib.parse.urlparse(q.url).path; cab={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'X-Bandeja'}
    if q.method=='OPTIONS': return r.fulfill(status=204,headers=cab)
    E['pedidos'].append((q.method,q.url))
    if not E['red']: return r.abort()
    if q.headers.get('x-bandeja')!=E['clave']: return r.fulfill(status=401,headers=cab,json={'detail':'Clave inválida.'})
    n=-(-len(E['arch'])//TROZO)
    if ruta=='/api/bandeja': return r.fulfill(headers=cab,json={'proyectos':[dict(id='conv1',titulo='PHSYCO · Netón',pistas=['Instrumental','Voz · Netón','Segunda aguda'],bytes=len(E['arch']),partes=n,fecha=E['fecha'])] if E['hay'] else []})
    m=re.match(r'/api/bandeja/conv1/parte/(\d+)$',ruta)
    if m:
        i=int(m[1])
        if i==1 and E['cortes']: E['cortes']-=1; return r.abort()
        return r.fulfill(headers=cab,body=E['arch'][i*TROZO:(i+1)*TROZO],content_type='application/octet-stream')
    if ruta=='/api/bandeja/conv1/recibido' and q.method=='POST':
        if not E['avisos']: return r.abort()
        E['hay']=False; E['retirados']+=1; return r.fulfill(headers=cab,json={'ok':True})
    r.fulfill(status=404,headers=cab,json={})
link=lambda u=Q,t=T: '#recibir='+urllib.parse.quote(json.dumps(dict(u=u,bandeja=t,id='')))
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True,is_mobile=True)
    cx.route(Q+'/**',quimera); cx.route('**/*arcadia-estudio*/**',lambda r: r.abort()); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    titulos=lambda: pg.evaluate("__arcadia.S().projects.map(x=>x.title)")
    pg.goto(URL+'?debug'); pg.wait_for_timeout(2500)
    revisar('sin conectar no pregunta nada a Quimera', not E['pedidos'])
    pg.tap('#inbox'); pg.wait_for_timeout(500); revisar('sin conectar explica cómo', 'Conectar Arcadia' in pg.inner_text('.inbox-body')); pg.screenshot(path=captura('bandeja_a.png'))
    pg.evaluate(f"location.hash={json.dumps(link('https://otra-pagina.com'))}"); pg.wait_for_timeout(500)
    revisar('un link de otra página no conecta', pg.evaluate("localStorage.getItem('arcadia.quimera')") is None and not E['pedidos'])
    todos=lambda: pg.evaluate("__arcadia.S().projects.map(x=>[x.id,x.title,x.tracks[0].volume,x.enlace||''])")
    def llega(**mas): E.update(hay=True,fecha=E['fecha']+60,arch=paquete(**mas))
    def espera(n=1,ms=20000):                       # hasta que Quimera reciba n avisos de «ya quedó»
        t0=0
        while E['retirados']<n and t0<ms: pg.wait_for_timeout(200); t0+=200
        pg.wait_for_timeout(500)
    def abre(k): pg.goto(URL+f'?debug&{k}'); pg.wait_for_timeout(600)
    pg.evaluate(f"location.hash={json.dumps(link())}"); espera(1)
    revisar('al conectar, el proyecto entra solo', 'PHSYCO · Netón' in titulos(), titulos())
    revisar('el permiso no se queda en la dirección', T not in pg.url); revisar('ni viaja en las direcciones que pide', not any(T in u for _,u in E['pedidos']))
    revisar('aguantó el corte de red', E['cortes']==0); revisar('se queda en la Biblioteca, con el proyecto arriba', pg.is_visible('#library') and titulos()[0]=='PHSYCO · Netón' and not pg.locator('.inbox-body').count())
    pg.wait_for_timeout(500); pg.screenshot(path=captura('bandeja_b.png'))
    pid=pg.evaluate("__arcadia.S().projects[0].id"); pg.evaluate(f"location.hash='p-{pid}'"); pg.wait_for_selector('#studio:not(.hidden)',timeout=20000); pg.wait_for_timeout(1200)
    pr=pg.evaluate("(()=>{const p=__arcadia.S().project;return {bpm:p.bpm,n:p.tracks.map(x=>x.name)}})()"); revisar('abre completo', pr['bpm']==128 and len(pr['n'])==3, pr)
    revisar('el audio quedó guardado completo', pg.evaluate("""async()=>{const id=__arcadia.S().project.tracks[0].regions[0].audioId;const db=await new Promise(r=>{const q=indexedDB.open('arcadia');q.onsuccess=()=>r(q.result)});
      const x=await new Promise(r=>{const q=db.transaction('audio').objectStore('audio').get(id);q.onsuccess=()=>r(q.result)});return x.blob.size}""")==len(voz))
    pg.tap('#back'); pg.wait_for_timeout(600)
    # abrir la app: entra sin tocar nada
    llega(vol=.5,enlace='cancion-1'); abre(2); espera(2); a=[x for x in todos() if x[3]=='cancion-1']
    revisar('al abrir la app entra sin tocar nada', len(a)==1 and not pg.locator('.inbox-body').count(), a); pg.screenshot(path=captura('bandeja_c.png'))
    # con enlace: actualiza el mismo proyecto; si Abraham ya lo movió, su versión queda aparte
    n0=len(todos()); llega(vol=.6,enlace='cancion-1'); abre(3); espera(3); c=[x for x in todos() if x[3]=='cancion-1']
    revisar('la actualización cae en el mismo proyecto', len(c)==1 and c[0][0]==a[0][0] and c[0][2]==.6 and len(todos())==n0,(a,c))
    pg.evaluate(f"location.hash='p-{a[0][0]}'"); pg.wait_for_selector('#studio:not(.hidden)'); pg.wait_for_timeout(900)
    # llega mientras editas: espera a que regreses a la Biblioteca
    pg.evaluate("(async()=>{const p=__arcadia.S().project;p.tracks[0].volume=.22;p.updatedAt=Date.now();await __arcadia.store.saveProject(p)})()"); llega(vol=.8,enlace='cancion-1')
    pg.evaluate("(()=>{const n=Date.now;Date.now=()=>n()+11*60000;document.dispatchEvent(new Event('visibilitychange'))})()"); pg.wait_for_timeout(4000)
    revisar('mientras editas no toca tu proyecto', pg.evaluate("__arcadia.S().project.tracks[0].volume")==.22 and E['retirados']==3, E['retirados'])
    pg.tap('#back'); espera(4); d=[x for x in todos() if x[3]=='cancion-1']; mia=[x[2:] for x in todos() if '(mi versión)' in x[1]]
    revisar('al regresar entra, y lo que moviste se guarda aparte', len(d)==1 and d[0][0]==a[0][0] and d[0][2]==.8 and mia==[[.22,'']],(d,mia))
    # se guardó aquí pero no se pudo avisar a Quimera: no entra dos veces
    n0=len(todos()); llega(vol=.3); E['avisos']=False; abre(4); pg.wait_for_timeout(4500); n1=len(todos()); E['avisos']=True; abre(5); espera(5); pg.wait_for_timeout(1500)
    revisar('si falla el aviso, no se duplica', n1==n0+1 and len(todos())==n1 and not E['hay'],(n0,n1,len(todos())))
    # archivo malo: no deja un proyecto a medias ni se vuelve a bajar cada vez
    llega(audio='perdido'); antes=titulos(); abre(6); pg.wait_for_timeout(4000)
    revisar('un proyecto dañado no entra', titulos()==antes and E['hay']); revisar('el letrero lo dice', 'no pudo entrar' in pg.inner_text('#inbox'), pg.inner_text('#inbox'))
    E['pedidos'].clear(); abre(7); pg.wait_for_timeout(3000); revisar('y no se vuelve a bajar solo', E['pedidos'] and not any('/parte/' in u for _,u in E['pedidos']))
    pg.tap('#inbox'); pg.wait_for_selector('[data-a="add"]'); pg.wait_for_timeout(700); pg.screenshot(path=captura('bandeja_d.png'))
    pg.tap('[data-a="add"]'); pg.wait_for_timeout(2500); revisar('se puede intentar otra vez a mano', any('/parte/' in u for _,u in E['pedidos']))
    pg.tap('[data-a="drop"]'); revisar('descartar pide confirmar', E['hay']); pg.tap('[data-a="drop"]'); pg.wait_for_timeout(700); revisar('descartar lo retira', not E['hay'])
    # sin internet y permiso vencido
    E['red']=False; pg.tap('#inbox'); pg.wait_for_timeout(900); revisar('sin internet lo dice', 'No se pudo conectar' in pg.inner_text('.inbox-body'))
    E['red']=True; E['clave']='otra'; pg.tap('[data-a="again"]'); pg.wait_for_timeout(900); revisar('permiso vencido: dice que hay que reconectar', 'Vuelve a conectar' in pg.inner_text('.inbox-body'))
    revisar('nada se sale a lo ancho', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    b.close()
terminar(errs)
