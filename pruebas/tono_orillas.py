# Después de cambiar el tono, los pedazos vecinos comparten un mismo audio y se pueden jalar más allá de su corte. Al volver a
# cambiar el tono, regresar a 0 o quitar efectos, cada golpe debe seguir cayendo en su lugar. Las orillas se arrastran de verdad.
from playwright.sync_api import sync_playwright
from _comun import URL, revisar, terminar

GOLPES = [1, 2.5, 4, 5.5, 7]
PREPARAR = """async (previo) => {const S=__arcadia.S(),E=__arcadia.engine,P=S.project,sr=48000,b=new AudioBuffer({length:sr*8,numberOfChannels:1,sampleRate:sr}),d=b.getChannelData(0);
 let s=5;const z=()=>(s=(s*16807)%2147483647)/1073741823.5-1;
 for(const t of [1,2.5,4,5.5,7])for(let i=0;i<2400;i++)d[Math.round(t*sr)+i]+=0.8*z()*Math.exp(-i/350);
 const W=(await import('./js/engine.js')).encodeWavFloat;E.registerBuffer('gol',b);await __arcadia.store.saveAudio('gol',W(b),'g');
 let id='gol',extra={};
 if(previo){const c=new AudioBuffer({length:sr*8,numberOfChannels:1,sampleRate:sr});c.copyToChannel(d.map(x=>x*0.7),0);E.registerBuffer('fx',c);await __arcadia.store.saveAudio('fx',W(c),'fx');
  id='fx';extra={orig:{t0:0,pieces:[{audioId:'gol',name:'G',start:0,offset:0,length:8,gain:1}]}}}
 P.mastering=null;P.masterVolume=1;P.bpm=100;P.tracks.forEach(t=>{t.regions=[];t.effects=[];t.volume=1;t.pan=0;t.muted=false;t.solo=false});
 const r=()=>JSON.parse(JSON.stringify({audioId:id,name:'G',gain:1,...extra}));
 P.tracks[1].regions=[{...r(),id:'a',start:0,offset:0,length:3},{...r(),id:'b',start:3,offset:3,length:5}];
 S.sel={trackId:P.tracks[1].id,regionId:'b'};S.multi=[];S.menuOpen=false;S.pps=30;S.settings.snap=false;__arcadia.render();document.querySelector('#timeline').scrollLeft=0}"""
OIR = """async()=>{const d=(await __arcadia.engine.renderMix(__arcadia.S().project,48000)).getChannelData(0),o=[];let l=-1;
 for(let i=0;i<d.length;i++)if(Math.abs(d[i])>0.1&&i/48000-l>0.3){l=i/48000;o.push(+l.toFixed(3))}return o}"""
REG = "id=>{const r=__arcadia.S().project.tracks[1].regions.find(x=>x.id===id);return r&&{start:r.start,offset:r.offset,length:r.length,audio:r.audioId}}"
TODO = "JSON.stringify(__arcadia.S().project.tracks)"


def esperar(pg, antes):
    pg.wait_for_function("a=>JSON.stringify(__arcadia.S().project.tracks)!==a&&!document.querySelector('.busy')", arg=antes, timeout=60000)
    pg.wait_for_timeout(350)


def poner(pg, n, v):
    pg.evaluate("([n,v])=>{const e=document.querySelector(`[data-range=\"${n}\"]`);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", [n, v])


def cancion(pg, semi, vel):
    antes = pg.evaluate(TODO)
    pg.click('#menu'); pg.click('[data-a="tonocancion"]'); pg.wait_for_timeout(250)
    poner(pg, 'tc-semi', semi); poner(pg, 'tc-vel', vel); pg.click('[data-a="tc-ok"]'); esperar(pg, antes)


def elegir(pg, id):
    pg.evaluate("id=>{const S=__arcadia.S();S.sel={trackId:S.project.tracks[1].id,regionId:id};S.multi=[];S.menuOpen=false;__arcadia.render();document.querySelector('#timeline').scrollLeft=0}", id)
    pg.wait_for_timeout(300)


def menu(pg, id, op):
    elegir(pg, id); pg.click('#menu-pill'); pg.click('[data-act="more"]'); pg.click(f'[data-more="{op}"]'); pg.wait_for_timeout(300)


def region(pg, id, semi, vel):
    antes = pg.evaluate(TODO); menu(pg, id, 'tono')
    poner(pg, 'tn-semi', semi); poner(pg, 'tn-vel', vel); pg.click('[data-a="tn-ok"]'); esperar(pg, antes)


def quitar(pg, id):
    antes = pg.evaluate(TODO); menu(pg, id, 'nofx'); esperar(pg, antes)


def jalar(pg, id, lado, px):
    elegir(pg, id)
    c = pg.locator(f'[data-region="{id}"] [data-trim="{lado}"]').bounding_box()
    x, y = c['x'] + c['width'] / 2, c['y'] + c['height'] / 2
    pg.mouse.move(x, y); pg.mouse.down()
    for i in range(1, 13):
        pg.mouse.move(x + px * i / 12, y); pg.wait_for_timeout(16)
    pg.mouse.up(); pg.wait_for_timeout(300)


