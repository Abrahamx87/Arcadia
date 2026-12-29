# Edición en grupo (como BandLab): dejar presionado para sumar, dividir todas, mover y recortar todas a la vez.
# Uso: python3 pruebas/correr.py edicion_en_grupo
from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, cerca, abrir_menu, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("""(()=>{const S=__arcadia.S(),T=S.project.tracks;
      [0,1,2].forEach(i=>{const r=T[i].regions[0];T[i].regions=[{...r,id:'g'+i,start:i*0.5,offset:0,length:12-i*0.5,fadeIn:0,fadeOut:0}]});
      S.settings.snap=false;S.sel={trackId:null,regionId:null};S.multi=[];S.pps=60;__arcadia.engine.startPos=5;__arcadia.render();document.querySelector('#timeline').scrollLeft=300})()""")
    pg.wait_for_timeout(500)
    regs=lambda: pg.evaluate("__arcadia.S().project.tracks.slice(0,3).map(t=>t.regions.slice().sort((a,b)=>a.start-b.start).map(r=>[+r.start.toFixed(3),+(r.start+r.length).toFixed(3),+r.offset.toFixed(3)]))")
    fila=lambda i: pg.locator('.track-row').nth(i).bounding_box()
    # 1) dejar presionado: sale el círculo y se suman
    for i in range(3):
        f=fila(i); pg.mouse.move(330,f['y']+f['height']/2); pg.mouse.down(); pg.wait_for_timeout(300)
        if i==1: revisar('sale el círculo alrededor del dedo', pg.locator('#lp-ring').count()==1); pg.screenshot(path=captura('grupo_1.png'))
        pg.wait_for_timeout(350); pg.mouse.up(); pg.wait_for_timeout(800)
    revisar('el círculo se quita', pg.locator('#lp-ring').count()==0)
    revisar('quedan 3 seleccionadas, todas con bolitas', pg.locator('.r-knob.l').count()==3, pg.locator('.r-knob.l').count())
    # 2) dividir todas
    pos=pg.evaluate("__arcadia.engine.position")
    abrir_menu(pg); m=pg.locator('#rmenu').bounding_box(); f=fila(2)
    revisar('el menú no tapa ninguna de las seleccionadas', m['y']>=f['y']+f['height'] or m['y']+m['height']<=fila(0)['y'], m); pg.screenshot(path=captura('grupo_0.png'))
    pg.click('[data-act="split"]'); pg.wait_for_timeout(400)
    r=regs(); revisar('las 3 se dividen en la línea', all(len(t)==2 and cerca(t[0][1],pos,.002) and cerca(t[1][0],pos,.002) for t in r), r)
    sel=pg.evaluate("(()=>{const S=__arcadia.S();return S.project.tracks.flatMap(t=>t.regions).filter(r=>S.multi.includes(r.id)).map(r=>+r.start.toFixed(3))})()")
    revisar('quedan seleccionados los 3 pedazos de la derecha', len(sel)==3 and all(cerca(x,pos,.002) for x in sel), sel)
    pg.screenshot(path=captura('grupo_2.png'))
    # 3) mover juntas (1 s = 60 px)
    f=fila(2); y=f['y']+f['height']/2
    pg.mouse.move(300,y); pg.mouse.down(); pg.mouse.move(330,y,steps=4); pg.mouse.move(360,y,steps=4); pg.wait_for_timeout(60)
    revisar('la franja marca el lugar en todas las pistas', pg.locator('#drag-band').count()==1); pg.screenshot(path=captura('grupo_3.png'))
    pg.mouse.up(); pg.wait_for_timeout(400)
    r=regs(); revisar('las 3 se mueven lo mismo', all(cerca(t[1][0],pos+1,.02) and cerca(t[0][1],pos,.002) for t in r), r)
    revisar('la franja se quita', pg.locator('#drag-band').count()==0)
    # 4) recortar juntas: estirar hacia la izquierda destapa el audio y tapa lo de antes, sin encimar
    k=pg.locator('.r-knob.l').nth(1).bounding_box(); x=k['x']+k['width']/2; y=k['y']+k['height']/2
    antes=regs()
    pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x+20,y,steps=3); pg.mouse.move(x+45,y,steps=4); pg.wait_for_timeout(100)
    revisar('sale la rayita de corte', pg.locator('#drag-band.line').count()==1); pg.screenshot(path=captura('grupo_4.png'))
    pg.mouse.up(); pg.wait_for_timeout(400); r=regs()
    revisar('las 3 se recortan igual', all(cerca(t[1][0]-a[1][0],.75,.02) and cerca(t[1][2]-a[1][2],.75,.02) and t[1][1]==a[1][1] for t,a in zip(r,antes)), r)
    k=pg.locator('.r-knob.l').nth(1).bounding_box(); x=k['x']+k['width']/2
    pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x-60,y,steps=5); pg.mouse.move(x-135,y,steps=5); pg.mouse.up(); pg.wait_for_timeout(400); r=regs()
    revisar('al estirar sobre lo de antes no se enciman', all(t[0][1]<=t[1][0]+1e-3 for t in r) and all(cerca(t[1][0],pos-.5,.03) for t in r), r)
    # el tope lo pone la que tiene menos audio: siguen alineadas
    pg.evaluate("document.querySelector('#timeline').scrollLeft=0"); pg.wait_for_timeout(300)
    k=pg.locator('.r-knob.l').nth(0).bounding_box()
    revisar('siguen alineadas', len({t[1][0] for t in r})==1)
    # 5) deshacer paso por paso
    for _ in range(4): pg.click('#undo'); pg.wait_for_timeout(250)
    revisar('deshacer regresa todo', regs()==[[[0,12,0]],[[.5,12,0]],[[1,12,0]]], regs())
    # 6) una sola: sigue igual que antes
    pg.evaluate("(()=>{const S=__arcadia.S();S.multi=[];S.sel={trackId:S.project.tracks[0].id,regionId:'g0'};__arcadia.render()})()"); pg.wait_for_timeout(200)
    k=pg.locator('.r-knob.l').first.bounding_box(); x=k['x']+k['width']/2; y=k['y']+k['height']/2
    pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x+30,y,steps=3); pg.mouse.move(x+60,y,steps=3); pg.mouse.up(); pg.wait_for_timeout(300)
    r=regs(); revisar('con una sola solo cambia esa', cerca(r[0][0][0],1,.02) and r[1]==[[.5,12,0]] and r[2]==[[1,12,0]], r)
    terminar(errs); b.close()
