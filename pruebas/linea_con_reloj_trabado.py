from playwright.sync_api import sync_playwright
from _comun import URL, revisar, terminar
todos=[]
with sync_playwright() as p:
  for MODE in ('trabado','viejo'):
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""M=>{const c=__arcadia.engine.ensure();const real=c.getOutputTimestamp.bind(c);const frozen=c.currentTime+0.05;
      c.getOutputTimestamp=()=>{const r=real();
        if(M==='trabado')return {contextTime:frozen,performanceTime:performance.now()};   // reloj trabado, hora fresca
        if(M==='viejo')return {contextTime:frozen,performanceTime:performance.now()-5000};
        return r;}}""",MODE)
    pg.click('#play'); pg.wait_for_timeout(2000)
    t=pg.locator('#t-now').inner_text(); pg.click('#play')
    revisar(f'reloj {MODE}: la línea sigue avanzando', 1.2<=float(t.split(':')[1])<=2.6, t); todos+=errs; b.close()
terminar(todos)
