# La nube de Arcadia, ida y vuelta: el celular sube solo, Claude baja el proyecto, lo cambia y el cambio regresa al MISMO proyecto.
# Usa el servidor de verdad (servidor/) aquí mismo; nada sale a internet.
# Uso: python3 pruebas/correr.py nube_claude
import json, pathlib, re, struct, subprocess, sys, tempfile, urllib.parse
RAIZ=pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0,str(RAIZ/'servidor'))
from fastapi.testclient import TestClient
from playwright.sync_api import sync_playwright
import estudio_api, estudio_datos
from _comun import captura, URL, revisar, terminar, voz_ejemplo
Q='https://uknowmjau--amia-web.us-east.modal.run'; T='ab12'*10
NUBE=re.search(r"NUBE = '([^']+)'",(RAIZ/'js/bandeja.js').read_text())[1]
TROZO=estudio_datos.TROZO
disco=pathlib.Path(tempfile.mkdtemp()); est=estudio_datos.Estudio(disco)
srv=TestClient(estudio_api.crear_api(est,lambda p: p==T)); E={'pedidos':[],'cortes':1,'red':True,'colgar':False,'colgados':0,'tope':None}
def quimera(r): r.fulfill(headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'X-Bandeja'},status=204 if r.request.method=='OPTIONS' else 200,json={'proyectos':[]})
def nube(r):
    q=r.request; u=q.url[len(NUBE):]
    if q.method!='OPTIONS':
        E['pedidos'].append((q.method,u))
        if not E['red']: return r.abort()
        if u.startswith('/audio') and E['cortes']: E['cortes']-=1; return r.abort()
        if u.startswith('/audio') and E['colgar']: E['colgados']+=1; return          # Android congeló la app: la petición nunca contesta
        if u.startswith('/audio') and E['tope'] is not None:
            if E['tope']<=0: return r.abort()
            E['tope']-=1
    h={k:v for k,v in q.headers.items() if k in('x-bandeja','origin','access-control-request-method','access-control-request-headers')}; h['origin']='https://localhost'
    x=srv.request(q.method,u,headers=h,content=q.post_data_buffer); cab={k:v for k,v in x.headers.items() if k.startswith('access-control')}
    if 'access-control-allow-origin' in cab: cab['access-control-allow-origin']=q.headers.get('origin','*')   # aquí la página vive en localhost:puerto
    r.fulfill(status=x.status_code,headers=cab,body=x.content,content_type=x.headers.get('content-type','application/json'))
