# EXAMEN del reto «Tono y velocidad» (docs/retos/tono-y-velocidad.md). No se edita para que pase: se arregla la app.
# Parte 1: el sonido (js/estirar.js). Parte 2: una región, desde el menú flotante. Parte 3: toda la canción.
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar

AYUDAS = """
window.T={sr:48000,
 seno(hz,s,g=0.4){const d=new Float32Array(Math.round(s*T.sr));for(let i=0;i<d.length;i++)d[i]=g*Math.sin(2*Math.PI*hz*i/T.sr);return d},
 // fuerza de una frecuencia, con ventana, en el centro del audio
 fuerza(d,hz,n=32768,at=null){at=at??Math.max(0,(d.length-n)>>1);n=Math.min(n,d.length-at);let a=0,b=0,w=0;for(let i=0;i<n;i++){const v=0.5-0.5*Math.cos(2*Math.PI*i/n),p=2*Math.PI*hz*i/T.sr;a+=v*d[at+i]*Math.cos(p);b+=v*d[at+i]*Math.sin(p);w+=v}return 2*Math.hypot(a,b)/w},
 // cuántos centésimos de semitono se aleja de la nota esperada
 desafine(d,hz){let m=[0,-1];for(let c=-80;c<=80;c++){const x=T.fuerza(d,hz*2**(c/1200));if(x>m[1])m=[c,x]}return m[0]},
 rms(d,a=0,b=d.length){let s=0;for(let i=a;i<b;i++)s+=d[i]*d[i];return Math.sqrt(s/(b-a))},
 golpes(){const d=new Float32Array(T.sr*8);const en=[1,2.5,4,5.5,7];let r=5;const z=()=>(r=(r*16807)%2147483647)/1073741823.5-1;
  en.forEach(t=>{for(let i=0;i<2400;i++)d[Math.round(t*T.sr)+i]+=0.8*z()*Math.exp(-i/350)});return{d,en}},
 inicio(d,t){const a=Math.max(0,Math.round((t-0.2)*T.sr)),b=Math.min(d.length,Math.round((t+0.2)*T.sr)),w=96;let p=0;const e=[];for(let i=a;i+w<b;i+=24){const x=T.rms(d,i,i+w);e.push(x);p=Math.max(p,x)}return (a+e.findIndex(x=>x>p*0.3)*24+w/2)/T.sr},
 // «voz» de juguete: armónicos de 150 Hz con el color fijo en 800 Hz, como una vocal
 vocal(s){const d=new Float32Array(s*T.sr);for(let k=1;k<=30;k++){const f=150*k,g=0.25*Math.exp(-(((f-800)/350)**2))+0.004;for(let i=0;i<d.length;i++)d[i]+=g*Math.sin(2*Math.PI*f*i/T.sr+k*k)}return d},
 color(d,f0){let a=0,b=0;for(let k=1;k*f0<4000;k++){const x=T.fuerza(d,k*f0)**2;a+=x*k*f0;b+=x}return a/b}};
"""
SONIDO = """async()=>{const {estirar}=await import('./js/estirar.js'),o={},sr=T.sr,ch=await estirar([T.seno(220,4)],sr,{semitonos:0,velocidad:1});
 const orig=T.seno(220,4);o.neutro=ch[0].length===orig.length&&ch[0].every((x,i)=>x===orig[i]);
 o.largo=[];for(const v of [0.5,0.8,0.93,1.1,1.25,2]){const r=await estirar([orig],sr,{velocidad:v});if(r[0].length!==Math.round(orig.length/v))o.largo.push(v)}
 o.tono=[];for(const [st,v] of [[3,1],[-5,1],[12,1],[-2,0.85],[0,0.8],[0,1.25],[4,1.15]]){const r=(await estirar([orig],sr,{semitonos:st,velocidad:v,cuidarVoz:false}))[0];
  o.tono.push({st,v,desafine:T.desafine(r,220*2**(st/12)),db:+(20*Math.log10(T.rms(r,sr>>1,r.length-(sr>>1))/T.rms(orig))).toFixed(2)})}
 const g=T.golpes();o.tiempo=[];for(const [st,v] of [[0,0.8],[0,1.25],[3,1],[-3,0.9]]){const r=(await estirar([g.d],sr,{semitonos:st,velocidad:v}))[0];
  o.tiempo.push({st,v,ms:g.en.map(t=>+((T.inicio(r,t/v)-T.inicio(g.d,t)/v)*1000).toFixed(1))})}
 const z=await estirar([orig,orig.map(x=>x*0.5)],sr,{semitonos:3,velocidad:0.9});let peor=0;for(let i=sr;i<z[0].length-sr;i++)peor=Math.max(peor,Math.abs(z[0][i]*0.5-z[1][i]));o.estereo=peor;
 const voz=T.vocal(4),f=150*2**(5/12);const si=(await estirar([voz],sr,{semitonos:5,cuidarVoz:true}))[0],no=(await estirar([voz],sr,{semitonos:5,cuidarVoz:false}))[0];
 o.voz={original:Math.round(T.color(voz,150)),cuidando:Math.round(T.color(si,f)),sinCuidar:Math.round(T.color(no,f))};
 const e=(await estirar([orig],sr,{velocidad:0.8,semitonos:2}))[0];o.orillas=[T.rms(e,0,2400),T.rms(e,e.length-2400,e.length)].map(x=>+(20*Math.log10(x/T.rms(orig))).toFixed(1));
 o.limpio=[...e].every(Number.isFinite);return o}"""
