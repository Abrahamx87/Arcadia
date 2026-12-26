# Al dividir o ponerle un efecto de corte a una región, los pedazos deben quedar pegados: ni un hueco ni una muestra encimada.
# Se usa un audio parejo (siempre 0.5): si en la unión falta o se encima algo, que sonaría como un clic, se nota al instante.
from playwright.sync_api import sync_playwright
from _comun import URL, revisar, terminar
# 1) La canción completa, como sale al exportar el WAV
EXPORTAR="""async()=>{const A=__arcadia,P=A.S().project,sr=48000;
 const b=new AudioBuffer({length:sr*20,numberOfChannels:1,sampleRate:sr});b.getChannelData(0).fill(0.5);A.engine.registerBuffer('parejo',b);
 P.tracks.forEach(t=>{t.regions=[];t.effects=[]});const T=P.tracks[0];let n=0;const malas=[];
 // la misma cuenta que hace la app al dividir (splitPieces en js/app.js)
 const cortar=(r,en,id)=>[{...r,length:en,fadeOut:0},{...r,id,start:r.start+en,offset:r.offset+en,length:r.length-en,fadeIn:0}];
 for(let k=0;k<60;k++){const c=+(0.5+k*0.137).toFixed(k%3+1);
  const [x,y]=cortar({id:'a',audioId:'parejo',name:'x',start:0,offset:0,length:20},10,'b'),[x1,x2]=cortar(x,c,'c');T.regions=[x1,x2,y];
  const d=(await A.engine.renderMix(P,sr)).getChannelData(0);
  for(const u of [c,10]){n++;let lo=9,hi=-9;const m=Math.round((u+0.012)*sr);for(let i=m-40;i<m+40;i++){lo=Math.min(lo,d[i]);hi=Math.max(hi,d[i])}
   if(hi-lo>0.01)malas.push(`corte en ${c} s, unión en ${u} s`)}}
 return {n,malas}}"""
# 2) Lo mismo que se usa al darle play: arranca 30 ms después del reloj de audio, que avanza de 128 en 128 muestras (ver play en
#    js/engine.js), a veces en un instante cualquiera, y con compresor (6 ms antes)
SONAR="""async()=>{const {playPiece}=await import('./js/engine.js');let s=7;const azar=()=>(s=(s*16807)%2147483647)/2147483647,r=48000,out={};
 for(const br of [48000,44100]){let n=0,huecos=0,encimadas=0;
  for(let k=0;k<150;k++){const c=()=>{const x=0.2+azar()*2.4;return k%3===0?+x.toFixed(2):k%3===1?Math.round(x*r)/r:x};
   const a=c(),b=2.7+(k%3===0?+(azar()*0.25).toFixed(2):azar()*0.2),t0=k%4?Math.floor(azar()*12)*128/r+0.03:0.05+azar()*0.03,lat=k%5?0:0.006;
   const ctx=new OfflineAudioContext(1,r*3.4,r),buf=ctx.createBuffer(1,Math.round(br*3.2),br);buf.getChannelData(0).fill(0.5);
   for(const [st,len] of [[0,a],[a,b-a],[b,3-b]]){const x=ctx.createBufferSource();x.buffer=buf;x.connect(ctx.destination);playPiece(x,t0+st-lat,st,len,r)}
   const d=(await ctx.startRendering()).getChannelData(0);
   for(const u of [a,b]){n++;let lo=9,hi=-9;const m=Math.round((t0+u-lat)*r);for(let i=m-30;i<m+30;i++){lo=Math.min(lo,d[i]);hi=Math.max(hi,d[i])}if(lo<0.49)huecos++;if(hi>0.51)encimadas++}
   const fin=(t0+3-lat)*r;if(d[Math.floor(fin)-3]<0.49||d[Math.ceil(fin)+3]>0.01)huecos++}   // y termina cuando debe
  out[br]={n,huecos,encimadas}}
 return out}"""
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    r=pg.evaluate(EXPORTAR)
    revisar('se midieron las uniones', r['n']==120, r['n'])
    revisar('al exportar, ninguna unión truena', not r['malas'], f"{len(r['malas'])} de {r['n']}: {'; '.join(r['malas'][:3])}" if r['malas'] else '')
    for hz,x in pg.evaluate(SONAR).items():
        revisar(f'al sonar un audio de {hz} Hz, ninguna unión truena', x['huecos']==0 and x['encimadas']==0, x)
    b.close()
terminar(errs)
