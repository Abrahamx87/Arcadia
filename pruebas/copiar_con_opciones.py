# Botón Copiar: recuadro con «justo abajo» / «elegir dónde», y «Pegar» junto al dedo (toques reales de pantalla táctil).
# Uso: python3 -m http.server 8765 (en la raíz) y luego python3 pruebas/copiar_con_opciones.py
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True,is_mobile=True).new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.tap(); pg.wait_for_timeout(1500)
    info=lambda: pg.evaluate("__arcadia.S().project.tracks.map(t=>t.name+': '+t.regions.slice().sort((a,b)=>a.start-b.start).map(r=>r.name+' '+r.start.toFixed(2)+'→'+(r.start+r.length).toFixed(2)).join(', '))")
    # pedacito de 1.5 s en la pista 1; pistas 2 y 3 vacías
    pg.evaluate("(()=>{const S=__arcadia.S(),T=S.project.tracks;const r=T[0].regions[0];T[0].regions=[{...r,id:'frag',start:1,offset:1,length:1.5,name:'Frag'}];T[1].regions=[];T[2].regions=[];T[3].regions=[];S.sel={trackId:T[0].id,regionId:'frag'};S.pps=60;__arcadia.engine.startPos=1;__arcadia.render();document.querySelector('#timeline').scrollLeft=60})()")
    pg.wait_for_timeout(300)
    def abrir():
        if not pg.evaluate("__arcadia.S().menuOpen"): pg.tap('#menu-pill')
        pg.wait_for_timeout(250); pg.tap('[data-act="copy"]'); pg.wait_for_timeout(250)
    abrir(); print('recuadro:', pg.locator('#rmore button').all_inner_texts()); pg.screenshot(path='/tmp/v60/a.png')
    pg.tap('[data-act="copy"]'); print('segundo toque lo cierra:', not pg.is_visible('#rmore')); pg.tap('[data-act="more"]'); pg.tap('[data-act="copy"]')
    print('de ⋮ a copiar cambia:', pg.locator('#rmore button').count()==2)
    pg.tap('[data-more="copydown"]'); pg.wait_for_timeout(300); print('ABAJO', info())
    pg.tap('#undo'); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{const S=__arcadia.S();S.sel={trackId:S.project.tracks[0].id,regionId:'frag'};__arcadia.render()})()")
    abrir(); pg.tap('[data-more="copyfree"]'); pg.wait_for_timeout(400)
    print('copiado; nada pegado aún:', info()[1:3], '| menú cerrado:', not pg.is_visible('#rmenu')); pg.screenshot(path='/tmp/v60/b.png')
    # mover la canción con el dedo → línea en otro tiempo
    pg.mouse.move(300,650); pg.mouse.wheel(180,0); pg.wait_for_timeout(500)
    pos=pg.evaluate("__arcadia.engine.position"); print('línea en', round(pos,2))
    lane=lambda i: pg.locator('.track-row').nth(i).bounding_box()
    r=lane(2); pg.touchscreen.tap(330,r['y']+r['height']/2); pg.wait_for_timeout(300)
    print('botón junto al dedo:', pg.is_visible('#paste-bub'), pg.inner_text('#paste-bub')); pg.screenshot(path='/tmp/v60/c.png')
    pg.tap('#paste-bub'); pg.wait_for_timeout(300); print('PEGADO', info()); pg.screenshot(path='/tmp/v60/d.png')
    s=pg.evaluate("__arcadia.S().project.tracks[2].regions[0].start"); print('empieza en la línea:', abs(s-pos)<0.02)
    # espacio vacío de abajo → pista nueva
    r=lane(3); y=r['y']+r['height']+70; pg.touchscreen.tap(330,y); pg.wait_for_timeout(300); print(pg.inner_text('#paste-bub'))
    pg.touchscreen.tap(330,y+60); pg.wait_for_timeout(300); pg.tap('#paste-bub'); pg.wait_for_timeout(300); print('NUEVA', info())
    pg.tap('#undo'); pg.wait_for_timeout(300); print('deshacer:', len(info()),'pistas')
    pg.tap('#paste-x'); r=lane(1); pg.touchscreen.tap(330,r['y']+r['height']/2); pg.wait_for_timeout(300); print('sin nada copiado no sale:', not pg.is_visible('#paste-bub'))
    print('errores', errs); b.close()
