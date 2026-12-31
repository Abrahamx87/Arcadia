// Arcadia — motor de audio (Web Audio API).
// Pistas -> efectos -> volumen -> paneo -> master -> limitador -> bocinas.

import { EFFECTS, makeImpulse } from './effects.js';
import { buildMastering, setMastering } from './master.js';
import { loadAudio } from './store.js';

const dbToGain = (db) => Math.pow(10, db / 20);
const PEAKS_PER_SEC = 1000; // detalle de la onda: 1000 puntos por segundo

export class Engine {
  constructor() {
    /** Contadores para el «Diagnóstico de la línea» (ayudan a encontrar fallas que solo pasan en el celular). */
    this.diag = { badLat: 0, lastBadLat: null, badTs: 0, frozen: 0 };
    this.ctx = null;
    this.buffers = new Map();   // audioId -> AudioBuffer
    this.peaks = new Map();     // audioId -> { min, max }
    this.loading = new Map();   // audioId -> Promise
    this.chains = new Map();    // trackId -> cadena viva
    this.sources = [];
    this.playing = false;
    this.startCtxTime = 0;
    this.startPos = 0;
    this.metronome = false;
    this.bpm = 120;
    this.metroTimer = null;
    this.recorder = null;
  }

  // ---------- Contexto ----------
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      // 'playback': el cel usa un búfer de audio más grande → no se traba ni truena con muchas pistas.
      // El retraso extra se compensa solo al grabar (ver recordLatency).
      // 'balanced': mucho menos retraso entre la línea y lo que suena que 'playback', sin tronidos.
      this.ctx = new AC({ latencyHint: 'balanced' });
      this.ms = this.buildMaster(this.ctx);
      this.workletPromise = loadWorklet(this.ctx).then((ok) => {
        // Las pistas que ya tenían Shimmer se vuelven a armar, ahora con el cambio de tono.
        if (ok) { this.chains.forEach((c) => { c.sig = ''; }); setMastering(this.ms.mastering, this.masterCfg, this.ctx); }
        return ok;
      });
      this.master = this.ms.master;
      this.masterIn = this.ms.input;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  /**
   * Master: margen de volumen → volumen general → compresor/limitador → recorte suave.
   * El recorte suave evita los "tronidos" de saturación digital cuando muchas pistas suman demasiado.
   */
  buildMaster(ctx) {
    const input = ctx.createGain();
    input.gain.value = 0.8;                    // margen (headroom) para sumar muchas pistas
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6; comp.knee.value = 4; comp.ratio.value = 10;
    comp.attack.value = 0.003; comp.release.value = 0.2;
    const clip = ctx.createWaveShaper();
    clip.curve = softClipCurve();
    clip.oversample = 'none';                  // sin rebote del filtro: el techo de 0.97 se respeta exacto
    const half = ctx.createGain(); half.gain.value = 0.5;   // la curva cubre ±2 → entra a la mitad
    input.connect(master);
    const mastering = buildMastering(ctx, master, comp);   // la pulida final va antes del limitador
    comp.connect(half).connect(clip).connect(ctx.destination);
    const key = ctx.createGain();              // aquí se juntan las pistas que «Espacio para la voz» escucha
    return { ctx, input, master, mastering, key, reverbs: new Map() };
  }

