# Pruebas complementarias de «Tono y velocidad» (v0.68):
# vista previa en vivo, selección múltiple, traslapes sin borrar audio, re-edición desde el original,
# botones −/+ (≥44 px), doble toque a cero, 44.1 kHz estéreo, proyectos viejos sin `rate` y pantalla angosta (360 px).
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar

AYUDAS = """
window.TE={
  seno(hz,s,sr=48000,g=0.35){const d=new Float32Array(Math.round(s*sr));for(let i=0;i<d.length;i++)d[i]=g*Math.sin(2*Math.PI*hz*i/sr);return d},
  fuerza(d,hz,sr=48000,n=16384,at=null){at=at??Math.max(0,(d.length-n)>>1);n=Math.min(n,d.length-at);let a=0,b=0,w=0;for(let i=0;i<n;i++){const v=0.5-0.5*Math.cos(2*Math.PI*i/n),p=2*Math.PI*hz*i/sr;a+=v*d[at+i]*Math.cos(p);b+=v*d[at+i]*Math.sin(p);w+=v}return 2*Math.hypot(a,b)/w},
  rms(d,a=0,b=d.length){let s=0;for(let i=a;i<b;i++)s+=d[i]*d[i];return Math.sqrt(s/(b-a))},
};
"""
OIR = """async()=>{const a=window.__an;if(!a)return 0;const b=new Float32Array(8192);await new Promise(r=>setTimeout(r,350));a.getFloatTimeDomainData(b);return Math.sqrt(b.reduce((s,x)=>s+x*x,0)/b.length)}"""
PREPARAR_BASE = """async()=>{const S=__arcadia.S(),E=__arcadia.engine,P=S.project,sr=48000;
 const b=new AudioBuffer({length:sr*4,numberOfChannels:1,sampleRate:sr});b.getChannelData(0).set(TE.seno(220,4,sr,0.3));
 E.registerBuffer('nota',b);
 const b44=new AudioBuffer({length:44100*4,numberOfChannels:2,sampleRate:44100});
 b44.getChannelData(0).set(TE.seno(330,4,44100,0.3));b44.getChannelData(1).set(TE.seno(330,4,44100,0.15));
 E.registerBuffer('st44',b44);
 await __arcadia.store.saveAudio('nota',(await import('./js/engine.js')).encodeWavFloat(b),'nota');
 await __arcadia.store.saveAudio('st44',(await import('./js/engine.js')).encodeWavFloat(b44),'st44');
 P.mastering=null;P.masterVolume=1;P.bpm=100;
 P.tracks.forEach(t=>{t.regions=[];t.effects=[];t.volume=1;t.pan=0;t.muted=false;t.solo=false});
 P.tracks[0].regions=[{id:'r0',audioId:'st44',name:'Pista',start:0,offset:0,length:4,gain:1}];
 P.tracks[1].regions=[{id:'r1',audioId:'nota',name:'Voz A',start:1,offset:0,length:4,gain:1},{id:'r2',audioId:'nota',name:'Voz B',start:6,offset:0,length:3,gain:1}];
 S.sel={trackId:P.tracks[1].id,regionId:'r1'};S.multi=[];S.pps=30;__arcadia.render()}"""


def mover(pg, nombre, valor):
    pg.evaluate("([n,v])=>{const e=document.querySelector(`[data-range=\"${n}\"]`);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}", [nombre, valor])


def menu_tono(pg):
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()")
    pg.click('[data-act="more"]')
    pg.click('[data-more="tono"]', timeout=4000)
    pg.wait_for_timeout(350)


