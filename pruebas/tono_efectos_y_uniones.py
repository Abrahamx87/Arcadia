# Pruebas de regresión para dos errores reales de «Tono y velocidad» (v0.68):
# 1) Pérdida de efectos previos (Entrecortado, Univerb, efectos de corte) al reajustar tono,
#    volver a 0/100 %, combinar tono de región y canción, cortar/mover después, o guardar y recargar.
# 2) Bache de volumen (~3 dB) en la unión de un audio continuo dividido en dos regiones pegadas.
from playwright.sync_api import sync_playwright
from _comun import URL, revisar, terminar

AYUDAS = """
window.TU = {
  sr: 48000,
  seno(hz, s, g = 0.35, sr = 48000) {
    const d = new Float32Array(Math.round(s * sr));
    for (let i = 0; i < d.length; i++) d[i] = g * Math.sin(2 * Math.PI * hz * i / sr);
    return d;
  },
  rms(d, a = 0, b = d.length) {
    a = Math.max(0, a); b = Math.min(d.length, b);
    if (b <= a) return 0;
    let s = 0;
    for (let i = a; i < b; i++) s += d[i] * d[i];
    return Math.sqrt(s / (b - a));
  },
  fuerza(d, hz, n = 16384, at = null, sr = 48000) {
    at = at ?? Math.max(0, (d.length - n) >> 1);
    n = Math.min(n, d.length - at);
    let a = 0, b = 0, w = 0;
    for (let i = 0; i < n; i++) {
      const v = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), p = 2 * Math.PI * hz * i / sr;
      a += v * d[at + i] * Math.cos(p); b += v * d[at + i] * Math.sin(p); w += v;
    }
    return 2 * Math.hypot(a, b) / w;
  },
  pureza(d, hz, t, sr = 48000) {
    const at = Math.round(t * sr), n = 16384;
    const r = TU.rms(d, at, at + n);
    if (r <= 1e-6) return 0;
    let best = 0;
    for (let c = -10; c <= 10; c += 2) best = Math.max(best, TU.fuerza(d, hz * 2 ** (c / 1200), n, at, sr));
    return +(best / (r * Math.SQRT2)).toFixed(3);
  },
  // Mide el bache máximo en dB (ventanas de 5 ms y 15 ms) y el clic muestra a muestra alrededor de `tJoin` (±20 ms para cubrir los 6 ms del master).
  bacheUnion(d, tJoin, tRef, sr = 48000) {
    const refRms = TU.rms(d, Math.round(tRef * sr), Math.round((tRef + 1) * sr));
    const win = Math.round(0.005 * sr), step = Math.round(0.001 * sr);
    const a = Math.round((tJoin - 0.12) * sr), b = Math.round((tJoin + 0.12) * sr);
    let minDb = 0, atMs = 0;
    for (let i = a; i + win <= b; i += step) {
      const r = TU.rms(d, i, i + win);
      const db = 20 * Math.log10((r + 1e-12) / (refRms + 1e-12));
      if (db < minDb) { minDb = db; atMs = +(((i + win / 2) / sr - tJoin) * 1000).toFixed(1); }
    }
    let maxStepRef = 0, maxStepJoin = 0;
    const r0 = Math.round(tRef * sr), r1 = r0 + Math.round(0.5 * sr);
    for (let i = r0 + 1; i < r1; i++) maxStepRef = Math.max(maxStepRef, Math.abs(d[i] - d[i - 1]));
    const j0 = Math.round((tJoin - 0.02) * sr), j1 = Math.round((tJoin + 0.02) * sr);
    for (let i = j0 + 1; i < j1; i++) maxStepJoin = Math.max(maxStepJoin, Math.abs(d[i] - d[i - 1]));
    return { peorDb: +minDb.toFixed(2), enMs: atMs, saltoRatio: +(maxStepJoin / (maxStepRef + 1e-12)).toFixed(2) };
  },
};
"""

