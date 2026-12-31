// Arcadia — motor de cambio de tono y velocidad (Signalsmith Stretch 1.3.2 WASM, licencia MIT).
// Cambia tono (−12 a +12 semitonos) y velocidad (50 % a 200 %) de forma independiente, con
// preservación de formantes («Cuidar la voz») y compensación exacta de latencia (inputLatency + outputLatency).
// Corre en un Web Worker para no congelar la interfaz en canciones largas, con respaldo automático en el hilo principal.

import SignalsmithStretch from './vendor/signalsmith-stretch.js';

const TONALITY_HZ = 8000;   // preserva el timbre natural en agudos
const FORMANT_BASE_HZ = 100; // base vocal equilibrada (voces graves, medias y agudas)
const BLOCK_OUT = 4096;

/**
 * Núcleo compartido (lo usan el Web Worker y el respaldo en hilo principal).
 * Compensación de latencia:
 *   Signalsmith Stretch tiene `inLat` muestras de adelanto de entrada y `outLat` de retraso de salida.
 *   Pre-alimentamos `preOut = outLat * 2` muestras de calentamiento antes de t = 0 (en silencio)
 *   y descartamos exactamente `skipOut = outLat + preOut` muestras al principio.
 *   Así cada golpe en `t` cae exactamente en `t / velocidad` (±<1 ms) y las orillas no se comen.
 */
export function estirarEnModulo(M, chans, sr, { semitonos = 0, velocidad = 1, cuidarVoz = true, onProgress = null, yieldFn = null } = {}) {
  const ch = chans.length;
  if (!ch) return [];
  const inLen = chans[0].length;
  if (inLen === 0) return chans.map(() => new Float32Array(0));
  const outLen = Math.max(0, Math.round(inLen / velocidad));
  if (Math.abs(semitonos) < 1e-6 && Math.abs(velocidad - 1) < 1e-6) {
    if (onProgress) onProgress(1);
    return chans.map((c) => new Float32Array(c));
  }
  if (outLen === 0) {
    if (onProgress) onProgress(1);
    return chans.map(() => new Float32Array(0));
  }

  M._presetDefault(ch, sr);
  M._reset();
  M._setTransposeSemitones(semitonos, TONALITY_HZ / sr);
  const comp = cuidarVoz && Math.abs(semitonos) > 1e-6 ? 1 : 0;
  M._setFormantSemitones(0, comp);
  M._setFormantBase(comp ? FORMANT_BASE_HZ / sr : 0);

  const inLat = M._inputLatency();
  const outLat = M._outputLatency();
  const maxChunk = Math.max(Math.ceil(BLOCK_OUT * Math.max(1, velocidad)) + 256, inLat + 256, BLOCK_OUT);
  const ptr = M._setBuffers(ch, maxChunk);

  const preOut = outLat * 2;
  const skipOut = outLat + preOut;
  const totalOut = skipOut + outLen;
  const prePad = preOut * velocidad;
  const seekStart = Math.round(-prePad);

  // 1) Pre-alimentación inicial para alinear el tiempo interno con -prePad
  {
    const mem = M.HEAP8.buffer;
    for (let c = 0; c < ch; c++) {
      const dst = new Float32Array(mem, ptr + c * maxChunk * 4, inLat);
      dst.fill(0);
      const s0 = Math.max(0, seekStart), s1 = Math.min(inLen, seekStart + inLat);
      if (s1 > s0) dst.set(chans[c].subarray(s0, s1), s0 - seekStart);
    }
    M._seek(inLat, velocidad);
  }

  let inCursor = seekStart + inLat;
  let outCursor = 0;
  let lastPct = -1;
  const out = Array.from({ length: ch }, () => new Float32Array(outLen));

  const step = () => {
    const outChunk = Math.min(BLOCK_OUT, totalOut - outCursor);
    const targetIn = Math.round(-prePad + inLat + (outCursor + outChunk) * velocidad);
    const inChunk = Math.max(0, Math.min(maxChunk, targetIn - inCursor));
    const mem = M.HEAP8.buffer;
    for (let c = 0; c < ch; c++) {
      const dst = new Float32Array(mem, ptr + c * maxChunk * 4, inChunk);
      dst.fill(0);
      const s0 = Math.max(0, inCursor), s1 = Math.min(inLen, inCursor + inChunk);
      if (s1 > s0) dst.set(chans[c].subarray(s0, s1), s0 - inCursor);
    }
    M._process(inChunk, outChunk);
    inCursor += inChunk;

    // La memoria de WASM puede crecer en _process: siempre se toma el búfer fresco.
    const memAfter = M.HEAP8.buffer;
    const c0 = Math.max(0, skipOut - outCursor);
    const c1 = Math.min(outChunk, skipOut + outLen - outCursor);
    if (c1 > c0) {
      const dstPos = outCursor + c0 - skipOut;
      for (let c = 0; c < ch; c++) {
        const srcView = new Float32Array(memAfter, ptr + (ch + c) * maxChunk * 4, outChunk);
        out[c].set(srcView.subarray(c0, c1), dstPos);
      }
    }
    outCursor += outChunk;
    if (onProgress) {
      const pct = Math.min(100, Math.floor((outCursor / totalOut) * 100));
      if (pct >= lastPct + 4 || outCursor >= totalOut) { lastPct = pct; onProgress(outCursor / totalOut); }
    }
  };

  if (!yieldFn) {
    while (outCursor < totalOut) step();
    return out;
  }

  // Versión asíncrona por pedazos para no trabar la pantalla si corre en el hilo principal
  return (async () => {
    let t = performance.now();
    while (outCursor < totalOut) {
      step();
      if (outCursor < totalOut && performance.now() - t > 28) {
        await yieldFn();
        t = performance.now();
      }
    }
    return out;
  })();
}

