// Arcadia — Tono y velocidad (procesamiento de regiones/canción, detección de traslapes y vista previa en vivo).
// Usa js/estirar.js (Signalsmith Stretch 1.3.2 WASM) sin tocar nunca el audio original.
import { estirar } from './estirar.js';
import { projectEnd } from './engine.js';

const PREVIEW_SEC = 12; // segundos máximos de vista previa (rápida en celular y suficiente para oír el verso/coro)

/** Etiqueta corta para el menú de región (ej. "+3 st · 80 %"). */
export function pitchTag(p) {
  if (!p) return '';
  const parts = [];
  if (p.semi) parts.push(`${p.semi > 0 ? '+' : '−'}${Math.abs(p.semi)} st`);
  if (p.vel && Math.abs(p.vel - 1) > 1e-4) parts.push(`${Math.round(p.vel * 100)} %`);
  return parts.join(' · ');
}

export function fmtSemi(st) {
  if (!st) return '0 (original)';
  const a = Math.abs(st);
  return `${st > 0 ? '+' : '−'}${a} ${a === 1 ? 'semitono' : 'semitonos'}`;
}

export function fmtVel(pct) {
  return pct === 100 ? '100 % (original)' : `${pct} %`;
}

export function fmtDur(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m > 0 ? `${m}:${r.toFixed(1).padStart(4, '0')}` : `${r.toFixed(1)} s`;
}

/** Quita etiquetas viejas de tono/velocidad del nombre de la región para no apilarlas al re-editar. */
export function cleanPitchName(name) {
  return String(name || 'Audio').replace(/ · [+-−]\d+ st( · \d+ %)?$| · \d+ %$/, '');
}

export function makePitchName(base, semi, vel) {
  const tag = pitchTag({ semi, vel });
  return tag ? `${cleanPitchName(base)} · ${tag}` : cleanPitchName(base);
}

const CONTEXT_SEC = 0.25; // contexto real a los lados del segmento cuando el buffer continúa (~2 bloques STFT)

/**
 * Estira y/o cambia el tono de un segmento [offset, offset + length] de `buf` conservando
 * su número de canales (mono/estéreo) y su frecuencia de muestreo (44.1 / 48 kHz).
 * Si `buf` tiene audio real antes o después del segmento, lo pasa como contexto al motor
 * y recorta exactamente las muestras del segmento para evitar caídas en los bordes internos.
 */
export async function stretchAudioSegment(buf, offset, length, { semitonos = 0, velocidad = 1, cuidarVoz = true, onProgress = null } = {}) {
  const sr = buf.sampleRate;
  const ch = buf.numberOfChannels;
  const s0 = Math.max(0, Math.min(buf.length, Math.round(offset * sr)));
  const s1 = Math.max(s0, Math.min(buf.length, Math.round((offset + length) * sr)));
  const segLen = Math.max(1, s1 - s0);
  const ctxSamples = Math.round(CONTEXT_SEC * sr);
  const padL = Math.min(s0, ctxSamples);
  const padR = Math.min(buf.length - s1, ctxSamples);
  const inStart = s0 - padL;
  const inEnd = s1 + padR;
  const inLen = Math.max(1, inEnd - inStart);

  const chans = [];
  for (let c = 0; c < ch; c++) {
    const src = buf.getChannelData(c);
    const slice = new Float32Array(inLen);
    if (inEnd > inStart) slice.set(src.subarray(inStart, inEnd));
    chans.push(slice);
  }
  const out = await estirar(chans, sr, { semitonos, velocidad, cuidarVoz, onProgress });
  const expectedOut = Math.max(1, Math.round(segLen / velocidad));
  const outStart = padL > 0 ? Math.min(Math.max(0, out[0].length - expectedOut), Math.round(padL / velocidad)) : 0;
  const outLen = Math.max(1, Math.min(expectedOut, out[0].length - outStart));
  const res = new AudioBuffer({ length: outLen, numberOfChannels: ch, sampleRate: sr });
  for (let c = 0; c < ch; c++) {
    const d = (outStart === 0 && outLen === out[c].length) ? out[c] : out[c].subarray(outStart, outStart + outLen);
    res.copyToChannel(d, c);
  }
  return res;
}

/**
 * Agrupa regiones contiguas de la misma pista que comparten el mismo audio fuente y los mismos
 * parámetros de tono/velocidad, para estirarlas en una sola pasada continua sin bache ni clic
 * en la unión y sin mover la frontera ni una muestra.
 */
export function groupContiguousTargets(items) {
  const byTrack = new Map();
  for (const it of items) {
    if (!byTrack.has(it.track)) byTrack.set(it.track, []);
    byTrack.get(it.track).push(it);
  }
  const groups = [];
  for (const list of byTrack.values()) {
    const ordered = [...list].sort((a, b) => a.region.start - b.region.start);
    let cur = null;
    for (const it of ordered) {
      const prev = cur ? cur[cur.length - 1] : null;
      const canJoin = prev
        && !prev.returningBase && !it.returningBase
        && prev.srcAudioId === it.srcAudioId
        && Math.abs(prev.semi - it.semi) < 1e-4
        && Math.abs(prev.vel - it.vel) < 1e-4
        && prev.cuidarVoz === it.cuidarVoz
        && Math.abs((prev.region.start + prev.region.length) - it.region.start) < 2e-3
        && Math.abs((prev.srcOffset + prev.srcLength) - it.srcOffset) < 2e-3;
      if (canJoin) {
        cur.push(it);
      } else {
        if (cur) groups.push(cur);
        cur = [it];
      }
    }
    if (cur) groups.push(cur);
  }
  return groups;
}

