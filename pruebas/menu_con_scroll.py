from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("(()=>{const S=__arcadia.S();const t=S.project.tracks[2];S.sel={trackId:t.id,regionId:t.regions[0].id};__arcadia.engine.startPos=4;__arcadia.render();document.querySelector('#timeline').scrollLeft=4*S.pps})()"); pg.wait_for_timeout(400)
    pg.click('#menu-pill'); pg.wait_for_timeout(300)
    rid=pg.evaluate("__arcadia.S().sel.regionId")
    def rects(): return pg.locator('#rmenu').bounding_box(), pg.locator(f'[data-region="{rid}"]').bounding_box()
    m0,r0=rects(); pg.screenshot(path='/tmp/n1.png')
    for dx in (60,120,400):
        pg.evaluate(f"document.querySelector('#timeline').scrollLeft+={dx}")
        m,r=rects()   # sin esperar cuadros: se lee justo después del scroll
        print(f'scroll +{dx}: región se movió {round(r["x"]-r0["x"])} px, menú {round(m["x"]-m0["x"])} px, menú dentro de pantalla: {m["x"]>=0 and m["x"]+m["width"]<=412}')
        m0,r0=m,r
    pg.screenshot(path='/tmp/n2.png')
    print('errores', errs); b.close()
