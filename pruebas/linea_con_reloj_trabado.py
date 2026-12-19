from playwright.sync_api import sync_playwright
import sys
MODE=sys.argv[1]
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""M=>{const c=__arcadia.engine.ensure();const real=c.getOutputTimestamp.bind(c);const frozen=c.currentTime+0.05;
      c.getOutputTimestamp=()=>{const r=real();
        if(M==='trabado')return {contextTime:frozen,performanceTime:performance.now()};   // reloj trabado, hora fresca
        if(M==='viejo')return {contextTime:frozen,performanceTime:performance.now()-5000};
        return r;}}""",MODE)
    pg.click('#play'); pg.wait_for_timeout(2000)
    t=pg.locator('#t-now').inner_text(); pg.click('#play')
    print(MODE,'→ tras 2 s sonando la línea marca:',t,'| errores',errs); b.close()
