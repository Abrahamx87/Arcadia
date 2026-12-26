from playwright.sync_api import sync_playwright
from _comun import captura, URL, revisar, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); ctx=b.new_context(viewport={'width':412,'height':900},device_scale_factor=3,has_touch=True,is_mobile=True)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(2000)
    pg.evaluate("""(async()=>{const S=__arcadia.S(),E=__arcadia.engine;const sr=44100,n=sr*240;const ctx=new OfflineAudioContext(2,n,sr);
      const buf=ctx.createBuffer(2,n,sr);for(let c=0;c<2;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)d[i]=Math.sin(i*0.05)*0.5*Math.abs(Math.sin(i/sr*3))*(Math.random()*0.5+0.5)}
      E.registerBuffer('big',buf);const base=S.project.tracks[0];
      for(let k=0;k<9;k++){S.project.tracks.push({...structuredClone(base),id:'tk'+k,name:'P'+k,regions:[{id:'rg'+k,audioId:'big',name:'r',start:k*2,offset:0,length:230}]})}
      __arcadia.engine.startPos=20; __arcadia.render()})()""")
    pg.wait_for_timeout(1500)
    cdp=ctx.new_cdp_session(pg)
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
    tl=pg.locator('#timeline').bounding_box(); cy=tl['y']+300; cx=tl['x']+tl['width']/2
    def touch(t,pts): cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[{'x':x,'y':cy,'id':i} for i,x in enumerate(pts)]})
    pg.screenshot(path=captura('zoom_en_vivo_s0.png'))
    pg.evaluate("window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push(Math.round(e.duration)))).observe({type:'longtask'});window.__f=[];(function loop(t){window.__f.push(t);requestAnimationFrame(loop)})(performance.now())")
    d0=60
    touch('touchStart',[cx-d0,cx+d0])
    pg.screenshot(path=captura('zoom_en_vivo_s1.png'))
    for i in range(1,81):
        d=d0*(1-0.8*i/80); touch('touchMove',[cx-d,cx+d]); pg.wait_for_timeout(8)
    for i in range(1,81):
        d=d0*0.2*(1+i/80*12); touch('touchMove',[cx-d,cx+d]); pg.wait_for_timeout(8)
    touch('touchEnd',[]); pg.wait_for_timeout(600)
    f=pg.evaluate("(()=>{const f=window.__f;const d=[];for(let i=1;i<f.length;i++)d.push(f[i]-f[i-1]);d.sort((a,b)=>a-b);return {n:d.length,med:d[d.length>>1],p95:d[Math.floor(d.length*0.95)],max:d[d.length-1]}})()")
    print('CPU x4 | cuadros: mediana %.1f ms, p95 %.1f, máx %.1f (n=%d)'%(f['med'],f['p95'],f['max'],f['n']), '| tareas largas', len(pg.evaluate('__lt')))
    # La velocidad se informa pero no decide: depende de la máquina. Aquí se revisa que no se congele.
    revisar('el zoom no se congela', f['n']>60 and f['max']<3000, f'cuadro más lento {f["max"]:.0f} ms')
    b.close()
terminar(errs)
