// Web Worker para js/estirar.js: procesa tono y velocidad fuera del hilo principal
// para que la interfaz siga fluida en el celular incluso con canciones de 4 minutos.
import SignalsmithStretch from './vendor/signalsmith-stretch.js';
import { estirarEnModulo } from './estirar.js';

let modPromise = null;
function getMod() {
  if (!modPromise) {
    modPromise = SignalsmithStretch().then((M) => { M._main(); return M; });
  }
  return modPromise;
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const { id, chans, sr, semitonos, velocidad, cuidarVoz } = e.data;
  queue = queue.then(async () => {
    try {
      const M = await getMod();
      const out = estirarEnModulo(M, chans, sr, {
        semitonos,
        velocidad,
        cuidarVoz,
        onProgress: (value) => self.postMessage({ id, type: 'progress', value }),
      });
      self.postMessage({ id, type: 'done', out }, out.map((c) => c.buffer));
    } catch (err) {
      self.postMessage({ id, type: 'error', message: err?.message || String(err) });
    }
  });
};
