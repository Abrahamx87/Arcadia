// Arcadia — transiciones de estudio, hechas aquí mismo (sin descargar sonidos ni pedir permiso a nadie).
// Las que "llegan" (subida, plato) terminan en la línea blanca; las que "caen" (golpe, bajada) empiezan en ella.

export const TRANSITIONS = {
  subida: { label: 'Subida', hint: 'Crece y llega a la línea blanca', beats: 4, ends: true },
  plato:  { label: 'Plato al revés', hint: 'Succión corta antes del golpe', beats: 2, ends: true },
  golpe:  { label: 'Golpe', hint: 'Impacto grave con cola', beats: 4, ends: false },
  bajada: { label: 'Bajada', hint: 'El aire cae después del golpe', beats: 4, ends: false },
};

/** Dos canales estéreo de `beats` tiempos del BPM. Siempre sale igual (semilla fija). */
export function makeTransition(kind, bpm, sr) {
  const t = TRANSITIONS[kind];
  if (!t) throw new Error('Transición desconocida: ' + kind);
  const secs = t.beats * 60 / (bpm || 95), n = Math.round(secs * sr), out = [new Float32Array(n), new Float32Array(n)];
  let phase = 0;
  const env = {
    subida: (x) => Math.pow(x, 2.2), plato: (x) => Math.pow(x, 3.2),
    golpe: (x, s) => Math.exp(-s * 7) * 0.8 + Math.exp(-s * 2.2) * 0.12, bajada: (x) => Math.pow(1 - x, 2),
  }[kind];
  const freq = {
    subida: (x) => 350 * Math.pow(28, x), plato: (x) => 5000 + 3500 * x,
    golpe: (x, s) => 250 + 3500 * Math.exp(-s * 9), bajada: (x) => 9000 * Math.pow(0.045, x),
  }[kind];
  for (let c = 0; c < 2; c++) {
    let seed = 4241 + c * 977, low = 0, band = 0;                // ruido distinto por lado = ancho
    for (let i = 0; i < n; i++) {
      const x = i / n, s = i / sr;
      seed = (seed * 16807) % 2147483647;
      const noise = seed / 2147483647 * 2 - 1;
      const f = 2 * Math.sin(Math.PI * Math.min(freq(x, s), sr * 0.16) / sr), q = kind === 'subida' ? 0.5 : 0.9;
      low += f * band; const high = noise - low - q * band; band += f * high;     // filtro que se mueve
      out[c][i] = (kind === 'golpe' ? low : kind === 'plato' ? high : band) * env(x, s);
    }
  }
  if (kind === 'golpe') for (let i = 0; i < n; i++) {             // el cuerpo grave va al centro
    const s = i / sr; phase += 2 * Math.PI * (38 + 75 * Math.exp(-s * 16)) / sr;
    const v = Math.sin(phase) * Math.exp(-s * 3.2) * 1.3; out[0][i] += v; out[1][i] += v;
  }
  const fade = Math.round(sr * 0.004); let peak = 0;
  for (const d of out) for (let i = 0; i < n; i++) { d[i] *= Math.min(1, (i + 1) / (t.ends ? fade : 8), (n - i) / fade); peak = Math.max(peak, Math.abs(d[i])); }
  for (const d of out) for (let i = 0; i < n; i++) d[i] *= 0.7 / peak;
  return out;
}
