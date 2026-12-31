# Antes y después (v0.67): las dos versiones suenan igual de fuerte, van exactas y no cambian el proyecto.
from playwright.sync_api import sync_playwright
from _comun import URL, captura, revisar, cerca, terminar
JS = """async()=>{const A=__arcadia,E=A.engine;await E.ready();const sr=E.ctx.sampleRate,R={};
 const {Comparador,opciones}=await import('./js/comparar.js'),{defaultParams}=await import('./js/effects.js');
 const mk=(id,s,f)=>{const b=new AudioBuffer({length:sr*s,numberOfChannels:1,sampleRate:sr}),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=f(i/sr);E.registerBuffer(id,b)};
 let sd=1;const rnd=()=>(sd=sd*16807%2147483647)/2147483647*2-1;
 mk('musica',40,t=>.12*Math.sin(6.28318*110*t)*(1+.6*Math.sin(6.28318*.23*t))+.05*Math.sin(6.28318*2500*t)+.03*rnd());
 mk('voz',10,t=>.15*Math.sin(6.28318*300*t)*Math.abs(Math.sin(6.28318*.9*t)));
 const fx=(t,p={})=>({id:'f'+t,type:t,enabled:true,params:{...defaultParams(t),...p}});
 const tr=(id,start,len,effects=[])=>({id,type:'OTHER',name:id,color:'#fff',volume:.8,pan:0,muted:false,solo:false,effects,regions:[{id:id+'r',name:id,audioId:id,start,offset:0,length:len,fadeIn:.5}]});
 const base={id:'x',title:'x',bpm:100,masterVolume:1},con={...base,tracks:[tr('musica',0,40),tr('voz',12.3,9,[fx('compressor'),fx('reverb',{mix:40})])],mastering:{enabled:true,preset:'corrido',intensity:100,low:0,mid:0,high:0,trim:3}};
 // Medidor aparte, con la fórmula oficial BS.1770 a la frecuencia del aparato, para no confiar en el de la app.
 const lufs=(b,g)=>{const K=[];{const f0=1681.974450955533,G=3.999843853973347,Q=.7071752369554196,k=Math.tan(Math.PI*f0/sr),Vh=10**(G/20),Vb=Vh**.4996667741545416,a=1+k/Q+k*k;K.push([(Vh+Vb*k/Q+k*k)/a,2*(k*k-Vh)/a,(Vh-Vb*k/Q+k*k)/a,2*(k*k-1)/a,(1-k/Q+k*k)/a])}{const f0=38.13547087602444,Q=.5003270373238773,k=Math.tan(Math.PI*f0/sr),a=1+k/Q+k*k;K.push([1,-2,1,2*(k*k-1)/a,(1-k/Q+k*k)/a])}
  const N=b.length,e=new Float64Array(N+1),acc=new Float64Array(N);for(let c=0;c<2;c++){let y=Float64Array.from(b.getChannelData(c),v=>v*g);for(const [b0,b1,b2,a1,a2] of K){let x1=0,x2=0,y1=0,y2=0;y=y.map(x=>{const o=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=o;return o})}for(let i=0;i<N;i++)acc[i]+=y[i]*y[i]}
  for(let i=0;i<N;i++)e[i+1]=e[i]+acc[i];const w=.4*sr|0,h=.1*sr|0,z=[];for(let i=0;i+w<=N;i+=h)z.push((e[i+w]-e[i])/w);const L=m=>-.691+10*Math.log10(m),M=a=>a.reduce((x,y)=>x+y,0)/a.length,q=z.filter(m=>L(m)>-70),r=L(M(q))-10;return L(M(q.filter(m=>L(m)>r)))};
 const atraso=(a,b)=>{const x=a.getChannelData(0),y=b.getChannelData(0),o=3*sr;let best=-1,at=0;for(let l=-400;l<=400;l++){let s=0;for(let i=0;i<9600;i++)s+=x[o+i]*y[o+i+l];if(s>best){best=s;at=l}}return at};
 const guardado=JSON.stringify(con),c=new Comparador(E);R.par={};
 for(const que of ['todo','master']){await c.preparar(con,que,8);const g=k=>10**(c.ajuste[k]/20),pk=k=>{let p=0;for(let h=0;h<2;h++)for(const v of c[k].buf.getChannelData(h))p=Math.max(p,Math.abs(v*g(k)));return p};
  R.par[que]={antes:lufs(c.antes.buf,g('antes')),despues:lufs(c.despues.buf,g('despues')),real:lufs(c.despues.buf,1)-lufs(c.antes.buf,1),dice:c.diferencia,pico:Math.max(pk('antes'),pk('despues')),atraso:atraso(c.antes.buf,c.despues.buf),dura:c.antes.buf.duration}}
 R.igual=JSON.stringify(con)===guardado;R.desde=c.desde;
 // El pedazo tiene que ser el mismo sonido que esa parte de la canción completa
 const seco={...base,tracks:[tr('musica',0,40),tr('voz',12.3,9)],mastering:null},todo=await E.renderMix(seco,sr),ped=await E.renderMix(seco,sr,{from:10,length:8});
 let er=0,to=0;const x=todo.getChannelData(0),y=ped.getChannelData(0);for(let i=2*sr;i<8*sr;i++){er+=(x[10*sr+i]-y[i])**2;to+=x[10*sr+i]**2}R.error=10*Math.log10(er/to+1e-15);
 await c.preparar(con,'todo',39);R.final=[c.desde,c.largo];
 const corto={...con,tracks:[tr('voz',0,5,[fx('exciter')])]},k=new Comparador(E);await k.preparar(corto,'todo',3);R.corto=[k.desde,k.largo];
 const mudo={...con,tracks:[{...tr('voz',0,5,[fx('exciter')]),muted:true}]};R.mudo=await new Comparador(E).preparar(mudo,'todo',0);
 {const n=E.buffers.get('musica'),dos=new AudioBuffer({length:n.length,numberOfChannels:2,sampleRate:sr});dos.copyToChannel(n.getChannelData(0),0);R.nivelar=await E.trackLoudness(tr('musica',0,40))-lufs(dos,1)}
 R.op=[opciones(con),opciones({...con,mastering:null}),opciones({...seco,mastering:con.mastering}),opciones(seco)];
 return R}"""
