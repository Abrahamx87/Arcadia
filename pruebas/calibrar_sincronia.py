from playwright.sync_api import sync_playwright
from _comun import URL, cerca, revisar, terminar
import sys
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.click('#menu'); pg.wait_for_timeout(400)
    print('botón:', pg.locator('[data-a="calib"]').inner_text().replace('\n',' | '))
    pg.click('[data-a="calib"]'); pg.wait_for_timeout(500)
    for lat in (80, 150):
        r=pg.evaluate("""async (lat)=>{const ctx=__arcadia.engine.ctx||__arcadia.engine.ensure();await ctx.resume();const pad=document.querySelector('#calib-pad');
          const fire=()=>pad.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
          const t0=ctx.currentTime+1.0; fire();
          for(let k=0;k<20;k++){const target=t0+k*0.7+lat/1000+(Math.random()-0.5)*0.02;
            while(ctx.currentTime<target) await new Promise(r=>setTimeout(r,2)); fire();}
          await new Promise(r=>setTimeout(r,700));
          return [document.querySelector('#calib-res').innerText, __arcadia.S().settings.syncMs, Math.round(__arcadia.engine.reportedLatency()*1000)]}""", lat)
        revisar(f'con {lat} ms de retraso, la línea se corrige bien', cerca(r[1]+r[2],lat,20), f'ajuste {r[1]} + reportado {r[2]} ms')
    b.close()
terminar(errs)