  /** Reverb compartida por tipo: una sola para todas las pistas (mucho más ligera que una por pista). */
  reverbBus(ms, type) {
    if (ms.reverbs.has(type)) return ms.reverbs.get(type);
    const ctx = ms.ctx;
    const inp = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180;
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx, type);
    inp.connect(hp).connect(conv).connect(ms.input);
    ms.reverbs.set(type, inp);
    return inp;
  }

  /** Retraso real de la salida de audio (para que la voz grabada quede en su lugar). */
  recordLatency() {
    if (!this.ctx) return 0;
    return (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0);
  }

  setMasterVolume(v) { if (this.master) this.master.gain.value = v; }

  /** Espera a que el procesador del eco angelical esté listo (solo la primera vez). */
  async ready() { this.ensure(); try { await this.workletPromise; } catch (e) {} }

  /** Cambia la masterización en vivo (mientras suena se escucha el cambio). */
  setMastering(cfg) { this.masterCfg = cfg; if (this.ms) setMastering(this.ms.mastering, cfg, this.ctx); }

  // ---------- Carga de audio ----------
  async getBuffer(audioId) {
    if (this.buffers.has(audioId)) return this.buffers.get(audioId);
    if (this.loading.has(audioId)) return this.loading.get(audioId);
    const p = (async () => {
      let buf;
      if (audioId.startsWith('demo:')) {
        buf = await synthDemo(audioId.slice(5));
      } else {
        const rec = await loadAudio(audioId);
        if (!rec) throw new Error('Audio no encontrado: ' + audioId);
        const data = await rec.blob.arrayBuffer();
        buf = await this.decode(data);
      }
      this.buffers.set(audioId, buf);
      this.peaks.set(audioId, computePeaks(buf));
      return buf;
    })();
    this.loading.set(audioId, p);
    try { return await p; } finally { this.loading.delete(audioId); }
  }

  decode(arrayBuffer) {
    const ctx = this.ensure();
    // Solo la forma de promesa: con callbacks + promesa, un archivo malo dejaba un error suelto en la consola.
    return ctx.decodeAudioData(arrayBuffer);
  }

  /** Guarda un audio ya hecho (por ejemplo, uno con un efecto de corte aplicado). */
  registerBuffer(audioId, buf) {
    this.buffers.set(audioId, buf);
    this.peaks.set(audioId, computePeaks(buf));
  }

  async addBuffer(audioId, arrayBuffer) {
    const buf = await this.decode(arrayBuffer);
    this.buffers.set(audioId, buf);
    this.peaks.set(audioId, computePeaks(buf));
    return buf;
  }

  async loadProject(project) {
    this.bpm = project.bpm;
    const ids = new Set();
    project.tracks.forEach((t) => t.regions.forEach((r) => ids.add(r.audioId)));
    await Promise.all([...ids].map((id) => this.getBuffer(id).catch(() => null)));
  }

  // ---------- Cadena de cada pista ----------
  buildChain(ms, track) {
    const ctx = ms.ctx;
    const input = ctx.createGain();
    const vol = ctx.createGain();
    const pan = ctx.createStereoPanner();
    vol.connect(pan).connect(ms.input);
    const chain = { ms, input, vol, pan, fx: [], sig: '' };
    this.wireEffects(ctx, chain, track);
    return chain;
  }

  /** La reverb de una pista: la señal sigue seca por la cadena y una parte se "envía" a la reverb compartida. */
  reverbSend(chain) {
    const ctx = chain.ms.ctx;
    const dry = ctx.createGain(), send = ctx.createGain();
    chain.pan.connect(send);
    let type = null;
    return {
      input: dry, output: dry, send,
      set: (p) => {
        const mix = p.mix / 100;
        dry.gain.value = 1 - mix * 0.5;
        send.gain.value = mix * 1.4;
        if (p.type !== type) {
          try { send.disconnect(); } catch (e) {}
          send.connect(this.reverbBus(chain.ms, p.type));
          type = p.type;
        }
      },
    };
  }

  wireEffects(ctx, chain, track) {
    chain.input.disconnect();
    chain.fx.forEach((f) => {
      try { f.node.output.disconnect(); } catch (e) {}
      if (f.node.off) f.node.off();
      if (f.node.send) { try { chain.pan.disconnect(f.node.send); f.node.send.disconnect(); } catch (e) {} }
    });
    chain.fx = [];
    let last = chain.input;
    (track.effects || []).forEach((e) => {
      if (!e.enabled || !EFFECTS[e.type]) return;
      const node = e.type === 'reverb' ? this.reverbSend(chain) : EFFECTS[e.type].build(ctx, { key: chain.ms.key });
      node.set({ ...e.params, bpm: this.bpm });
      last.connect(node.input);
      last = node.output;
      chain.fx.push({ id: e.id, node });
    });
    last.connect(chain.vol);
    // Las pistas con «Espacio para la voz» escuchan a todas las que no lo tienen (nunca a sí mismas: haría un círculo).
    const heard = !(track.effects || []).some((e) => e.enabled && e.type === 'espacio');
    if (heard !== !!chain.heard) { heard ? chain.pan.connect(chain.ms.key) : chain.pan.disconnect(chain.ms.key); chain.heard = heard; }
    chain.sig = effectSignature(track);
  }

  /** Aplica volumen, paneo, mute/solo y efectos sin cortar la reproducción. */
  syncMix(project) {
    if (!this.ctx) return;
    this.bpm = project.bpm;
    const anySolo = project.tracks.some((t) => t.solo);
    const now = this.ctx.currentTime;
    project.tracks.forEach((t) => {
      let chain = this.chains.get(t.id);
      if (!chain) { chain = this.buildChain(this.ms, t); this.chains.set(t.id, chain); }
      const audible = !t.muted && (!anySolo || t.solo);
      chain.vol.gain.setTargetAtTime(audible ? t.volume : 0, now, 0.015);
      chain.pan.pan.setTargetAtTime(t.pan, now, 0.015);
      if (chain.sig !== effectSignature(t)) {
        this.wireEffects(this.ctx, chain, t);
      } else {
        const enabled = (t.effects || []).filter((e) => e.enabled && EFFECTS[e.type]);
        enabled.forEach((e, i) => chain.fx[i] && chain.fx[i].node.set({ ...e.params, bpm: this.bpm }));
      }
    });
    // Pistas borradas
    for (const [id, chain] of this.chains) {
      if (!project.tracks.some((t) => t.id === id)) { chain.vol.disconnect(); chain.pan.disconnect(); this.chains.delete(id); }
    }
  }

  // ---------- Reproducción ----------
  get position() {
    if (!this.playing || !this.ctx) return this.startPos;
    return this.startPos + (this.ctx.currentTime - this.startCtxTime);
  }

  /** Posición suave para dibujar: usa el reloj de la pantalla en vez de los "saltitos" del reloj de audio. */
  /** Momento del audio que, según el celular, está saliendo por la bocina AHORA (reloj del audio). */
  heardTime(now = performance.now()) {
    const ts = this.ctx.getOutputTimestamp ? this.ctx.getOutputTimestamp() : null;
    // Lo que de verdad está saliendo por la bocina (o audífonos) va atrasado respecto a lo que la
    // app ya mandó a sonar. Se usan dos medidas del celular y se toma la más atrasada.
    let lat = (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0);
    // Android a veces reporta un retraso absurdo (varios segundos): con eso la línea nunca arrancaba.
    if (!(lat >= 0) || lat > 0.8) { this.diag.badLat++; this.diag.lastBadLat = lat; lat = 0.15; } // valor normal de un celular
    let ctxTime = this.ctx.currentTime - lat;
    if (ts && ts.performanceTime > 0 && ts.contextTime > 0) {
      // Android a veces manda una medida VIEJA o trabada (el reloj del audio no avanza en ella aunque la
      // canción sí suene). Antes eso dejaba la línea blanca congelada. Solo se usa si tiene sentido:
      // fresca (menos de 1 s), que sí vaya avanzando, y con un atraso creíble (0 a 0.6 s más).
      const est = ts.contextTime + (now - ts.performanceTime) / 1000;
      const age = now - ts.performanceTime;
      const k = this._ts || (this._ts = { c: ts.contextTime, at: now });
      if (ts.contextTime !== k.c) { k.c = ts.contextTime; k.at = now; }
      const stuck = now - k.at > 250;                     // la medida lleva rato sin moverse
      const extra = ctxTime - est;
      if (!stuck && age >= -50 && age < 1000 && extra >= 0 && extra < 0.6) ctxTime = est;
      else this.diag.badTs++;
    }
    return ctxTime;
  }
  /** Retraso que el celular DICE tener (segundos). La calibración con tus oídos corrige la diferencia. */
  reportedLatency() { return this.ctx ? Math.max(0, this.ctx.currentTime - this.heardTime()) : 0; }

  visualPosition() {
    if (!this.playing || !this.ctx) return this.startPos;
    const now = performance.now();
    let ctxTime = this.heardTime(now);
    // El master tiene 2 compresores (masterización + protección): cada uno atrasa el sonido 6 ms.
    // La línea blanca se atrasa lo mismo para ir EXACTO con lo que se oye.
    ctxTime -= MASTER_LATENCY;
    ctxTime -= (this.syncMs || 0) / 1000;
    const audio = this.startPos + (ctxTime - this.startCtxTime);
    // En vivo: la línea no avanza hasta que de verdad empieza a sonar (son milisegundos),
    // así lo que está bajo la línea es exactamente lo que escuchas.
    if (audio <= this.startPos) {
      // Seguro: si el audio ya lleva más de 1 s sonando y la línea sigue sin arrancar, algo del celular
      // está mintiendo: se usa el reloj del audio directo (con un atraso normal) para que la línea SÍ avance.
      const ran = this.ctx.currentTime - this.startCtxTime;
      if (ran > 1.6) {
        this.diag.frozen++;
        const fallback = this.startPos + ran - 0.1 - (this.syncMs || 0) / 1000;
        if (fallback > this.startPos) { this._clk = null; this._lastVis = Math.max(this._lastVis || 0, fallback); return this._lastVis; }
      }
      this._clk = null; return this.startPos;
    }
    // Reloj liso: avanza con la pantalla y se empareja con el sonido cambiando su velocidad
    // como máximo un 20 %, así nunca da brincos.
    const c = this._clk || (this._clk = { p: audio, t: now });
    const dt = Math.min(0.1, Math.max(0, (now - c.t) / 1000));
    c.t = now;
    const err = audio - (c.p + dt);
    if (Math.abs(err) > 0.15) c.p = audio;
    else c.p += dt + Math.max(-0.2 * dt, Math.min(0.2 * dt, err * 0.15));
    if (c.p < this._lastVis) c.p = this._lastVis; // nunca hacia atrás
    this._lastVis = c.p;
    return c.p;
  }

  play(project, from) {
    this.tail = null;
    this._lastVis = from;
    this._clk = null;
    const ctx = this.ensure();
    this.stopSources();
    this.syncMix(project);
    this.bpm = project.bpm;
    const t0 = ctx.currentTime + 0.03;
    this.startCtxTime = t0;
    this.startPos = from;
    this.playing = true;
    project.tracks.forEach((t) => {
      const chain = this.chains.get(t.id);
      const lat = trackLatency(t);
      t.regions.forEach((r) => {
        const buf = this.buffers.get(r.audioId);
        if (!buf) return;
        const end = r.start + r.length;
        if (end <= from) return;
        // Compensación: si los efectos de la pista atrasan el sonido (el compresor ~6 ms), la pista arranca
        // ese tantito antes para que salga EXACTO con las demás.
        const ideal = t0 + (r.start - from) - lat;
        const skip = Math.max(0, t0 - ideal);
        const when = ideal + skip;
        const offset = r.offset + skip;
        const dur = r.length - skip;
        if (dur <= 0 || offset >= buf.duration) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = r.gain ?? 1;
        scheduleFades(g.gain, r, when, skip, r.gain ?? 1);
        src.connect(g).connect(chain.input);
        playPiece(src, when, offset, dur, ctx.sampleRate);
        this.sources.push(src);
        (this.regionGains ||= new Map()).set(r.id, [...(this.regionGains.get(r.id) || []), g]);
      });
    });
    if (this.metronome) this.startMetronome(from, t0);
    this.onstate && this.onstate(true);
  }

  stopSources() {
    this.sources.forEach((s) => { try { s.stop(); } catch (e) {} });
    this.sources = [];
    clearInterval(this.metroTimer);
  }

  /** Cambia el volumen de una región mientras suena (para la Ganancia en vivo). */
  setRegionGain(regionId, gain) {
    const list = this.regionGains && this.regionGains.get(regionId);
    if (!list || !this.ctx) return;
    list.forEach((g) => { g.gain.cancelScheduledValues(this.ctx.currentTime); g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01); });
  }

  stop() {
    this.regionGains = new Map();
    const vis = this.visualPosition();
    // OJO: al pausar, lo que el celular ya tenía "en la fila" para la bocina se sigue oyendo un momento
    // (su retraso: 50–200 ms). Antes la línea se quedaba atrás y oías un pedazo de la palabra siguiente
    // sin que la línea pasara por ella. Ahora la línea sigue avanzando hasta donde de verdad termina el
    // sonido, y ahí se queda: lo último que escuchaste es exactamente lo que está bajo la línea.
    let end = vis;
    if (this.playing && this.ctx) {
      const rendered = this.startPos + (this.ctx.currentTime - this.startCtxTime) - MASTER_LATENCY - (this.syncMs || 0) / 1000;
      if (rendered > vis) end = Math.min(rendered, vis + 0.6);
    }
    this.stopSources();
    this.playing = false;
    this.startPos = end;
    this.tail = end > vis + 0.002 ? { from: vis, to: end, t0: performance.now() } : null;
    this.onstate && this.onstate(false);
    return end;
  }
  /** Mientras termina de sonar lo que ya iba en camino a la bocina, la línea sigue avanzando a ritmo real. */
  tailPosition() {
    const t = this.tail; if (!t) return null;
    if (this.startPos !== t.to) { this.tail = null; return null; }   // la moviste a otro lado: se cancela
    const p = t.from + (performance.now() - t.t0) / 1000;
    if (p >= t.to) { this.tail = null; return null; }
    return p;
  }

  // ---------- Metrónomo ----------
  startMetronome(from, t0) {
    const beat = 60 / this.bpm;
    let n = Math.ceil(from / beat - 1e-6);
    const schedule = () => {
      const horizon = this.ctx.currentTime + 0.2;
      while (true) {
        const when = t0 + (n * beat - from);
        if (when > horizon) break;
        if (when >= this.ctx.currentTime - 0.01) this.click(when, n % 4 === 0);
        n++;
      }
    };
    schedule();
    this.metroTimer = setInterval(schedule, 40);
  }

  click(when, accent) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1500 : 1000;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    o.connect(g).connect(this.ctx.destination);
    o.start(when); o.stop(when + 0.06);
  }

  // ---------- Grabación ----------
  async startRecording() {
    this.ensure();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const mimeType = types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    this.recorder = { rec, stream, chunks, mimeType };
    rec.start();
  }

  stopRecording() {
    return new Promise((resolve) => {
      const r = this.recorder;
      if (!r) return resolve(null);
      r.rec.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop());
        this.recorder = null;
        resolve(new Blob(r.chunks, { type: r.mimeType || 'audio/webm' }));
      };
      r.rec.stop();
    });
  }

  // ---------- Nivelar volumen (sonoridad LUFS, estándar ITU BS.1770 / EBU R128) ----------
  /** Energía de bloques de 400 ms de una región, filtrada como la escucha el oído (K-weighting). */
  async loudnessBlocks(r) { return this.blocksOf(await this.getBuffer(r.audioId), r); }

  async blocksOf(buf, r, sr = 24000) {
    const len = Math.max(1, Math.ceil(Math.min(r.length, buf.duration - r.offset) * sr));
    const ctx = new OfflineAudioContext(buf.numberOfChannels, len, sr);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const [shelf, hp] = kWeighting(sr).map(([b, a]) => ctx.createIIRFilter(b, a));
    src.connect(shelf).connect(hp).connect(ctx.destination);
    src.start(0, r.offset, r.length);
    const out = await ctx.startRendering();
    // Sumas acumuladas de x² para medir cada bloque al instante
    const n = out.length, cum = new Float64Array(n + 1);
    for (let c = 0; c < out.numberOfChannels; c++) {
      const d = out.getChannelData(c);
      let acc = 0;
      for (let i = 0; i < n; i++) { acc += d[i] * d[i]; cum[i + 1] += acc; }
    }
    const g2 = Math.pow(r.gain ?? 1, 2);
    const block = Math.round(0.4 * sr), hop = Math.round(0.1 * sr), blocks = [];
    if (n < block) blocks.push((cum[n] / n) * g2);
    for (let s0 = 0; s0 + block <= n; s0 += hop) blocks.push(((cum[s0 + block] - cum[s0]) / block) * g2);
    return blocks;
  }

  /** Sonoridad integrada en LUFS de una pista (todas sus regiones juntas). -Infinity si está en silencio. */
  async trackLoudness(track) {
    let blocks = [];
    for (const r of track.regions) blocks = blocks.concat(await this.loudnessBlocks(r));
    return this.integrated(blocks);
  }

  /** Sonoridad en LUFS de un audio ya mezclado. */
  async bufferLoudness(buf) { return this.integrated(await this.blocksOf(buf, { offset: 0, length: buf.duration, gain: 1 }, buf.sampleRate)); }

  integrated(blocks) {
    const L = (ms) => -0.691 + 10 * Math.log10(ms);
    const abs = blocks.filter((ms) => ms > 0 && L(ms) > -70);          // compuerta absoluta: quita silencios
    if (!abs.length) return -Infinity;
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const rel = L(mean(abs)) - 10;                                       // compuerta relativa: quita partes muy bajitas
    const gated = abs.filter((ms) => L(ms) > rel);
    return L(mean(gated.length ? gated : abs));
  }

  // ---------- Exportar ----------
  async exportWav(project) {
    return encodeWav(await this.renderMix(project, 44100));
  }

  /** La mezcla final (con efectos y master) como AudioBuffer. `range` = solo un pedazo: { from, length } en segundos. */
  async renderMix(project, rate = 44100, range = null) {
    await this.loadProject(project);
    const end = projectEnd(project);
    if (end <= 0) throw new Error('El proyecto no tiene audio');
    const from = range ? range.from : 0, total = range ? range.length : end + 1.5;
    const length = Math.ceil(total * rate);
    const ctx = new OfflineAudioContext(2, length, rate);
    await loadWorklet(ctx);
    const ms = this.buildMaster(ctx);
    ms.master.gain.value = project.masterVolume ?? 1;
    setMastering(ms.mastering, project.mastering, ctx);
    const anySolo = project.tracks.some((t) => t.solo);
    project.tracks.forEach((t) => {
      const chain = this.buildChain(ms, t);
      chain.vol.gain.value = !t.muted && (!anySolo || t.solo) ? t.volume : 0;
      chain.pan.pan.value = t.pan;
      t.regions.forEach((r) => {
        const buf = this.buffers.get(r.audioId);
        if (!buf) return;
        const lat = trackLatency(t), at = r.start - from;
        const skip = Math.max(0, lat - at);        // compensación del compresor (ver play) y lo que queda antes del pedazo
        if (range && (at >= total || skip >= r.length || r.offset + skip >= buf.duration)) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain(); g.gain.value = r.gain ?? 1;
        src.connect(g).connect(chain.input);
        scheduleFades(g.gain, r, at - lat + skip, skip, r.gain ?? 1);
        playPiece(src, at - lat + skip, r.offset + skip, r.length - skip, rate);
      });
    });
    return ctx.startRendering();
  }
}

