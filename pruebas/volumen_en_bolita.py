# El número de volumen (dB) va dentro de la bolita del mezclador y la sigue.
# Uso: python3 -m http.server 8765 (en la raíz) y luego python3 pruebas/volumen_en_bolita.py
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("(()=>{const t=__arcadia.S().project.tracks;t[0].volume=0;t[1].volume=1;t[2].volume=1.5;t[3].volume=Math.pow(10,-6.8/20)})()")
    if not pg.evaluate("__arcadia.S().mixerOpen"): pg.click('#open-mixer')
    else: pg.click('#open-mixer'); pg.click('#open-mixer')
    pg.wait_for_timeout(900)
    lee="""[...document.querySelectorAll('.mc-volw')].map(w=>{const i=w.querySelector('input'),e=w.querySelector(".mc-db"),n=e.getBoundingClientRect(),r=i.getBoundingClientRect();
      const c=r.left+17+(i.value/i.max)*(r.width-34);return [e.textContent,+(n.left+n.width/2-c).toFixed(1),Math.round(n.width)]})"""
    print('[número, desviación del centro px, ancho]:', pg.evaluate(lee))
    pg.screenshot(path='/tmp/bolita.png')
    s=pg.locator('.mc-vol').nth(1).bounding_box(); y=s['y']+s['height']/2
    pg.mouse.move(s['x']+17+(1/1.5)*(s['width']-34),y); pg.mouse.down(); pg.mouse.move(s['x']+s['width']*0.3,y,steps=8)
    pg.screenshot(path='/tmp/bolita_arrastre.png'); pg.mouse.up(); pg.wait_for_timeout(500)
    print('tras arrastrar:', pg.evaluate(lee)[1], pg.evaluate("__arcadia.S().project.tracks[1].volume"))
    print('errores', errs); b.close()
