# La línea blanca debe moverse aunque Android falle: reloj de salida trabado, retraso absurdo o sin cuadros de animación.
from playwright.sync_api import sync_playwright
from _comun import URL, revisar, terminar
CASES={
 'normal': "",
 'reloj trabado': "const real=c.getOutputTimestamp.bind(c);const fz=c.currentTime+0.05;c.getOutputTimestamp=()=>({contextTime:fz,performanceTime:performance.now()});",
 'retraso absurdo (10 s)': "Object.defineProperty(c,'outputLatency',{get:()=>10});",
 'sin cuadros de animación': "window.__noRaf=1;",
}
todos=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required'])
    for name,js in CASES.items():
        pg=b.new_page(viewport={'width':412,'height':900})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
        pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
        pg.evaluate("()=>{const c=__arcadia.engine.ensure();"+js+"}")
        pg.click('#play')
        if name.startswith('sin'): pg.evaluate("()=>{window.requestAnimationFrame=()=>0}")
        pg.wait_for_timeout(2500)
        t=pg.locator('#t-now').inner_text(); x=pg.evaluate("getComputedStyle(document.querySelector('#tl-inner')||document.body).transform")
        pg.click('#play'); pg.wait_for_timeout(300)
        revisar(f'{name}: la línea avanza', 1.7<=float(t.split(':')[1])<=3.1, f'{t} tras 2.5 s'); todos+=errs
        pg.close()
    b.close()
terminar(todos)