// ---------- Fade de entrada / salida de una región ----------
/**
 * Formas de fade (cómo sube el volumen en una entrada, de 0 a 1; la salida es el espejo).
 * - suave:   curva en "S" (coseno). Empieza y termina sin brusquedad: la mejor para voces y pedacitos.
 * - natural: exponencial (x²). En la salida baja rápido y deja una colita larga, como se apaga un sonido real;
 *            la clásica para terminar una canción.
 * - lineal:  recta. Simple, se siente un poco "hueca" a la mitad.
 * - potente: igual potencia (seno). Mantiene el volumen casi completo y cae al final; ideal para encimar
 *            dos regiones (crossfade). Era la que había antes: las regiones viejas la conservan.
 */
export const FADE_SHAPES = {
  suave: { name: 'Suave', f: (x) => 0.5 - 0.5 * Math.cos(Math.PI * x) },
  natural: { name: 'Natural', f: (x) => x * x },
  lineal: { name: 'Lineal', f: (x) => x },
  potente: { name: 'Potente', f: (x) => Math.sin(x * Math.PI / 2) },
};
const shapeOf = (k) => (FADE_SHAPES[k] || FADE_SHAPES.potente).f;
const fadeCurve = (x, k) => shapeOf(k)(Math.max(0, Math.min(1, x)));
/** Cuánto suena la región en el segundo `local` (0 = su inicio), solo por sus fades. */
export function fadeAt(r, local) {
  let fi = r.fadeIn || 0, fo = r.fadeOut || 0;
  if (fi + fo > r.length && fi + fo > 0) { const k = r.length / (fi + fo); fi *= k; fo *= k; } // si recortaste la región
  let g = 1;
  if (fi > 0 && local < fi) g *= fadeCurve(local / fi, r.fadeInShape);
  if (fo > 0 && local > r.length - fo) g *= fadeCurve((r.length - local) / fo, r.fadeOutShape);
  return g;
}
/**
 * Programa los fades en el control de volumen de la región. `when` = momento (reloj de audio) en que suena
 * el segundo `skip` de la región (si arrancas a la mitad, `skip` > 0).
 */
