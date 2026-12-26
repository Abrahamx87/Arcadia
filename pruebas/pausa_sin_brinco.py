import sys,json
from playwright.sync_api import sync_playwright
from _comun import URL, cerca, revisar, terminar
LAT=float(sys.argv[1]) if len(sys.argv)>1 else 0.4
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""LAT=>{const E=__arcadia.engine;const orig=E.heardTime.bind(E);E.heardTime=(n)=>orig(n)-LAT;
      window.__log=[];const t0=performance.now();const f=()=>{__log.push([+((performance.now()-t0)/1000).toFixed(2),document.querySelector('#t-now').textContent,E.playing?1:0,+E.startPos.toFixed(2)]);requestAnimationFrame(f)};f()}""",LAT)
    pg.click('#play'); pg.wait_for_timeout(2000); pg.click('#play'); pg.wait_for_timeout(1500); pg.click('#play'); pg.wait_for_timeout(1500); pg.click('#play'); pg.wait_for_timeout(800)
    log=pg.evaluate('__log')
    seg=lambda x: int(x.split(':')[0])*60+float(x.split(':')[1])
    brincos=[]
    for a,z in zip(log,log[1:]):
        d=seg(z[1])-seg(a[1]); cuadro=z[0]-a[0]     # lo que avanzó la línea contra lo que tardó el cuadro
        if d<-0.051 or d>cuadro+0.151: brincos.append((a,z))
    revisar('la línea nunca brinca al pausar ni al seguir', not brincos, brincos[:3] or f'{len(log)} cuadros')
    revisar('termina donde acabó el sonido', cerca(seg(log[-1][1]),log[-1][3],0.15), f'línea {log[-1][1]}, sonido {log[-1][3]} s')
    b.close()
terminar(errs)
