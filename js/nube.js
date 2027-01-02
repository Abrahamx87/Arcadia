// Nube de Arcadia: una copia de tus proyectos para que Claude los abra directo, sin que tengas que mandarlos.
// Tu celular sigue mandando: aquí solo se sube. Lo que Claude te regresa entra por la bandeja (js/bandeja.js).
import { NUBE, permission } from './bandeja.js';

const PART = 1024 * 1024;              // chiquitos: si te sales a la mitad se pierde muy poco
const LANES = 3;                         // pedazos al mismo tiempo
const QUIET = 40 * 1000;                 // después del último cambio se espera un poco: no subir a cada movimiento
const KEY = 'arcadia.nube.subidos', OFF = 'arcadia.nube.apagada';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isDemo = (id) => String(id).startsWith('demo:');

function readSent() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
function writeSent(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
/** Lo que cambia la huella: editar, mover a Eliminados o restaurar. */
const stamp = (p) => `${p.updatedAt || 0}`;

const flying = new Set();                // peticiones en camino, para soltar las que Android dejó colgadas
async function post(path, body, ms = 90000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  flying.add(stop);
  try {
    // sin Content-Type: con ArrayBuffer el navegador no lo manda, y el servidor solo acepta el encabezado del permiso
    const res = await fetch(NUBE + path, { method: 'POST', mode: 'cors', credentials: 'omit', body, signal: stop.signal, headers: { 'X-Bandeja': permission() } });
    if (!res.ok) { const err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
    return await res.json();
  } finally { clearTimeout(timer); flying.delete(stop); }
}

/** @param {{projects:()=>any[], current:()=>any, idle:()=>boolean, store:any, version:string, cover:string, keep:(s:any)=>Promise<boolean>, onChange:()=>void}} o */
export function createCloud(o) {
  const st = { busy: null, progress: 0, error: '', waiting: '', retryAt: 0, fails: 0 };
  const change = (x) => { Object.assign(st, x); o.onChange(); };
  const on = () => { try { return !!permission() && localStorage.getItem(OFF) !== '1'; } catch (e) { return false; } };
  const mine = (p) => (p.tracks || []).some((t) => (t.regions || []).some((r) => !isDemo(r.audioId)));
  const synced = (p) => readSent()[p.id] === stamp(p);
  /** Los que faltan, primero el que tocaste más recientemente. */
  const pending = () => o.projects().filter((p) => !p.deletedAt && mine(p) && !synced(p)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const gone = () => { const live = new Set(o.projects().filter((p) => !p.deletedAt).map((p) => p.id)); return Object.keys(readSent()).filter((id) => !live.has(id)); };
  /** Con datos del celular no se sube solo: un proyecto puede pesar cientos de MB. */
  const metered = () => { const c = navigator.connection; return !!c && (c.type === 'cellular' || c.saveData === true); };
  const calm = async () => {                                              // nunca mientras suena o grabas
    if (o.idle()) return;
    change({ paused: true });
    while (!o.idle()) await wait(700);
    beat = Date.now(); change({ paused: false });
  };
  const stillOn = () => { if (!on()) { const e = new Error('apagada'); e.off = true; throw e; } };
  let beat = 0, told = 0, kept = false;      // kept: Android aceptó dejarnos seguir aunque la app no se vea
  /** Espera a que la app esté a la vista y con internet. Devuelve si tuvo que esperar. */
  const comeBack = async () => {
    const bad = () => (!kept && document.visibilityState === 'hidden') || !navigator.onLine;
    if (!bad()) return false;
    while (bad()) { stillOn(); await wait(1000); }
    return true;
  };
  /** Repite hasta que pase. Salirte de la app o quedarte sin internet no cuenta como falla: sigue cuando regresas. */
  async function insist(send) {
    for (let turn = 0; ;) {
      const t0 = Date.now();
      try { const r = await send(); beat = Date.now(); return r; }
      catch (err) {
        if (err.off || (err.status && err.status < 500 && err.status !== 408 && err.status !== 429) || err.status === 507) throw err;
        if (await comeBack() || t0 < wokeAt) continue;                   // se cortó por salirte
        if (++turn > 6) throw err;
        await wait(Math.min(20000, 1000 * 2 ** turn));
      }
      stillOn();
    }
  }
  /** El avance también va a la notificación del celular (máximo una vez por segundo). */
  function tell(p, job) {
    const f = Math.min(1, job.sent / Math.max(1, job.total));
    change({ progress: f, sent: job.sent, total: job.total });
    if (Date.now() - told < 1000) return;
    told = Date.now();
    o.keep({ title: `Subiendo «${p.title}»`, text: `${Math.round(f * 100)} % · quedan ${job.left}`, percent: Math.max(1, Math.round(f * 100)) });
  }

  async function sendAudio(p, rec, have, job) {
    const size = rec.blob.size, n = Math.max(1, Math.ceil(size / PART)), got = new Set(have);
    const todo = Array.from({ length: n }, (_, i) => i).filter((i) => !got.has(i));
    if (!todo.length) todo.push(n - 1);                                  // ya están todos: uno repetido basta para armarlo
    let broken = null;
    const lane = async () => {
      while (todo.length && !broken) {
        const i = todo.shift();
        try {
          await calm(); stillOn();
          if (!job.now && metered()) { const e = new Error('datos'); e.metered = true; throw e; }
          const bytes = await rec.blob.slice(i * PART, (i + 1) * PART).arrayBuffer();
          await insist(() => post(`/audio?id=${encodeURIComponent(rec.id)}&n=${i}&de=${n}&tam=${PART}&peso=${size}`, bytes));
          if (!got.has(i)) job.sent += bytes.byteLength;
          tell(p, job);
        } catch (err) { broken = broken || err; }
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    if (broken) throw broken;
  }

  async function sendProject(p, job) {
    const at = stamp(p), copy = JSON.parse(JSON.stringify(p)), ids = new Set(), lost = [], audio = [];
    for (const t of copy.tracks || []) for (const r of t.regions || []) {
      for (const id of [r.audioId, r.pitch?.base?.audioId, ...(r.orig?.pieces || []).map((x) => x.audioId)]) if (id && !isDemo(id)) ids.add(id);
    }
    if (copy.cover) ids.add(o.cover + copy.id);
    for (const id of ids) {
      const rec = await o.store.loadAudio(id);
      if (rec?.blob?.size) audio.push({ id, name: rec.name || '', type: rec.blob.type || '', size: rec.blob.size });
      else lost.push(id);
    }
    const body = JSON.stringify({ app: o.version, project: copy, audio, perdidos: lost, tam: PART });
    for (let turn = 0; turn < 3; turn++) {
      stillOn();
      const res = await insist(() => post('/proyecto', body));
      if (res.ok) { const s = readSent(); s[p.id] = at; writeSent(s); return; }
      const need = audio.filter((a) => res.faltan.includes(a.id)), have = (a) => res.partes?.[a.id] || [];
      job.total = need.reduce((x, a) => x + a.size, 0);
      job.sent = need.reduce((x, a) => x + have(a).reduce((y, i) => y + Math.min(PART, a.size - i * PART), 0), 0);   // sigue donde se quedó
      tell(p, job);
      for (const a of need) await sendAudio(p, await o.store.loadAudio(a.id), have(a), job);
    }
    throw new Error('El proyecto no terminó de subir');
  }

  /** Sube lo que falte. `now`: lo pidió él (también con datos y sin esperar). */
  async function run(now = false) {
    if (st.busy || !on()) return;
    if (!now && (Date.now() < st.retryAt || !o.idle())) return;
    const ready = () => pending().filter((p) => now || p !== o.current() || Date.now() - (p.updatedAt || 0) > QUIET);
    let list = ready();
    const out = gone();
    if (!list.length && !out.length) { if (st.waiting || st.error) change({ waiting: '', error: '' }); return; }
    if (!navigator.onLine) return change({ waiting: 'red' });
    if (!now && list.length && metered()) { if (st.waiting !== 'wifi') change({ waiting: 'wifi' }); return; }
    change({ busy: 'x', progress: 0, sent: 0, total: 0, error: '', waiting: '', paused: false });
    beat = Date.now(); told = 0;
    const job = { now, sent: 0, total: 1, left: list.length };
    kept = list.length ? !!(await o.keep({ title: 'Subiendo tus proyectos', text: 'Revisando qué falta…', percent: 0 })) : false;
    try {
      for (const id of out) { await post(`/quitar?id=${encodeURIComponent(id)}`); const s = readSent(); delete s[id]; writeSent(s); }
      const done = new Set();
      while ((list = ready().filter((p) => !done.has(p.id))).length) {
        const p = list[0]; done.add(p.id);
        job.left = list.length; job.sent = 0; job.total = 1;
        change({ busy: p.title, progress: 0, sent: 0, total: 0 });
        await sendProject(p, job);
      }
      change({ busy: null, fails: 0, retryAt: 0 });
    } catch (err) {
      if (!err.off && !err.metered) console.warn('Nube', err);
      const fails = st.fails + 1;
      change({ busy: null, fails, retryAt: Date.now() + Math.min(300, 15 * 2 ** (fails - 1)) * 1000, waiting: err.metered ? 'wifi' : '',
        error: err.off || err.metered ? '' : err.status === 401 ? 'permiso' : err.status === 507 ? 'llena' : 'red' });
    } finally { kept = false; o.keep(null); }
  }
  let wokeAt = 0;
  /** Al regresar a la app o al internet: suelta lo que se quedó colgado y sigue de inmediato, sin esperar turno. */
  function wake() {
    if (st.busy && Date.now() - beat > 20000) { wokeAt = Date.now(); beat = wokeAt; for (const f of [...flying]) f.abort(); }
    st.retryAt = 0; st.fails = 0;
    run();
  }
  return {
    st, on, run, wake, pending, synced,
    counts() { const all = o.projects().filter((p) => !p.deletedAt && mine(p)); return { all: all.length, up: all.filter(synced).length }; },
    setOn(v) { try { v ? localStorage.removeItem(OFF) : localStorage.setItem(OFF, '1'); } catch (e) {} change({ error: '', waiting: '', retryAt: 0, fails: 0 }); },
    /** Apaga y borra la copia de la nube. Tus proyectos del celular no se tocan. */
    async wipe() { await post('/quitar-todo'); writeSent({}); this.setOn(false); },
  };
}
