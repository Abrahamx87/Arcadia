# Botón Copiar: recuadro con «justo abajo» / «elegir dónde», y «Pegar» junto al dedo (toques reales de pantalla táctil).
# Uso: python3 pruebas/correr.py copiar_con_opciones  (levanta el servidor solo)
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True,is_mobile=True).new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.tap(); pg.wait_for_timeout(1500)
    info=lambda: pg.evaluate("__arcadia.S().project.tracks.map(t=>t.name+': '+t.regions.slice().sort((a,b)=>a.start-b.start).map(r=>r.name+' '+r.start.toFixed(2)+'→'+(r.start+r.length).toFixed(2)).join(', '))")
    # pedacito de 1.5 s en la pista 1; pistas 2 y 3 vacías
    pg.evaluate("(()=>{const S=__arcadia.S(),T=S.project.tracks;const r=T[0].regions[0];T[0].regions=[{...r,id:'frag',start:1,offset:1,length:1.5,name:'Frag'}];T[1].regions=[];T[2].regions=[];T[3].regions=[];S.sel={trackId:T[0].id,regionId:'frag'};S.pps=60;__arcadia.engine.startPos=1;__arcadia.render();document.querySelector('#timeline').scrollLeft=60})()")
    pg.wait_for_timeout(300)
    def abrir():
        if not pg.evaluate("__arcadia.S().menuOpen"): pg.tap('#menu-pill')
        pg.wait_for_timeout(250); pg.tap('[data-act="copy"]'); pg.wait_for_timeout(250)
    abrir(); revisar('el recuadro da las dos opciones', pg.locator('#rmore button').count()==2); pg.screenshot(path=captura('copiar_con_opciones_a.png'))
    pg.tap('[data-act="copy"]'); revisar('el segundo toque lo cierra', not pg.is_visible('#rmore')); pg.tap('[data-act="more"]'); pg.tap('[data-act="copy"]')
    revisar('de ⋮ a copiar cambia', pg.locator('#rmore button').count()==2)
    pg.tap('[data-more="copydown"]'); pg.wait_for_timeout(300); revisar('«Poner justo abajo» copia en el mismo tiempo', info()[1]=='Bajo: Frag 1.00→2.50', info())
    pg.tap('#undo'); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{const S=__arcadia.S();S.sel={trackId:S.project.tracks[0].id,regionId:'frag'};__arcadia.render()})()")
    abrir(); pg.tap('[data-more="copyfree"]'); pg.wait_for_timeout(400)
    revisar('copiar todavía no pega nada', info()[1:3]==['Bajo: ','Acordes: '], info()[1:3]); revisar('el menú se cierra', not pg.is_visible('#rmenu')); pg.screenshot(path=captura('copiar_con_opciones_b.png'))
    # mover la canción con el dedo → línea en otro tiempo
    pg.mouse.move(300,650); pg.mouse.wheel(180,0); pg.wait_for_timeout(500)
    pos=pg.evaluate("__arcadia.engine.position"); print('línea en', round(pos,2))
    lane=lambda i: pg.locator('.track-row').nth(i).bounding_box()
    r=lane(2); pg.touchscreen.tap(330,r['y']+r['height']/2); pg.wait_for_timeout(300)
    revisar('sale «Pegar» junto al dedo', pg.is_visible('#paste-bub') and pg.inner_text('#paste-bub').strip()=='Pegar'); pg.screenshot(path=captura('copiar_con_opciones_c.png'))
    pg.tap('#paste-bub'); pg.wait_for_timeout(300); print('pegado:', info()); pg.screenshot(path=captura('copiar_con_opciones_d.png'))
    s=pg.evaluate("__arcadia.S().project.tracks[2].regions[0].start"); revisar('pega justo en la línea blanca', abs(s-pos)<0.02, f'{s:.3f} contra {pos:.3f}')
    # espacio vacío de abajo → pista nueva
    r=lane(3); y=r['y']+r['height']+70; pg.touchscreen.tap(330,y); pg.wait_for_timeout(300); revisar('abajo ofrece pista nueva', 'pista nueva' in pg.inner_text('#paste-bub'))
    pg.touchscreen.tap(330,y+60); pg.wait_for_timeout(300); pg.tap('#paste-bub'); pg.wait_for_timeout(300); revisar('crea la pista nueva con la copia', len(info())==5 and 'Frag' in info()[4], info()[4:])
    pg.tap('#undo'); pg.wait_for_timeout(300); revisar('deshacer quita la pista nueva', len(info())==4, len(info()))
    pg.tap('#paste-x'); r=lane(1); pg.touchscreen.tap(330,r['y']+r['height']/2); pg.wait_for_timeout(300); revisar('sin nada copiado no sale «Pegar»', not pg.is_visible('#paste-bub'))
    b.close()
terminar(errs)