def esperar_cambio(pg, antes):
    pg.wait_for_function("a=>JSON.stringify(__arcadia.S().project.tracks)!==a&&!document.querySelector('.busy')", arg=antes, timeout=60000)
    pg.wait_for_timeout(450)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("""const C=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&d.context instanceof AudioContext){const x=d.context;if(!window.__an){window.__an=x.createAnalyser();window.__an.fftSize=8192}C.call(this,window.__an)}return C.call(this,d,...r)};""")
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate(AYUDAS)

    # 1) Controles −/+, tamaño ≥44 px, doble toque/reset y vista previa en vivo (región + canción)
    pg.evaluate(PREPARAR_BASE); pg.wait_for_timeout(400)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu_tono(pg)
    sizes = pg.evaluate("()=>[...document.querySelectorAll('.tn-step, .tn-play, .tn-solo, .tn-ok')].map(b=>{const r=b.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})")
    revisar('todos los botones principales miden ≥44 px de alto', all(h >= 44 for _, h in sizes), sizes)
    pg.click('[data-step="tn-semi"][data-delta="1"]'); pg.click('[data-step="tn-semi"][data-delta="1"]')
    revisar('botón + sube el tono paso a paso', pg.evaluate("document.querySelector('[data-range=\"tn-semi\"]').value") == '2')
    pg.click('[data-reset="tn-semi"]')
    revisar('tocar el valor regresa el tono a 0', pg.evaluate("document.querySelector('[data-range=\"tn-semi\"]').value") == '0')
    mover(pg, 'tn-semi', 3); mover(pg, 'tn-vel', 80)
    pg.click('[data-a="tn-play"]')
    pg.wait_for_function("document.querySelector('[data-a=\"tn-play\"]')?.classList.contains('on')", timeout=15000)
    rms_mix = pg.evaluate(OIR)
    revisar('la vista previa de región suena dentro de la canción', rms_mix > 1e-3, round(rms_mix, 4))
    pg.click('[data-a="tn-solo"]')
    pg.wait_for_function("document.querySelector('[data-a=\"tn-play\"]')?.classList.contains('on')", timeout=15000)
    rms_solo = pg.evaluate(OIR)
    revisar('la vista previa «Solo» también suena', rms_solo > 1e-3, round(rms_solo, 4))
    pg.click('[data-x]'); pg.wait_for_timeout(350)
    rms_off = pg.evaluate(OIR)
    revisar('al cerrar la hoja la vista previa se apaga', rms_off < 1e-4, round(rms_off, 5))
    revisar('la vista previa no modifica el proyecto', pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)") == antes)

    # Vista previa en canción completa
    pg.click('#menu'); pg.wait_for_timeout(300); pg.click('[data-a="tonocancion"]'); pg.wait_for_timeout(300)
    mover(pg, 'tc-semi', -2); mover(pg, 'tc-vel', 125)
    pg.screenshot(path=captura('tono_cancion_extra.png'))
    revisar('muestra el nuevo BPM antes de aplicar', '125 BPM' in pg.inner_text('[data-tc-bpm]'))
    pg.click('[data-a="tc-play"]')
    pg.wait_for_function("document.querySelector('[data-a=\"tc-play\"]')?.classList.contains('on')", timeout=15000)
    rms_song = pg.evaluate(OIR)
    revisar('la vista previa de canción completa suena', rms_song > 1e-3, round(rms_song, 4))
    pg.click('[data-x]'); pg.wait_for_timeout(350)
    revisar('al cerrar canción completa se calla', pg.evaluate(OIR) < 1e-4)

    # 2) Traslape no destructivo: aviso previo + «Recorrer lo que sigue» y «Pista nueva abajo»
    menu_tono(pg)
    mover(pg, 'tn-semi', 2); mover(pg, 'tn-vel', 50)
    pg.wait_for_timeout(200)
    warn_vis = pg.evaluate("!document.querySelector('[data-tn-warn]').classList.contains('hidden')")
    revisar('avisa antes de aplicar si la región al crecer chocaría con otra', warn_vis)
    pg.screenshot(path=captura('tono_region_extra_traslape.png'))
    pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, antes)
    regs = pg.evaluate("__arcadia.S().project.tracks[1].regions.map(r=>({name:r.name,start:+r.start.toFixed(2),len:+r.length.toFixed(2)})).sort((a,b)=>a.start-b.start)")
    revisar('«Recorrer lo que sigue» empuja Voz B sin borrarle nada',
            len(regs) == 2 and regs[0]['start'] == 1 and regs[0]['len'] == 8 and regs[1]['name'] == 'Voz B' and regs[1]['start'] == 9 and regs[1]['len'] == 3, regs)
    pg.click('#undo'); pg.wait_for_timeout(350)
    revisar('↶ deshace el recorrido y regresa ambas regiones exactas', pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)") == antes)

    # Probar opción «Pista nueva abajo»
    n_tracks = pg.evaluate("__arcadia.S().project.tracks.length")
    menu_tono(pg)
    mover(pg, 'tn-vel', 50); pg.wait_for_timeout(150)
    pg.click('[data-ov="newtrack"]'); pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, antes)
    t1_regs = pg.evaluate("__arcadia.S().project.tracks[1].regions.map(r=>[r.name,+r.start.toFixed(2),+r.length.toFixed(2)])")
    t2_regs = pg.evaluate("__arcadia.S().project.tracks[2].regions.map(r=>[r.name,+r.start.toFixed(2),+r.length.toFixed(2)])")
    revisar('«Pista nueva abajo» deja Voz B en su lugar y crea pista debajo',
            pg.evaluate("__arcadia.S().project.tracks.length") == n_tracks + 1 and t1_regs == [['Voz B', 6, 3]] and len(t2_regs) == 1 and t2_regs[0][1] == 1 and t2_regs[0][2] == 8, [t1_regs, t2_regs])
    pg.click('#undo'); pg.wait_for_timeout(350)
    revisar('↶ quita la pista nueva y restaura todo', pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)") == antes)

    # 3) Selección múltiple (varias regiones en pistas distintas) + 44.1 kHz estéreo
    pg.evaluate("""()=>{const S=__arcadia.S(),P=S.project;S.sel={trackId:P.tracks[0].id,regionId:'r0'};S.multi=['r0','r1'];__arcadia.render()}""")
    pg.wait_for_timeout(250)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu_tono(pg)
    mover(pg, 'tn-semi', 2); mover(pg, 'tn-vel', 80)
    pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, antes)
    info = pg.evaluate("""()=>{const P=__arcadia.S().project,E=__arcadia.engine,r0=P.tracks[0].regions[0],r1=P.tracks[1].regions.find(x=>x.start===1);
      const b0=E.buffers.get(r0.audioId),b1=E.buffers.get(r1.audioId);
      return {l0:+r0.length.toFixed(3),l1:+r1.length.toFixed(3),ch0:b0.numberOfChannels,sr0:b0.sampleRate,ch1:b1.numberOfChannels,sr1:b1.sampleRate}}""")
    revisar('selección múltiple estira ambas regiones conservando mono/estéreo y 44.1/48 kHz',
            info == {'l0': 5.0, 'l1': 5.0, 'ch0': 2, 'sr0': 44100, 'ch1': 1, 'sr1': 48000}, info)
    pg.click('#undo'); pg.wait_for_timeout(350)
    revisar('↶ deshace la selección múltiple de un toque', pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)") == antes)

    # 4) Re-editar desde el original (sin degradar dos veces) y volver a 0 st / 100 %
    pg.evaluate("()=>{const S=__arcadia.S(),P=S.project;P.tracks[1].regions=[P.tracks[1].regions[0]];S.sel={trackId:P.tracks[1].id,regionId:'r1'};S.multi=[];__arcadia.render()}")
    pg.wait_for_timeout(250)
    a1 = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu_tono(pg); mover(pg, 'tn-semi', 4); mover(pg, 'tn-vel', 80); pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, a1)
    a2 = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu_tono(pg)
    pre = pg.evaluate("[document.querySelector('[data-range=\"tn-semi\"]').value, document.querySelector('[data-range=\"tn-vel\"]').value]")
    revisar('al volver a abrir muestra el tono y velocidad actuales', pre == ['4', '80'], pre)
    mover(pg, 'tn-semi', 2); mover(pg, 'tn-vel', 100); pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, a2)
    r_re = pg.evaluate("(()=>{const r=__arcadia.S().project.tracks[1].regions[0];return {origId:r.orig?.pieces?.[0]?.audioId,len:+r.length.toFixed(3),pitch:r.pitch}})()")
    revisar('re-editar parte del original y conserva su referencia limpia',
            r_re['origId'] == 'nota' and r_re['len'] == 4.0 and r_re['pitch']['semi'] == 2, r_re)
    a3 = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu_tono(pg); mover(pg, 'tn-semi', 0); mover(pg, 'tn-vel', 100); pg.click('[data-a="tn-ok"]'); esperar_cambio(pg, a3)
    r_back = pg.evaluate("(()=>{const r=__arcadia.S().project.tracks[1].regions[0];return {audioId:r.audioId,orig:!!r.orig,pitch:!!r.pitch,len:+r.length.toFixed(3)}})()")
    revisar('volver a 0 st y 100 % recupera directamente el audio original',
            r_back == {'audioId': 'nota', 'orig': False, 'pitch': False, 'len': 4.0}, r_back)

    # 5) Compatibilidad con proyecto viejo (orig sin campo rate)
    pg.evaluate("""()=>{const S=__arcadia.S(),t=S.project.tracks[1];
      t.regions=[{id:'old1',audioId:'st44',name:'Voz · Univerb',start:2,offset:0.5,length:2,orig:{t0:1.5,pieces:[{audioId:'nota',name:'Vieja',start:1.5,offset:0,length:4}]}}];
      S.sel={trackId:t.id,regionId:'old1'};S.multi=[];__arcadia.render()}""")
    pg.wait_for_timeout(250)
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()")
    pg.click('[data-act="more"]'); pg.click('[data-more="nofx"]'); pg.wait_for_timeout(350)
    r_old = pg.evaluate("__arcadia.S().project.tracks[1].regions.map(r=>[r.name,r.audioId,+r.start.toFixed(2),+r.offset.toFixed(2),+r.length.toFixed(2)])")
    revisar('regiones guardadas antes de v0.68 (sin rate) se restauran igual', r_old == [['Vieja', 'nota', 2, 0.5, 2]], r_old)

    # 6) Pantalla angosta (360 px): nada se corta ni se sale de los lados
    pg.set_viewport_size({'width': 360, 'height': 740}); pg.wait_for_timeout(300)
    menu_tono(pg)
    pg.screenshot(path=captura('tono_region_360.png'))
    fit360 = pg.evaluate("""()=>{const b=document.querySelector('.sheet-body');const okX=b.scrollWidth<=b.clientWidth+1;
      const btns=[...b.querySelectorAll('button')].filter(x=>x.offsetParent);
      const inside=btns.every(x=>{const r=x.getBoundingClientRect();return r.left>=0&&r.right<=360.5});return {okX,inside,sw:b.scrollWidth,cw:b.clientWidth}}""")
    revisar('en pantalla angosta (360 px) nada se desborda ni se corta', fit360['okX'] and fit360['inside'], fit360)

    b.close()
terminar(errs)
