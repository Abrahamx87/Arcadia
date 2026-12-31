// Arcadia — Antes y después: el mismo pedazo de la canción en dos versiones, a la misma sonoridad.
// Lo que suena más fuerte siempre parece mejor. Por eso aquí se emparejan: así se oye si de verdad mejoró.
// Las dos versiones se preparan aparte y suenan juntas (una en silencio): al cambiar no hay corte ni desfase.
import { projectEnd } from './engine.js';
import { MASTER_PRESETS } from './master.js';

export const PEDAZO = 20;      // segundos que se comparan
const ANTES_DE = 4;            // segundos previos que se calculan y se tiran, para que las reverbs ya vengan sonando
const TECHO = 0.97;
const db = (x) => 20 * Math.log10(x);

const conEfectos = (p) => p.tracks.some((t) => (t.effects || []).some((e) => e.enabled));
const conMaster = (p) => !!(p.mastering && p.mastering.enabled);

/** Qué se puede comparar: 'todo' (efectos y master) o 'master' (solo la pulida final). */
export function opciones(p) {
  const fx = conEfectos(p), m = conMaster(p);
  return fx && m ? ['todo', 'master'] : fx ? ['todo'] : m ? ['master'] : [];
}

/** El proyecto «de antes»: mismo audio, volúmenes y lados, sin lo que se está comparando. No toca el original. */
export function versionAntes(p, que) {
  return { ...p, mastering: null, tracks: que === 'todo' ? p.tracks.map((t) => ({ ...t, effects: [] })) : p.tracks };
}

export class Comparador {
  constructor(engine) { this.engine = engine; this.hechos = {}; this.cual = 'despues'; this.parejo = true; this.pos = 0; this.vivo = null; }

  /** Prepara el pedazo que empieza en `desde` (la línea blanca). */
  async preparar(project, que, desde) {
    const largo = Math.min(PEDAZO, projectEnd(project));
    this.desde = Math.max(0, Math.min(desde, projectEnd(project) - largo));
    this.largo = largo;
    const antes = this.hechos[que] || (this.hechos[que] = await this.hacer(versionAntes(project, que)));
    const despues = this.hechos.despues || (this.hechos.despues = await this.hacer(project));
    this.antes = antes; this.despues = despues;
    // Se empareja con la más fuerte; si a la otra le faltan dB para llegar sin distorsionar, bajan las dos.
    const meta = Math.min(Math.max(antes.lufs, despues.lufs), antes.lufs - antes.pico, despues.lufs - despues.pico);
    this.ajuste = { antes: meta - antes.lufs, despues: meta - despues.lufs };
    this.diferencia = despues.lufs - antes.lufs;
    return Number.isFinite(meta);              // false = ese pedazo está en silencio
  }

  async hacer(p) {
    const e = this.engine, rate = e.ensure().sampleRate;
    const pre = Math.min(ANTES_DE, this.desde);
    const mix = await e.renderMix(p, rate, { from: this.desde - pre, length: pre + this.largo + 0.05 });
    // El limitador de estudio entrega el sonido 3 ms después: se compensa para que las dos vayan exactas.
    const tarde = conMaster(p) && (MASTER_PRESETS[p.mastering.preset] || {}).limit ? 0.003 : 0;
    const a = Math.round((pre + tarde) * rate), n = Math.round(this.largo * rate), orilla = Math.round(0.008 * rate);
    const buf = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: rate });
    let pico = 0;
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); d.set(mix.getChannelData(c).subarray(a, a + n));
      for (let i = 0; i < n; i++) { const x = Math.abs(d[i]); if (x > pico) pico = x; }
      for (let i = 0; i < orilla && i < n; i++) { d[i] *= i / orilla; d[n - 1 - i] *= i / orilla; }   // sin tronido al repetir
    }
    return { buf, lufs: await e.bufferLoudness(buf), pico: db(pico / TECHO) };
  }

  volumen(cual) { return cual !== this.cual ? 0 : this.parejo ? Math.pow(10, this.ajuste[cual] / 20) : 1; }
  get sonando() { return !!this.vivo; }
  get avance() {
    if (!this.vivo) return this.pos;
    return (this.vivo.pos + Math.max(0, this.engine.ctx.currentTime - this.vivo.t)) % this.largo;
  }

  tocar() {
    this.parar();
    const ctx = this.engine.ensure(), t = ctx.currentTime + 0.03, v = { t, pos: this.pos, src: [], vol: {}, out: ctx.createGain() };
    v.out.gain.setValueAtTime(0, t); v.out.gain.linearRampToValueAtTime(1, t + 0.012);
    v.out.connect(ctx.destination);
    for (const k of ['antes', 'despues']) {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = this[k].buf; s.loop = true; g.gain.value = this.volumen(k);
      s.connect(g).connect(v.out); s.start(t, this.pos);
      v.src.push(s); v.vol[k] = g.gain;
    }
    this.vivo = v;
  }

  parar() {
    const v = this.vivo; if (!v) return;
    this.pos = this.avance; this.vivo = null;
    const t = this.engine.ctx.currentTime;
    v.out.gain.cancelScheduledValues(t); v.out.gain.setTargetAtTime(0, t, 0.005);
    v.src.forEach((s) => { try { s.stop(t + 0.05); } catch (e) {} });
    setTimeout(() => v.out.disconnect(), 200);
  }

  elegir(cual) { this.cual = cual; this.mover(); }
  emparejar(si) { this.parejo = si; this.mover(); }
  mover() {
    if (!this.vivo) return;
    const t = this.engine.ctx.currentTime;
    for (const k of ['antes', 'despues']) {
      const g = this.vivo.vol[k];
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(this.volumen(k), t + 0.015);
    }
  }
}