// ---------- Hilo secundario (Web Worker) con respaldo en el hilo principal ----------
let worker = null;
let workerFailed = false;
let jobId = 0;
const pending = new Map();

function ensureWorker() {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    const w = new Worker(new URL('./estirar-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const d = e.data;
      const p = pending.get(d.id);
      if (!p) return;
      if (d.type === 'progress') { p.onProgress && p.onProgress(d.value); return; }
      pending.delete(d.id);
      if (d.type === 'done') p.resolve(d.out);
      else p.reject(new Error(d.message || 'Error al cambiar tono o velocidad'));
    };
    w.onerror = () => {
      workerFailed = true;
      worker = null;
      for (const [, p] of pending) p.fallback();
      pending.clear();
    };
    worker = w;
    return w;
  } catch (e) {
    workerFailed = true;
    return null;
  }
}

let mainMod = null;
let mainQueue = Promise.resolve();
async function getMainMod() {
  if (!mainMod) {
    mainMod = SignalsmithStretch().then((M) => { M._main(); return M; });
  }
  return mainMod;
}

function runMain(chans, sr, opts) {
  const job = mainQueue.then(async () => {
    const M = await getMainMod();
    return estirarEnModulo(M, chans, sr, { ...opts, yieldFn: () => new Promise((r) => setTimeout(r, 0)) });
  });
  mainQueue = job.catch(() => {});
  return job;
}

/**
 * Cambia el tono y/o la velocidad de un audio (arreglo de Float32Array, uno por canal).
 * @param {Float32Array[]} chans  canales de entrada (no se modifican)
 * @param {number} sr             frecuencia de muestreo (44100, 48000…)
 * @param {{ semitonos?: number, velocidad?: number, cuidarVoz?: boolean, onProgress?: (p: number) => void }} [opts]
 * @returns {Promise<Float32Array[]>}  canales nuevos de largo exacto Math.round(n / velocidad)
 */
export async function estirar(chans, sr, { semitonos = 0, velocidad = 1, cuidarVoz = true, onProgress = null } = {}) {
  semitonos = Number(semitonos) || 0;
  velocidad = Number(velocidad) || 1;
  if (!(velocidad > 0)) throw new Error('La velocidad debe ser mayor que cero');
  if (!chans || !chans.length) return [];
  const inLen = chans[0].length;
  if (inLen === 0 || (Math.abs(semitonos) < 1e-6 && Math.abs(velocidad - 1) < 1e-6)) {
    if (onProgress) onProgress(1);
    return chans.map((c) => new Float32Array(c));
  }

  const w = ensureWorker();
  if (!w) return runMain(chans, sr, { semitonos, velocidad, cuidarVoz, onProgress });

  return new Promise((resolve, reject) => {
    const id = ++jobId;
    const copies = chans.map((c) => c.slice());
    pending.set(id, {
      resolve,
      reject,
      onProgress,
      fallback: () => runMain(chans, sr, { semitonos, velocidad, cuidarVoz, onProgress }).then(resolve, reject),
    });
    w.postMessage(
      { id, chans: copies, sr, semitonos, velocidad, cuidarVoz },
      copies.map((c) => c.buffer),
    );
  });
}
