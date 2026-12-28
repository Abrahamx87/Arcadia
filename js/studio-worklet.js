// Arcadia — herramientas de estudio que necesitan mirar el sonido muestra por muestra:
//   eses       → baja solo las "s" y "ch" que pican (de-esser)
//   espacio    → el instrumental se hace a un lado, solo en los medios y solo mientras alguien canta
//   limitador  → volumen final fuerte sin picos: mira 3 ms adelante y baja antes de que llegue el pico

const dB = (x) => 20 * Math.log10(x + 1e-9);
const coef = (sec) => Math.exp(-1 / (sec * sampleRate));

/** Biquad (forma directa II transpuesta). */
class Biquad {
  constructor() { this.z1 = 0; this.z2 = 0; this.key = ''; }
  bandpass(f, q) { this.make('b', f, q, (cs, al) => [al, 0, -al]); return this; }
  highpass(f, q) { this.make('h', f, q, (cs) => [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2]); return this; }
  make(k, f, q, top) {
    const key = k + f + ':' + q; if (key === this.key) return; this.key = key;
    const w = 2 * Math.PI * Math.min(f, sampleRate * 0.45) / sampleRate, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    const [b0, b1, b2] = top(cs, al);
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = -2 * cs / a0; this.a2 = (1 - al) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}
const knob = (name, defaultValue, minValue, maxValue) => ({ name, defaultValue, minValue, maxValue, automationRate: 'k-rate' });

class Eses extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [knob('amount', 6, 0, 18), knob('freq', 6000, 3000, 10000)]; }
  constructor() { super(); this.f = [new Biquad(), new Biquad()]; this.s = 0; this.v = 0; this.g = 0; this.up = coef(0.001); this.down = coef(0.05); this.slow = coef(0.02); }
  process([inp], [out], p) {
    if (!inp.length) return true;
    const n = inp[0].length, max = p.amount[0];
    this.f.forEach((f) => f.highpass(p.freq[0], 0.7));
    for (let i = 0; i < n; i++) {
      let hs = 0, vs = 0; const h = [0, 0];
      for (let c = 0; c < out.length; c++) { const x = (inp[c] || inp[0])[i]; h[c] = this.f[c].run(x); hs += h[c] * h[c]; vs += x * x; }
      this.s = hs + (this.s - hs) * this.slow; this.v = vs + (this.v - vs) * this.slow;
      // una "s" es casi puro agudo: se compara contra la voz completa, así funciona igual con voz bajita o fuerte
      const share = 10 * Math.log10((this.s + 1e-12) / (this.v + 1e-9));
      const want = this.v > 1e-7 ? Math.max(0, Math.min(max, (share + 9) * 1.5)) : 0;
      this.g = want + (this.g - want) * (want > this.g ? this.up : this.down);
      const k = 1 - Math.pow(10, -this.g / 20);
      for (let c = 0; c < out.length; c++) out[c][i] = (inp[c] || inp[0])[i] - k * h[c];
    }
    return true;
  }
}
registerProcessor('eses', Eses);

class Espacio extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [knob('depth', 4, 0, 12), knob('freq', 2000, 500, 5000), knob('all', 1, 0, 6)]; }
  constructor() { super(); this.bp = new Biquad(); this.e = 0; this.a = 0; this.env = coef(0.015); this.up = coef(0.02); this.down = coef(0.18); }
  process([inp, key], [out], p) {
    if (!inp.length) return true;
    const n = inp[0].length, L = inp[0], R = inp[1] || inp[0], k0 = key && key[0], k1 = key && (key[1] || key[0]);
    this.bp.bandpass(p.freq[0], 0.6);
    for (let i = 0; i < n; i++) {
      const v = k0 ? (k0[i] * k0[i] + k1[i] * k1[i]) / 2 : 0;
      this.e = v + (this.e - v) * this.env;
      const want = Math.max(0, Math.min(1, (10 * Math.log10(this.e + 1e-12) + 44) / 20));   // −44 dB: nada · −24 dB: todo
      this.a = want + (this.a - want) * (want > this.a ? this.up : this.down);
      // solo el centro, donde vive la voz: guitarras y coros a los lados quedan intactos
      const d = (1 - Math.pow(10, -p.depth[0] * this.a / 20)) * this.bp.run((L[i] + R[i]) / 2);
      const g = Math.pow(10, -p.all[0] * this.a / 20);
      out[0][i] = (L[i] - d) * g; if (out[1]) out[1][i] = (R[i] - d) * g;
    }
    return true;
  }
}
registerProcessor('espacio', Espacio);

class Limitador extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [knob('ceiling', 0.88, 0.1, 1)]; }
  constructor() {
    super();
    const N = this.N = Math.round(sampleRate * 0.003);
    this.d = [new Float32Array(N), new Float32Array(N)]; this.i = 0;
    this.box = new Float32Array(N).fill(1); this.sum = N; this.q = []; this.t = 0; this.g = 1; this.rel = coef(0.09);
    // picos entre muestras (true peak): 3 puntos intermedios con un filtro sinc de 12
    this.h = [0.25, 0.5, 0.75].map((f) => Array.from({ length: 12 }, (_, k) => { const x = k - 6 + f || 1e-9; return Math.sin(Math.PI * x) / (Math.PI * x) * (0.5 + 0.5 * Math.cos(Math.PI * x / 6.5)); }));
    this.w = [new Float32Array(24), new Float32Array(24)]; this.wi = 0; this.hot = 0;
  }
  process([inp], [out], p) {
    if (!inp.length) return true;
    const n = inp[0].length, N = this.N, top = p.ceiling[0];
    for (let i = 0; i < n; i++) {
      let pk = 0; const wi = this.wi;
      for (let c = 0; c < 2; c++) {
        const x = (inp[c] || inp[0])[i], w = this.w[c];
        w[wi] = w[wi + 12] = x;
        const a = Math.abs(x); if (a > pk) pk = a;
        if (a > top * 0.45) this.hot = 26;                       // el punto intermedio se calcula 6 muestras después: no soltar antes
        if (this.hot > 0 && this.hot--) for (const h of this.h) { let s = 0; for (let k = 0; k < 12; k++) s += w[wi + 12 - k] * h[k]; s = Math.abs(s); if (s > pk) pk = s; }
      }
      this.wi = (wi + 1) % 12;
      // lo más que hay que bajar en los próximos 3 ms, y se llega ahí en rampa
      const want = pk > top ? top / pk : 1, q = this.q;
      while (q.length && q[q.length - 1][1] >= want) q.pop();
      q.push([this.t, want]); while (q[0][0] <= this.t - N) q.shift();
      this.t++;
      this.g = Math.min(q[0][1], 1 + (this.g - 1) * this.rel);
      const j = this.i; this.sum += this.g - this.box[j]; this.box[j] = this.g;
      const g = Math.min(1, this.sum / N);
      for (let c = 0; c < 2; c++) { const y = this.d[c][j]; this.d[c][j] = (inp[c] || inp[0])[i]; if (out[c]) out[c][i] = Math.max(-top, Math.min(top, y * g)); }
      this.i = (j + 1) % N;
    }
    return true;
  }
}
registerProcessor('limitador', Limitador);