PREPARAR = """async()=>{const S=__arcadia.S(),E=__arcadia.engine,P=S.project,b=new AudioBuffer({length:T.sr*8,numberOfChannels:1,sampleRate:T.sr});
 const d=b.getChannelData(0);d.set(T.seno(220,4,0.3));d.set(T.seno(330,4,0.3),T.sr*4);E.registerBuffer('nota',b);
 P.mastering=null;P.masterVolume=1;P.tracks.forEach(t=>{t.regions=[];t.effects=[];t.volume=1;t.pan=0;t.muted=false;t.solo=false});
 P.tracks[0].regions=[{id:'otra',audioId:'nota',name:'Otra',start:0,offset:0,length:2,gain:1}];
 P.tracks[1].regions=[{id:'v1',audioId:'nota',name:'Voz',start:1,offset:0,length:8,gain:0.8,fadeIn:0.5,fadeInShape:'suave'}];
 await __arcadia.store.saveAudio('nota',(await import('./js/engine.js')).encodeWavFloat(b),'nota');
 S.sel={trackId:P.tracks[1].id,regionId:'v1'};S.multi=[];S.pps=30;__arcadia.render()}"""
VER = "i=>__arcadia.S().project.tracks[i].regions.map(r=>({audio:r.audioId,start:+r.start.toFixed(3),offset:+r.offset.toFixed(3),length:+r.length.toFixed(3)})).sort((a,b)=>a.start-b.start)"
NOTA = """async([t,hz])=>{const d=(await __arcadia.engine.renderMix(__arcadia.S().project,T.sr)).getChannelData(0);const at=Math.round(t*T.sr);return +(T.fuerza(d,hz,16384,at)/(T.rms(d,at,at+16384)*Math.SQRT2)).toFixed(2)}"""


def mover(pg, nombre, valor):
    pg.evaluate("([n,v])=>{const e=document.querySelector(`[data-range=\"${n}\"]`);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}", [nombre, valor])


def menu(pg, opcion):
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()")
    pg.click('[data-act="more"]')
    pg.click(f'[data-more="{opcion}"]', timeout=4000)
    pg.wait_for_timeout(400)


def esperar_cambio(pg, antes):
    pg.wait_for_function("a=>JSON.stringify(__arcadia.S().project.tracks)!==a&&!document.querySelector('.busy')", arg=antes, timeout=60000)
    pg.wait_for_timeout(500)


PISTAS = "JSON.stringify(__arcadia.S().project.tracks)"


def sonido(pg):
    o = pg.evaluate(SONIDO)
    revisar('en 0 semitonos y 100 % no cambia ni una muestra', o['neutro'])
    revisar('el largo sale exacto a cualquier velocidad', not o['largo'], o['largo'] or '')
    revisar('la nota queda afinada (±10 centésimos de semitono)', all(abs(x['desafine']) <= 10 for x in o['tono']), o['tono'])
    revisar('no sube ni baja el volumen (±1 dB)', all(abs(x['db']) <= 1 for x in o['tono']))
    revisar('los golpes caen a tiempo, sin atrasarse (±12 ms)', all(abs(m) <= 12 for x in o['tiempo'] for m in x['ms']), o['tiempo'])
    revisar('el estéreo conserva su balance', o['estereo'] < 0.01, round(o['estereo'], 4))
    v = o['voz']
    revisar('«cuidar la voz» evita el efecto ardilla', abs(v['cuidando'] - v['original']) < 0.5 * abs(v['sinCuidar'] - v['original']), v)
    revisar('no se come el principio ni el final', all(abs(x) <= 4 for x in o['orillas']) and o['limpio'], o['orillas'])