voz=voz_ejemplo()
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True,is_mobile=True)
    cx.route(Q+'/**',quimera); cx.route(NUBE+'/**',nube); pg=cx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    def espera(f,s=40):
        for _ in range(s*5):
            if f(): return True
            pg.wait_for_timeout(200)
        return False
    abre=lambda k: (pg.goto(URL+f'?debug&{k}'),pg.wait_for_timeout(1500))
    abre(1)
    crea="""async([url,id,title])=>{const a=__arcadia,b=await(await fetch(url)).blob();await a.store.saveAudio(id+'-voz',b,'voz.wav');
      const p={id,title,bpm:107,createdAt:1,updatedAt:Date.now()-60000,deletedAt:null,color:'#B400FF',masterVolume:1,tracks:[{id:id+'t',type:'VOCAL',name:'Voz',color:'#B400FF',volume:.8,pan:0,muted:false,solo:false,effects:[],regions:[{id:id+'r',name:'Voz',audioId:id+'-voz',start:0,offset:0,length:5}]}]};
      await a.store.saveProject(p);}"""
    datos=pathlib.Path(voz).read_bytes(); cx.route('**/voz-prueba.wav',lambda r: r.fulfill(body=datos,content_type='audio/wav'))
    pg.evaluate(crea,['voz-prueba.wav','can1','ANORMAL']); pg.evaluate(crea,['voz-prueba.wav','can2','PHSYCO'])
    abre(2); pg.wait_for_timeout(6500); revisar('sin conectar no sube nada',not E['pedidos'])
    pg.evaluate("t=>localStorage.setItem('arcadia.quimera',t)",T)
    # con datos del celular espera al wifi
    cx.add_init_script("Object.defineProperty(navigator,'connection',{value:{get type(){return window.name==='wifi'?'wifi':'cellular'}}})")
    abre(3); pg.wait_for_timeout(6500); revisar('con datos del celular no sube solo',not any(m=='POST' for m,_ in E['pedidos']),E['pedidos'])
    pg.tap('#lib-backup'); pg.tap('[data-a="cloud"]'); pg.wait_for_timeout(500); t=pg.inner_text('.cloud-now'); revisar('y lo explica','wifi' in t,t); pg.screenshot(path=captura('nube_a.png'))
    pg.evaluate("window.name='wifi'"); abre(4)
    revisar('con wifi suben solos los dos',espera(lambda: len(est.listar())==2),[x['titulo'] for x in est.listar()])
    revisar('aguantó un corte de red',E['cortes']==0); revisar('el demo no sube',not any('emo' in (x['titulo'] or '') for x in est.listar()))
    revisar('el permiso no viaja en las direcciones',not any(T in u for _,u in E['pedidos']))
    pg.wait_for_timeout(600); revisar('la nubecita queda en verde',pg.locator('#project-list [aria-label="Claude lo puede ver"]').count()==2); pg.screenshot(path=captura('nube_b.png'))
    n=len([1 for m,_ in E['pedidos'] if m=='POST']); pg.wait_for_timeout(21000); revisar('sin cambios no gasta nada',len([1 for m,_ in E['pedidos'] if m=='POST'])==n)
    # Claude lo baja
    tmp=pathlib.Path(tempfile.mkdtemp()); paq=tmp/'x.arcadia'; paq.write_bytes((disco/est.empaquetar('can1')[1:]).read_bytes())
    H=[sys.executable,str(RAIZ/'herramientas/proyecto.py')]; corre=lambda *a: subprocess.run(H+[str(x) for x in a],capture_output=True,text=True)
    v=corre('ver',paq); revisar('Claude ve pistas y volúmenes','ANORMAL' in v.stdout and '107' in v.stdout and '0.800' in v.stdout,v.stdout+v.stderr)
    corre('sacar',paq,tmp/'s'); a=list((tmp/'s/audios').iterdir()); revisar('el audio llega idéntico',len(a)==1 and a[0].read_bytes()==datos)
    m=corre('mezcla',paq,tmp/'m.wav'); revisar('Claude lo puede escuchar con el motor de Arcadia',(tmp/'m.wav').exists() and (tmp/'m.wav').stat().st_size>400000,m.stderr[-300:])
    # Claude cambia el volumen y agrega una pista con un audio nuevo; el cambio regresa
    def regresa(nombre,f,*nuevos):
        pr=json.loads((tmp/'s/proyecto.json').read_text()); f(pr); (tmp/'e.json').write_text(json.dumps(pr)); r=corre('vuelta',paq,tmp/'e.json',tmp/'v.arcadia',*nuevos); assert r.returncode==0,r.stderr
        (disco/'salida').mkdir(exist_ok=True); (disco/'salida'/f'{nombre}.arcadia').write_bytes((tmp/'v.arcadia').read_bytes()); return (tmp/'v.arcadia').stat().st_size
    def coros(pr): pr['tracks'][0]['volume']=.5; pr['tracks'].append({**pr['tracks'][0],'id':'co','name':'Coros','type':'CHOIR','regions':[{'id':'cr','name':'Coros','audioId':'nuevo1','start':1,'offset':0,'length':3}]})
    regresa('cambio-1',coros,f'nuevo1={voz}')
    can1=lambda: pg.evaluate("(()=>{const x=__arcadia.S().projects;return x.filter(p=>p.title.startsWith('ANORMAL')).map(p=>[p.id,p.title,p.tracks.map(t=>[t.name,t.volume])])})()")
    abre(5); espera(lambda: len(can1()[0][2])==2); c=can1(); revisar('el cambio cae en el mismo proyecto',c==[['can1','ANORMAL',[['Voz',.5],['Coros',.5]]]],c)
    revisar('se retira de la nube',not est.salidas()); pg.evaluate("location.hash='p-can1'"); pg.wait_for_selector('#studio:not(.hidden)',timeout=20000)
    revisar('abre con todos sus audios',espera(lambda: pg.evaluate("__arcadia.S().project.tracks.every(t=>t.regions.every(r=>__arcadia.engine.buffers.get(r.audioId)))"),15))
    pg.tap('#back'); revisar('y la versión nueva vuelve a subir',espera(lambda: [len(x['pistas']) for x in est.listar() if x['id']=='can1']==[2],50))
    # si Abraham lo movió mientras Claude trabajaba, su versión se guarda aparte
    pg.evaluate("(async()=>{const a=__arcadia,p=a.S().projects.find(x=>x.id==='can1');p.tracks[0].volume=.11;p.updatedAt=Date.now();await a.store.saveProject(p)})()")
    z=regresa('cambio-2',lambda pr: pr['tracks'][0].update(volume=.33)); revisar('sin audio nuevo el regreso pesa casi nada',z<5000,z)
    abre(6); espera(lambda: len(can1())==2); c={x[1]:x[2][0][1] for x in can1()}; revisar('no pisa lo que él movió',c=={'ANORMAL':.33,'ANORMAL (mi versión)':.11},c)
    # salirse a la mitad: un audio pesado (12 MB) se corta y sigue donde se quedó
    pg.evaluate("""async()=>{const a=__arcadia,sr=44100,n=sr*68,b=new Uint8Array(44+n*4),v=new DataView(b.buffer),w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
      w(0,'RIFF');v.setUint32(4,36+n*4,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,sr,true);v.setUint32(28,sr*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*4,true);
      for(let i=44;i<b.length;i++)b[i]=(i*2654435761>>>13)&255; await a.store.saveAudio('pesado',new Blob([b],{type:'audio/wav'}),'pesado.wav');
      await a.store.saveProject({id:'can3',title:'JAMES BOND',bpm:120,createdAt:1,updatedAt:Date.now()-60000,deletedAt:null,color:'#B400FF',masterVolume:1,tracks:[{id:'pt',type:'VOCAL',name:'Voz',color:'#B400FF',volume:.8,pan:0,muted:false,solo:false,effects:[],regions:[{id:'pr',name:'Voz',audioId:'pesado',start:0,offset:0,length:60}]}]})}""")
    partes=lambda: sum(1 for x in (disco/'partes').rglob('*') if x.is_file()); tope=lambda t: [t for t in est.listar() if t['titulo']=='JAMES BOND']
    subidos=lambda: sum(1 for m,u in E['pedidos'] if u.startswith('/audio?id=pesado'))
    E['tope']=5; E['pedidos'].clear(); abre('6b'); espera(lambda: partes()>=5); pg.wait_for_timeout(1500)
    revisar('se corta a la mitad',partes()==5 and not tope(0),partes())
    E['tope']=None; E['colgar']=True; E['pedidos'].clear(); abre('6c'); espera(lambda: E['colgados']>=3)   # cierra la app y vuelve: pide solo lo que falta
    pg.tap('#lib-backup'); pg.tap('[data-a="cloud"]'); pg.wait_for_timeout(500); t=pg.inner_text('.cloud-now'); revisar('el avance empieza donde iba','5.0 de 11' in t,t); pg.screenshot(path=captura('nube_d.png')); pg.tap('#overlay [data-x]')
    pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(1500)
    E['colgar']=False; E['pedidos'].clear()                            # regresa 30 s después con las peticiones muertas
    pg.evaluate("(()=>{const n=Date.now;Date.now=()=>n()+30000;Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'))})()")
    revisar('al regresar sigue de inmediato y termina',espera(lambda: tope(0),12)); revisar('sin repetir lo que ya había subido',subidos()==12-5,subidos())
    revisar('el audio pesado queda idéntico',(disco/'audios/pesado').stat().st_size==44+44100*68*4 and not partes(),partes())
    # borrar en el celular borra en la nube; y se puede apagar y borrar todo
    pg.evaluate("(async()=>{const a=__arcadia,p=a.S().projects.find(x=>x.id==='can2');p.deletedAt=Date.now();await a.store.saveProject(p)})()"); abre(7)
    revisar('lo que elimina también sale de la nube',espera(lambda: 'can2' not in [x['id'] for x in est.listar()]),[x['id'] for x in est.listar()]); pg.wait_for_timeout(3000)
    pg.tap('#lib-backup'); pg.tap('[data-a="cloud"]'); pg.wait_for_timeout(400); pg.screenshot(path=captura('nube_c.png'))
    pg.tap('[data-a="wipe"]'); pg.tap('[data-a="wipe"]'); revisar('borrar la nube la deja vacía',espera(lambda: not est.listar(),10)); revisar('y el celular sigue igual',len(can1())==2)
    E['pedidos'].clear(); pg.wait_for_timeout(21000); revisar('apagada no vuelve a subir',not any(m=='POST' for m,_ in E['pedidos']))
    b.close()
terminar(errs)
