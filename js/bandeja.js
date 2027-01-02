// Bandeja de Quimera: los proyectos que Abraham arma en su página de voces llegan solos a Arcadia.
// Arcadia guarda un permiso que solo sirve para ver, bajar y retirar lo que hay en la bandeja; la clave de Quimera no pasa por aquí.
import { restoreBackup } from './backup.js';

export const QUIMERA = 'https://uknowmjau--amia-web.us-east.modal.run';
// Lo que Claude te deja listo llega por la nube de Arcadia (servidor/). Usa el mismo permiso: el servidor le pregunta a Quimera si sirve.
export const NUBE = 'https://uknowmjau-abraham-ct-music--arcadia-estudio-web.us-east.modal.run';
const KEY = 'arcadia.quimera';
const TOKEN = /^[0-9a-f]{40}$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function linked() { try { return TOKEN.test(localStorage.getItem(KEY) || ''); } catch (e) { return false; } }
/** El permiso guardado, o '' si no hay. */
export const permission = () => { try { const t = localStorage.getItem(KEY) || ''; return TOKEN.test(t) ? t : ''; } catch (e) { return ''; } };
export function link(token) {
  if (!TOKEN.test(token || '')) throw new Error('permiso inválido');
  localStorage.setItem(KEY, token);
}
export function unlink() { try { localStorage.removeItem(KEY); } catch (e) {} }

async function call(path, options = {}, ms = 60000, host = QUIMERA) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(host + path, { ...options, mode: 'cors', credentials: 'omit', signal: stop.signal, headers: { 'X-Bandeja': localStorage.getItem(KEY) || '' } });
    if (!res.ok) { const err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
    return options.bytes ? await res.arrayBuffer() : await res.json();
  } finally { clearTimeout(timer); }
}

/** Los dos lugares de donde llegan proyectos. Si la nube de Arcadia no contesta, lo de Quimera entra igual (y al revés). */
const FROM = { quimera: [QUIMERA, '/api/bandeja'], nube: [NUBE, '/salida'] };
const at = (item) => FROM[item.from || 'quimera'];
export async function list() {
  const [q, n] = await Promise.allSettled(Object.keys(FROM).map((from) => listFrom(from)));
  if (q.status === 'rejected') { if (n.status === 'fulfilled' && n.value.length && q.reason?.status !== 401) return n.value; throw q.reason; }
  return [...(n.status === 'fulfilled' ? n.value : []), ...q.value];
}
async function listFrom(from) {
  const [host, path] = FROM[from];
  const { proyectos } = await call(path, {}, 60000, host);
  return (proyectos || []).filter((p) => /^[\w-]{1,140}$/.test(p.id || '') && p.bytes > 0 && p.partes > 0)
    .map((p) => ({ from, id: p.id, title: String(p.titulo || 'Proyecto'), tracks: (p.pistas || []).map(String), bytes: p.bytes, parts: p.partes, at: (p.fecha || 0) * 1000 }));
}

/** Baja por pedazos: si la red se corta, solo se repite el pedazo que falló. */
export async function download(item, onProgress = () => {}) {
  const parts = [];
  let got = 0;
  for (let n = 0; n < item.parts; n++) {
    for (let turn = 0; ; turn++) {
      try { parts.push(await call(`${at(item)[1]}/${item.id}/parte/${n}`, { bytes: true }, 60000, at(item)[0])); break; }
      catch (err) { if (err.status === 401 || err.status === 404 || turn >= 3) throw err; await wait(1000 * 2 ** turn); }
    }
    got += parts[n].byteLength;
    onProgress(Math.min(1, got / item.bytes));
  }
  if (got !== item.bytes) throw new Error('El proyecto llegó incompleto');
  return new Blob(parts, { type: 'application/octet-stream' });
}

/** Entra como proyecto nuevo, salvo que traiga `enlace`: entonces actualiza ese mismo proyecto (y si lo habías movido, guarda tu versión). */
export const importNew = (file, store, uid, projects) => restoreBackup(file, store, [], { fresh: uid, titles: projects.map((p) => p.title), own: projects });
/** Ya quedó guardado aquí (o no lo quieres): Quimera retira su copia. La conversión sigue en su Biblioteca. */
export const done = (item) => call(`${at(item)[1]}/${item.id}/recibido`, { method: 'POST' }, 60000, at(item)[0]);