export function scheduleFades(param, r, when, skip, base) {
  let fi = r.fadeIn || 0, fo = r.fadeOut || 0;
  if (fi + fo > r.length && fi + fo > 0) { const k = r.length / (fi + fo); fi *= k; fo *= k; }
  if (!(fi > 0) && !(fo > 0)) return;
  const N = 128;
  const curve = (a, b, dur) => {
    // de la posición local a → b, en dur segundos
    const arr = new Float32Array(N);
    for (let i = 0; i < N; i++) arr[i] = base * fadeAt(r, a + (b - a) * (i / (N - 1)));
    return arr;
  };
  param.setValueAtTime(base * fadeAt(r, skip), when);
  if (fi > 0 && skip < fi) {
    const d = fi - skip;
    param.setValueCurveAtTime(curve(skip, fi, d), when + 1e-4, d);
  }
  const foStart = r.length - fo;
  if (fo > 0) {
    const from = Math.max(skip, foStart, fi > 0 ? fi : 0);
    const d = r.length - from;
    if (d > 0.002) param.setValueCurveAtTime(curve(from, r.length, d), when + (from - skip) + 2e-4, d);
  }
}

/** Los dos filtros oficiales de la norma BS.1770 (cómo oye el oído), para cualquier frecuencia de muestreo.
 *  Con los filtros normales del navegador el bajo contaba de más: ahí la Q del pasa-altos va en dB, no como número. */