OIR = """async()=>{const a=window.__an;const b=new Float32Array(8192);await new Promise(r=>setTimeout(r,450));a.getFloatTimeDomainData(b);return Math.sqrt(b.reduce((s,x)=>s+x*x,0)/b.length)}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg = b.new_context(viewport={'width': 412, 'height': 891}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    # Todo lo que va directo a la bocina pasa también por un medidor
    pg.add_init_script("""const C=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&d.context instanceof AudioContext){const x=d.context;if(!window.__an){window.__an=x.createAnalyser();window.__an.fftSize=8192}C.call(this,window.__an)}return C.call(this,d,...r)};""")
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    r = pg.evaluate(JS); print(r)
    for que, x in r['par'].items():
        revisar(f'{que}: suenan igual de fuerte (medidor aparte)', cerca(x['antes'], x['despues'], 0.1), (x['antes'], x['despues']))
        revisar(f'{que}: la diferencia que dice es la real', cerca(x['real'], x['dice'], 0.1) and abs(x['real']) > 1, (x['real'], x['dice']))
        revisar(f'{que}: no distorsiona', x['pico'] <= 0.971, x['pico'])
        revisar(f'{que}: van a la par (menos de 0.5 ms)', abs(x['atraso']) <= 24, x['atraso'])
    revisar('«Nivelar volumen» mide como la norma', abs(r['nivelar']) < 0.15, r['nivelar'])
    revisar('el proyecto no cambia', r['igual'])
    revisar('el pedazo es el mismo sonido que en la canción completa', r['error'] < -40, r['error'])
    revisar('cerca del final compara los últimos 20 s', r['final'] == [20, 20], r['final'])
    revisar('una canción corta se compara completa', r['corto'] == [0, 5], r['corto'])
    revisar('avisa si está en silencio', r['mudo'] is False, r['mudo'])
    revisar('solo ofrece lo que hay', r['op'] == [['todo', 'master'], ['todo'], ['master'], []], r['op'])

    # En la pantalla, como la usa Abraham
    foto = "JSON.stringify([__arcadia.S().project.tracks,__arcadia.S().project.mastering])"
    pg.evaluate("(()=>{const P=__arcadia.S().project;P.tracks.forEach(t=>t.effects=[]);P.mastering=null})()")
    pg.click('#menu'); pg.wait_for_timeout(400); pg.click('[data-a="compare"]'); pg.wait_for_timeout(400)
    revisar('sin efectos ni master lo dice', 'nada que comparar' in pg.inner_text('.toast'))
    pg.click('[data-x]'); pg.wait_for_timeout(400)
    pg.evaluate("""async()=>{const {defaultParams}=await import('./js/effects.js');const P=__arcadia.S().project;P.tracks[0].effects=[{id:'q',type:'exciter',enabled:true,params:defaultParams('exciter')}];
      P.mastering={enabled:true,preset:'urbano',intensity:100,low:0,mid:0,high:0};__arcadia.engine.startPos=1}""")
    antes = pg.evaluate(foto)
    pg.click('#tb-master'); pg.wait_for_timeout(500); pg.screenshot(path=captura('master_con_comparar.png'))
    pg.click('[data-a="compare"]'); pg.wait_for_selector('.cmp-ab', timeout=60000); pg.wait_for_timeout(300)
    revisar('al abrir no suena solo', pg.evaluate(OIR) < 1e-4)
    pg.click('[data-ab="despues"]'); d = pg.evaluate(OIR); pg.screenshot(path=captura('antes_despues.png'))
    pg.click('[data-ab="antes"]'); a = pg.evaluate(OIR)
    revisar('las dos suenan', a > 1e-3 and d > 1e-3, (a, d))
    revisar('se marca la que suena', pg.get_attribute('[data-ab="antes"]', 'aria-pressed') == 'true')
    pg.click('[data-a="match"]'); pg.wait_for_timeout(200); pg.screenshot(path=captura('antes_despues_real.png'))
    revisar('avisa cuando oyes el volumen real', 'volumen real' in pg.inner_text('[data-note]'))
    pg.click('[data-way="master"]'); pg.wait_for_function("document.querySelector('[data-way=master]')?.classList.contains('on')", timeout=60000)
    revisar('al cambiar qué comparas sigue sonando', pg.evaluate(OIR) > 1e-3)
    pg.click('.cmp-play [data-a="play"]'); revisar('pausa', pg.evaluate(OIR) < 1e-4)
    pg.click('.cmp-play [data-a="play"]'); pg.wait_for_timeout(200); pg.click('[data-x]')
    revisar('al cerrar se calla', pg.evaluate(OIR) < 1e-4)
    revisar('usar la pantalla no cambia la canción', pg.evaluate(foto) == antes)
    pg.wait_for_timeout(300); pg.click('#play'); revisar('después, la canción toca normal', pg.evaluate(OIR) > 1e-3); pg.click('#play')
    b.close()
terminar(errs)