def region(pg):
    pg.evaluate(PREPARAR); pg.wait_for_timeout(500)
    antes = pg.evaluate(PISTAS)
    menu(pg, 'tono')
    pg.screenshot(path=captura('tono_region.png'))
    mover(pg, 'tn-semi', 3); mover(pg, 'tn-vel', 80)
    pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, antes)
    r = pg.evaluate(VER, 1)
    revisar('la región empieza en su lugar y dura lo que debe', len(r) == 1 and r[0]['start'] == 1 and abs(r[0]['length'] - 10) < 0.002 and r[0]['audio'] != 'nota', r)
    revisar('la otra pista ni se entera', pg.evaluate(VER, 0) == [{'audio': 'nota', 'start': 0, 'offset': 0, 'length': 2}])
    n = pg.evaluate(NOTA, [3.5, 220 * 2 ** (3 / 12)])
    revisar('al exportar suena la nota nueva', n > 0.9, n)
    n = pg.evaluate(NOTA, [8, 330 * 2 ** (3 / 12)])
    revisar('y la segunda nota entra donde le toca', n > 0.9, n)
    pg.click('#undo'); pg.wait_for_timeout(400)
    revisar('↶ regresa todo con un toque', pg.evaluate(PISTAS) == antes)
    pg.click('#redo'); pg.wait_for_timeout(400)
    # La trampa: se corta por la mitad DESPUÉS de cambiar la velocidad y se quitan los efectos solo de la segunda mitad.
    # Segundo 5 al 10 de lo estirado (al 80 %) = segundo 4 al 8 del original.
    pg.evaluate("""()=>{const S=__arcadia.S(),t=S.project.tracks[1],r=t.regions[0],c=()=>JSON.parse(JSON.stringify(r));
      t.regions=[{...c(),length:5},{...c(),id:'zz',start:r.start+5,offset:r.offset+5,length:r.length-5}];S.sel={trackId:t.id,regionId:'zz'};S.multi=[];__arcadia.render()}""")
    pg.wait_for_timeout(300)
    menu(pg, 'nofx')
    r = pg.evaluate(VER, 1)
    revisar('cortada y con «Quitar efectos», vuelve el pedazo correcto del original', len(r) == 2 and r[0]['audio'] != 'nota'
            and r[1]['audio'] == 'nota' and abs(r[1]['start'] - 6) < 0.01 and abs(r[1]['offset'] - 4) < 0.01 and abs(r[1]['length'] - 4) < 0.01, r)


def cancion(pg):
    pg.evaluate(PREPARAR); pg.wait_for_timeout(400)
    pg.evaluate("()=>{const P=__arcadia.S().project;P.bpm=100;P.tracks[0].regions[0].start=3;__arcadia.render()}")
    antes = pg.evaluate(PISTAS)
    pg.click('#menu'); pg.wait_for_timeout(400)
    pg.click('[data-a="tonocancion"]', timeout=4000); pg.wait_for_timeout(400)
    pg.screenshot(path=captura('tono_cancion.png'))
    mover(pg, 'tc-semi', -2); mover(pg, 'tc-vel', 125)
    pg.click('[data-a="tc-ok"]'); esperar_cambio(pg, antes)
    a, b = pg.evaluate(VER, 0), pg.evaluate(VER, 1)
    ok = len(a) == len(b) == 1 and abs(a[0]['start'] - 2.4) < 0.002 and abs(a[0]['length'] - 1.6) < 0.002
    revisar('todas las pistas se acomodan juntas', ok and abs(b[0]['start'] - 0.8) < 0.002 and abs(b[0]['length'] - 6.4) < 0.002, [a, b])
    revisar('el tempo del proyecto también cambia', pg.evaluate("__arcadia.S().project.bpm") == 125)
    n = pg.evaluate(NOTA, [5, 330 * 2 ** (-2 / 12)])
    revisar('la canción completa suena en el tono nuevo', n > 0.9, n)
    pg.click('#undo'); pg.wait_for_timeout(400)
    revisar('↶ regresa la canción completa y su tempo', pg.evaluate(PISTAS) == antes and pg.evaluate("__arcadia.S().project.bpm") == 100)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs, fuera = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: fuera.append(r.url) if r.url.startswith('http') and 'localhost' not in r.url else None)
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate(AYUDAS)
    for nombre, parte in (('El sonido', sonido), ('Una región', region), ('Toda la canción', cancion)):
        print(f'— {nombre} —')
        try:
            parte(pg)
        except Exception as e:
            revisar(f'«{nombre}» se pudo revisar completa', False, str(e).splitlines()[0][:200])
            pg.evaluate("document.querySelector('#overlay [data-x]')?.click()"); pg.wait_for_timeout(400)
    revisar('funciona sin internet: no pide nada de fuera', not [u for u in fuera if 'fonts.' not in u], fuera[:3] or '')
    b.close()
terminar(errs)
