// Puente con la app de Android (APK). En Chrome todo esto se apaga solo y no hace nada.
//
// La app trae un "plugin" propio (ArcadiaNative, en Java) que hace lo que una página web no puede:
//   · Sesión de música de Android de verdad (tarjeta, pantalla de bloqueo, panel de bocinas de Samsung)
//   · Foco de audio: si otra app empieza a sonar, Arcadia se pausa (y al revés)
//   · Guardar archivos en Descargas › Arcadia y compartirlos
//   · Actualizarse sola, como Opsound

const cap = () => window.Capacitor;
export const isApp = () => !!(cap() && cap().isNativePlatform && cap().isNativePlatform() && cap().Plugins && cap().Plugins.ArcadiaNative);
const N = () => cap().Plugins.ArcadiaNative;

// ---------- Música ----------
let lastArt = null;
/** Le cuenta a Android qué suena: título, portada, si está sonando y en qué segundo va. */
export async function media(state) {
  if (!isApp()) return;
  const s = { ...state };
  if (s.artworkUrl && s.artworkUrl !== lastArt) {
    try { s.artwork = await urlToBase64(s.artworkUrl, 512); lastArt = s.artworkUrl; } catch (e) {}
  }
  delete s.artworkUrl;
  try { await N().media(s); } catch (e) { console.warn('media', e); }
}
/** Botones de la tarjeta / audífonos / otra app que empezó a sonar. */
export function onMediaAction(fn) {
  if (!isApp()) return;
  N().addListener('media', (e) => fn(e.action, e));
}

// ---------- «Mandar a Arcadia» desde tu web ----------
/** Convierte arcadia://recibir?d=… en el #recibir=… de siempre, así se usa el mismo camino que en Chrome. */
function toHash(url) {
  const m = /[?&]d=([^&#]+)/.exec(url || '');
  return m ? '#recibir=' + m[1] : null;
}
/** Si la app se abrió (o ya estaba abierta) con un envío, lo pasa a la página. */
export async function watchIncoming(go) {
  if (!isApp()) return;
  N().addListener('incoming', (e) => { const h = toHash(e.url); if (h) go(h); });
  try { const r = await N().takeLaunchUrl(); const h = toHash(r && r.url); if (h) go(h); } catch (e) {}
}

// ---------- Archivos ----------
const CHUNK = 3 * 1024 * 1024; // pedazos de 3 MB para que el puente no se trabe con archivos grandes
/** Guarda (Descargas › Arcadia) o comparte un archivo desde la app. */
export async function saveFile(blob, name, mime, action) {
  const { id } = await N().fileBegin({ name });
  for (let i = 0; i < blob.size; i += CHUNK) {
    await N().fileChunk({ id, data: await toBase64(blob.slice(i, i + CHUNK)) });
  }
  return N().fileEnd({ id, name, mime, action });
}

// ---------- Actualizaciones (como Opsound) ----------
export const appInfo = () => N().appInfo();
export const checkUpdate = () => N().checkUpdate();
export function downloadUpdate(onProgress) {
  const h = N().addListener('updateProgress', onProgress);
  return N().downloadUpdate().finally(async () => { try { (await h).remove(); } catch (e) {} });
}
export const installUpdate = () => N().installUpdate();

// ---------- Utilidades ----------
function toBase64(blob) {
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => bad(r.error);
    r.readAsDataURL(blob);
  });
}
async function urlToBase64(url, size) {
  const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// ---------- Por dónde sale el sonido ----------
/** Avisa ahora y cada vez que cambias de bocina / cable / Bluetooth: fn({type, name, androidMs}). */
export async function watchRoute(fn) {
  if (!isApp()) return false;
  try {
    N().addListener('route', (r) => fn(r));
    fn(await N().audioRoute());
    return true;
  } catch (e) { return false; } // app vieja sin esta función: se actualiza sola
}
/** Si Android puso el audio en "modo llamada" (pasa al abrir el micrófono), lo regresa a modo música. */
export async function normalAudio() {
  if (!isApp()) return null;
  try { return await N().normalAudio(); } catch (e) { return null; }
}

// ---------- Subir a la nube sin que Android congele la app ----------
/** Enseña el avance en una notificación y deja que la subida siga aunque te salgas. Con `null` se quita. */
export async function uploading(state) {
  if (!isApp()) return false;
  try { await N().uploading(state ? { on: true, ...state } : { on: false }); return true; } catch (e) { console.warn('subida', e); return false; }
}
