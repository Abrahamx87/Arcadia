# Al dividir o ponerle un efecto de corte a una región, los pedazos deben quedar pegados sin perder ni una muestra.
# Se usa un audio parejo (siempre 0.5): cualquier huequito en la unión, que sonaría como un clic, se nota al instante.
from playwright.sync_api import sync_playwright
from _comun import URL, pendiente, revisar, terminar
JS="""async()=>{const A=__arcadia,P=A.S().project,sr=48000;
 const b=new AudioBuffer({length:sr*20,numberOfChannels:1,sampleRate:sr});b.getChannelData(0).fill(0.5);A.engine.registerBuffer('parejo',b);
 P.tracks.forEach(t=>{t.regions=[];t.effects=[]});const T=P.tracks[0];let n=0;const huecos=[];
 // la misma cuenta que hace la app al dividir (js/app.js)
 const cortar=(r,en,id)=>[{...r,length:en,fadeOut:0},{...r,id,start:r.start+en,offset:r.offset+en,length:r.length-en,fadeIn:0}];
 for(let k=0;k<60;k++){const c=+(0.5+k*0.137).toFixed(k%3+1);
  const [x,y]=cortar({id:'a',audioId:'parejo',name:'x',start:0,offset:0,length:20},10,'b'),[x1,x2]=cortar(x,c,'c');T.regions=[x1,x2,y];
  const d=(await A.engine.renderMix(P,sr)).getChannelData(0);
  for(const u of [c,10]){n++;let lo=9,hi=-9;const m=Math.round((u+0.012)*sr);for(let i=m-40;i<m+40;i++){lo=Math.min(lo,d[i]);hi=Math.max(hi,d[i])}
   if(hi-lo>0.05)huecos.push(`corte en ${c} s: hueco en ${u} s`)}}
 return {n,huecos}}"""
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    r=pg.evaluate(JS)
    revisar('se midieron las uniones', r['n']==120, r['n'])
    pendiente('ninguna unión pierde muestras', not r['huecos'], f"{len(r['huecos'])} de {r['n']}: {'; '.join(r['huecos'][:3])}")
    b.close()
terminar(errs)