/**
 * Revisa si al cambiar la duración de las regiones `items` ({ track, region, newLength })
 * alguna chocaría con otra región en su misma pista. No modifica el proyecto.
 */
export function detectOverlaps(items) {
  const byTrack = new Map();
  for (const it of items) {
    if (!byTrack.has(it.track)) byTrack.set(it.track, []);
    byTrack.get(it.track).push(it);
  }
  const hits = [];
  for (const [track, mine] of byTrack) {
    const lenById = new Map(mine.map((m) => [m.region.id, m.newLength]));
    const ordered = [...track.regions].sort((a, b) => a.start - b.start);
    let cursor = -Infinity;
    for (const r of ordered) {
      const len = lenById.has(r.id) ? lenById.get(r.id) : r.length;
      if (r.start < cursor - 1e-4) {
        hits.push({ track, region: r, overlap: cursor - r.start });
      }
      cursor = Math.max(cursor, r.start) + len;
    }
  }
  return hits;
}

/**
 * Acomoda las regiones de una pista tras aplicar cambios de duración sin borrar ni encimar audio:
 * cualquier región que quedaría pisada se recorre hacia la derecha lo justo para quedar pegada.
 * @param {Array} regions        regiones actuales de la pista (ya con los reemplazos hechos)
 * @param {Set<string>} touched  ids de regiones que cambiaron
 * @returns {{ regions: Array, shifted: number }}
 */
export function settleWithoutOverlap(regions, touched) {
  const ordered = [...regions].sort((a, b) => a.start - b.start || (touched.has(b.id) - touched.has(a.id)));
  let cursor = -Infinity;
  let shifted = 0;
  for (const r of ordered) {
    if (r.start < cursor - 1e-4) {
      r.start = cursor;
      shifted++;
    }
    cursor = r.start + r.length;
  }
  return { regions: ordered, shifted };
}

/**
 * Vista previa en vivo para «Tono y velocidad» (tanto de región como de canción completa).
 * Prepara un pedazo de hasta 12 s y lo reproduce en bucle sin clics; se detiene al cerrar la hoja.
 */
export class TonoPreview {
  constructor(engine) {
    this.engine = engine;
    this.buf = null;
    this.key = '';
    this.largo = 0;
    this.desde = 0;
    this.pos = 0;
    this.vivo = null;
    this.token = 0;
  }

  get sonando() { return !!this.vivo; }
  get avance() {
    if (!this.vivo || !this.largo) return this.pos;
    return (this.vivo.pos + Math.max(0, this.engine.ctx.currentTime - this.vivo.t)) % this.largo;
  }

