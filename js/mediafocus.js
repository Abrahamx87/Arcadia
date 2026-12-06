// Hace que el celular sepa que Arcadia está sonando.
//
// Por qué hace falta: Arcadia suena con Web Audio (para mezclar pistas y efectos en vivo), y Chrome en
// Android NO cuenta Web Audio como "música sonando". Por eso no salía Arcadia arriba en la barra, no se
// pausaba la música de otras apps y no aparecía en el panel de salida de audio (bocina, Bluetooth…).
//
// Solución: mientras Arcadia suena, se reproduce también un <audio> casi en silencio (un soplido a −96 dB,
// imposible de oír). Ese <audio> sí le dice a Android "estoy sonando": toma el foco de audio (las otras
// apps se pausan), aparece la tarjeta con portada y botones, y sale en el panel de dispositivos.
// Si otra app empieza a sonar, Android pausa ese <audio> y Arcadia también se pausa, como cualquier app.

/** WAV de 10 s, mono 8 kHz, con un ruidito de ±1 (−96 dB): inaudible, pero no es silencio "vacío". */
function quietWav() {
  const sr = 8000, n = sr * 10;
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  let seed = 7;
  for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; v.setInt16(44 + i * 2, (seed >> 16) % 2, true); }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/**
 * @param {object} o
 * @param {() => void} o.onExternalPause  Android le quitó el sonido a Arcadia (otra app empezó a sonar).
 */
const HOLD_MS = 10 * 60 * 1000;

export function createMediaFocus({ onExternalPause }) {
  const el = document.createElement('audio');
  el.src = quietWav();
  el.loop = true;
  el.preload = 'auto';
  el.setAttribute('playsinline', '');
  el.setAttribute('aria-hidden', 'true');
  el.style.display = 'none';
  document.body.appendChild(el);

  let want = false;      // ¿Arcadia está sonando?
  let ours = false;      // la pausa la pidió Arcadia (no Android)
  let offTimer = 0;

  el.addEventListener('pause', () => {
    if (ours) { ours = false; return; }
    if (want) { want = false; onExternalPause(); }   // otra app tomó el sonido, o se desconectó la bocina
  });

  return {
    /** Arcadia empezó a sonar. */
    on() {
      want = true;
      clearTimeout(offTimer);
      if (el.paused) el.play().catch(() => {});
    },
    /**
     * Arcadia se pausó. El audio escondido SIGUE 10 minutos (la tarjeta dice "en pausa"): si se soltara al
     * instante, Android deja de ver a Arcadia como la app de música y el panel de bocinas mostraba la
     * canción de otra app (ej. Opsound). Si otra app empieza a sonar, Android se lo quita solo.
     */
    off() {
      want = false;
      clearTimeout(offTimer);
      offTimer = setTimeout(() => { if (!want && !el.paused) { ours = true; el.pause(); } }, HOLD_MS);
    },
    /** Barra de progreso de la tarjeta de Android. */
    position(duration, position) {
      if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
      try {
        if (!(duration > 0)) return navigator.mediaSession.setPositionState();
        navigator.mediaSession.setPositionState({ duration, position: Math.max(0, Math.min(duration, position)), playbackRate: 1 });
      } catch (e) {}
    },
    el,
  };
}
