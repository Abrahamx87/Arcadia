// Efectos de corte: se aplican a un "pedacito" seleccionado de una región y se quedan grabados en el audio
// (como cuando un ingeniero "imprime" el efecto). El pedacito no se mueve de lugar: todo queda acomodado
// en el mismo tiempo, así que la canción sigue cuadrando con el beat.
//
//   reverse   → la sílaba al revés (ej. "ca" de "casa")
//   swell     → reverb al revés: un eco que CRECE y entra justo en la sílaba
//   underwater→ "bajo el agua": filtro que se va abriendo a lo largo del pedacito
//   stutter   → trabado: el inicio del pedacito se repite, cada vez más cortito
//   tapestop  → frenón: se hace grave y lento hasta detenerse (como casetera)

export const CUT_FX = [
  { id: 'reverse', name: 'Reversa', hint: 'La sílaba al revés' },
  { id: 'swell', name: 'Reverb al revés', hint: 'Eco que crece antes de la sílaba' },
  { id: 'underwater', name: 'Bajo el agua', hint: 'Se destapa poco a poco' },
  { id: 'stutter', name: 'Trabado', hint: 'Se repite cada vez más corto' },
  { id: 'tapestop', name: 'Frenón', hint: 'Se frena hasta detenerse' },
];

const FADE = (sr) => Math.max(16, Math.round(sr * 0.004)); // 4 ms para que nada truene en los cortes

function copy(chans) { return chans.map((c) => new Float32Array(c)); }
/** Une el pedazo nuevo con lo de alrededor con un cruce cortito, sin clics. */
function blend(out, orig, a, b, sr) {
  const f = FADE(sr);
  for (let c = 0; c < out.length; c++) {
    for (let i = 0; i < f; i++) {
      const t = i / f;
      if (a + i < b) out[c][a + i] = orig[c][a + i] * (1 - t) + out[c][a + i] * t;
      if (b - 1 - i >= a) out[c][b - 1 - i] = orig[c][b - 1 - i] * (1 - t) + out[c][b - 1 - i] * t;
    }
  }
}

function reverse(chans, a, b, sr) {
  const out = copy(chans);
  for (let c = 0; c < out.length; c++) {
    for (let i = a; i < b; i++) out[c][i] = chans[c][b - 1 - (i - a)];
  }
  blend(out, chans, a, b, sr);
  return { chans: out, pre: 0 };
}

/** Filtro pasa-bajos (biquad) cuya frecuencia sube de 250 Hz a ~18 kHz a lo largo del pedacito. */
function underwater(chans, a, b, sr) {
  const out = copy(chans);
  const n = b - a, block = 32;
  for (let c = 0; c < out.length; c++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let b0, b1, b2, a1, a2;
    for (let i = 0; i < n; i++) {
      if (i % block === 0) {
        const t = i / n;
        const f = Math.min(sr * 0.45, 250 * Math.pow(18000 / 250, Math.pow(t, 1.6)));
        const w = 2 * Math.PI * f / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * 0.9);
        const a0 = 1 + al;
        b0 = (1 - cs) / 2 / a0; b1 = (1 - cs) / a0; b2 = b0; a1 = -2 * cs / a0; a2 = (1 - al) / a0;
      }
      const x = chans[c][a + i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[c][a + i] = y;
    }
  }
  blend(out, chans, a, b, sr);
  return { chans: out, pre: 0 };
}

/** Trabado: la primera mitad repite el inicio del pedacito y la segunda lo repite al doble de rápido. */
function stutter(chans, a, b, sr, bpm) {
  const out = copy(chans);
  const beat = (60 / (bpm || 95)) * sr;
  const n = b - a;
  const f = FADE(sr);
  // Al menos 4 repeticiones en la primera mitad y 8 en la segunda ("ca-ca-ca-ca-cacacacaca")
  const first = Math.min(Math.round(beat / 4), Math.round(n / 8));
  const sizes = [first, Math.round(first / 2)];
  let pos = a, half = a + Math.round(n / 2);
  for (const [k, size] of sizes.entries()) {
    const L = Math.max(f * 3, size);
    const end = k === 0 ? half : b;
    while (pos < end) {
      for (let i = 0; i < L && pos + i < end; i++) {
        const env = Math.min(1, i / f, (L - i) / f);
        for (let c = 0; c < out.length; c++) out[c][pos + i] = chans[c][a + i] * env;
      }
      pos += L;
    }
  }
  blend(out, chans, a, b, sr);
  return { chans: out, pre: 0 };
}