  /**
   * Prepara la vista previa de una o varias regiones dentro de la canción (o aisladas si `solo`).
   * @param {object} project     proyecto actual
   * @param {Array} targets      [{ trackId, region, srcAudioId, srcOffset, srcLength, semi, vel, cuidarVoz }]
   * @param {number} playhead    posición actual de la línea blanca
   * @param {boolean} solo       true = solo las regiones elegidas; false = dentro de toda la canción
   */
  async prepararRegion(project, targets, playhead, solo = false) {
    const myToken = ++this.token;
    const key = 'r:' + (solo ? '1:' : '0:') + targets.map((t) => `${t.region.id}:${t.semi}:${t.vel.toFixed(4)}:${t.cuidarVoz ? 1 : 0}`).join('|');
    if (this.key === key && this.buf) return true;

    const e = this.engine;
    const rate = e.ensure().sampleRate;
    const minStart = Math.min(...targets.map((t) => t.region.start));
    const maxEnd = Math.max(...targets.map((t) => t.region.start + t.srcLength / t.vel));
    const span = Math.max(0.2, maxEnd - minStart);
    const largo = Math.min(PREVIEW_SEC, span);
    // Si la línea blanca cae dentro de la selección, empezamos cerca de ella; si no, al principio de la región.
    const desde = (playhead >= minStart && playhead < maxEnd - 0.5)
      ? Math.max(minStart, Math.min(playhead, maxEnd - largo))
      : minStart;

    const cloneProj = JSON.parse(JSON.stringify(project));
    const tempIds = [];
    const targetIds = new Set(targets.map((t) => t.region.id));

    try {
      for (const t of targets) {
        if (myToken !== this.token) return false;
        const buf = await e.getBuffer(t.srcAudioId);
        // Solo estiramos el pedazo visible dentro de la ventana de vista previa (+ un pequeño margen)
        const rStart = t.region.start;
        const newDur = t.srcLength / t.vel;
        const winA = Math.max(0, desde - rStart);
        const winB = Math.min(newDur, desde + largo - rStart);
        if (winB <= winA + 0.01) continue;
        const srcA = t.srcOffset + winA * t.vel;
        const srcLen = Math.min(t.srcLength - winA * t.vel, (winB - winA) * t.vel);
        const stretched = await stretchAudioSegment(buf, srcA, srcLen, {
          semitonos: t.semi, velocidad: t.vel, cuidarVoz: t.cuidarVoz,
        });
        if (myToken !== this.token) return false;
        const tid = '__tn_prev_' + myToken + '_' + tempIds.length;
        e.buffers.set(tid, stretched);
        tempIds.push(tid);
        const tr = cloneProj.tracks.find((x) => x.id === t.trackId);
        const reg = tr?.regions.find((x) => x.id === t.region.id);
        if (reg) {
          reg.audioId = tid;
          reg.start = rStart + winA;
          reg.offset = 0;
          reg.length = stretched.duration;
          reg.fadeIn = winA < 0.01 ? Math.min(stretched.duration, (t.region.fadeIn || 0) * (t.prevVel / t.vel)) : 0;
          reg.fadeOut = winB >= newDur - 0.01 ? Math.min(stretched.duration, (t.region.fadeOut || 0) * (t.prevVel / t.vel)) : 0;
        }
      }

      if (solo) {
        for (const tr of cloneProj.tracks) {
          tr.regions = tr.regions.filter((r) => targetIds.has(r.id));
          tr.muted = false;
          tr.solo = false;
        }
      }

      if (myToken !== this.token) return false;
      const mix = await e.renderMix(cloneProj, rate, { from: desde, length: largo + 0.04 });
      if (myToken !== this.token) return false;
      this.buf = taperLoop(mix, rate, largo);
      this.desde = desde;
      this.largo = this.buf.duration;
      this.pos = 0;
      this.key = key;
      return true;
    } finally {
      for (const tid of tempIds) e.buffers.delete(tid);
    }
  }

  /**
   * Prepara la vista previa de toda la canción (hasta 12 s desde la línea blanca).
   */
  async prepararCancion(project, playhead, { semitonos = 0, velocidad = 1, cuidarVoz = true }) {
    const myToken = ++this.token;
    const key = `c:${semitonos}:${velocidad.toFixed(4)}:${cuidarVoz ? 1 : 0}`;
    if (this.key === key && this.buf) return true;

    const e = this.engine;
    const rate = e.ensure().sampleRate;
    const end = projectEnd(project);
    if (end <= 0.05) return false;
    // Pedazo en tiempo original cuya duración estirada sea <= PREVIEW_SEC
    const origSpan = Math.min(end, PREVIEW_SEC * velocidad);
    const desde = Math.max(0, Math.min(playhead, Math.max(0, end - origSpan)));
    const mix = await e.renderMix(project, rate, { from: desde, length: origSpan });
    if (myToken !== this.token) return false;
    const stretched = await stretchAudioSegment(mix, 0, mix.duration, { semitonos, velocidad, cuidarVoz });
    if (myToken !== this.token) return false;
    this.buf = taperLoop(stretched, rate, stretched.duration);
    this.desde = desde / velocidad;
    this.largo = this.buf.duration;
    this.pos = 0;
    this.key = key;
    return true;
  }

  tocar() {
    this.parar();
    if (!this.buf) return;
    const ctx = this.engine.ensure();
    const t = ctx.currentTime + 0.025;
    const src = ctx.createBufferSource();
    src.buffer = this.buf;
    src.loop = true;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(1, t + 0.012);
    src.connect(out).connect(ctx.destination);
    const startAt = this.pos % Math.max(0.01, this.largo);
    src.start(t, startAt);
    this.vivo = { t, pos: startAt, src, out };
  }

  parar() {
    const v = this.vivo;
    if (!v) return;
    this.pos = this.avance;
    this.vivo = null;
    const t = this.engine.ctx.currentTime;
    v.out.gain.cancelScheduledValues(t);
    v.out.gain.setTargetAtTime(0, t, 0.005);
    try { v.src.stop(t + 0.05); } catch (e) {}
    setTimeout(() => { try { v.out.disconnect(); } catch (e) {} }, 180);
  }

  invalidar() {
    this.token++;
    this.key = '';
    this.buf = null;
  }

  destruir() {
    this.token++;
    this.parar();
    this.buf = null;
    this.key = '';
  }
}

function taperLoop(buf, rate, sec) {
  const n = Math.max(1, Math.min(buf.length, Math.round(sec * rate)));
  const ch = buf.numberOfChannels;
  const out = new AudioBuffer({ length: n, numberOfChannels: ch, sampleRate: rate });
  const edge = Math.min(Math.round(0.008 * rate), Math.floor(n / 4));
  for (let c = 0; c < ch; c++) {
    const d = out.getChannelData(c);
    d.set(buf.getChannelData(c).subarray(0, n));
    for (let i = 0; i < edge; i++) {
      const w = i / edge;
      d[i] *= w;
      d[n - 1 - i] *= w;
    }
  }
  return out;
}
