from playwright.sync_api import sync_playwright
from _comun import APP_SIMULADA, URL, cerca, revisar, terminar
INIT=APP_SIMULADA+"""
window.__loopDelay=0.0;
const oc=AudioNode.prototype.connect;
function lp(c){ if(!c.__lp){const d=c.createDelay(1);c.__lp={d};} return c.__lp; }
AudioNode.prototype.connect=function(dst,...a){
  const r=oc.call(this,dst,...a);
  if(dst===this.context.destination && this instanceof AudioBufferSourceNode){
    const L=lp(this.context); L.d.delayTime.value=window.__loopDelay; oc.call(this,L.d);
  }
  return r;};
navigator.mediaDevices.getUserMedia=async()=>{const c=window.__arcadia.engine.ensure();const L=lp(c);const ms=c.createMediaStreamDestination();
  oc.call(L.d,ms);const n=c.createBufferSource();const nb=c.createBuffer(1,c.sampleRate,c.sampleRate);const dd=nb.getChannelData(0);for(let i=0;i<dd.length;i++)dd[i]=(Math.random()*2-1)*0.01;
  n.buffer=nb;n.loop=true;oc.call(n,ms);n.start();return ms.stream;};
"""
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required']); pg=b.new_page(viewport={'width':412,'height':900})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: print('  ',m.text) if m.text.startswith('calib') else None)
    pg.add_init_script(INIT)
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1000)
    def run(label):
        pg.evaluate("document.querySelector('[data-a=\"ac-go\"],#ac-go').click()"); pg.wait_for_timeout(6500)
        print(label, '→', pg.locator('#ac-res').inner_text().replace('\n',' | '), '| syncMs', pg.evaluate('__arcadia.engine.syncMs'), '| mic', pg.evaluate('__arcadia.S().settings.micInMs'))
    pg.evaluate("__fire({type:'speaker',name:'Bocina del celular'})"); pg.wait_for_timeout(300)
    pg.click("#menu")
    pg.wait_for_timeout(400)
    revisar('el menú tiene la calibración automática', pg.locator('[data-a="autocalib"]').count()==1)
    pg.click('[data-a="autocalib"]'); pg.wait_for_timeout(500)
    run('BOCINA (retraso extra 0 ms)')
    pg.evaluate("__loopDelay=0.060"); run('BOCINA realista (salida 42 + mic 18)'); bocina=pg.evaluate('__arcadia.engine.syncMs')
    pg.click('[data-x]'); pg.wait_for_timeout(400)
    pg.evaluate("__loopDelay=0.060+0.250"); pg.evaluate("__fire({type:'bluetooth',name:'Galaxy Buds3 Pro'})"); pg.wait_for_timeout(500)
    pg.click('[data-a="bt-auto"]'); pg.wait_for_timeout(600)
    run('BUDS (retraso extra 250 ms)'); buds=pg.evaluate('__arcadia.engine.syncMs')
    revisar('detecta los 250 ms extra de los audífonos', cerca(buds-bocina,250,15), f'bocina {bocina}, audífonos {buds}')
    b.close()
terminar(errs)
