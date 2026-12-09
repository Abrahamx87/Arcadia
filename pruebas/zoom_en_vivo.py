from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); ctx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=3,has_touch=True,is_mobile=True)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(2000)
    # proyecto pesado: 9 pistas con audio de 4 minutos
    pg.evaluate("""(async()=>{const S=__arcadia.S(),E=__arcadia.engine;const sr=44100,n=sr*240;const ctx=new OfflineAudioContext(2,n,sr);
      const buf=ctx.createBuffer(2,n,sr);for(let c=0;c<2;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)d[i]=Math.sin(i*0.05)*0.5*Math.abs(Math.sin(i/sr*3))*(Math.random()*0.5+0.5)}
      E.registerBuffer('big',buf);const base=S.project.tracks[0];
      for(let k=0;k<9;k++){S.project.tracks.push({...structuredClone(base),id:'tk'+k,name:'P'+k,regions:[{id:'rg'+k,audioId:'big',name:'r',start:k*2,offset:0,length:230}]})}
      __arcadia.render()})()""")
    pg.wait_for_timeout(1500)
    cdp=ctx.new_cdp_session(pg)
    tl=pg.locator('#timeline').bounding_box(); cy=tl['y']+300; cx=tl['x']+tl['width']/2
    def touch(t,pts): cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[{'x':x,'y':cy,'id':i} for i,x in enumerate(pts)]})
    pg.evaluate("window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push(e.duration))).observe({type:'longtask'});window.__f=[];(function loop(t){window.__f.push(t);requestAnimationFrame(loop)})(performance.now())")
    d0=40
    touch('touchStart',[cx-d0,cx+d0])
    import time
    steps=[]
    for i in range(1,61):  # alejar: 80px -> 8px... luego acercar
        d=d0*(1-0.85*i/60); touch('touchMove',[cx-d,cx+d]); pg.wait_for_timeout(16)
    pps_out=pg.evaluate("__arcadia.S().pps")
    for i in range(1,61):
        d=d0*0.15*(1+i/60*25); touch('touchMove',[cx-d,cx+d]); pg.wait_for_timeout(16)
    pps_in=pg.evaluate("__arcadia.S().pps")
    pg.screenshot(path='/tmp/z_live.png')
    touch('touchEnd',[])
    pg.wait_for_timeout(500)
    f=pg.evaluate("(()=>{const f=window.__f;const d=[];for(let i=1;i<f.length;i++)d.push(f[i]-f[i-1]);d.sort((a,b)=>a-b);return {n:d.length,med:d[d.length>>1],p95:d[Math.floor(d.length*0.95)],max:d[d.length-1]}})()")
    print('pps alejado', round(pps_out,1), '| acercado', round(pps_in,1), '| final', pg.evaluate("__arcadia.S().pps"))
    print('cuadros durante el pellizco (ms): mediana %.1f p95 %.1f máx %.1f (n=%d)'%(f['med'],f['p95'],f['max'],f['n']))
    # costo de un cuadro de zoom en vivo, medido directo
    t=pg.evaluate("""(()=>{const tl=document.querySelector('#timeline');const ev=(type,xs)=>{};return 0})()""")
    pg.screenshot(path='/tmp/z_end.png')
    print('tareas largas (>50ms):', pg.evaluate('__lt.map(x=>Math.round(x))'))
    print('canvases vivos tras soltar:', pg.evaluate("document.querySelectorAll('canvas.lv, canvas.lv-ruler').length"))
    print('errores:', errs); b.close()