function kWeighting(sr) {
  const k1 = Math.tan(Math.PI * 1681.974450955533 / sr), q1 = 0.7071752369554196, vh = Math.pow(10, 3.999843853973347 / 20), vb = Math.pow(vh, 0.4996667741545416);
  const k2 = Math.tan(Math.PI * 38.13547087602444 / sr), q2 = 0.5003270373238773;
  const den = (k, q) => [1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k];
  const d2 = den(k2, q2);
  return [
    [[vh + vb * k1 / q1 + k1 * k1, 2 * (k1 * k1 - vh), vh - vb * k1 / q1 + k1 * k1], den(k1, q1)],
    [[d2[0], -2 * d2[0], d2[0]], d2],
  ];
}

export function projectEnd(project) {
  let end = 0;
  project.tracks.forEach((t) => t.regions.forEach((r) => { end = Math.max(end, r.start + r.length); }));
  return end;
}

function effectSignature(track) {
  return (track.effects || []).filter((e) => e.enabled).map((e) => e.id + e.type).join('|');
}

const STUDIO_URL = new URL('./studio-worklet.js', import.meta.url);
const WORKLET_URL = new URL('./pitch-worklet.js', import.meta.url);
async function loadWorklet(ctx) {
  if (!ctx.audioWorklet) return false;
  try { await Promise.all([ctx.audioWorklet.addModule(WORKLET_URL), ctx.audioWorklet.addModule(STUDIO_URL)]); ctx._pitchReady = ctx._studioReady = true; return true; }
  catch (e) { console.warn('Shimmer sin cambio de tono:', e); return false; }
}

