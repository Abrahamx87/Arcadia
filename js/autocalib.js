// Calibración AUTOMÁTICA con el micrófono.
//
// Suenan unos "chirridos" cortos por la bocina o los audífonos y el micrófono del celular los escucha.
// Con eso se mide cuánto tarda de verdad el sonido en salir (los Bluetooth tardan 150–300 ms) sin que
// tengas que tocar al ritmo. Lo que se mide es la vuelta completa (salida + micrófono); a eso se le
// resta lo que tarda el micrófono.

const N = 8, GAP = 0.6, LEAD = 0.9, CHIRP = 0.08;

// Grabadora mínima dentro del audio: manda cada pedacito del micrófono con el número exacto de muestra
// en el que entró, así sabemos el momento justo (en el reloj del audio) de cada sonido.
const REC = `class ArcadiaCalibRec extends AudioWorkletProcessor {
  constructor() { super(); this.on = true; this.port.onmessage = () => { this.on = false; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage({ f: currentFrame, d: ch.slice(0) });
    return this.on;
  }
}
registerProcessor('arcadia-calib-rec', ArcadiaCalibRec);`;

/** El sonido de prueba: un barrido de 1.2 a 4 kHz, fácil de reconocer aunque haya ruido. */
function chirp(sr) {
  const n = Math.round(CHIRP * sr), out = new Float32Array(n);
  const f0 = 1200, f1 = 4000;
  for (let i = 0; i < n; i++) {
    const t = i / sr, k = (f1 - f0) / CHIRP;
    const e = Math.min(1, i / (0.004 * sr), (n - i) / (0.004 * sr)), env = e * e; // casi plano: más fuerte
    out[i] = 0.98 * env * Math.sin(2 * Math.PI * (f0 * t + 0.5 * k * t * t));
  }
  return out;
}

/** Busca el micrófono del celular (no el de los audífonos: ese pondría el Bluetooth en "modo llamada"). */
async function phoneMic() {
  const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  let stream = await navigator.mediaDevices.getUserMedia({ audio: base });
  try {
    const label = (stream.getAudioTracks()[0] || {}).label || '';
    const bt = /bluetooth|buds|airpods|headset|hands-?free|sco|\bbt\b/i;
    if (bt.test(label)) {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && !bt.test(d.label));
      const pick = devs.find((d) => /built|interno|micr|phone|bottom|default/i.test(d.label)) || devs[0];
      if (pick) {
        stream.getTracks().forEach((t) => t.stop());
        stream = await navigator.mediaDevices.getUserMedia({ audio: { ...base, deviceId: { exact: pick.deviceId } } });
      }
    }
  } catch (e) {}
  return stream;
}

/**
 * Mide la vuelta completa (salida → aire → micrófono) en milisegundos.
 * Regresa { loopMs, inMs, hits, spread } o lanza un Error con un mensaje para Abraham.
 */
export async function measureLoop(ctx, onProgress = () => {}, afterMic = null) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Este navegador no deja usar el micrófono.');
  await ctx.resume().catch(() => {});
  if (!ctx._calibRec) {
    const url = URL.createObjectURL(new Blob([REC], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    ctx._calibRec = true;
  }
  let stream;
  try { stream = await phoneMic(); }
  catch (e) { throw new Error('Necesito permiso del micrófono para escuchar los clics. Dale "Permitir" y vuelve a intentar.'); }
  // Android puede haber pasado los audífonos a "modo llamada" (se oyen bajito): se regresa a modo música.
  let mode = null;
  if (afterMic) { mode = await afterMic(); setTimeout(afterMic, 300); }
  const track = stream.getAudioTracks()[0];
  const set = track && track.getSettings ? track.getSettings() : {};
  const inMs = set.latency > 0 && set.latency < 0.3 ? set.latency * 1000 : null;

  const sr = ctx.sampleRate;
  const src = ctx.createMediaStreamSource(stream);
  const rec = new AudioWorkletNode(ctx, 'arcadia-calib-rec', { numberOfInputs: 1, numberOfOutputs: 0 });
  const chunks = [];
  rec.port.onmessage = (e) => chunks.push(e.data);
  src.connect(rec);

  // los chirridos, agendados con el reloj del audio
  const tpl = chirp(sr);
  const buf = ctx.createBuffer(1, tpl.length, sr); buf.copyToChannel(tpl, 0);
  const t0 = ctx.currentTime + LEAD;
  const times = [];
  for (let i = 0; i < N; i++) {
    const at = t0 + i * GAP; times.push(at);
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(at);
  }
  const total = LEAD + N * GAP + 0.7;
  const tStart = performance.now();
  await new Promise((res) => {
    const iv = setInterval(() => {
      const el = (performance.now() - tStart) / 1000;
      onProgress(Math.min(1, el / total));
      if (el >= total) { clearInterval(iv); res(); }
    }, 100);
  });
  rec.port.postMessage('stop');
  src.disconnect();
  stream.getTracks().forEach((t) => t.stop());

  if (!chunks.length) throw new Error('El micrófono no mandó sonido. Revisa el permiso y vuelve a intentar.');
  // juntar todo lo grabado, sabiendo en qué muestra (del reloj del audio) empieza
  const f0 = chunks[0].f, last = chunks[chunks.length - 1];
  const len = last.f + last.d.length - f0;
  const x = new Float32Array(len);
  chunks.forEach((c) => x.set(c.d, c.f - f0));

  // Para cada chirrido: dónde se parece más lo grabado al sonido de prueba (correlación).
  const found = [];
  let tplE = 0; for (let j = 0; j < tpl.length; j++) tplE += tpl[j] * tpl[j];
  for (const at of times) {
    const a = Math.round(at * sr) - f0;
    const b = Math.round(at * sr) - f0 + Math.round(0.55 * sr);
    if (a < 0 || b + tpl.length > len) continue;
    let best = -1, bestV = 0, sum = 0, cnt = 0;
    for (let k = a; k < b; k += 2) {
      let v = 0;
      for (let j = 0; j < tpl.length; j += 2) v += x[k + j] * tpl[j];
      v = Math.abs(v); sum += v; cnt++;
      if (v > bestV) { bestV = v; best = k; }
    }
    // afinar alrededor del mejor punto, muestra por muestra
    for (let k = Math.max(a, best - 2); k <= Math.min(b, best + 2); k++) {
      let v = 0; for (let j = 0; j < tpl.length; j++) v += x[k + j] * tpl[j];
      if (Math.abs(v) > bestV * 2) { bestV = Math.abs(v) / 2; best = k; }
    }
    const snr = bestV / Math.max(1e-9, sum / cnt);
    if (best >= 0 && snr > 4) found.push(((best + f0) / sr - at) * 1000);
  }
  if (found.length < 5) throw Object.assign(new Error('No alcancé a oír los clics. Sube el volumen y pega un audífono al micrófono de abajo del celular, en un lugar callado.'), { mode });
  found.sort((p, q) => p - q);
  const mid = found.slice(1, -1).length >= 3 ? found.slice(1, -1) : found;
  const loopMs = mid[mid.length >> 1];
  const spread = mid[mid.length - 1] - mid[0];
  if (spread > 25) throw new Error('Los clics llegaron muy disparejos (mucho ruido). Inténtalo otra vez en un lugar más callado.');
  return { loopMs: Math.round(loopMs), inMs, hits: found.length, spread: Math.round(spread), mode };
}
