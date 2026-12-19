from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""(()=>{const S=__arcadia.S(),E=__arcadia.engine;const sr=44100,n=sr*3;
      const buf=new AudioBuffer({length:n,numberOfChannels:1,sampleRate:sr});const d=buf.getChannelData(0);for(let i=0;i<n;i++)d[i]=0.5*Math.sin(i*2*Math.PI*220/sr);
      E.registerBuffer('tone',buf);const t=S.project.tracks[3];t.regions=[{id:'v1',audioId:'tone',name:'Voz',start:1,offset:0,length:3,gain:1}];
      S.sel={trackId:t.id,regionId:'v1'};S.pps=30;__arcadia.render();document.querySelector('#timeline').scrollLeft=0})()""")
    pg.wait_for_timeout(500)
    h=pg.locator('[data-fadeh="in"]'); print('agarraderas:', pg.locator('[data-fadeh]').count())
    bb=h.bounding_box(); x,y=bb['x']+bb['width']/2, bb['y']+bb['height']/2
    pg.mouse.move(x,y); pg.mouse.down(); 
    for i in range(1,11): pg.mouse.move(x+i*4,y); pg.wait_for_timeout(16)
    pg.screenshot(path='/tmp/t51/fade_drag.png'); pg.mouse.up(); pg.wait_for_timeout(300)
    r=pg.evaluate("(()=>{const r=__arcadia.S().project.tracks[3].regions[0];return [r.fadeIn,r.fadeInShape]})()"); print('fade in tras arrastrar:', r)
    hb=pg.locator('[data-fadeh="out"]').bounding_box(); x,y=hb['x']+hb['width']/2, hb['y']+hb['height']/2
    pg.mouse.move(x,y); pg.mouse.down()
    for i in range(1,16): pg.mouse.move(x-i*3,y); pg.wait_for_timeout(16)
    pg.mouse.up(); pg.wait_for_timeout(300)
    # panel: curva natural en la salida
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.click('[data-more="fade"]'); pg.wait_for_timeout(300)
    pg.click('[data-side="out"]'); pg.click('[data-shape="natural"]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/t51/fade_panel.png')
    pg.click('#rp-ok'); pg.wait_for_timeout(300)
    r=pg.evaluate("(()=>{const r=__arcadia.S().project.tracks[3].regions[0];return [r.fadeIn,r.fadeInShape,r.fadeOut,r.fadeOutShape]})()"); print('después del panel:', r)
    # sonido: medir ganancia real a mitad del fade de entrada con renderMix
    g=pg.evaluate("""(async()=>{const m=await import('./js/engine.js');const r=__arcadia.S().project.tracks[3].regions[0];
      return {mitadEntrada:+m.fadeAt(r,r.fadeIn/2).toFixed(3),cuartoEntrada:+m.fadeAt(r,r.fadeIn/4).toFixed(3),mitadSalida:+m.fadeAt(r,r.length-r.fadeOut/2).toFixed(3),noventaSalida:+m.fadeAt(r,r.length-r.fadeOut*0.1).toFixed(3)}})()""")
    print('ganancia (suave: mitad 0.5, cuarto 0.146 | natural: mitad salida 0.25, al 90% 0.01):', g)
    # efecto + quitar efectos
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.click('[data-more="entrecortado"]'); pg.wait_for_timeout(2500)
    print('tras efecto:', pg.evaluate("__arcadia.S().project.tracks[3].regions.map(r=>r.name+' '+r.start+'+'+r.length.toFixed(2))"))
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); print('⋮ tiene Quitar efectos:', pg.locator('[data-more="nofx"]').count())
    pg.click('[data-more="nofx"]'); pg.wait_for_timeout(400)
    print('tras quitar:', pg.evaluate("__arcadia.S().project.tracks[3].regions.map(r=>[r.name,r.audioId,r.start,r.offset,+r.length.toFixed(3),r.fadeIn,r.fadeOut,r.fadeOutShape])"))
    # efecto, mover, cortar y quitar en un pedazo
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.click('[data-more="entrecortado"]'); pg.wait_for_timeout(2500)
    pg.evaluate("""(()=>{const S=__arcadia.S();const t=S.project.tracks[3];const r=t.regions[0];r.start+=0.5;const L={...JSON.parse(JSON.stringify(r)),length:1.2},R={...JSON.parse(JSON.stringify(r)),id:'zz',start:r.start+1.2,offset:1.2,length:r.length-1.2};t.regions=[L,R];S.sel={trackId:t.id,regionId:'zz'};__arcadia.render()})()""")
    pg.wait_for_timeout(300); pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()"); pg.click('[data-act="more"]'); pg.click('[data-more="nofx"]'); pg.wait_for_timeout(400)
    print('movida+cortada, quitar del pedazo derecho:', pg.evaluate("__arcadia.S().project.tracks[3].regions.map(r=>[r.name,r.audioId,+r.start.toFixed(3),+r.offset.toFixed(3),+r.length.toFixed(3)])"))
    print('errores', errs); b.close()
