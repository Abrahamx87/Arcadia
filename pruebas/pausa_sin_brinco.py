import sys,json
from playwright.sync_api import sync_playwright
LAT=float(sys.argv[1]) if len(sys.argv)>1 else 0.4
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""LAT=>{const E=__arcadia.engine;const orig=E.heardTime.bind(E);E.heardTime=(n)=>orig(n)-LAT;
      window.__log=[];const t0=performance.now();const f=()=>{__log.push([+((performance.now()-t0)/1000).toFixed(2),document.querySelector('#t-now').textContent,E.playing?1:0,+E.startPos.toFixed(2)]);requestAnimationFrame(f)};f()}""",LAT)
    pg.click('#play'); pg.wait_for_timeout(2000); pg.click('#play'); pg.wait_for_timeout(1500); pg.click('#play'); pg.wait_for_timeout(1500); pg.click('#play'); pg.wait_for_timeout(800)
    log=pg.evaluate('__log'); last=None
    for r in log:
        if r[1]!=last or r is log[-1]: print(r); last=r[1]
    print('errores',errs); b.close()