PREPARAR_EFECTOS = """async () => {
  const S = __arcadia.S(), E = __arcadia.engine, P = S.project, sr = TU.sr;
  const b = new AudioBuffer({ length: sr * 4, numberOfChannels: 1, sampleRate: sr });
  b.getChannelData(0).set(TU.seno(220, 4, 0.35, sr));
  E.registerBuffer('nota4', b);
  const { encodeWavFloat } = await import('./js/engine.js');
  await __arcadia.store.saveAudio('nota4', encodeWavFloat(b), 'nota4');
  // Audio con 220 Hz en la primera mitad y 440 Hz en la segunda (para probar Reversa)
  const b2 = new AudioBuffer({ length: sr * 4, numberOfChannels: 1, sampleRate: sr });
  const d2 = b2.getChannelData(0);
  d2.set(TU.seno(220, 2, 0.35, sr), 0);
  d2.set(TU.seno(440, 2, 0.35, sr), sr * 2);
  E.registerBuffer('dosnotas', b2);
  await __arcadia.store.saveAudio('dosnotas', encodeWavFloat(b2), 'dosnotas');
  P.mastering = null; P.masterVolume = 1; P.bpm = 100;
  P.tracks.forEach(t => { t.regions = []; t.effects = []; t.volume = 1; t.pan = 0; t.muted = false; t.solo = false; });
  P.tracks[1].regions = [{ id: 'v1', audioId: 'nota4', name: 'Voz', start: 1, offset: 0, length: 4, gain: 1 }];
  S.sel = { trackId: P.tracks[1].id, regionId: 'v1' }; S.multi = []; S.pps = 30;
  __arcadia.render();
}"""

PREPARAR_UNION = """async () => {
  const S = __arcadia.S(), E = __arcadia.engine, P = S.project, sr = TU.sr;
  const b = new AudioBuffer({ length: sr * 8, numberOfChannels: 1, sampleRate: sr });
  b.getChannelData(0).set(TU.seno(220, 8, 0.35, sr));
  E.registerBuffer('cont8', b);
  const { encodeWavFloat } = await import('./js/engine.js');
  await __arcadia.store.saveAudio('cont8', encodeWavFloat(b), 'cont8');
  P.mastering = null; P.masterVolume = 1; P.bpm = 100;
  P.tracks.forEach(t => { t.regions = []; t.effects = []; t.volume = 1; t.pan = 0; t.muted = false; t.solo = false; });
  P.tracks[1].regions = [
    { id: 'cA', audioId: 'cont8', name: 'Voz', start: 1, offset: 0, length: 4, gain: 1 },
    { id: 'cB', audioId: 'cont8', name: 'Voz', start: 5, offset: 4, length: 4, gain: 1 },
  ];
  S.sel = { trackId: P.tracks[1].id, regionId: 'cA' }; S.multi = []; S.pps = 30;
  __arcadia.render();
}"""


def mover(pg, nombre, valor):
    pg.evaluate("([n,v])=>{const e=document.querySelector(`[data-range=\"${n}\"]`);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}", [nombre, valor])


def menu(pg, opcion):
    pg.evaluate("(()=>{if(!__arcadia.S().menuOpen)document.querySelector('#menu-pill').click()})()")
    pg.click('[data-act="more"]')
    pg.click(f'[data-more="{opcion}"]', timeout=4000)
    pg.wait_for_timeout(350)


def esperar_cambio(pg, antes):
    pg.wait_for_function("a=>JSON.stringify(__arcadia.S().project.tracks)!==a&&!document.querySelector('.busy')", arg=antes, timeout=60000)
    pg.wait_for_timeout(450)


def aplicar_tono_region(pg, semi, vel=100):
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'tono')
    mover(pg, 'tn-semi', semi)
    mover(pg, 'tn-vel', vel)
    pg.click('[data-a="tn-ok"]')
    esperar_cambio(pg, antes)


def aplicar_tono_cancion(pg, semi, vel=100):
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    pg.click('#menu'); pg.wait_for_timeout(300)
    pg.click('[data-a="tonocancion"]', timeout=4000); pg.wait_for_timeout(300)
    mover(pg, 'tc-semi', semi)
    mover(pg, 'tc-vel', vel)
    pg.click('[data-a="tc-ok"]')
    esperar_cambio(pg, antes)


def medir_cola(pg, t_from, t_to):
    return pg.evaluate("""async([a,b])=>{
      const m=await __arcadia.engine.renderMix(__arcadia.S().project, TU.sr);
      const d=m.getChannelData(0);
      return +TU.rms(d, Math.round(a*TU.sr), Math.round(b*TU.sr)).toFixed(5);
    }""", [t_from, t_to])