/** Frenón: lee el audio cada vez más lento (y más grave) hasta parar; el resto del pedacito queda en silencio. */
function tapestop(chans, a, b, sr) {
  const out = copy(chans);
  const n = b - a;
  for (let c = 0; c < out.length; c++) {
    let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const rate = Math.pow(Math.max(0, 1 - t), 1.4);
      const j = Math.floor(p), fr = p - j;
      const s0 = chans[c][a + j] ?? 0, s1 = chans[c][a + j + 1] ?? 0;
      const fadeOut = t > 0.92 ? (1 - t) / 0.08 : 1;
      out[c][a + i] = (s0 * (1 - fr) + s1 * fr) * fadeOut;
      p += rate;
    }
  }
  blend(out, chans, a, b, sr);
  return { chans: out, pre: 0 };
}

/** Reverb al revés: se voltea la sílaba, se le pone reverb, se voltea otra vez y esa cola
 *  (que ahora CRECE) se coloca justo antes de la sílaba. Si no cabe dentro de la región, la región
 *  se alarga hacia atrás (pre) para que el efecto quede completo. */
async function swell(chans, a, b, sr, bpm) {
  const beat = 60 / (bpm || 95);
  const swellSec = Math.min(2.2, Math.max(0.8, beat * 2));       // ~2 tiempos del beat (igual que swellSeconds en app.js)
  const S = Math.round(swellSec * sr);
  const ch = chans.length;
  const segLen = b - a;
  // Impulso de reverb: ruido que se apaga (sala grande y brillante)
  const irLen = Math.round(sr * (swellSec + 0.6));
  const ctx = new OfflineAudioContext(ch, segLen + irLen, sr);
  const ir = ctx.createBuffer(2, irLen, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let seed = 9001 + c * 313, lp = 0;
    for (let i = 0; i < irLen; i++) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 2147483647) * 2 - 1;
      lp += 0.55 * (noise - lp);
      d[i] = lp * Math.exp(-5.2 * i / irLen);
    }
  }
  const src = ctx.createBuffer(ch, segLen, sr);
  for (let c = 0; c < ch; c++) {
    const d = src.getChannelData(c);
    for (let i = 0; i < segLen; i++) d[i] = chans[c][b - 1 - i];  // sílaba volteada
  }
  const node = ctx.createBufferSource(); node.buffer = src;
  const conv = ctx.createConvolver(); conv.normalize = true; conv.buffer = ir;
  node.connect(conv); conv.connect(ctx.destination); node.start();
  const wet = await ctx.startRendering();
  // Volteada otra vez: lo que estaba DESPUÉS ahora va ANTES de la sílaba y crece hacia ella
  const tail = [];
  let peak = 0;
  for (let c = 0; c < ch; c++) {
    const w = wet.getChannelData(Math.min(c, wet.numberOfChannels - 1));
    const t = new Float32Array(S);
    // muestra k del swell (k=0 lejos de la sílaba, k=S-1 pegado a ella)
    for (let k = 0; k < S; k++) {
      const idx = segLen + (S - 1 - k);
      t[k] = idx < w.length ? w[idx] : 0;
      if (Math.abs(t[k]) > peak) peak = Math.abs(t[k]);
    }
    tail.push(t);
  }
  // Volumen: que el pico del swell quede parecido al pico de la sílaba
  let segPeak = 0;
  for (let c = 0; c < ch; c++) for (let i = a; i < b; i++) segPeak = Math.max(segPeak, Math.abs(chans[c][i]));
  const gain = peak > 0 ? (segPeak * 0.9) / peak : 0;
  const pre = Math.max(0, S - a);           // lo que falta antes del inicio de la región
  const len = chans[0].length + pre;
  const out = [];
  for (let c = 0; c < ch; c++) {
    const o = new Float32Array(len);
    o.set(chans[c], pre);
    const start = a + pre - S;
    for (let k = 0; k < S; k++) {
      const fadeIn = Math.min(1, k / (S * 0.15));   // entra suave
      o[start + k] += tail[c][k] * gain * fadeIn;
    }
    out.push(o);
  }
  return { chans: out, pre };
}

/**
 * @param {string} kind  id de CUT_FX
 * @param {Float32Array[]} chans  audio de la región (un arreglo por canal)
 * @param {number} sr  muestras por segundo
 * @param {number} a,b  inicio y fin del pedacito (en muestras, dentro de la región)
 * @param {number} bpm
 * @returns {Promise<{chans: Float32Array[], pre: number}>}  pre = muestras que se agregaron al inicio
 */
export async function applyCutFx(kind, chans, sr, a, b, bpm) {
  a = Math.max(0, Math.min(a, chans[0].length - 1));
  b = Math.max(a + 1, Math.min(b, chans[0].length));
  if (kind === 'reverse') return reverse(chans, a, b, sr);
  if (kind === 'underwater') return underwater(chans, a, b, sr);
  if (kind === 'stutter') return stutter(chans, a, b, sr, bpm);
  if (kind === 'tapestop') return tapestop(chans, a, b, sr);
  if (kind === 'swell') return swell(chans, a, b, sr, bpm);
  throw new Error('Efecto desconocido: ' + kind);
}