function softClipCurve() {
  // La entrada se interpreta en el rango ±2: hasta 0.9 pasa limpia y arriba se redondea con suavidad hacia 1.
  const n = 4096, c = new Float32Array(n), knee = 0.9;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2, a = Math.abs(x);
    const y = a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee));
    c[i] = Math.sign(x) * y * 0.97;          // techo en 0.97: nunca toca el máximo digital
  }
  return c;
}

// ---------- Forma de onda ----------
function computePeaks(buf) {
  const n = Math.max(1, Math.ceil(buf.duration * PEAKS_PER_SEC));
  const min = new Float32Array(n), max = new Float32Array(n);
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const step = buf.length / n;
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = 0;
    const a = Math.floor(i * step), b = Math.min(buf.length, Math.floor((i + 1) * step));
    const stride = Math.max(1, Math.floor((b - a) / 64));
    for (const d of chans) {
      for (let j = a; j < b; j += stride) { const v = d[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    min[i] = lo; max[i] = hi;
  }
  return { min, max, rate: PEAKS_PER_SEC };
}

// ---------- WAV ----------
/** WAV de 32 bits flotante: guarda el audio EXACTO (sin redondear ni recortar lo que pase de 0 dB). */
/**
 * Tiempo exacto en muestras: 8.03 s en una computadora es 8.0300000000003 y el audio arrancaba UNA muestra
 * tarde. En un corte (dividir, efectos) eso deja un microsalto que se puede oír como clic. Se redondea a la
 * muestra exacta y se adelanta un pelito para que el motor no la brinque.
 */
/** Si el tiempo cae (casi) justo en una muestra, se deja EXACTO en esa muestra (evita que por decimales
 *  de la computadora un corte arranque una muestra tarde y haga clic). Si no, se deja como está. */
/** Cuánto atrasan el sonido los efectos de una pista (el compresor del navegador mira 6 ms adelante). */
export const MASTER_LATENCY = 0.012;
export function trackLatency(track) {
  return (track.effects || []).filter((e) => e.enabled && e.type === 'compressor').length * 0.006;
}

export function exactTime(t, rate) { const x = t * rate, r = Math.round(x); return Math.abs(x - r) < 1e-6 ? r / rate : t; }
/** Suena un pedazo de audio. Se le dice a qué HORA termina, no cuánto dura: así el final de un pedazo y el inicio
 *  del siguiente son el mismo instante. Con la duración, el redondeo a veces encimaba una muestra y tronaba la unión. */
export function playPiece(src, when, offset, dur, rate) {
  src.start(exactTime(when, rate), exactTime(offset, src.buffer.sampleRate));
  src.stop(exactTime(when + dur, rate));
}

export function encodeWavFloat(buf) {
  const ch = buf.numberOfChannels, rate = buf.sampleRate, len = buf.length;
  const bytes = 44 + len * ch * 4;
  const view = new DataView(new ArrayBuffer(bytes));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 3, true); view.setUint16(22, ch, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * ch * 4, true); view.setUint16(32, ch * 4, true); view.setUint16(34, 32, true);
  str(36, 'data'); view.setUint32(40, len * ch * 4, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { view.setFloat32(o, data[c][i], true); o += 4; }
  return new Blob([view], { type: 'audio/wav' });
}

export function encodeWav(buf) {
  const ch = buf.numberOfChannels, rate = buf.sampleRate, len = buf.length;
  const bytes = 44 + len * ch * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * ch * 2, true); view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, len * ch * 2, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

// ---------- Canción demo sintetizada (para escuchar algo desde el primer momento) ----------
const DEMO_BPM = 96;
const DEMO_BARS = 8;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G

async function synthDemo(part) {
  const rate = 22050, beat = 60 / DEMO_BPM, bar = beat * 4, total = bar * DEMO_BARS;
  const ctx = new OfflineAudioContext(1, Math.ceil(total * rate), rate);
  const out = ctx.createGain(); out.connect(ctx.destination);
  const noise = ctx.createBuffer(1, rate, rate);
  const nd = noise.getChannelData(0); let s = 7;
  for (let i = 0; i < nd.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; nd[i] = s / 4294967296 * 2 - 1; }

  const env = (g, t, a, peak, d) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  };
  const noiseHit = (t, freq, peak, d) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
    const g = ctx.createGain(); env(g, t, 0.001, peak, d);
    src.connect(f).connect(g).connect(out); src.start(t); src.stop(t + d + 0.05);
  };
  const tone = (t, freq, dur, type, peak, cutoff, attack = 0.005) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain(); env(g, t, attack, peak, dur);
    o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + attack + dur + 0.05);
  };

  for (let b = 0; b < DEMO_BARS; b++) {
    const t = b * bar, chord = CHORDS[b % 4];
    if (part === 'drums') {
      [0, 2, 2.5].forEach((k) => {
        const when = t + k * beat;
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, when); o.frequency.exponentialRampToValueAtTime(42, when + 0.12);
        const g = ctx.createGain(); env(g, when, 0.002, 0.9, 0.35);
        o.connect(g).connect(out); o.start(when); o.stop(when + 0.4);
      });
      [1, 3].forEach((k) => { noiseHit(t + k * beat, 1500, 0.45, 0.18); tone(t + k * beat, 190, 0.08, 'triangle', 0.3, 3000, 0.001); });
      for (let k = 0; k < 8; k++) noiseHit(t + k * beat / 2, 8000, k % 2 ? 0.12 : 0.2, 0.05);
    } else if (part === 'bass') {
      [0, 1.5, 2, 3].forEach((k) => tone(t + k * beat, midi(chord[0] - 24), 0.35, 'sawtooth', 0.35, 500));
    } else if (part === 'pad') {
      chord.forEach((n) => tone(t, midi(n), bar - 0.3, 'triangle', 0.09, 1800, 0.25));
    } else if (part === 'lead') {
      const scale = [69, 72, 74, 76, 79, 81];
      const pattern = [[0, 0], [1, 2], [1.5, 1], [2, 3], [3, 2], [3.5, 1]];
      pattern.forEach(([k, i]) => {
        const note = scale[(i + b) % scale.length];
        tone(t + k * beat, midi(note), beat * 0.45, 'square', 0.08, 2400);
      });
    }
  }
  return ctx.startRendering();
}

export const DEMO = { bpm: DEMO_BPM, length: (60 / DEMO_BPM) * 4 * DEMO_BARS };