def en_su_lugar(pg, que, vel=1, golpes=GOLPES):
    oido, debe = pg.evaluate(OIR), [t / vel for t in golpes]
    revisar(que, len(oido) == len(debe) and all(abs(a - b) <= 0.02 for a, b in zip(oido, debe)), '' if len(oido) == len(debe) and all(abs(a - b) <= 0.02 for a, b in zip(oido, debe)) else f'suena en {oido}, debe {debe}')


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); pg = b.new_page(viewport={'width': 412, 'height': 900})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    for previo in (False, True):
        con = 'con efecto previo' if previo else 'sin efectos'
        for v1, v2 in ((100, 100), (80, 125), (125, 100)):
            caso = f'{con}, {v1} % y {v2} %'
            for id, lado, px in (('b', 'l', -36), ('a', 'r', 40)):   # crecer hacia el audio del vecino
                quien = 'segundo pedazo hacia la izquierda' if id == 'b' else 'primer pedazo hacia la derecha'
                pg.evaluate(PREPARAR, previo); pg.wait_for_timeout(200)
                cancion(pg, 2, v1); antes = pg.evaluate(REG, id); jalar(pg, id, lado, px); d = pg.evaluate(REG, id)
                crecio = d['length'] - antes['length']
                revisar(f'{caso}: la orilla sí creció ({quien})', crecio > 0.5, round(crecio, 2))
                en_su_lugar(pg, f'{caso}: al jalar no se mueve nada', v1 / 100)
                cancion(pg, 1, v2); f = pg.evaluate(REG, id)
                en_su_lugar(pg, f'{caso}: al reajustar la canción, cada golpe en su lugar', v1 * v2 / 1e4)
                revisar(f'{caso}: el pedazo conserva su largo', abs(f['length'] - d['length'] / (v2 / 100)) < 0.003, [round(d['length'], 3), round(f['length'], 3)])
        # quitar efectos después de crecer: el pedazo completo del original, en una sola región y con sus golpes
        pg.evaluate(PREPARAR, previo); cancion(pg, 2, 100); jalar(pg, 'b', 'l', -36); d = pg.evaluate(REG, 'b')
        quitar(pg, 'b'); en_su_lugar(pg, f'{con}: quitar efectos deja cada golpe en su lugar')
        r = pg.evaluate("()=>__arcadia.S().project.tracks[1].regions.filter(r=>r.audioId==='gol').map(r=>[r.start,r.offset,r.length])")
        revisar(f'{con}: vuelve el pedazo completo del original', len(r) == 1 and abs(r[0][0] - d['start']) < 0.003 and abs(r[0][1] - d['offset']) < 0.003 and abs(r[0][2] - d['length']) < 0.003, r)
        # solo ese pedazo: subir más, volver a 0 y quitar
        pg.evaluate(PREPARAR, previo); cancion(pg, 2, 100); jalar(pg, 'b', 'l', -36)
        region(pg, 'b', 5, 100); en_su_lugar(pg, f'{con}: tono solo en el pedazo que creció')
        region(pg, 'b', 0, 100); en_su_lugar(pg, f'{con}: de vuelta a 0 y 100 %')
        revisar(f'{con}: 0 y 100 % regresa el audio de antes del tono', pg.evaluate(REG, 'b')['audio'] == ('fx' if previo else 'gol'))
        # encoger, y encoger + crecer
        pg.evaluate(PREPARAR, previo); cancion(pg, 2, 100); jalar(pg, 'b', 'l', 24); cancion(pg, 1, 100)
        en_su_lugar(pg, f'{con}: encoger la orilla y reajustar'); jalar(pg, 'b', 'r', -36); cancion(pg, 1, 100)
        en_su_lugar(pg, f'{con}: encoger también el final', golpes=GOLPES if pg.evaluate(REG, 'b')['start'] + pg.evaluate(REG, 'b')['length'] > 7.05 else GOLPES[:-1])
    # cada pedazo por separado, luego juntos, luego jalar y quitar
    pg.evaluate(PREPARAR, False); region(pg, 'a', 2, 100); region(pg, 'b', 2, 100); cancion(pg, 1, 100); jalar(pg, 'b', 'l', -36)
    cancion(pg, 1, 100); en_su_lugar(pg, 'primero por separado y luego la canción'); quitar(pg, 'b')
    en_su_lugar(pg, 'primero por separado y luego la canción: quitar efectos')
    # el fade original regresa con el pedazo
    pg.evaluate(PREPARAR, False); pg.evaluate("()=>{const r=__arcadia.S().project.tracks[1].regions[1];r.fadeIn=0.4;r.gain=0.8;__arcadia.render()}")
    cancion(pg, 2, 80); quitar(pg, 'b')
    r = pg.evaluate("()=>{const r=__arcadia.S().project.tracks[1].regions.find(x=>x.audioId==='gol');return [r.offset,r.length,r.fadeIn,r.gain]}")
    revisar('quitar efectos conserva el fade y la ganancia', all(abs(x - y) < 0.003 for x, y in zip(r, [3, 5, 0.4, 0.8])), r)
    b.close()
terminar(errs)
