from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); ctx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    S="__arcadia.S()"
    info=lambda i: pg.evaluate(f"{S}.project.tracks[{i}].regions.slice().sort((a,b)=>a.start-b.start).map(r=>r.start.toFixed(2)+'→'+(r.start+r.length).toFixed(2)+(r.gain&&Math.abs(r.gain-1)>1e-6?' '+(20*Math.log10(r.gain)).toFixed(1)+'dB':'')+(r.fadeIn?' fi'+r.fadeIn:'')+(r.fadeOut?' fo'+r.fadeOut:'')).join(', ')")
    # dividir la pista 1 en 3 regiones para probar
    pg.evaluate(f"(()=>{{const t={S}.project.tracks[1];const r=t.regions[0];const L=r.length;r.length=4;t.regions.push({{...r,id:'b',start:6,offset:6,length:3}},{{...r,id:'c',start:11,offset:11,length:4}});{S}.sel={{trackId:t.id,regionId:r.id}};{S}.pps=18;__arcadia.render()}})()")
    pg.wait_for_timeout(300)
    revisar('el menú espera a que toques el botón', not pg.is_visible('#rmenu') and pg.is_visible('#menu-pill'))
    pg.click('#menu-pill'); pg.wait_for_timeout(300)
    revisar('el botón abre el menú', pg.is_visible('#rmenu') and not pg.is_visible('#editbar'))
    mb=pg.locator('#rmenu').bounding_box(); rb=pg.locator(f'[data-region="{pg.evaluate(S+".sel.regionId")}"]').bounding_box()
    revisar('el menú no tapa la región', round(mb['y']+mb['height']) <= round(rb['y']) or mb['y']>=rb['y']+rb['height'])
    pg.screenshot(path=captura('menu_ganancia_fade_m1.png'))
    # ⋮ → Ganancia
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.wait_for_timeout(200)
    print('menú ⋮:', pg.locator('#rmore button').all_inner_texts())
    pg.screenshot(path=captura('menu_ganancia_fade_m2.png'))
    pg.click('[data-more="gain"]'); pg.wait_for_timeout(300)
    revisar('abre el panel de ganancia', pg.is_visible('#rpanel') and not pg.is_visible('#rmenu'))
    # escribir -6.8
    pg.click('#rp-val'); pg.keyboard.press('Control+A'); pg.keyboard.type('-6,8'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    revisar('se puede escribir -6,8', pg.inner_text('#rp-val')=='−6.8 dB', pg.inner_text('#rp-val'))
    pg.click('[data-step="-0.1"]'); pg.wait_for_timeout(100); revisar('−0.1 baja una décima', pg.inner_text('#rp-val')=='−6.9 dB', pg.inner_text('#rp-val'))
    # rueda: arrastrar 36px a la izquierda = +1 dB
    wb=pg.locator('#rp-wheel').bounding_box(); cx=wb['x']+wb['width']/2; cy=wb['y']+wb['height']/2
    pg.mouse.move(cx,cy); pg.mouse.down(); pg.mouse.move(cx-36,cy,steps=6); pg.mouse.up(); pg.wait_for_timeout(100)
    revisar('la rueda sube 1 dB', pg.inner_text('#rp-val')=='−5.9 dB', pg.inner_text('#rp-val'))
    pg.click('[data-set="-3"]'); print('chip −3 →', pg.inner_text('#rp-val'))
    pg.screenshot(path=captura('menu_ganancia_fade_m3.png'))
    pg.click('#rp-ok'); pg.wait_for_timeout(300); revisar('guarda la ganancia', info(1).startswith('0.00→4.00 -3.0dB,'), info(1))
    pg.click('#undo'); pg.wait_for_timeout(200); revisar('deshacer la quita', 'dB' not in info(1), info(1)); pg.click('#redo'); pg.wait_for_timeout(200)
    # Fade
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.click('[data-more="fade"]'); pg.wait_for_timeout(300)
    pg.click('[data-set="0.5"]'); pg.click('[data-side="out"]'); pg.click('[data-set="1"]'); pg.wait_for_timeout(200)
    print('fade:', pg.inner_text('#rp-in'), pg.inner_text('#rp-out'))
    pg.screenshot(path=captura('menu_ganancia_fade_m4.png'))
    pg.click('#rp-ok'); pg.wait_for_timeout(300); revisar('guarda los dos fades', '-3.0dB fi0.5 fo1' in info(1), info(1)); revisar('dibuja los dos fades', pg.evaluate("document.querySelectorAll('.r-fade').length")==2)
    # selección múltiple: dejar presionadas b y c
    for rid in ['b','c']:
        bb=pg.locator(f'[data-region="{rid}"]').bounding_box()
        pg.mouse.move(bb['x']+bb['width']/2, bb['y']+bb['height']/2); pg.mouse.down(); pg.wait_for_timeout(600); pg.mouse.up(); pg.wait_for_timeout(250)
    revisar('selecciona dos regiones', pg.evaluate(f"{S}.multi").__len__()==2 and pg.inner_text('.rm-count').strip()=='2')
    pg.screenshot(path=captura('menu_ganancia_fade_m5.png'))
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.wait_for_timeout(200); print('⋮ con varias:', pg.locator('#rmore button').all_inner_texts())
    pg.click('[data-more="join"]'); pg.wait_for_timeout(1500)
    revisar('une las dos regiones', info(1)=='0.00→9.00, 11.00→15.00, 20.00→40.00', info(1))
    b.close()
terminar(errs)
