# Auditoría "a lo loco": cientos de acciones al azar como las haría una persona, revisando errores e integridad
from playwright.sync_api import sync_playwright
from _comun import captura, URL, abrir_menu, revisar, terminar
import random, sys, time
seed=int(sys.argv[1]) if len(sys.argv)>1 else 1
random.seed(seed)
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(viewport={'width':412,'height':900},device_scale_factor=2,has_touch=True)
    errs=[]; pg.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e)+' || '+(e.stack or '')[:600]+' || after: '+str(actions[-3:])))
    pg.on('console',lambda m: m.type=='error' and errs.append('CONSOLE '+m.text))
    pg.goto(URL+'?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    def vis(sel):
        l=pg.locator(sel)
        return l.count()>0 and l.first.is_visible()
    def check(tag):
        bad=pg.evaluate("""(()=>{const out=[];document.querySelectorAll('#tracks .region').forEach(r=>{const l=parseFloat(r.style.left),w=parseFloat(r.style.width);if(!(isFinite(l)&&isFinite(w))||w<=0||l<-1)out.push(r.style.cssText.slice(0,60))});
          const t=document.querySelector('#t-now')?.textContent||'';if(/NaN|undefined/.test(t))out.push('tiempo '+t);
          if(/NaN|undefined/.test(document.querySelector('#studio')?.innerText||''))out.push('texto NaN');return out})()""")
        if bad: errs.append(f'[{tag}] '+'; '.join(bad))
    actions=[]; warns=[]
    def rueda(dx):
        # En la compu, deslizar a la izquierda estando ya al inicio hace que Chrome regrese de página (en el celular no pasa)
        if dx<0 and pg.evaluate("document.querySelector('#timeline').scrollLeft")<-dx+20: dx=-dx
        pg.mouse.move(250,300); pg.mouse.wheel(dx,0)
    def act(name):
        actions.append(name)
    for step in range(320):
        r=random.random()
        try:
            regs=pg.locator('#tracks .region')
            n=regs.count()
            if pg.locator('#overlay .scrim:not(.closing), .scrim.center').count():
                act('cerrar hoja')
                x=pg.locator('#overlay [data-x]:visible, .scrim button:has-text("Cancelar"):visible')
                if x.count(): x.first.click(timeout=1500)
                else: pg.mouse.click(200,60)
                pg.wait_for_timeout(250); continue
            if r<0.16 and n:
                i=random.randrange(n); bb=regs.nth(i).bounding_box()
                izq,der=(max(bb['x'],130),min(bb['x']+bb['width'],400)) if bb else (0,0)     # solo la parte que se ve en pantalla
                if der-izq>12 and 70<bb['y']<600:
                    act('tocar región'); pg.mouse.click(random.uniform(izq+4,der-4), bb['y']+bb['height']*0.7)
                else:
                    act('scroll'); rueda(random.choice([-300,-120,120,300]))
            elif r<0.24:
                act('scroll'); rueda(random.choice([-500,-150,150,500]))
            elif r<0.40 and vis('#menu-pill'):
                k=random.choice(['split','copydown','del','split','fx','entrecortado','nofx'])
                # como lo haría una persona: cerrar el mezclador (tapa las pistas) y pausar (la canción se mueve) antes de editar
                if pg.evaluate("__arcadia.S().mixerOpen"): pg.click('#open-mixer', timeout=1500); pg.wait_for_timeout(400)
                if pg.evaluate("__arcadia.engine.playing"): pg.click('#play', timeout=1500); pg.wait_for_timeout(600)
                abrir_menu(pg); pg.wait_for_timeout(200)
                b1='copy' if k=='copydown' else k if k in ('split','del') else 'more'
                if not vis(f'[data-act="{b1}"]'): act('región fuera de la vista'); continue
                act('editar '+k); pg.click(f'[data-act="{b1}"]', timeout=1500)
                if b1 in ('copy','more'): pg.click(f'[data-more="{k}"]', timeout=1500); pg.wait_for_timeout(500)
            elif r<0.46 and vis('#cutbar:not(.hidden)'):
                k=random.choice(['reverse','swell','underwater','stutter','tapestop','done','play'])
                act('corte '+k)
                if k=='done': pg.click('#cut-done')
                elif k=='play': pg.click('#cut-play')
                else: pg.click(f'[data-cfx="{k}"]'); pg.wait_for_timeout(700)
            elif r<0.56:
                bt=random.choice(['#undo','#redo'])
                if pg.locator(bt+':not([disabled])').count(): act('deshacer/rehacer'); pg.click(bt, timeout=1500)
            elif r<0.66:
                act('play/pausa'); pg.click('#play', timeout=1500)
            elif r<0.70:
                act('zoom'); pg.keyboard.down('Control'); pg.mouse.move(250,300); pg.mouse.wheel(0,random.choice([-200,200])); pg.keyboard.up('Control')
            elif r<0.74:
                act('mezclador'); pg.click('#open-mixer', timeout=1500)
            elif r<0.78 and vis('[data-trim="r"]'):
                k=pg.locator('[data-trim="r"]').first.bounding_box()
                if k and 0<k['x']<400:
                    act('recortar'); x=k['x']+10;y=k['y']+10; pg.mouse.move(x,y); pg.mouse.down(); pg.mouse.move(x+random.choice([-60,40]),y,steps=4); pg.mouse.up()
            elif r<0.82:
                act('regresar inicio'); pg.click('#rewind', timeout=1500)
            elif r<0.85:
                act('fx hoja'); pg.click('#open-fx', timeout=1500); pg.wait_for_timeout(300)
            elif r<0.87:
                act('biblioteca y volver'); pg.click('#back', timeout=1500); pg.wait_for_timeout(500)
                pg.locator('[data-open]').first.click(); pg.wait_for_timeout(900)
            elif r<0.89:
                act('reproductor'); pg.click('#back', timeout=1500); pg.wait_for_timeout(400)
                if vis('[data-play]'): pg.locator('[data-play]').first.click(); pg.wait_for_timeout(800); pg.locator('[data-play]').first.click()
                pg.locator('[data-open]').first.click(); pg.wait_for_timeout(900)
            else:
                act('tocar vacío'); pg.mouse.click(250, 700)
        except Exception as e:
            warns.append(f'[paso {step} {actions[-1] if actions else ""}] excepción: {str(e)}')
        pg.wait_for_timeout(random.choice([40,90,160]))
        check(actions[-1] if actions else '')
        if len(errs)>12 or len(warns)>3: pg.screenshot(path=captura('robot_al_azar_stuck.png')); print('ULTIMAS', actions[-8:]); break
    print('seed',seed,'acciones',len(actions))
    from collections import Counter; print(Counter(actions).most_common(12))
    for e in errs[:15]: print(' -',e)
    for w in warns[:4]: print('   ~',w[:900])
    revisar('el robot pudo usar la app sin atorarse', len(warns)<=3, f'{len(warns)} avisos')
    revisar('el robot sí editó regiones', sum(a.startswith('editar') for a in actions)>=5, sum(a.startswith('editar') for a in actions))
    b.close()
terminar(errs)
