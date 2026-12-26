from playwright.sync_api import sync_playwright
from _comun import URL, cerca, clic_ejemplo, revisar, terminar
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); pg=b.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(2000)
    pg.set_input_files('#file-input', clic_ejemplo()); pg.wait_for_timeout(2500)
    r=pg.evaluate("""async()=>{
      const A=window.__arcadia,S=A.S(),P=S.project; const {EFFECTS,defaultParams}=await import('./js/effects.js');
      const T=P.tracks[P.tracks.length-1]; const others=P.tracks.slice(0,-1);
      others.forEach(t=>t.muted=true);
      const onset=(d,th)=>{for(let i=0;i<d.length;i++) if(Math.abs(d[i])>th) return i; return -1};
      const peakAfter=(d,from,to)=>{let m=0,at=-1;for(let i=from;i<to&&i<d.length;i++){const v=Math.abs(d[i]);if(v>m){m=v;at=i}}return [m,at]};
      const R=async()=>{const b=await A.engine.renderMix(P,48000);return b.getChannelData(0)};
      T.effects=[]; const dry=await R(); const o0=onset(dry,0.02); const out={dry_onset_ms:(o0/48).toFixed(2)};
      for(const type of Object.keys(EFFECTS)){
        T.effects=[{id:'e1',type,enabled:true,params:defaultParams(type)}];
        const d=await R(); const o=onset(d,0.02);
        out[type]=((o-o0)/48).toFixed(2)+' ms';
      }
      // delay a tiempo: el eco debe caer 1 tiempo después (96 BPM = 625 ms)
      T.effects=[{id:'e1',type:'delay',enabled:true,params:{...defaultParams('delay'),mix:80,feedback:0}}];
      let d=await R(); let [m,at]=peakAfter(d,o0+48*100,o0+48*1500); out.delay_eco_ms=((at-o0)/48).toFixed(1);
      T.effects=[{id:'e1',type:'delay',enabled:true,params:{...defaultParams('delay'),sync:'1/8d',mix:80,feedback:0}}];
      d=await R(); [m,at]=peakAfter(d,o0+48*100,o0+48*1500); out.delay_1_8d_ms=((at-o0)/48).toFixed(1);
      const old={time:320,feedback:0,mix:80}; T.effects=[{id:'e1',type:'delay',enabled:true,params:old}];
      d=await R(); [m,at]=peakAfter(d,o0+48*100,o0+48*1500); out.delay_viejo_sin_sync_ms=((at-o0)/48).toFixed(1);
      return out}""")
    ecos={'delay_eco_ms':625,'delay_1_8d_ms':468.75,'delay_viejo_sin_sync_ms':320}
    for k,v in r.items():
        if k=='dry_onset_ms': print('clic original en', v, 'ms')
        elif k in ecos: revisar(f'{k} cae a tiempo', cerca(v,ecos[k],1), f'{v} ms, debe ser {ecos[k]}')
        else: revisar(f'{k} no atrasa el audio', cerca(v.split()[0],0,0.5), v)
    b.close()
terminar(errs)
