# Herramientas de estudio (v0.63): suavizar eses, espacio para la voz, doblador, eco de lado a lado y limitador.
# Se mide el audio que sale al exportar, con sonidos hechos a propósito.
from playwright.sync_api import sync_playwright
from _comun import URL, captura, revisar, cerca, terminar
JS = """async()=>{const A=__arcadia,P=A.S().project,E=A.engine,sr=48000,{EFFECTS,defaultParams}=await import('./js/effects.js');await E.ready();
 const mk=(id,s,f,ch=1)=>{const b=new AudioBuffer({length:sr*s,numberOfChannels:ch,sampleRate:sr});for(let c=0;c<ch;c++){const d=b.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=f(i/sr,c)}E.registerBuffer(id,b)};
 let sd=1;const rnd=()=>(sd=sd*16807%2147483647)/2147483647*2-1;let l=0;
 mk('vocal',4,t=>.15*Math.sin(6.28318*220*t)+.1*Math.sin(6.28318*660*t)+.05*Math.sin(6.28318*1980*t));
 mk('ese',4,t=>{const n=rnd(),h=n-l;l=n;return .08*h});
 mk('medios',6,(t,c)=>.1*Math.sin(6.28318*2000*t)+.1*Math.sin(6.28318*100*t),2);
 mk('lados',6,(t,c)=>(c?-1:1)*.1*Math.sin(6.28318*2000*t),2);
 mk('canta',2,t=>.3*Math.sin(6.28318*300*t));
 mk('fuerte',4,t=>.95*Math.sin(6.28318*(60+900*t)*t)+(t%0.5<0.002?.9:0));
 mk('clic',1,t=>t<.05?.5*Math.sin(6.28318*800*t):0);
 const tr=(id,a,len,fx=[],start=0)=>({id,type:'OTHER',name:id,color:'#fff',volume:1,pan:0,muted:false,solo:false,effects:fx.map((e,i)=>({id:id+i,type:e[0],enabled:true,params:{...defaultParams(e[0]),...e[1]}})),regions:[{id:id+'r',name:id,audioId:a,start,offset:0,length:len}]});
 const go=async(tracks,m)=>{const b=await E.renderMix({bpm:100,masterVolume:1,tracks,mastering:m},sr);return[b.getChannelData(0),b.getChannelData(1)]};
 const rms=(d,a,b)=>{let s=0;for(let i=a*sr|0;i<(b*sr|0);i++)s+=d[i]*d[i];return 10*Math.log10(s/((b-a)*sr)+1e-12)};
 const tono=(d,f,a,b)=>{let x=0,y=0;const n=(b-a)*sr|0,o=a*sr|0;for(let i=0;i<n;i++){x+=d[o+i]*Math.cos(6.28318530718*f*i/sr);y+=d[o+i]*Math.sin(6.28318530718*f*i/sr)}return 20*Math.log10(2*Math.hypot(x,y)/n+1e-9)};
 const R={};
 for(const a of ['vocal','ese']){const [x]=await go([tr('a',a,4)]),[y]=await go([tr('a',a,4,[['eses',{amount:8}]])]);R[a]=rms(y,1,3)-rms(x,1,3)}
 for(const [k,fx] of [['doubler',{mix:0}],['pingpong',{mix:0}],['espacio',{}]]){const [x]=await go([tr('a','vocal',4)]),[y]=await go([tr('a','vocal',4,[[k,fx]])]);R['nivel_'+k]=rms(y,1,3)-rms(x,1,3)}
 const inst=(fx)=>tr('i','medios',6,fx),voz=tr('v','canta',2,[],2);
 const [s0]=await go([inst([])]),[s1]=await go([inst([['espacio',{depth:6,all:0}]]),voz]);
 R.solo=tono(s1,2000,.5,1.5)-tono(s0,2000,.5,1.5);R.cantando=tono(s1,2000,2.8,3.8)-tono(s0,2000,2.8,3.8);R.despues=tono(s1,2000,5,5.8)-tono(s0,2000,5,5.8);R.bajo=tono(s1,100,2.8,3.8)-tono(s0,100,2.8,3.8);
 const [l0]=await go([tr('i','lados',6)]),[l1]=await go([tr('i','lados',6,[['espacio',{depth:6,all:0}]]),voz]);R.lados=tono(l1,2000,2.8,3.8)-tono(l0,2000,2.8,3.8);
 const [d0,d1]=await go([tr('a','vocal',4,[['doubler',{mix:60}]])]);let s=0;for(let i=sr;i<3*sr;i++)s+=(d0[i]-d1[i])**2;R.ancho=10*Math.log10(s/(2*sr));
 const [e0,e1]=await go([tr('a','clic',1,[['pingpong',{sync:'1/4',mix:80,dry:'no'}]]),tr('z','clic',4)].map((t,i)=>i?{...t,muted:true}:t));
 R.eco=[[.0,.05],[.6,.65],[1.2,1.25]].map(([a,b])=>[rms(e0,a+.012,b+.012),rms(e1,a+.012,b+.012)]);
 for(const preset of ['reggaeton','corrido','universal']){const m={enabled:true,preset,intensity:100,low:0,mid:0,high:0,trim:9};const [x,y]=await go([tr('a','fuerte',4)],m);let p=0;for(const v of x)p=Math.max(p,Math.abs(v));R['pico_'+preset]=20*Math.log10(p)}
 // el eco se aparta mientras cantan
 const eco=async(d)=>{const [x]=await go([tr('a','vocal',4,[['pingpong',{sync:'1/8',mix:100,dry:'no',duck:d}]])]);return rms(x,1.5,3)};R.aparta=await eco(80)-await eco(0);
 // transiciones: la subida termina en la línea y crece; el golpe empieza en ella
 const {makeTransition,TRANSITIONS}=await import('./js/transiciones.js');const tz={};for(const k in TRANSITIONS){const [x]=makeTransition(k,100,sr),n=x.length,q=(a,b)=>{let s=0;for(let i=a*n|0;i<(b*n|0);i++)s+=x[i]*x[i];return 10*Math.log10(s/((b-a)*n)+1e-12)};tz[k]=[n/sr,q(0,.2),q(.75,.95),x.every(Number.isFinite)]}R.trans=tz;
 // en vivo: poner y quitar «Espacio» no debe dejar la pista muda (un círculo de audio la callaría)
 P.tracks=[inst([['espacio',{}]]),voz];P.mastering={enabled:true,preset:'reggaeton',intensity:70,low:0,mid:0,high:0};E.setMastering(P.mastering);
 const an=E.ctx.createAnalyser();E.chains.clear();E.play(P,0);E.chains.get('i').pan.connect(an);const oir=async()=>{await new Promise(r=>setTimeout(r,700));const b=new Float32Array(2048);an.getFloatTimeDomainData(b);return Math.max(...b)};
 R.vivo1=await oir();P.tracks[0].effects=[];E.syncMix(P);R.vivo2=await oir();P.tracks[0].effects=inst([['espacio',{}]]).effects;E.syncMix(P);R.vivo3=await oir();R.limite=!!E.ms.mastering.limiter;E.stop();
 return R}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required']); pg = b.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    r = pg.evaluate(JS); print({k: v if not isinstance(v, float) else round(v, 2) for k, v in r.items()})
    revisar('la «s» baja', r['ese'] < -4, r['ese'])
    revisar('la vocal queda igual', abs(r['vocal']) < 0.3, r['vocal'])
    revisar('ponerlos no sube el volumen de una voz en mono', all(abs(r['nivel_' + k]) < 0.1 for k in ('doubler', 'pingpong', 'espacio')), [r['nivel_' + k] for k in ('doubler', 'pingpong', 'espacio')])
    revisar('el instrumental no cambia si nadie canta', abs(r['solo']) < 0.1 and abs(r['despues']) < 0.3, (r['solo'], r['despues']))
    revisar('los medios ceden 6 dB cuando cantan', cerca(r['cantando'], -6, 0.7), r['cantando'])
    revisar('el bajo no cede', abs(r['bajo']) < 0.4, r['bajo'])
    revisar('lo que está a los lados no cede', abs(r['lados']) < 0.1, r['lados'])
    revisar('el doblador abre la voz', r['ancho'] > -40, r['ancho'])
    e = r['eco']
    revisar('el eco va a tiempo: izquierda y luego derecha', max(e[0]) < -80 and e[1][0] > e[1][1] + 20 and e[2][1] > e[2][0] + 20, e)
    revisar('el eco se aparta al cantar', r['aparta'] < -6, r['aparta'])
    t = r['trans']
    revisar('subida y plato crecen; golpe y bajada caen', all(t[k][2] > t[k][1] + 10 for k in ('subida', 'plato')) and all(t[k][1] > t[k][2] + 10 for k in ('golpe', 'bajada')) and all(v[3] for v in t.values()), t)
    revisar('los estilos de estudio no pasan de −1 dB', r['pico_reggaeton'] < -1 and r['pico_corrido'] < -1, (r['pico_reggaeton'], r['pico_corrido']))
    revisar('en vivo la pista nunca se queda muda', min(r['vivo1'], r['vivo2'], r['vivo3']) > 0.05, (r['vivo1'], r['vivo2'], r['vivo3']))
    revisar('el limitador entra en vivo', r['limite'])
    pg = b.new_context().new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(URL + '?debug'); pg.wait_for_timeout(1500); pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1200)
    pg.evaluate("__arcadia.engine.startPos=5"); pg.click('#menu'); pg.wait_for_timeout(500)
    pg.click('[data-a="trans"]'); pg.wait_for_timeout(400); pg.screenshot(path=captura('transiciones.png')); pg.click('[data-tr="subida"]'); pg.wait_for_timeout(1500)
    x = pg.evaluate("(()=>{const t=__arcadia.S().project.tracks.find(t=>t.name==='Transiciones');return t&&t.regions.map(r=>r.start+r.length)})()")
    revisar('desde el menú, la subida termina en la línea blanca', x and cerca(x[0], 5, 0.01), x)
    b.close()
terminar(errs)
