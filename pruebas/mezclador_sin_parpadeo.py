# Picarle a S o M con el mezclador recién abierto no debe volver a meter las tarjetas (video de Abraham, 29 dic 2026).
# Uso: python3 pruebas/correr.py mezclador_sin_parpadeo
from PIL import Image
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    # 9 pistas, como en su proyecto
    pg.evaluate("""(()=>{const S=__arcadia.S(),T=S.project.tracks;while(T.length<9)T.push({...T[T.length%4],id:'x'+T.length,regions:[]});
      T[3].volume=Math.pow(10,-10.6/20);T[1].volume=Math.pow(10,-30.6/20);__arcadia.render()})()""")
    if pg.evaluate("__arcadia.S().mixerOpen"): pg.click('#open-mixer'); pg.wait_for_timeout(900)
    # Todo dentro de la página, para picar justo a los 560 ms: la tarjeta 1 ya llegó, pero la animación no ha terminado
    prueba="""async(sel)=>{const w=ms=>new Promise(r=>setTimeout(r,ms));const card=()=>document.querySelector('.mix-card');
      document.querySelector('#open-mixer').click();await w(560);const antes=card(),x0=antes.getBoundingClientRect().left;
      document.querySelector(sel).click();let min=0;for(let i=0;i<20;i++){await new Promise(requestAnimationFrame);min=Math.min(min,card().getBoundingClientRect().left-x0)}
      const r={salto:Math.round(min),misma:antes===card(),on:document.querySelector(sel).classList.contains('on')};
      await w(700);document.querySelector(sel).click();await w(100);r.off=!document.querySelector(sel).classList.contains('on');r.misma2=antes===card();
      document.querySelector('#open-mixer').click();await w(900);return r}"""
    for n,sel in (('S','[data-ms]'),('M','[data-mm]')):
        r=pg.evaluate(prueba,sel); revisar(f'{n} no mueve las tarjetas', r['salto']>-3, r)
        revisar(f'{n} prende y apaga sin rehacer las tarjetas', r['on'] and r['off'] and r['misma'] and r['misma2'], r)
    pg.click('#open-mixer'); pg.wait_for_timeout(1000)
    # deshacer también regresa la bolita y el número
    pg.evaluate("(()=>{const i=document.querySelector('[data-mvol]');i.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));i.value=0.3;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))})()")
    pg.wait_for_timeout(200); lee="[+document.querySelector('[data-mvol]').value,document.querySelector('.mc-db').textContent,__arcadia.S().project.tracks[0].volume]"
    a=pg.evaluate(lee); pg.click('#undo'); pg.wait_for_timeout(300); d=pg.evaluate(lee)
    revisar('deshacer regresa la bolita y su número', a[0]==.3 and abs(d[0]-d[2])<.002 and d[0]!=.3 and d[1]!=a[1], (a,d))
    anchos=pg.evaluate("[...document.querySelectorAll('.mc-db')].map(e=>[e.textContent,Math.round(e.getBoundingClientRect().width)])")
    revisar('los números caben en la bolita (34 px), con espacio para letra grande del celular', all(x[1]<=27 for x in anchos), anchos)
    pg.screenshot(path=captura('mezclador_sin_parpadeo.png'))
    # la bolita se mide en la imagen: antes se daba por hecho que medía 34 px y en realidad medía 22
    pg.evaluate("document.querySelectorAll('.mc-db').forEach(e=>e.style.visibility='hidden')")
    s=pg.locator('.mc-vol').first.bounding_box(); pg.screenshot(path=captura('bolita.png'),clip={'x':s['x'],'y':s['y']+s['height']/2+4,'width':s['width'],'height':1})
    im=Image.open(captura('bolita.png')).convert('RGB'); blancos=sum(1 for x in range(im.width) if min(im.getpixel((x,0)))>245)/2
    revisar('la bolita mide 34 px de verdad', 31<=blancos<=35, blancos)
    b.close()
terminar(errs)
