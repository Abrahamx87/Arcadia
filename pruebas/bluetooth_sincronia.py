from playwright.sync_api import sync_playwright
INIT="""
window.__ls={};window.__route={type:'speaker',name:'Bocina del celular'};
const plug=new Proxy({},{get:(t,k)=>{
  if(k==='addListener')return (ev,fn)=>{(__ls[ev]||=[]).push(fn);return {remove(){}}};
  if(k==='audioRoute')return async()=>__route;
  if(k==='appInfo')return async()=>({versionName:'x',versionCode:1});
  if(k==='checkUpdate')return async()=>({available:false});
  if(k==='takeLaunchUrl')return async()=>({});
  if(k==='then')return undefined;
  return async()=>({});}});
window.Capacitor={isNativePlatform:()=>true,Plugins:{ArcadiaNative:plug}};
window.__fire=(r)=>{__route=r;(__ls.route||[]).forEach(f=>f(r))};
"""
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.add_init_script(INIT)
    pg.goto('http://localhost:8765/index.html?debug'); pg.wait_for_timeout(1500)
    pg.evaluate("localStorage.length"); 
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1000)
    E=lambda: pg.evaluate('__arcadia.engine.syncMs')
    print('bocina:', E())
    pg.evaluate("__fire({type:'bluetooth',name:'Galaxy Buds3 Pro',androidMs:260})"); pg.wait_for_timeout(500)
    print('BT nuevo:', E(), '| hoja:', pg.locator('.sheet').first.inner_text()[:120].replace('\n',' '))
    pg.click('[data-a="bt-later"]'); pg.wait_for_timeout(400)
    # ajusta a mano la sincronía de los Buds desde Proyecto (simulado)
    pg.evaluate("()=>{}")
    pg.evaluate("__fire({type:'speaker',name:'Bocina del celular'})"); pg.wait_for_timeout(400)
    print('de vuelta a bocina:', E(), '| toast:', pg.locator('.toast').inner_text())
    pg.evaluate("__fire({type:'bluetooth',name:'Galaxy Buds3 Pro',androidMs:260})"); pg.wait_for_timeout(400)
    print('Buds otra vez:', E(), '| hoja abierta:', pg.locator('[data-a=\"bt-cal\"]').count())
    pg.click('[data-a="bt-cal"]'); pg.wait_for_timeout(600)
    print('calibrar dice:', pg.locator('.calib .sub').first.inner_text()[:80])
    print('guardado:', pg.evaluate("JSON.stringify(__arcadia.S().settings.syncBy)"))
    print('errores', errs); b.close()