def info_reg(pg, track_i=1, reg_i=0):
    return pg.evaluate("""([ti,ri])=>{
      const rs=[...__arcadia.S().project.tracks[ti].regions].sort((a,b)=>a.start-b.start);
      const r=rs[ri];
      return r ? {id:r.id,name:r.name,audioId:r.audioId,start:+r.start.toFixed(3),offset:+r.offset.toFixed(3),length:+r.length.toFixed(3),hasOrig:!!r.orig,pitch:r.pitch||null} : null;
    }""", [track_i, reg_i])


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    pg = b.new_page(viewport={'width': 412, 'height': 900}, device_scale_factor=2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
    pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate(AYUDAS)

    print('— 1. Conservar efectos al reajustar tono —')
    # 1A) Entrecortado (4 s -> ~5.4 s) -> Tono región +2 -> reajustar Tono +3 -> volver a 0/100 % -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'entrecortado'); esperar_cambio(pg, antes)
    fx = info_reg(pg)
    revisar('Entrecortado alarga la región con su cola (>4.5 s)', fx['length'] > 4.5, fx['length'])

    aplicar_tono_region(pg, 2, 100)
    t2 = info_reg(pg)
    revisar('Entrecortado > Tono +2 mantiene la duración con cola', abs(t2['length'] - fx['length']) < 0.02, (t2['length'], fx['length']))

    aplicar_tono_region(pg, 3, 100)
    t3 = info_reg(pg)
    cola3 = medir_cola(pg, 5.2, min(1 + t3['length'] - 0.05, 5.8))
    revisar('Entrecortado > Tono +2 > reajustar Tono +3 conserva Entrecortado (no vuelve a 4 s)',
            abs(t3['length'] - fx['length']) < 0.02 and cola3 > 0.001, {'len': t3['length'], 'esperado': fx['length'], 'colaRms': cola3})

    aplicar_tono_region(pg, 0, 100)
    t0 = info_reg(pg)
    revisar('Entrecortado > Tono > volver a 0 st y 100 % conserva Entrecortado y mantiene orig',
            t0['audioId'] == fx['audioId'] and abs(t0['length'] - fx['length']) < 0.02 and t0['hasOrig'], t0)

    menu(pg, 'nofx'); pg.wait_for_timeout(400)
    orig_r = info_reg(pg)
    revisar('«Quitar efectos» después sí regresa al audio original de 4 s',
            orig_r['audioId'] == 'nota4' and abs(orig_r['length'] - 4.0) < 0.01 and not orig_r['hasOrig'], orig_r)

    # 1B) Entrecortado -> Tono región +2 -> Tono canción +1 -> Tono canción -3 (vuelve a 0) -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'entrecortado'); esperar_cambio(pg, antes)
    fx = info_reg(pg)
    aplicar_tono_region(pg, 2, 100)
    aplicar_tono_cancion(pg, 1, 100)
    tc1 = info_reg(pg)
    revisar('Entrecortado > Tono región +2 > Tono canción +1 conserva Entrecortado',
            abs(tc1['length'] - fx['length']) < 0.02, {'len': tc1['length'], 'esperado': fx['length']})
    aplicar_tono_cancion(pg, -3, 100)
    tc0 = info_reg(pg)
    revisar('...y Tono canción −3 (volver a 0) recupera Entrecortado con orig intacto',
            tc0['audioId'] == fx['audioId'] and abs(tc0['length'] - fx['length']) < 0.02 and tc0['hasOrig'], tc0)

    # 1C) Entrecortado -> Tono canción +2 -> Tono canción +1 (dos veces tono de canción)
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'entrecortado'); esperar_cambio(pg, antes)
    fx = info_reg(pg)
    aplicar_tono_cancion(pg, 2, 100)
    aplicar_tono_cancion(pg, 1, 100)
    tc2 = info_reg(pg)
    revisar('Entrecortado > Tono canción +2 > Tono canción +1 conserva Entrecortado',
            abs(tc2['length'] - fx['length']) < 0.02, {'len': tc2['length'], 'esperado': fx['length']})
    menu(pg, 'nofx'); pg.wait_for_timeout(400)
    orig_c = info_reg(pg)
    revisar('«Quitar efectos» tras Tono canción ×2 regresa al original de 4 s',
            orig_c['audioId'] == 'nota4' and abs(orig_c['length'] - 4.0) < 0.01, orig_c)

    # 1D) Univerb -> Tono +2 -> Tono +4 -> 0/100 % -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'univerb')
    pg.click('[data-a="uv-ok"]'); esperar_cambio(pg, antes)
    uv = info_reg(pg)
    aplicar_tono_region(pg, 2, 100)
    aplicar_tono_region(pg, 4, 100)
    uv4 = info_reg(pg)
    revisar('Univerb > Tono +2 > Tono +4 conserva la cola de Univerb',
            uv['length'] > 4.4 and abs(uv4['length'] - uv['length']) < 0.02, {'uv': uv['length'], 'uv4': uv4['length']})
    aplicar_tono_region(pg, 0, 100)
    uv0 = info_reg(pg)
    revisar('Univerb > Tono > volver a 0/100 % conserva Univerb', uv0['audioId'] == uv['audioId'] and uv0['hasOrig'], uv0)
    menu(pg, 'nofx'); pg.wait_for_timeout(400)
    revisar('Univerb > Quitar efectos vuelve al original de 4 s', info_reg(pg)['audioId'] == 'nota4')

    # 1E) Efecto de corte (Reversa) -> Tono +2 -> Tono +3 -> 0/100 % -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    pg.evaluate("""()=>{const S=__arcadia.S(),t=S.project.tracks[1];
      t.regions=[{id:'rv1',audioId:'dosnotas',name:'Dos',start:1,offset:0,length:4,gain:1}];
      S.sel={trackId:t.id,regionId:'rv1'};__arcadia.render()}""")
    pg.wait_for_timeout(250)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'fx')
    pg.evaluate("(()=>{const S=__arcadia.S();S.cut.a=0;S.cut.b=4})()")
    pg.click('[data-cfx="reverse"]'); esperar_cambio(pg, antes)
    pg.click('#cut-done'); pg.wait_for_timeout(250)
    rv = info_reg(pg)
    aplicar_tono_region(pg, 2, 100)
    aplicar_tono_region(pg, 3, 100)
    p_rev = pg.evaluate("""async()=>{
      const d=(await __arcadia.engine.renderMix(__arcadia.S().project, TU.sr)).getChannelData(0);
      return {inicio440: TU.pureza(d, 440*2**(3/12), 1.6), final220: TU.pureza(d, 220*2**(3/12), 3.6)};
    }""")
    revisar('Efecto de corte (Reversa) > Tono +2 > Tono +3 conserva Reversa',
            p_rev['inicio440'] > 0.85 and p_rev['final220'] > 0.85, p_rev)
    aplicar_tono_region(pg, 0, 100)
    revisar('Reversa > Tono > volver a 0/100 % conserva Reversa', info_reg(pg)['audioId'] == rv['audioId'])
    menu(pg, 'nofx'); pg.wait_for_timeout(400)
    revisar('Reversa > Quitar efectos vuelve a dosnotas original', info_reg(pg)['audioId'] == 'dosnotas')

    # 1F) Entrecortado -> Tono (+2 st, 80 %) -> MOVER y CORTAR -> reajustar Tono (+3 st, 100 %) -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'entrecortado'); esperar_cambio(pg, antes)
    fx = info_reg(pg)
    aplicar_tono_region(pg, 2, 80)
    # Mover +1.5 s (start: 1 -> 2.5) y cortar en at = 2.5 s (en tiempo estirado al 80 % = 2.0 s del audio con Entrecortado y del original)
    pg.evaluate("""()=>{const S=__arcadia.S(),t=S.project.tracks[1],r=t.regions[0],c=()=>JSON.parse(JSON.stringify(r));
      r.start=2.5;
      t.regions=[{...c(),length:2.5},{...c(),id:'cutR',start:5.0,offset:r.offset+2.5,length:r.length-2.5}];
      S.sel={trackId:t.id,regionId:'cutR'};S.multi=[];__arcadia.render()}""")
    pg.wait_for_timeout(300)
    aplicar_tono_region(pg, 3, 100)
    rc = info_reg(pg, 1, 1)
    esp_len = fx['length'] - 2.0
    revisar('Movida y cortada después de Tono: reajustar conserva el pedazo exacto de Entrecortado',
            abs(rc['length'] - esp_len) < 0.03 and rc['start'] == 5.0, {'len': rc['length'], 'esperado': round(esp_len, 3)})
    menu(pg, 'nofx'); pg.wait_for_timeout(400)
    rc_orig = info_reg(pg, 1, 1)
    revisar('...y «Quitar efectos» en esa mitad devuelve el pedazo exacto del original (offset 2, length 2)',
            rc_orig['audioId'] == 'nota4' and abs(rc_orig['offset'] - 2.0) < 0.02 and abs(rc_orig['length'] - 2.0) < 0.02, rc_orig)

    # 1G) Guardar en IndexedDB y RECARGAR página -> reajustar tono -> 0/100 % -> Quitar efectos
    pg.evaluate(PREPARAR_EFECTOS); pg.wait_for_timeout(300)
    antes = pg.evaluate("JSON.stringify(__arcadia.S().project.tracks)")
    menu(pg, 'entrecortado'); esperar_cambio(pg, antes)
    fx = info_reg(pg)
    aplicar_tono_region(pg, 2, 100)
    pg.evaluate("async()=>{await __arcadia.store.saveProject(__arcadia.S().project)}")
    pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_timeout(1500)
    if not pg.evaluate("!!__arcadia.S().project"):
        pg.locator('text=Demo').first.click(); pg.wait_for_timeout(1500)
    pg.evaluate(AYUDAS)
    pg.evaluate("""()=>{const S=__arcadia.S(),t=S.project.tracks[1],r=t.regions[0];
      S.sel={trackId:t.id,regionId:r.id};S.multi=[];__arcadia.render()}""")
    pg.wait_for_timeout(300)
    aplicar_tono_region(pg, 3, 100)
    tr3 = info_reg(pg)
    revisar('Tras guardar y recargar: reajustar Tono +2 > +3 conserva Entrecortado',
            abs(tr3['length'] - fx['length']) < 0.02, {'len': tr3['length'], 'esperado': fx['length']})
    aplicar_tono_region(pg, 0, 100)
    tr0 = info_reg(pg)
    revisar('Tras guardar y recargar: volver a 0/100 % conserva Entrecortado',
            tr0['audioId'] == fx['audioId'] and tr0['hasOrig'], tr0)
    menu(pg, 'nofx'); pg.wait_for_timeout(500)
    tr_o = info_reg(pg)
    revisar('Tras guardar y recargar: «Quitar efectos» devuelve nota4 y lo carga en engine',
            tr_o['audioId'] == 'nota4' and pg.evaluate("__arcadia.engine.buffers.has('nota4')"), tr_o)

    print('— 2. Uniones contiguas sin bache ni desfase —')
    # 2A) Audio continuo dividido en 2 regiones pegadas + Tono de canción +2 (100 %)
    pg.evaluate(PREPARAR_UNION); pg.wait_for_timeout(300)
    aplicar_tono_cancion(pg, 2, 100)
    uA, uB = info_reg(pg, 1, 0), info_reg(pg, 1, 1)
    m1 = pg.evaluate("""async()=>{
      const d=(await __arcadia.engine.renderMix(__arcadia.S().project, TU.sr)).getChannelData(0);
      return TU.bacheUnion(d, 5.0, 2.5, TU.sr);
    }""")
    revisar('unión con Tono canción +2: la frontera no se mueve ni una muestra',
            abs((uA['start'] + uA['length']) - uB['start']) < 1e-6 and abs(uB['start'] - 5.0) < 1e-6, [uA, uB])
    revisar('unión con Tono canción +2: sin bache de volumen (peorDb ≥ −1.0 dB) ni clic',
            m1['peorDb'] >= -1.0 and m1['saltoRatio'] <= 1.4, m1)

    # 2B) Segundo Tono de canción (+1 st más, queda en +3 st, y velocidad 80 % -> unión en 6.25 s)
    aplicar_tono_cancion(pg, 1, 80)
    uA2, uB2 = info_reg(pg, 1, 0), info_reg(pg, 1, 1)
    m2 = pg.evaluate("""async(tJoin)=>{
      const d=(await __arcadia.engine.renderMix(__arcadia.S().project, TU.sr)).getChannelData(0);
      return TU.bacheUnion(d, tJoin, tJoin - 2.5, TU.sr);
    }""", uB2['start'])
    revisar('unión con Tono canción +3 y 80 %: frontera exacta en 6.25 s sin hueco',
            abs((uA2['start'] + uA2['length']) - uB2['start']) < 1e-6 and abs(uB2['start'] - 6.25) < 0.001, [uA2, uB2])
    revisar('unión con Tono canción +3 y 80 %: sin bache (peorDb ≥ −1.0 dB) ni clic',
            m2['peorDb'] >= -1.0 and m2['saltoRatio'] <= 1.4, m2)

    # 2C) Selección múltiple de dos regiones pegadas en Tono de región (+2 st, 100 %)
    pg.evaluate(PREPARAR_UNION); pg.wait_for_timeout(300)
    pg.evaluate("()=>{const S=__arcadia.S(),t=S.project.tracks[1];S.sel={trackId:t.id,regionId:'cA'};S.multi=['cA','cB'];__arcadia.render()}")
    pg.wait_for_timeout(250)
    aplicar_tono_region(pg, 2, 100)
    m3 = pg.evaluate("""async()=>{
      const d=(await __arcadia.engine.renderMix(__arcadia.S().project, TU.sr)).getChannelData(0);
      return TU.bacheUnion(d, 5.0, 2.5, TU.sr);
    }""")
    revisar('unión con Tono región (selección múltiple +2): sin bache (peorDb ≥ −1.0 dB) ni clic',
            m3['peorDb'] >= -1.0 and m3['saltoRatio'] <= 1.4, m3)

    b.close()
terminar(errs)
