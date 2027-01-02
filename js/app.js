// Arcadia — interfaz de la app (biblioteca + estudio).
import { makeMp4, videoSupported } from './video.js';
import { createPlayer } from './player.js';
import { createMediaFocus } from './mediafocus.js';
import * as native from './native.js';
import { measureLoop } from './autocalib.js';
import { makeBackup, restoreBackup } from './backup.js';
import * as inbox from './bandeja.js';
import { createCloud } from './nube.js';
import { CUT_FX, applyCutFx } from './cutfx.js';
import * as store from './store.js';
import { Engine, projectEnd, DEMO, encodeWav, encodeWavFloat, fadeAt, scheduleFades, FADE_SHAPES } from './engine.js';
import { EFFECTS, PRESETS, defaultParams, tremoloHz, REVERB_TYPES } from './effects.js';
import { MASTER_PRESETS, defaultMastering } from './master.js';
import { Comparador, opciones } from './comparar.js';
import { TRANSITIONS, makeTransition } from './transiciones.js';
import { effectsFromWords, WORD_EXAMPLES } from './wordfx.js';
import { pitchTag, fmtSemi, fmtVel, fmtDur, makePitchName, stretchAudioSegment, groupContiguousTargets, detectOverlaps, settleWithoutOverlap, TonoPreview } from './tono.js';

// =====================================================================
// Constantes y utilidades
// =====================================================================
const MIN_PPS = 6, MAX_PPS = 320; // zoom: píxeles por segundo
// Zoom en vivo (pellizco): ver liveZoomStart
const live = { on: false, rows: [], rulerCv: null, vl0: 0, W: 0 };
// Colores vivos, como BandLab (saturados al 100 %). Los proyectos viejos guardan los colores de antes:
// VIVID los convierte al dibujar, así todo se ve igual de vivo sin cambiar tus proyectos.
const COLORS = ['#FF2D55', '#FFB800', '#00C46A', '#2F91FE', '#B400FF', '#FF5A1F',
  '#00D1C1', '#FF2DB4', '#9BE11E', '#5B5BFF', '#FFD400', '#F02C17'];
const VIVID = { '#FF4D6D': '#FF2D55', '#FFB020': '#FFB800', '#4DD68A': '#00C46A', '#3DB8FF': '#2F91FE', '#B26BFF': '#B400FF',
  '#FF7A3D': '#FF5A1F', '#2EE6D0': '#00D1C1', '#FF5CC8': '#FF2DB4', '#C6F432': '#9BE11E', '#7C8CFF': '#5B5BFF', '#FFD84D': '#FFD400', '#FF8FA3': '#F02C17' };
/** Color con el que se DIBUJA una pista (vivo). */
const vc = (hex) => VIVID[String(hex).toUpperCase()] || hex;
const TYPES = {
  VOCAL: { label: 'Voz', icon: 'ic-mic' },
  INSTRUMENTAL: { label: 'Instrumental', icon: 'ic-note' },
  CHOIR: { label: 'Coros', icon: 'ic-choir' },
  DRUMS: { label: 'Batería', icon: 'ic-drums' },
  BASS: { label: 'Bajo', icon: 'ic-bass' },
  OTHER: { label: 'Audio', icon: 'ic-wave' },
};
const VERSION = '0.70';
const SOON = {};

const $ = (s, el = document) => el.querySelector(s);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clone = (o) => JSON.parse(JSON.stringify(o));
const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#${id}"/></svg>`;
const fmtTime = (sec) => { const s = Math.max(0, sec), m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const fmtDate = (ms) => new Date(ms).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const volToDb = (v) => (v <= 0.0001 ? '-∞' : (20 * Math.log10(v)).toFixed(1));
// Número corto para la bolita de volumen: 0, -3.5, +2.1, -∞
const volShort = (v) => {
  if (v <= 0.0001) return '-∞';
  const db = Math.round(200 * Math.log10(v)) / 10;
  return db > 0 ? '+' + db : String(db || 0);
};
const fmtPan = (p) => (Math.abs(p) < 0.02 ? 'C' : p < 0 ? `${Math.round(-p * 100)} I` : `${Math.round(p * 100)} D`);

function loadSettings() {
  try { return { snap: true, latencyMs: 0, metronome: false, myPresets: [], seeded: false, ...JSON.parse(localStorage.getItem('arcadia.settings') || '{}') }; }
  catch (e) { return { snap: true, latencyMs: 0, metronome: false, myPresets: [], seeded: false }; }
}
function saveSettings() { try { localStorage.setItem('arcadia.settings', JSON.stringify(S.settings)); } catch (e) {} }

// =====================================================================
// Estado
// =====================================================================
const engine = new Engine();
const S = {
  projects: [],
  filter: 'mine',
  project: null,
  sel: { trackId: null, regionId: null },
  pps: 40,
  mixerOpen: false,
  undo: [],
  redo: [],
  recording: null,
  settings: loadSettings(),
};
engine.metronome = S.settings.metronome;
engine.syncMs = S.settings.syncMs || 0;

// ---------- Sincronía por aparato (bocina, cable, cada audífono Bluetooth) ----------
// Cada aparato tarda distinto en sonar: los Bluetooth 150–300 ms, la bocina casi nada. Se guarda una
// sincronía para cada uno y se cambia sola al conectar o desconectar (en la app instalada).
let outRoute = { key: 'default', type: 'default', name: 'Este aparato' };
const routeKey = (r) => (r.type === 'bluetooth' ? 'bt:' + r.name : r.type);
function routeLabel(r = outRoute) {
  return r.type === 'bluetooth' ? `🎧 ${r.name}` : r.type === 'wired' || r.type === 'usb' ? `🎧 ${r.name} (cable)` : r.type === 'speaker' ? '🔊 Bocina del celular' : 'este aparato';
}
/** Guarda la sincronía (y lo medido) para el aparato por el que suena ahora. */
function setRouteSync(ms, measured) {
  S.settings.syncMs = engine.syncMs = ms;
  if (measured != null) S.settings.calibMs = measured;
  if (outRoute.key !== 'default') {
    (S.settings.syncBy ||= {})[outRoute.key] = { ms, calib: measured ?? S.settings.syncBy?.[outRoute.key]?.calib ?? null, set: true };
  }
  saveSettings();
}
function applyRoute(r) {
  const prev = outRoute.key;
  outRoute = { ...r, key: routeKey(r) };
  if (outRoute.key === prev) return;
  const by = (S.settings.syncBy ||= {});
  // La primera vez: lo que ya tenías calibrado se queda para la bocina.
  if (!by.speaker && outRoute.type !== 'speaker' && !S.settings.routeSeen) by.speaker = { ms: S.settings.syncMs || 0, calib: S.settings.calibMs ?? null, set: true };
  if (outRoute.type === 'speaker' && !by.speaker) by.speaker = { ms: S.settings.syncMs || 0, calib: S.settings.calibMs ?? null, set: true };
  const first = !S.settings.routeSeen; S.settings.routeSeen = true;
  let cfg = by[outRoute.key];
  if (!cfg) {
    // Aparato nuevo: un punto de partida razonable; calibrar lo deja exacto.
    let ms = 0;
    if (outRoute.type === 'bluetooth') {
      const rep = engine.ctx ? Math.round(engine.reportedLatency() * 1000) : 0;
      ms = r.androidMs > rep + 60 ? r.androidMs - rep : 220;
      ms = clamp(Math.round(ms / 5) * 5, 100, 450);
    }
    cfg = by[outRoute.key] = { ms, calib: null, set: false };
  }
  S.settings.syncMs = engine.syncMs = cfg.ms;
  S.settings.calibMs = cfg.calib;
  saveSettings();
  if (first && outRoute.type === 'speaker') return;
  if (outRoute.type === 'bluetooth' && !cfg.set) bluetoothSheet();
  else toast(`${routeLabel()} · sincronía ${cfg.ms} ms ✨`);
}
function bluetoothSheet() {
  openSheet((el) => {
    el.innerHTML = sheetHead('Audífonos Bluetooth') + `<div class="sheet-body">
      <div class="sub" style="font-size:15px">Conectaste <b>${esc(outRoute.name)}</b> 🎧. El Bluetooth atrasa el sonido, así que ya atrasé la línea blanca <b>${engine.syncMs} ms</b> para que vaya con lo que oyes.</div>
      <div class="sub">Para que quede <b>exacto</b> con estos audífonos, calibra una vez (20 segundos). Se guarda solo para ellos: al quitarlos, vuelve la sincronía de la bocina.</div>
      <button class="chip-btn primary" data-a="bt-auto" style="width:100%;justify-content:center;height:48px;margin-top:8px">🎙️ Calibrar automático (5 s)</button>
      <button class="chip-btn" data-a="bt-cal" style="width:100%;justify-content:center;height:44px;margin-top:8px">Calibrar con toques</button>
      <button class="chip-btn" data-a="bt-later" style="width:100%;justify-content:center;height:44px;margin-top:8px">Después</button>
    </div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-x],[data-a="bt-later"]')) return closeSheet();
      if (e.target.closest('[data-a="bt-cal"]')) { closeSheet(); setTimeout(calibrateSync, 250); }
      if (e.target.closest('[data-a="bt-auto"]')) { closeSheet(); setTimeout(autoCalibrate, 250); }
    };
  });
}
const pps = () => S.pps;
const headerW = () => 60;
/** Espacio a cada lado para que el inicio y el final de la canción puedan quedar bajo la línea blanca del centro. */
const lead = () => Math.max(40, Math.round(($('#timeline').clientWidth - headerW()) / 2));

// ---------- Modelos ----------
function nextColor(project) {
  const used = project.tracks.map((t) => vc(t.color));
  return COLORS.find((c) => !used.includes(c)) || COLORS[project.tracks.length % COLORS.length];
}
function makeTrack(project, type, name) {
  const count = project.tracks.filter((t) => t.type === type).length + 1;
  return {
    id: uid(), type, name: name || (count === 1 ? TYPES[type].label : `${TYPES[type].label} ${count}`),
    color: nextColor(project), volume: 0.85, pan: 0, muted: false, solo: false, effects: [], regions: [],
  };
}
function makeProject(title) {
  const now = Date.now();
  return { id: uid(), title, bpm: 120, tracks: [], createdAt: now, updatedAt: now, deletedAt: null, syncStatus: 'LOCAL', color: COLORS[Math.floor(Math.random() * COLORS.length)] };
}
function makeEffect(type, params) { return { id: uid(), type, enabled: true, params: { ...defaultParams(type), ...(params || {}) } }; }

function demoProject() {
  const p = makeProject('Demo Arcadia');
  p.bpm = DEMO.bpm; p.color = '#FF4D6D';
  const L = DEMO.length;
  const add = (type, name, audio) => {
    const t = makeTrack(p, type, name);
    t.regions = [0, L].map((start) => ({ id: uid(), name, audioId: 'demo:' + audio, start, offset: 0, length: L }));
    p.tracks.push(t);
    return t;
  };
  add('DRUMS', 'Batería', 'drums').volume = 0.8;
  add('BASS', 'Bajo', 'bass').volume = 0.7;
  add('INSTRUMENTAL', 'Acordes', 'pad').volume = 0.75;
  const lead = add('OTHER', 'Melodía', 'lead');
  lead.volume = 0.6;
  lead.effects = PRESETS[0].effects.map((e) => makeEffect(e.type, e.params));
  lead.presetName = PRESETS[0].name;
  return p;
}

// ---------- Guardado ----------
let saveTimer = null;
function touch(project = S.project) {
  project.updatedAt = Date.now();
  if (project.syncStatus === 'SYNCED') project.syncStatus = 'PENDING';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.saveProject(project), 250);
}
const snapshot = () => JSON.stringify({ title: S.project.title, bpm: S.project.bpm, tracks: S.project.tracks, mastering: S.project.mastering || null, masterVolume: S.project.masterVolume ?? 1 });

/** Cambia el proyecto con opción de deshacer. */
function commit(fn, { restart = true, render = true } = {}) {
  S.undo.push(snapshot());
  if (S.undo.length > 80) S.undo.shift();
  S.redo = [];
  fn(S.project);
  afterChange(restart, render);
}
function afterChange(restart = true, render = true) {
  touch();
  if (render) renderStudio();
  engine.syncMix(S.project);
  if (restart && engine.playing && !S.recording) engine.play(S.project, engine.position);
  updateUndoButtons();
}
function restore(json) {
  const data = JSON.parse(json);
  Object.assign(S.project, data);
  const t = S.project.tracks;
  if (!t.some((x) => x.id === S.sel.trackId)) S.sel = { trackId: null, regionId: null };
  if (S.sel.regionId && !t.some((x) => x.regions.some((r) => r.id === S.sel.regionId))) S.sel.regionId = null;
  engine.setMastering(S.project.mastering);
  engine.setMasterVolume(S.project.masterVolume ?? 1);
  afterChange(true, true);
  refreshSheet();
}
function undo() { if (!S.undo.length || S.recording) return; S.redo.push(snapshot()); restore(S.undo.pop()); }
function redo() { if (!S.redo.length || S.recording) return; S.undo.push(snapshot()); restore(S.redo.pop()); }
function updateUndoButtons() { $('#undo').disabled = !S.undo.length; $('#redo').disabled = !S.redo.length; }

// Para sliders: guarda un punto de deshacer al empezar a moverlo.
let pendingSnap = null;
function beginLive() { if (!pendingSnap) pendingSnap = snapshot(); }
function endLive() {
  if (pendingSnap && pendingSnap !== snapshot()) { S.undo.push(pendingSnap); S.redo = []; updateUndoButtons(); }
  pendingSnap = null;
}
function liveChange() { touch(); engine.syncMix(S.project); }

// =====================================================================
// Avisos, hojas y diálogos
// =====================================================================
let toastTimer;
function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast' + ($('#overlay .scrim:not(.closing)') ? ' top' : S.project ? '' : ' low');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2800);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-soon]'); if (b) toast(SOON[b.dataset.soon]); });

function busy(msg) {
  const el = document.createElement('div');
  el.className = 'busy';
  el.innerHTML = `<div class="busy-box"><div class="spinner"></div><div class="busy-msg">${esc(msg)}</div><div class="busy-bar hidden"><i></i></div></div>`;
  document.body.appendChild(el);
  const msgEl = el.querySelector('.busy-msg'), bar = el.querySelector('.busy-bar'), fill = bar.querySelector('i');
  const done = () => el.remove();
  done.set = (text, pct = null) => {
    if (text != null) msgEl.textContent = text;
    if (pct != null) { bar.classList.remove('hidden'); fill.style.transform = `scaleX(${clamp(pct, 0, 1)})`; }
  };
  return done;
}

let sheetRender = null;
let sheetCloseTimer = null;
let sheetLeave = null;   // lo que una hoja debe apagar al irse (por ejemplo, un sonido)
function leaveSheet() { const f = sheetLeave; sheetLeave = null; if (f) f(); }
function openSheet(render) {
  leaveSheet();
  clearTimeout(sheetCloseTimer);
  const already = $('#overlay .scrim:not(.closing)');
  sheetRender = render;
  if (already) { refreshSheet(); return; }   // cambiar de hoja sin volver a animar
  $('#overlay').innerHTML = '<div class="scrim" data-close><div class="sheet"><div class="grip"></div><div class="sheet-inner"></div></div></div>';
  refreshSheet();
}
function refreshSheet() {
  const inner = $('#overlay .sheet-inner');
  if (!inner || !sheetRender) return;
  const scroll = $('#overlay .sheet-body')?.scrollTop || 0;
  inner.innerHTML = '';
  sheetRender(inner);
  const body = $('#overlay .sheet-body');
  if (body) body.scrollTop = scroll;
  paintRanges(inner);
}
function closeSheet() {
  leaveSheet();
  sheetRender = null; endLive();
  const scrim = $('#overlay .scrim');
  if (!scrim) return;
  scrim.classList.add('closing');
  clearTimeout(sheetCloseTimer);
  sheetCloseTimer = setTimeout(() => { $('#overlay').innerHTML = ''; }, 260);
}
$('#overlay').addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });

function sheetHead(title, extra = '') {
  return `<div class="sheet-head"><h3>${title}</h3>${extra}<button class="icon-btn" data-x>${icon('ic-close')}</button></div>`;
}

function dialog({ title, text = '', value = null, placeholder = '', ok = 'Aceptar', danger = false, type = 'text' }) {
  return new Promise((resolve) => {
    const prev = $('#overlay').innerHTML;
    const host = document.createElement('div');
    host.innerHTML = `<div class="scrim center"><form class="dialog">
      <h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${value !== null ? `<input class="text-input" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="60" autocomplete="off">` : ''}
      <div class="row-btns"><button type="button" class="btn" data-cancel>Cancelar</button><button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(ok)}</button></div>
    </form></div>`;
    document.body.appendChild(host);
    const input = $('input', host);
    if (input) setTimeout(() => { input.focus(); input.select(); }, 60);
    const done = (v) => { host.remove(); resolve(v); };
    $('[data-cancel]', host).onclick = () => done(null);
    $('form', host).onsubmit = (e) => { e.preventDefault(); done(input ? input.value.trim() : true); };
    void prev;
  });
}

function paintRanges(root = document) {
  root.querySelectorAll('input[type=range]').forEach((r) => {
    const p = ((r.value - r.min) / (r.max - r.min)) * 100;
    r.style.setProperty('--p', p + '%');
    if (r.classList.contains('mc-vol')) {   // el número viaja con la bolita
      r.parentElement.style.setProperty('--f', p / 100);
    }
  });
}
document.addEventListener('input', (e) => { if (e.target.type === 'range') paintRanges(e.target.parentElement); });

// =====================================================================
// Biblioteca
// =====================================================================
const SYNC = {
  SYNCED: { icon: 'ic-cloud-done', color: 'var(--sync)', label: 'Claude lo puede ver' },
  PENDING: { icon: 'ic-cloud-up', color: 'var(--text-2)', label: 'Por subir' },
  LOCAL: { icon: 'ic-phone', color: 'var(--text-3)', label: 'Solo en este cel' },
};

function renderLibrary() {
  const trash = S.filter === 'trash';
  document.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('on', b.dataset.filter === S.filter));
  $('#list-title').textContent = trash ? 'Eliminados' : 'Todo';
  $('#new-project').classList.toggle('hidden', trash);
  const list = S.projects.filter((p) => (trash ? p.deletedAt : !p.deletedAt)).sort((a, b) => b.updatedAt - a.updatedAt);
  if (!list.length) {
    $('#project-list').innerHTML = `<div class="empty">${trash ? 'No hay proyectos eliminados.' : 'Aún no tienes proyectos.<br>Toca <b>Nuevo</b> para empezar tu primera canción.'}</div>`;
    return;
  }
  $('#project-list').innerHTML = list.map((p) => {
    const sync = SYNC[!cloud.on() || p.deletedAt ? 'LOCAL' : cloud.synced(p) ? 'SYNCED' : cloud.pending().includes(p) ? 'PENDING' : 'LOCAL'];
    return `<div class="proj-row">
      ${trash || !p.tracks.some((t) => t.regions.length) ? `<div class="cover" style="background:linear-gradient(135deg, ${p.color}, #111)">${icon('ic-note')}</div>`
        : `<button class="cover play-cover${player?.project === p && player.playing ? ' playing' : ''}" data-play="${p.id}" aria-label="Reproducir ${esc(p.title)}" style="background:linear-gradient(135deg, ${p.color}, #111)">
          <svg class="i pc-play" viewBox="0 0 24 24"><path fill="currentColor" d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>
          <span class="pc-eq"><i></i><i></i><i></i></span></button>`}
      <button class="proj" data-open="${p.id}">
        <div class="proj-info">
          <div class="proj-title"><span>${esc(p.title)}</span>${icon('ic-lock', 'sm lock')}</div>
          <div class="sub">Abraham · ${fmtDate(p.updatedAt)} · ${p.tracks.length} ${p.tracks.length === 1 ? 'pista' : 'pistas'}</div>
        </div>
        <svg class="i" style="color:${sync.color}" aria-label="${sync.label}"><use href="#${sync.icon}"/></svg>
      </button>
      <button class="icon-btn" data-pmenu="${p.id}" aria-label="Opciones">${icon('ic-more')}</button>
    </div>`;
  }).join('');
}

$('#library').addEventListener('click', async (e) => {
  const f = e.target.closest('[data-filter]');
  if (f) { S.filter = f.dataset.filter; renderLibrary(); return; }
  const pl = e.target.closest('[data-play]');
  if (pl) {
    const p = S.projects.find((x) => x.id === pl.dataset.play);
    if (player.project === p) player.toggle(); else player.start(p);
    return;
  }
  const open = e.target.closest('[data-open]');
  if (open) {
    const p = S.projects.find((x) => x.id === open.dataset.open);
    if (p.deletedAt) { projectMenu(p); return; }
    location.hash = '#p-' + p.id;
    return;
  }
  const m = e.target.closest('[data-pmenu]');
  if (m) projectMenu(S.projects.find((x) => x.id === m.dataset.pmenu));
});

$('#new-project').addEventListener('click', async () => {
  const title = await dialog({ title: 'Nuevo proyecto', value: '', placeholder: 'Nombre de la canción', ok: 'Crear' });
  if (title === null) return;
  const p = makeProject(title || 'Proyecto sin título');
  S.projects.push(p);
  await store.saveProject(p);
  location.hash = '#p-' + p.id;
});

function projectMenu(p) {
  openSheet((el) => {
    const trash = !!p.deletedAt;
    el.innerHTML = sheetHead(esc(p.title)) + `<div class="sheet-body">
      ${trash ? `
        <button class="sheet-item" data-a="restore">${icon('ic-restore')}Restaurar</button>
        <button class="sheet-item danger" data-a="forever">${icon('ic-delete')}Eliminar para siempre</button>` : `
        <button class="sheet-item" data-a="play">${icon('ic-play')}Reproducir</button>
        <button class="sheet-item" data-a="open">${icon('ic-note')}Abrir en el Studio</button>
        <button class="sheet-item" data-a="rename">${icon('ic-edit')}Renombrar</button>
        <button class="sheet-item" data-a="dup">${icon('ic-copy')}Duplicar</button>
        <button class="sheet-item danger" data-a="trash">${icon('ic-delete')}Eliminar</button>`}
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      closeSheet();
      if (a === 'play') { await player.start(p); player.openFull(); }
      if (a === 'open') location.hash = '#p-' + p.id;
      if (a === 'rename') {
        const t = await dialog({ title: 'Renombrar proyecto', value: p.title, ok: 'Guardar' });
        if (t) { p.title = t; touch(p); renderLibrary(); }
      }
      if (a === 'dup') {
        const c = { ...clone(p), id: uid(), title: p.title + ' (copia)', createdAt: Date.now(), updatedAt: Date.now(), syncStatus: 'LOCAL' };
        S.projects.push(c); await store.saveProject(c); renderLibrary(); toast('Proyecto duplicado');
      }
      if (a === 'trash') { p.deletedAt = Date.now(); await store.saveProject(p); renderLibrary(); toast('Movido a Eliminados'); }
      if (a === 'restore') { p.deletedAt = null; await store.saveProject(p); renderLibrary(); toast('Proyecto restaurado'); }
      if (a === 'forever') {
        const ok = await dialog({ title: '¿Eliminar para siempre?', text: `"${p.title}" se borrará y no se puede recuperar.`, ok: 'Eliminar', danger: true });
        if (ok) { S.projects = S.projects.filter((x) => x !== p); await store.deleteProjectForever(p.id); renderLibrary(); }
      }
    };
  });
}

// =====================================================================
// Estudio: dibujo
// =====================================================================
const timelineLength = () => Math.max(60, projectEnd(S.project) + 30, S.recording ? engine.position + 30 : 0);

const ROW_H = 93; // alto de pista (90) + separación negra (3)
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const shade = (hex, k = 0.42) => { const [r, g, b] = hexRgb(hex); return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`; };
const tint = (hex, a) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; };
const fxLabel = (t) => ((t.effects || []).length ? `<i>Fx</i> ${esc(t.presetName || 'Personalizado')}` : '+<i>Fx</i>');

function renderStudio() {
  fixCut();
  const p = S.project; if (!p) return;
  const scale = pps();
  const total = timelineLength();
  const width = Math.ceil(total * scale);
  $('#studio-title').textContent = p.title;
  $('#studio-sub').textContent = `${p.tracks.length} pistas · ${p.bpm} BPM`;
  $('#tl-inner').style.width = headerW() + lead() * 2 + width + 'px';
  $('#studio').style.setProperty('--lead', lead() + 'px');
  drawRuler(p, width, scale);

  const anySolo = p.tracks.some((t) => t.solo);
  const rows = p.tracks.map((t) => {
    const dim = t.muted || (anySolo && !t.solo);
    const fxOn = (t.effects || []).some((e) => e.enabled);
    const selected = S.sel.trackId === t.id;
    const regions = t.regions.map((r) => {
      const loading = !engine.buffers.has(r.audioId);
      const sel = S.sel.regionId === r.id;
      const msel = !sel && S.multi && S.multi.includes(r.id);
      return `<div class="region ${sel ? 'selected' : ''} ${msel ? 'msel' : ''} ${loading ? 'loading' : ''} ${r.length * scale < 90 ? 'narrow' : ''}" data-region="${r.id}" data-track="${t.id}"
        style="left:${r.start * scale}px;width:${Math.max(3, r.length * scale)}px;background:${shade(vc(t.color), 0.5)};opacity:${dim ? 0.35 : 1}">${cutHtml(r, scale) || (sel || msel ? '<i class="r-knob l" data-trim="l" aria-label="Recortar inicio"></i><i class="r-knob r" data-trim="r" aria-label="Recortar final"></i>' : '')}${fadeHtml(r, scale)}${sel && !S.cut && !(S.multi && S.multi.length > 1) ? fadeHandles(r, scale) : ''}</div>`;
    }).join('');
    // Como en BandLab: cada pista tiene su fondo del mismo color (oscuro) de lado a lado,
    // y antes del inicio de la canción se ve su nombre con el botón +Fx.
    // Como BandLab: solo la pista seleccionada se pinta de su color; las demás quedan en negro puro.
    return `<div class="track-row ${selected ? 'selected' : ''}" style="--row:${selected ? shade(vc(t.color), 0.2) : '#000'}">
      <div class="track-head" data-head="${t.id}" aria-label="${esc(t.name)}">
        <svg class="i" style="color:${vc(t.color)};opacity:${dim ? 0.4 : 1}"><use href="#${TYPES[t.type]?.icon || 'ic-wave'}"/></svg>
        ${selected ? `<button class="head-del" data-delhead="${t.id}" aria-label="Eliminar pista ${esc(t.name)}">${icon('ic-delete')}</button>`
          : t.muted || t.solo ? `<span class="ms-badge">${t.muted ? '<b style="color:var(--mute)">M</b>' : ''}${t.solo ? '<b style="color:var(--solo)">S</b>' : ''}</span>` : ''}
      </div>
      <div class="lane" data-lane="${t.id}" style="width:${width}px">
        <div class="lane-label" style="color:${vc(t.color)}">
          <span class="ll-name">${esc(t.name)}</span>
          <button class="ll-fx" data-llfx="${t.id}" style="background:${shade(vc(t.color), 0.55)};color:${fxOn ? vc(t.color) : 'var(--text)'}">${fxOn ? `<i>Fx</i> ${esc(t.presetName || 'Personalizado')}` : '+<i>Fx</i>'}</button>
        </div>
        ${regions}
        ${S.recording && S.recording.trackId === t.id ? `<div class="rec-region" id="rec-region" style="left:${S.recording.start * scale}px;width:0"></div>` : ''}
      </div>
    </div>`;
  }).join('');
  const rm = $('#rmenu'); if (rm) document.body.appendChild(rm);   // se saca antes de redibujar las pistas
  $('#tracks').innerHTML = rows || '<div class="empty" style="position:sticky;left:0;width:100vw">Este proyecto está vacío.<br>Toca el micrófono para grabar tu voz o <b>Importar</b> para subir tus pistas de IA.</div>';

  // Formas de onda en alta resolución, por partes y solo las que se ven
  setupWaveTiles(p, scale);
  // El menú flotante vive DENTRO de lo que se desplaza: se mueve junto con las pistas (sin trabarse)
  const layer = document.createElement('div');
  layer.id = 'menu-layer';
  layer.innerHTML = '<div id="rmenu-wrap"></div>';
  $('#tracks').appendChild(layer);
  $('#rmenu-wrap').appendChild($('#rmenu'));
  fracEls = [...document.querySelectorAll('#tracks .lane'), $('#ruler'), layer];
  fracNow = 0;
  if (engine.playing && playBase !== null) { const f = playBase - engine.visualPosition() * scale; fracNow = NaN; setFrac(f); }
  layoutPlayhead();
  renderEditBar();
  updatePlayhead();
  updateUndoButtons();
  if (S.mixerOpen) renderMixer();
  $('#tb-metro').classList.toggle('on', !!S.settings.metronome);
  paintMasterBtn();
}

function gridBg(p, scale) {
  const beatPx = (60 / p.bpm) * scale, barPx = beatPx * 4;
  return `repeating-linear-gradient(90deg, var(--grid-bar) 0 1px, transparent 1px ${barPx}px)` +
    (beatPx > 18 ? `, repeating-linear-gradient(90deg, var(--grid) 0 1px, transparent 1px ${beatPx}px)` : '');
}

// ---------- Formas de onda (nítidas a la resolución real de la pantalla) ----------
const TILE = 384;            // ancho de cada pedazo en píxeles de pantalla (chiquitos = se dibujan rapidísimo)
const DPR = () => Math.min(window.devicePixelRatio || 1, 4);
const regionPeak = new Map();
let tileObserver = null;

function peakOf(r) {
  // Se mide sobre TODO el audio (no solo el pedazo visible): así, al recortar o estirar,
  // la onda no cambia de tamaño de golpe.
  const key = r.audioId;
  if (regionPeak.has(key)) return regionPeak.get(key);
  const pk = engine.peaks.get(r.audioId);
  if (!pk) return 1;
  const a = 0, b = pk.min.length;
  let m = 0.0001;
  for (let i = a; i < b; i++) m = Math.max(m, pk.max[i], -pk.min[i]);
  regionPeak.set(key, m);
  return m;
}

// Cola de dibujo: las ondas se dibujan poco a poco, unos milisegundos por cuadro, empezando por
// lo que está bajo la línea blanca. Así la pantalla nunca se congela (60–120 cuadros por segundo).
let tileQueue = [], tilePump = 0, tileViewX = 0;
function queueTile(cv) {
  if (cv._queued) return;
  cv._queued = true;
  tileQueue.push(cv);
  if (!tilePump) tilePump = requestAnimationFrame(pumpTiles);
}
function pumpTiles() {
  tilePump = 0;
  const t0 = performance.now();
  tileQueue.sort((a, b) => Math.abs(a._gx - tileViewX) - Math.abs(b._gx - tileViewX));
  while (tileQueue.length && performance.now() - t0 < 5) {
    const cv = tileQueue.shift();
    if (cv.isConnected) drawTile(cv);
  }
  if (tileQueue.length) tilePump = requestAnimationFrame(pumpTiles);
}

// Los pedazos de onda se crean solo cerca de lo que se ve (unas pantallas a cada lado) y se van creando
// al moverte. Antes se creaban TODOS de golpe: con mucho zoom eran miles y al soltar el pellizco se trababa.
let tileRegs = [], tileScale = 0, ensureRaf = 0;
function setupWaveTiles(p, scale) {
  if (tileObserver) { tileObserver.disconnect(); tileObserver = null; }
  tileQueue = [];
  tileScale = scale;
  tileRegs = [];
  p.tracks.forEach((t) => t.regions.forEach((r) => {
    const el = document.querySelector(`[data-region="${r.id}"]`);
    if (!el || !engine.peaks.has(r.audioId)) return;
    const w = Math.max(3, r.length * scale);
    tileRegs.push({ r, el, color: vc(t.color), w, n: Math.ceil(w / TILE), made: new Map() });
  }));
  ensureTiles(true);
}
/** Crea (y dibuja) los pedazos cerca de la pantalla; borra los que quedaron muy lejos. */
function ensureTiles(drawNow = false) {
  if (!S.project || !tileRegs.length) return;
  const tl = $('#timeline'), Wv = tl.clientWidth || 800;
  const pos = engine.playing ? engine.visualPosition() : engine.position;
  const viewX = pos * tileScale;                         // segundo bajo la línea blanca, en píxeles de pista
  tileViewX = viewX;
  const seeL = viewX - Wv, seeR = viewX + Wv;            // lo que puede estar en pantalla
  const mkL = viewX - Wv * 3, mkR = viewX + Wv * 3;      // se preparan 3 pantallas a cada lado
  const dropL = viewX - Wv * 8, dropR = viewX + Wv * 8;
  const now = [];
  for (const g of tileRegs) {
    if (!g.el.isConnected) continue;
    const left = g.r.start * tileScale;
    for (const [k, cv] of g.made) {
      const gx = left + k * TILE;
      if (gx + TILE < dropL || gx > dropR) { cv.remove(); g.made.delete(k); }
    }
    const a = Math.max(0, Math.floor((mkL - left) / TILE)), b = Math.min(g.n - 1, Math.floor((mkR - left) / TILE));
    for (let k = a; k <= b; k++) {
      if (g.made.has(k)) continue;
      const x0 = k * TILE, tw = Math.min(TILE, g.w - x0);
      const cv = document.createElement('canvas');
      cv.width = 1; cv.height = 1;
      cv.style.cssText = `left:${x0}px;width:${tw}px`;
      cv._wave = { r: g.r, color: g.color, x0, tw, w: g.w };
      cv._gx = left + x0;
      g.el.appendChild(cv);
      g.made.set(k, cv);
      if (drawNow && cv._gx + tw > seeL && cv._gx < seeR) now.push(cv); else queueTile(cv);
    }
  }
  now.forEach(drawTile);
}
function scheduleEnsureTiles() {
  if (ensureRaf) return;
  ensureRaf = requestAnimationFrame(() => { ensureRaf = 0; ensureTiles(); ensureRuler(); });
}

/**
 * Pirámide de picos (como las "mipmaps" de los videojuegos): el mismo audio resumido a 1000, 500, 250…
 * puntos por segundo. Con cualquier zoom, cada píxel lee solo 1 o 2 números: por eso la onda se puede
 * redibujar completa en cada cuadro mientras pellizcas, sin trabarse.
 */
const peakPyr = new WeakMap();
function pyramid(pk) {
  let lv = peakPyr.get(pk);
  if (lv) return lv;
  const n = pk.min.length, base = new Float32Array(n);
  for (let i = 0; i < n; i++) base[i] = pk.max[i] > -pk.min[i] ? pk.max[i] : -pk.min[i];
  lv = [base];
  while (lv[lv.length - 1].length > 2) {
    const prev = lv[lv.length - 1], next = new Float32Array(Math.ceil(prev.length / 2));
    for (let i = 0; i < next.length; i++) next[i] = Math.max(prev[2 * i], prev[2 * i + 1] || 0);
    lv.push(next);
  }
  peakPyr.set(pk, lv);
  return lv;
}

/**
 * Pinta la onda (rellena y simétrica, como en BandLab) en un canvas de W×H píxeles reales.
 * fromPx = desde qué píxel de la región empieza este canvas; secPerPx = segundos por píxel real.
 */
function paintWave(ctx, W, H, r, color, fromPx, secPerPx, y0 = 0) {
  const pk = engine.peaks.get(r.audioId);
  if (!pk) return;
  const dpr = DPR();
  const lv = pyramid(pk);
  const mid = y0 + H / 2, half = H / 2 - 3 * dpr;
  const norm = 1 / Math.max(peakOf(r), 0.35);
  const gain = r.gain ?? 1;
  // Nivel de la pirámide donde cada "cajita" mide 1–2 píxeles reales: detalle máximo sin ruido.
  const L = Math.max(0, Math.min(lv.length - 1, Math.ceil(Math.log2(Math.max(1, secPerPx * pk.rate)))));
  const arr = lv[L], k = 1 << L, bucketSec = k / pk.rate;
  // Las cajitas están pegadas al TIEMPO del audio (no a los píxeles): al hacer zoom la onda no "tiembla".
  const regW = r.length / secPerPx;                       // ancho de la región en píxeles reales
  const xa = Math.max(0, -fromPx), xb = Math.min(W, regW - fromPx);
  if (xb <= xa) return;
  const tA = r.offset + (fromPx + xa) * secPerPx, tB = r.offset + (fromPx + xb) * secPerPx;
  const i0 = Math.max(0, Math.floor(tA / bucketSec) - 1), i1 = Math.min(arr.length - 1, Math.ceil(tB / bucketSec) + 1);
  const minBand = 0.5 * dpr;
  const xs = [], ys = [];
  const hasFade = (r.fadeIn || 0) > 0 || (r.fadeOut || 0) > 0;
  const ampOf = (m, t) => {
    const g = m * gain * (hasFade ? fadeAt(r, t - r.offset) : 1);
    // Ruiditos muy bajos (soplido, clic) se marcan un poquito para que no se escondan.
    const db = g > 0 ? 20 * Math.log10(g) : -120;
    const low = Math.min(1, Math.max(0, (db + 60) / 60)) * 0.12;
    return Math.max(minBand, Math.max(Math.min(1, g * norm), low) * half);
  };
  xs.push(xa); ys.push(ampOf(arr[Math.max(0, Math.min(arr.length - 1, Math.floor(tA / bucketSec)))] || 0, tA));
  for (let i = i0; i <= i1; i++) {
    const x = ((i + 0.5) * bucketSec - r.offset) / secPerPx - fromPx;
    if (x <= xa || x >= xb) continue;
    xs.push(x); ys.push(ampOf(arr[i], (i + 0.5) * bucketSec));
  }
  xs.push(xb); ys.push(ampOf(arr[Math.max(0, Math.min(arr.length - 1, Math.floor(tB / bucketSec)))] || 0, tB));
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(xs[0], mid - ys[0]);
  for (let q = 1; q < xs.length; q++) ctx.lineTo(xs[q], mid - ys[q]);
  for (let q = xs.length - 1; q >= 0; q--) ctx.lineTo(xs[q], mid + ys[q]);
  ctx.closePath();
  ctx.fill();
}

function drawTile(cv) {
  const { r, color, x0, tw, w } = cv._wave;
  if (!engine.peaks.get(r.audioId)) return;
  const dpr = DPR(), h = cv.clientHeight || 90;
  const W = Math.max(1, Math.round(tw * dpr)), H = Math.round(h * dpr);
  cv.width = W; cv.height = H;
  paintWave(cv.getContext('2d'), W, H, r, color, x0 * dpr, r.length / (w * dpr));
}

// La regla también se dibuja solo cerca de lo que se ve, en pedazos de 2048 px que se crean al moverte.
let rulerState = null;
function drawRuler(p, width, scale) {
  const ruler = $('#ruler');
  ruler.style.width = width + 'px';
  ruler.querySelectorAll('canvas').forEach((c) => c.remove());
  rulerState = { p, width, scale, made: new Map() };
  ensureRuler();
}
function ensureRuler() {
  const st = rulerState; if (!st || !S.project) return;
  const { p, width, scale, made } = st;
  const ruler = $('#ruler'), RT = 2048, h = 30, dpr = DPR();
  const Wv = $('#timeline').clientWidth || 800;
  const viewX = (engine.playing ? engine.visualPosition() : engine.position) * scale;
  const a = Math.max(0, Math.floor((viewX - Wv * 3) / RT)), b = Math.floor(Math.min(width - 1, viewX + Wv * 3) / RT);
  for (const [k, cv] of made) if (k < a - 4 || k > b + 4) { cv.remove(); made.delete(k); }
  const beatPx = (60 / p.bpm) * scale;
  const barEvery = beatPx * 4 < 30 ? 4 : 1; // con poco zoom, numera cada 4 compases
  for (let k = a; k <= b; k++) {
    if (made.has(k)) continue;
    const x0 = k * RT, w = Math.min(RT, width - x0);
    if (w <= 0) continue;
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.cssText = `position:absolute;left:${x0}px;top:0;width:${w}px;height:${h}px`;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.font = '500 10.5px Inter, system-ui, sans-serif';
    const b0 = Math.floor(x0 / beatPx), b1 = Math.ceil((x0 + w) / beatPx);
    for (let bb = b0; bb <= b1; bb++) {
      const x = Math.round(bb * beatPx - x0) + 0.5;
      const isBar = bb % 4 === 0;
      if (!isBar && beatPx < 9) continue;
      ctx.strokeStyle = isBar ? '#8a8a94' : '#4a4a52';
      ctx.beginPath(); ctx.moveTo(x, isBar ? 4 : h - 9); ctx.lineTo(x, h); ctx.stroke();
      if (isBar && (bb / 4) % barEvery === 0) { ctx.fillStyle = '#b4b4bd'; ctx.fillText(String(bb / 4 + 1), x + 4, 14); }
    }
    made.set(k, cv);
    ruler.insertBefore(cv, ruler.firstChild);
  }
}

/** Si al deshacer/rehacer la región del pedacito cambió, el modo pedacito se queda en la región que ahora
 *  ocupe ese mismo momento de la pista (no te saca a la mitad del trabajo). */
function fixCut() {
  if (!S.cut || !S.cut.trackId || !S.project) return;
  const cur = findRegion(S.cut.regionId);
  const inside = cur && S.cut.absA >= cur.region.start - 1e-6 && S.cut.absA < cur.region.start + cur.region.length;
  if (inside) return;
  const t = S.project.tracks.find((x) => x.id === S.cut.trackId);
  const hit = t && t.regions.find((x) => S.cut.absA >= x.start - 1e-6 && S.cut.absA < x.start + x.length);
  if (!hit) return;
  S.sel.regionId = hit.id;
  S.cut = { ...S.cut, regionId: hit.id, a: S.cut.absA - hit.start, b: Math.min(hit.length, S.cut.absB - hit.start) };
}
function renderEditBar() {
  fixCut();
  const r = findRegion(S.sel.regionId);
  if (S.multi) S.multi = S.multi.filter((id) => findRegion(id));
  if (S.panel && !S.panel.orig.some((o) => findRegion(o.id))) { S.panel = null; panelWheel = null; }
  $('#rpanel').classList.toggle('hidden', !S.panel);
  document.body.classList.toggle('editing', !!r || !!(S.multi && S.multi.length));
  $('#editbar').classList.add('hidden');            // la barra vieja ya no se usa: ahora es el menú flotante
  if (S.panel) { $('#cutbar').classList.add('hidden'); $('#pastebar').classList.add('hidden'); placeMenu(); return; }
  if (S.cut && (!r || r.region.id !== S.cut.regionId)) S.cut = null;
  if (S.cut && r) { S.cut.trackId = r.track.id; S.cut.absA = r.region.start + S.cut.a; S.cut.absB = r.region.start + S.cut.b; }
  placeMenu();
  $('#cutbar').classList.toggle('hidden', !S.cut);
  document.body.classList.toggle('cutting', !!S.cut);
  if (r) $('#region-label').textContent = r.region.name;
  renderPasteBar();
}
function renderPasteBar() {
  const show = !!(S.clip && S.project && !S.cut && !S.panel);
  $('#pastebar').classList.toggle('hidden', !show);
  if (!show) return;
  const t = pasteTarget();
  $('#paste-what').textContent = S.clip.many ? `«${S.clip.region.name}» → en sus pistas` : `«${S.clip.region.name}»${t ? ` → ${t.name}` : ''}`;
}

// =====================================================================
// Efectos de corte: marcas un pedacito (ej. la sílaba "ca") y le picas a un efecto
// =====================================================================
function cutHtml(r, scale) {
  if (!S.cut || S.cut.regionId !== r.id) return '';
  const { a, b } = S.cut;
  return `<div class="cut-sel" data-cut="move" style="left:${a * scale}px;width:${Math.max(2, (b - a) * scale)}px">
    <i class="cut-h l" data-cut="l" aria-label="Inicio del pedacito"></i><i class="cut-h r" data-cut="r" aria-label="Final del pedacito"></i>
    <span class="cut-len">${Math.round((b - a) * 1000)} ms</span></div>`;
}
function enterCut() {
  const f = findRegion(S.sel.regionId); if (!f) return;
  if (engine.playing) stopPlayback();
  const r = f.region, pos = engine.position;
  let a = pos > r.start + 0.01 && pos < r.start + r.length - 0.05 ? pos - r.start : Math.min(r.length * 0.1, 1);
  const b = Math.min(r.length, a + 0.35);
  a = Math.max(0, Math.min(a, b - 0.05));
  S.cut = { regionId: r.id, a, b };
  // Zoom para que una sílaba se vea grande (unos 3 segundos en pantalla)
  engine.startPos = r.start + a;
  const want = ($('#timeline').clientWidth - headerW()) / 3;
  if (S.pps < want) zoomAround(want); else { renderStudio(); settleScroll(engine.startPos); updatePlayhead(); }
}
function exitCut() { S.cut = null; renderStudio(); }

let cutDrag = null;
function startCutDrag(e, h) {
  const el = h.closest('.cut-sel');
  const f = findRegion(S.cut.regionId);
  cutDrag = { el, kind: h.dataset.cut, x0: e.clientX, a0: S.cut.a, b0: S.cut.b, len: f.region.length };
  h.setPointerCapture(e.pointerId);
}
function moveCutDrag(e) {
  const d = cutDrag, dt = (e.clientX - d.x0) / pps(), MIN = 0.03;
  let { a0: a, b0: b } = d;
  if (d.kind === 'l') a = clamp(a + dt, 0, b - MIN);
  else if (d.kind === 'r') b = clamp(b + dt, a + MIN, d.len);
  else { const w = b - a; a = clamp(a + dt, 0, d.len - w); b = a + w; }
  S.cut.a = a; S.cut.b = b;
  const fr = findRegion(S.cut.regionId); if (fr) { S.cut.absA = fr.region.start + a; S.cut.absB = fr.region.start + b; }
  d.el.style.left = a * pps() + 'px';
  d.el.style.width = Math.max(2, (b - a) * pps()) + 'px';
  d.el.querySelector('.cut-len').textContent = Math.round((b - a) * 1000) + ' ms';
}
function endCutDrag() { setTimeout(() => { cutDrag = null; }, 0); }

/** Escucha el pedacito con un poquito de antes y de después. */
function previewCut() {
  const f = findRegion(S.cut.regionId); if (!f) return;
  if (engine.playing) stopPlayback();
  const from = Math.max(0, f.region.start + S.cut.a - 1.6);
  const until = f.region.start + S.cut.b + 0.8;
  engine.startPos = from;
  startPlayback();
  clearTimeout(previewCut.t);
  previewCut.t = setTimeout(() => { if (engine.playing) stopPlayback(); }, (until - from) * 1000 + 150);
}

/**
 * Aplica un efecto de corte "en su lugar" (como "bounce in place" de los estudios):
 *  1. Se toma solo la ventanita de tiempo que el efecto necesita (la sílaba, y para el reverb al revés
 *     también el espacio antes de ella), mezclando lo que suene ahí en esa pista.
 *  2. Se le aplica el efecto y se guarda como un audio chiquito (un "parche").
 *  3. Las regiones de la pista se cortan justo en las orillas de la ventana y el parche entra en medio.
 * Así: el resto de la pista queda EXACTAMENTE igual y en su lugar, el audio original no se toca (se puede
 * seguir recortando/estirando), deshacer funciona, y cada efecto pesa poquito.
 */
async function applyCut(kind) {
  const f = findRegion(S.cut.regionId); if (!f) return;
  if (engine.playing) stopPlayback();
  const track = f.track, fx = CUT_FX.find((x) => x.id === kind);
  const A = f.region.start + S.cut.a, B = f.region.start + S.cut.b;   // la sílaba, en tiempo de la canción
  const done = busy(`Aplicando ${fx.name}…`);
  try {
    const first = await engine.getBuffer(f.region.audioId);
    const sr = first.sampleRate;
    const before = kind === 'swell' ? swellSeconds(S.project.bpm) : 0;
    const T0 = Math.max(0, A - before), T1 = B;
    const n = Math.max(1, Math.round((T1 - T0) * sr));
    const chCount = Math.max(1, ...await Promise.all(track.regions.map(async (r) => (await engine.getBuffer(r.audioId)).numberOfChannels)));
    const chans = Array.from({ length: chCount }, () => new Float32Array(n));
    // 1) mezcla de todo lo que suena en esa ventana de la pista
    const hit = track.regions.filter((r) => r.start < T1 - 1e-6 && r.start + r.length > T0 + 1e-6);
    for (const r of hit) {
      const buf = await engine.getBuffer(r.audioId);
      if (buf.sampleRate !== sr) throw new Error('frecuencias distintas');
      const from = Math.max(T0, r.start), to = Math.min(T1, r.start + r.length);
      const dst = Math.round((from - T0) * sr), len = Math.min(n - dst, Math.round((to - from) * sr));
      const srcAt = Math.round((r.offset + (from - r.start)) * sr);
      const g = r.gain ?? 1;
      const fades = (r.fadeIn || 0) > 0 || (r.fadeOut || 0) > 0;
      const local0 = from - r.start;
      for (let c = 0; c < chCount; c++) {
        const d = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
        const o = chans[c];
        for (let i = 0; i < len && srcAt + i < d.length; i++) o[dst + i] += d[srcAt + i] * g * (fades ? fadeAt(r, local0 + i / sr) : 1);
      }
    }
    // 2) el efecto, sobre la ventana
    const res = await applyCutFx(kind, chans, sr, Math.round((A - T0) * sr), Math.round((B - T0) * sr), S.project.bpm);
    // Si el reverb al revés quería empezar antes del segundo 0 de la canción, esa parte no cabe: se quita
    const P = res.pre || 0;
    const patch = new AudioBuffer({ length: res.chans[0].length - P, numberOfChannels: chCount, sampleRate: sr });
    res.chans.forEach((ch, c) => patch.copyToChannel(P ? ch.subarray(P) : ch, c));
    const id = uid();
    engine.registerBuffer(id, patch);
    await store.saveAudio(id, encodeWavFloat(patch), `${f.region.name} · ${fx.name}`);
    // 3) cortar las regiones en las orillas y meter el parche en medio
    const patchRegion = { id: uid(), name: `${f.region.name} · ${fx.name}`, audioId: id, start: T0, offset: 0, length: patch.duration,
      orig: makeOrig(hit, T0, T0, T1) };
    commit(() => {
      const out = [];
      for (const r of track.regions) {
        const end = r.start + r.length;
        if (end <= T0 + 1e-6 || r.start >= T1 - 1e-6) { out.push(r); continue; }
        if (r.start < T0 - 1e-6) out.push(splitPieces(r, T0 - r.start)[0]);   // pedazo de antes (misma id)
        if (end > T1 + 1e-6) out.push(splitPieces(r, T1 - r.start)[1]);       // pedazo de después
      }
      out.push(patchRegion);
      track.regions = out;
    });
    S.sel.regionId = patchRegion.id;
    S.cut = { regionId: patchRegion.id, a: A - T0, b: B - T0 };
    done();
    renderStudio();
    tapFeedback();
    toast(`${fx.name} listo ✨ · ↶ para deshacer`);
  } catch (err) {
    console.error(err); done(); toast('No se pudo aplicar el efecto');
  }
}
function swellSeconds(bpm) { const beat = 60 / (bpm || 95); return Math.min(2.2, Math.max(0.8, beat * 2)); }

function findRegion(id) {
  if (!id || !S.project) return null;
  for (const t of S.project.tracks) { const r = t.regions.find((x) => x.id === id); if (r) return { track: t, region: r }; }
  return null;
}
const findTrack = (id) => S.project?.tracks.find((t) => t.id === id);

// ---------- Cursor de reproducción ----------
let raf = null;
// La línea blanca es una capa fija encima de la línea de tiempo: nunca se mueve ni tiembla.
// Lo que se desplaza es la canción por debajo (como en BandLab).
let lastTimeText = '';
function updatePlayhead(follow = false, pos = engine.position) {
  if (live.on) follow = false;
  const m = Math.floor(pos / 60), sec = pos - m * 60;
  const txt = `${String(m).padStart(2, '0')}:${String(Math.floor(sec)).padStart(2, '0')}<small>.${Math.floor((sec % 1) * 10)}</small>`;
  if (txt !== lastTimeText) { $('#t-now').innerHTML = txt; lastTimeText = txt; }
  if (follow) {
    const x = pos * pps();
    if (engine.playing || engine.tail) {
      // Mientras suena (y mientras termina de sonar lo que ya iba a la bocina), la canción se desliza con la tarjeta gráfica (transform), sin tocar el scroll:
      // es más fluido y funciona igual en todos los celulares. La línea blanca no se mueve nunca.
      // Se mide contra el scroll real en cada cuadro: si el celular movió el scroll por su cuenta
      // (un deslizón que seguía de largo), se compensa al instante y nada brinca.
      playBase = $('#timeline').scrollLeft;
      setFrac(playBase - x);
    } else {
      setFrac(0);
      setScroll(x);
    }
  }
}
let playBase = null; // posición del scroll cuando empezó a sonar
let fracEls = [], fracNow = 0;
function setFrac(f) {
  if (Math.abs(f - fracNow) < 0.005) return;
  fracNow = f;
  const v = f ? `translate3d(${f.toFixed(2)}px,0,0)` : '';
  fracEls.forEach((el) => { el.style.transform = v; });
}
/** Pasa lo que avanzó la canción al scroll real (al pausar, hacer zoom, etc.). */
let scrollTarget = null, scrollGuardUntil = 0, userMoved = false;
// Solo TU dedo (o la rueda del mouse) mueve la canción con el scroll. Los avisos de scroll que provoca
// la propia app (al pausar, al acomodar la vista) llegan tarde en Android y antes movían la línea sola.
let userScroll = false;
function settleScroll(pos = engine.position) {
  userScroll = false;
  playBase = null;
  setFrac(0);
  const x = pos * pps();
  setScroll(x);
  // La posición manda: si el celular ignora el scroll (pasa cuando el dedo acaba de tocar),
  // lo volvemos a poner en los siguientes cuadros, en vez de dejar que la canción brinque para atrás.
  scrollTarget = x; scrollGuardUntil = performance.now() + 450;
  let n = 0;
  const check = () => {
    if (scrollTarget === null || userMoved || engine.playing) return;
    const tl = $('#timeline');
    if (Math.abs(tl.scrollLeft - scrollTarget) > 1) tl.scrollLeft = scrollTarget;
    if (++n < 8) requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}
/** Frena en seco cualquier deslizón que el celular siga moviendo por inercia. */
let lastScrollAt = 0;
function stopFling() {
  if (performance.now() - lastScrollAt > 600) return; // nada se está deslizando: no hace falta
  const tl = $('#timeline');
  const x = tl.scrollLeft;
  tl.style.overflowX = 'hidden';
  void tl.offsetWidth;
  tl.style.overflowX = '';
  tl.scrollLeft = x;
}
function setScroll(x) {
  const tl = $('#timeline');
  if (Math.abs(tl.scrollLeft - x) >= 0.25) tl.scrollLeft = x;
}
function layoutPlayhead() {
  const ph = $('#playhead'), wrap = $('.tl-wrap');
  if (!S.project) return;
  ph.style.left = headerW() + lead() + 'px';
  ph.style.height = Math.max(0, Math.min(30 + Math.max(1, S.project.tracks.length) * ROW_H + 64, wrap.clientHeight) - 12) + 'px';
}
let tickN = 0, lastTickAt = 0;
const lineDiag = { stalls: 0, errors: 0, lastError: '' };
function tick() {
  // Solo el estudio usa este ciclo: si ya no hay proyecto abierto (o suena el reproductor de la biblioteca), se detiene.
  if (!engine.playing || !S.project || player.project) { raf = 0; return; }
  raf = requestAnimationFrame(tick);          // se agenda PRIMERO: si algo falla abajo, la línea no se muere
  lastTickAt = performance.now();
  try { tickBody(); } catch (e) { lineDiag.errors++; lineDiag.lastError = String(e && e.message || e).slice(0, 120); }
}
// Vigilante: si el celular deja de dar cuadros de animación (pasa en Android) mientras suena, la línea
// se sigue moviendo con un reloj normal y se intenta reanudar la animación.
setInterval(() => {
  if (!engine.playing || !S.project || player.project) return;
  if (performance.now() - lastTickAt < 250) return;
  lineDiag.stalls++;
  try { tickBody(); } catch (e) { lineDiag.errors++; lineDiag.lastError = String(e && e.message || e).slice(0, 120); }
  cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
}, 100);
function tickBody() {
  updatePlayhead(true, engine.visualPosition());
  if (++tickN % 12 === 0) { ensureTiles(); ensureRuler(); }
  // (el menú flotante se mueve solo con las pistas)
  if (S.recording) {
    const rr = $('#rec-region');
    if (rr) rr.style.width = Math.max(0, (engine.position - S.recording.start) * pps()) + 'px';
    if (engine.position * pps() > parseFloat($('#tl-inner').style.width) - headerW() - lead() * 2 - 200) renderStudio();
  } else if (engine.position > timelineLength()) {
    stopPlayback();
  }
}
function startPlayback() {
  if (comparing) comparing.play(false);
  engine.ensure();
  engine.setMasterVolume(S.project.masterVolume ?? 1);
  engine.setMastering(S.project.mastering);
  stopFling();
  settleScroll(engine.position);
  scrollTarget = null;
  playBase = $('#timeline').scrollLeft;
  engine.play(S.project, engine.position);
  $('#play-icon').setAttribute('href', '#ic-pause');
  if (S.panel) panelPlayIcon();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}
function stopPlayback(grab = false) {
  let pos = engine.stop();
  if (grab) {
    // Pusiste el dedo en las pistas: la línea se queda justo donde estaba, para que arrastres desde ahí.
    pos = engine.tail ? engine.tail.from : pos;
    engine.tail = null; engine.startPos = pos;
  }
  $('#play-icon').setAttribute('href', '#ic-play');
  if (S.panel) panelPlayIcon();
  cancelAnimationFrame(raf);
  // La línea termina su camino junto con el sonido que ya iba hacia la bocina, y ahí se detiene.
  const step = () => {
    if (engine.playing) return;
    const p = engine.tailPosition();
    if (p == null) { settleScroll(pos); updatePlayhead(); return; }
    updatePlayhead(true, p);
    requestAnimationFrame(step);
  };
  step();
}
function seek(sec) {
  const pos = clamp(sec, 0, timelineLength());
  const wasPlaying = engine.playing;
  if (wasPlaying) engine.stop();
  engine.startPos = pos;
  if (wasPlaying) engine.play(S.project, pos);
  updatePlayhead(true);
}

$('#play').addEventListener('click', async () => {
  if (S.recording) return toggleRecord();
  if (engine.playing) return stopPlayback();
  await engine.ready();
  await engine.loadProject(S.project);
  startPlayback();
});
$('#rewind').addEventListener('click', () => { if (S.recording) return; seek(0); });
document.addEventListener('keydown', (e) => {
  if (!S.project || e.target.matches('input, select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); $('#play').click(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'c' && S.sel.regionId) { e.preventDefault(); copyRegion(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'v' && S.clip) { e.preventDefault(); pasteRegion(); }
});

// ---------- Zoom: pellizco con dos dedos (como en BandLab) ----------
/** Zoom alrededor de la línea blanca, que no se mueve. */
function zoomAround(newPps) {
  const pos = engine.position;
  S.pps = clamp(newPps, MIN_PPS, MAX_PPS);
  playBase = null;
  renderStudio();
  settleScroll(pos);
  if (engine.playing) scrollTarget = null;
  updatePlayhead();
}

// ---------- Zoom EN VIVO: en cada cuadro se acomodan las regiones y se redibuja la onda real ----------
// (antes solo se estiraba la imagen y al soltar se volvía a dibujar todo: se veía trabado).
// Mientras pellizcas, NADA de la página se mueve ni se reacomoda (eso es lo caro en el celular):
// cada pista tiene un lienzo fijo del tamaño de la pantalla donde se dibujan, en cada cuadro,
// las regiones y sus ondas con el zoom nuevo. Al soltar se acomoda todo una sola vez.
function liveZoomStart() {
  live.on = true;
  setFrac(0); playBase = null;
  const tl = $('#timeline'), dpr = DPR();
  live.W = tl.clientWidth;
  live.vl0 = tl.scrollLeft - headerW() - lead();
  live.rows = [];
  const vb = tl.getBoundingClientRect();
  S.project.tracks.forEach((t) => {
    const lane = document.querySelector(`[data-lane="${t.id}"]`);
    if (!lane) return;
    // Solo las pistas que se ven (arriba/abajo): menos lienzos = menos trabajo por cuadro
    const lb = lane.getBoundingClientRect();
    if (lb.bottom < vb.top || lb.top > vb.bottom) return;
    const H = lane.clientHeight;
    const cv = document.createElement('canvas');
    cv.className = 'lv';
    cv.style.cssText = `position:absolute;top:0;left:${live.vl0}px;width:${live.W}px;height:${H}px;pointer-events:none`;
    cv.width = Math.round(live.W * dpr); cv.height = Math.round(H * dpr);
    lane.appendChild(cv);
    const regs = t.regions.map((r) => {
      const el = lane.querySelector(`[data-region="${r.id}"]`);
      return {
        r, alpha: el ? parseFloat(el.style.opacity || '1') : 1, sel: S.sel.regionId === r.id,
        top: el ? el.offsetTop : 0, h: el ? el.clientHeight : H, bg: shade(vc(t.color), 0.5),
      };
    });
    live.rows.push({ t, cv, ctx: cv.getContext('2d'), regs });
  });
  $('#tracks').classList.add('live-zoom');
  $('#ruler').classList.add('live-zoom');
  placeMenu();
  live.rulerCv = document.createElement('canvas');
  live.rulerCv.className = 'lv-ruler';
  $('#ruler').appendChild(live.rulerCv);
}
/** Un cuadro del zoom: solo se dibuja (nada se reacomoda). */
function liveZoomFrame(scale, pos) {
  S.pps = scale;
  const dpr = DPR();
  // Lo que se ve, en píxeles de la pista con el zoom nuevo: la línea blanca queda en el segundo «pos».
  const vl = pos * scale - headerW() - lead();
  const Wd = Math.round(live.W * dpr), rad = 10 * dpr;
  for (const row of live.rows) {
    const { ctx, cv } = row;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const g of row.regs) {
      const { r } = g;
      const left = r.start * scale, w = Math.max(3, r.length * scale);
      if (left > vl + live.W || left + w < vl) continue;
      const x = (left - vl) * dpr, wd = w * dpr, y = Math.round(g.top * dpr), hd = Math.round(g.h * dpr);
      ctx.globalAlpha = g.alpha;
      ctx.fillStyle = g.bg;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, wd, hd, Math.min(rad, wd / 2)); else ctx.rect(x, y, wd, hd);
      ctx.fill();
      if (engine.peaks.has(r.audioId)) {
        // la onda se dibuja solo dentro del lienzo: desde donde empieza la parte visible de la región
        const from = Math.max(0, -x);
        ctx.save();
        ctx.translate(x + from, 0);
        paintWave(ctx, Wd - Math.max(0, x), hd, r, vc(row.t.color), from, r.length / (w * dpr), y);
        ctx.restore();
      }
      if (g.sel) {
        // el contorno blanco de la seleccionada se dibuja sobre la caja (no sobre la onda)
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * dpr;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, wd, hd, Math.min(rad, wd / 2)); else ctx.rect(x, y, wd, hd);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  drawRulerLive(S.project, scale, vl);
}
function drawRulerLive(p, scale, vl) {
  const cv = live.rulerCv, dpr = DPR(), h = 30, w = $('#timeline').clientWidth;
  if (!cv._ready) {                                         // se crea una sola vez, fija donde está la pantalla
    cv.style.cssText = `position:absolute;left:${live.vl0}px;top:0;width:${w}px;height:${h}px`;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv._ready = true;
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = '500 10.5px Inter, system-ui, sans-serif';
  const beatPx = (60 / p.bpm) * scale, barEvery = beatPx * 4 < 30 ? 4 : 1;
  for (let b = Math.max(0, Math.floor(vl / beatPx)), e = Math.ceil((vl + w) / beatPx); b <= e; b++) {
    const xx = Math.round(b * beatPx - vl) + 0.5, isBar = b % 4 === 0;
    if (!isBar && beatPx < 9) continue;
    ctx.strokeStyle = isBar ? '#8a8a94' : '#4a4a52';
    ctx.beginPath(); ctx.moveTo(xx, isBar ? 4 : h - 9); ctx.lineTo(xx, h); ctx.stroke();
    if (isBar && (b / 4) % barEvery === 0) { ctx.fillStyle = '#b4b4bd'; ctx.fillText(String(b / 4 + 1), xx + 4, 14); }
  }
}
function liveZoomEnd() {
  live.on = false; live.rows = []; live.rulerCv = null;
  document.querySelectorAll('canvas.lv, canvas.lv-ruler').forEach((c) => c.remove());
  $('#tracks').classList.remove('live-zoom');
  $('#ruler').classList.remove('live-zoom');
}

let pinch = null;
(() => {
  const tl = $('#timeline');
  let pending = null, frame = null;
  const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  tl.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2 && S.project) {
      const [a, b] = e.touches;
      const pos = engine.position;
      pinch = { d: dist(a, b), pps: pps(), pos, k: 1 };
      if (drag) { drag.el.style.left = drag.start0 * pps() + 'px'; drag = null; }
      stopFling();
      liveZoomStart();
      liveZoomFrame(pinch.pps, engine.playing ? engine.visualPosition() : pos); // sin cuadro en blanco al empezar
    }
  }, { passive: true });
  tl.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    pending = clamp(pinch.pps * (dist(a, b) / pinch.d), MIN_PPS, MAX_PPS);
    if (!frame) frame = requestAnimationFrame(() => {
      frame = null;
      if (!pinch) return;
      pinch.k = pending / pinch.pps;
      liveZoomFrame(pending, engine.playing ? engine.visualPosition() : pinch.pos);
    });
  }, { passive: false });
  const end = (e) => {
    if (!pinch || e.touches.length >= 2) return;
    const { pps: p0, k, pos } = pinch;
    pinch = null;
    cancelAnimationFrame(frame); frame = null;
    S.pps = clamp(p0 * k, MIN_PPS, MAX_PPS);
    liveZoomEnd();
    playBase = null;
    renderStudio();
    settleScroll(engine.playing ? engine.visualPosition() : pos);
  };
  tl.addEventListener('touchend', end);
  tl.addEventListener('touchcancel', end);
  // En compu: Ctrl + rueda del mouse
  tl.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomAround(pps() * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });

  // Como en BandLab: al poner el dedo se pausa, deslizas la canción bajo la línea blanca
  // y al soltar sigue sonando desde donde la dejaste.
  let touching = false, resumeAfter = false, resumeTimer = null;
  const excluded = (e) => e.target.closest && e.target.closest('.track-head, .add-row, .corner, .region.selected');
  const scheduleResume = () => {
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      if (touching || !resumeAfter || !S.project) return;
      resumeAfter = false;
      startPlayback();
    }, 260);
  };
  const press = (e) => {
    if (excluded(e)) return;
    touching = true;
    userMoved = false;
    clearTimeout(resumeTimer);
    if (engine.playing && !S.recording) { stopPlayback(true); resumeAfter = true; }
    else if (engine.tail) { const p = engine.tailPosition() ?? engine.startPos; engine.tail = null; engine.startPos = p; settleScroll(p); updatePlayhead(); }
    userScroll = true;
  };
  const release = () => { if (!touching) return; touching = false; if (resumeAfter) scheduleResume(); };
  tl.addEventListener('touchstart', press, { passive: true, capture: true });
  tl.addEventListener('mousedown', press, true);
  window.addEventListener('touchend', release);
  window.addEventListener('touchcancel', release);
  window.addEventListener('mouseup', release);
  tl.addEventListener('wheel', (e) => { if (e.ctrlKey) return; press(e); touching = false; scheduleResume(); }, { passive: true });
  // Primer movimiento del dedo: si el scroll no quedó donde debía, se acomoda antes de arrastrar.
  tl.addEventListener('touchmove', (e) => {
    if (!touching || userMoved || e.touches.length !== 1) return;
    userMoved = true;
    if (scrollTarget !== null && Math.abs(tl.scrollLeft - scrollTarget) > 1) tl.scrollLeft = scrollTarget;
    scrollTarget = null;
  }, { passive: true });
  tl.addEventListener('mousemove', () => { if (touching) { userMoved = true; scrollTarget = null; } }, { passive: true });
  tl.addEventListener('scroll', () => {
    lastScrollAt = performance.now();
    if (!live.on) scheduleEnsureTiles();
    if (!S.project || S.recording || engine.playing || pinch) return;
    // Justo después de pausar, los avisos de scroll "viejos" no pueden mover la canción.
    if (scrollTarget !== null && !userMoved && performance.now() < scrollGuardUntil) {
      if (Math.abs(tl.scrollLeft - scrollTarget) > 1) { tl.scrollLeft = scrollTarget; return; }
    }
    if (!userScroll || engine.tail) return;
    engine.startPos = clamp(tl.scrollLeft / pps(), 0, timelineLength());
    updatePlayhead();
    if (resumeAfter && !touching) scheduleResume();
  }, { passive: true });
})();
window.addEventListener('resize', () => { if (S.project && !engine.playing) { renderStudio(); settleScroll(); } });
new ResizeObserver(() => { if (S.project) layoutPlayhead(); }).observe(document.querySelector('.tl-wrap'));



// =====================================================================
// Estudio: toques y arrastre
// =====================================================================
$('#tracks').addEventListener('click', (e) => {
  if (drag && drag.moved) return;
  const mute = e.target.closest('[data-mute]'), solo = e.target.closest('[data-solo]');
  if (mute || solo) {
    const t = findTrack((mute || solo).dataset.mute || (mute || solo).dataset.solo);
    commit(() => { if (mute) t.muted = !t.muted; else t.solo = !t.solo; }, { restart: false });
    return;
  }
  const delh = e.target.closest('[data-delhead]');
  if (delh) { deleteTrack(delh.dataset.delhead); return; }
  const llfx = e.target.closest('[data-llfx]');
  if (llfx) { S.sel = { trackId: llfx.dataset.llfx, regionId: null }; renderStudio(); effectsSheet(llfx.dataset.llfx); return; }
  const head = e.target.closest('[data-head]');
  if (head) {
    // Primer toque: selecciona la pista. Segundo toque: abre sus opciones.
    const id = head.dataset.head;
    if (S.sel.trackId === id) trackSheet(id);
    else { S.sel = { trackId: id, regionId: null }; renderStudio(); }
    return;
  }
  if (e.target.closest('[data-trim],[data-fadeh]') || trim || fadeDrag || e.target.closest('[data-cut]') || cutDrag) return;
  if (longPressed) { longPressed = false; return; }
  const reg = e.target.closest('[data-region]');
  if (reg) {
    const id = reg.dataset.region;
    // tocar una que ya está en la selección múltiple la vuelve la principal; tocar otra empieza de nuevo
    if (!(S.multi && S.multi.includes(id))) S.multi = [];
    S.sel = { trackId: reg.dataset.track, regionId: id }; renderStudio(); return;
  }
  const lane = e.target.closest('[data-lane]');
  if (lane) {
    const changed = S.sel.regionId || S.sel.trackId !== lane.dataset.lane || (S.multi && S.multi.length);
    S.sel = { trackId: lane.dataset.lane, regionId: null }; S.multi = [];
    if (changed) renderStudio();
    if (S.clip && !S.recording && !S.cut && !S.panel && !live.on) showPasteBub(e.clientX, e.clientY, false);
  }
});
$('#ruler').addEventListener('click', (e) => seek((e.clientX - $('#ruler').getBoundingClientRect().left) / pps()));

// Arrastrar una región seleccionada (como en BandLab: primero tocas, luego mueves).
let drag = null;
// ---------- Recortar (estirar o achicar) una región desde sus bolitas, como BandLab ----------
// El audio se queda quieto en su lugar: solo cambias desde dónde y hasta dónde suena.
let trim = null;
function clipCanvases(el, shiftPx, w) {
  el.querySelectorAll('canvas').forEach((cv) => {
    const L = cv._wave.x0 - shiftPx, cw = cv._wave.tw;
    cv.style.left = L + 'px';
    const cl = Math.max(0, -L), cr = Math.max(0, L + cw - w);
    cv.style.clipPath = cl || cr ? `inset(0 ${cr}px 0 ${cl}px)` : '';
  });
}
function startTrim(e, knob) {
  const el = knob.closest('.region');
  const found = findRegion(el.dataset.region);
  if (!found) return false;
  const side = knob.dataset.trim, ids = selectedIds();
  // con varias seleccionadas se recortan todas a la vez, lo mismo cada una (así siguen alineadas)
  const items = (ids.includes(found.region.id) ? ids : [found.region.id]).map((id) => {
    const f = findRegion(id), r = f.region;
    return { r, track: f.track, el: document.querySelector(`[data-region="${id}"]`), start: r.start, offset: r.offset, length: r.length,
      dur: engine.buffers.get(r.audioId)?.duration ?? (r.offset + r.length), next: null };
  }).filter((g) => g.el);
  const MIN = 0.05; // lo más chiquita que puede quedar (50 ms)
  let lo = -Infinity, hi = Infinity;
  for (const g of items) {
    const mates = items.filter((x) => x !== g && x.track === g.track);   // no encimarse con otra de las seleccionadas
    if (side === 'l') {
      // el inicio no puede ir antes del principio del audio ni antes del 0 de la canción
      lo = Math.max(lo, -g.offset, -g.start, ...mates.filter((x) => x.start < g.start).map((x) => x.start + x.length - g.start));
      hi = Math.min(hi, g.length - MIN);
    } else {
      lo = Math.max(lo, MIN - g.length);
      hi = Math.min(hi, g.dur - g.offset - g.length, ...mates.filter((x) => x.start > g.start).map((x) => x.start - g.start - g.length));
    }
  }
  const r = found.region;
  trim = { items, side, x0: e.clientX, edge: side === 'l' ? r.start : r.start + r.length, lo: Math.min(0, lo), hi: Math.max(0, hi), d: 0, moved: false };
  knob.setPointerCapture(e.pointerId);
  items.forEach((g) => { g.el.classList.add('trimming'); fullWaveTiles(g.el, g.track, g.r, g.dur); });
  return true;
}
/** Al empezar a estirar, se dibuja la onda de TODO el audio (también lo escondido), para que
 *  al destaparlo se vea en tiempo real y no en blanco. Lo que no se ve queda recortado. */
function fullWaveTiles(el, track, r, dur) {
  if (!engine.peaks.has(r.audioId)) return;
  const scale = pps();
  const full = { ...r, offset: 0, length: dur };
  const wfull = Math.max(3, dur * scale);
  el.querySelectorAll('canvas').forEach((c) => c.remove());
  const tl = $('#timeline');
  const viewL = tl.scrollLeft - 200, viewR = tl.scrollLeft + tl.clientWidth + 200;
  tileViewX = tl.scrollLeft + tl.clientWidth / 2;
  const now = [];
  for (let x0 = 0; x0 < wfull; x0 += TILE) {
    const cv = document.createElement('canvas');
    cv.width = 1; cv.height = 1;
    const tw = Math.min(TILE, wfull - x0);
    cv._wave = { r: full, color: vc(track.color), x0, tw, w: wfull };
    cv._gx = (r.start - r.offset) * scale + x0 + headerW() + lead(); // posición en la pantalla de scroll
    cv.style.width = tw + 'px';
    el.appendChild(cv);
    if (cv._gx + tw > viewL && cv._gx < viewR) now.push(cv); else queueTile(cv);
  }
  clipCanvases(el, r.offset * scale, Math.max(3, r.length * scale));
  now.forEach(drawTile);
}
function moveTrim(e) {
  const t = trim, scale = pps();
  const dx = e.clientX - t.x0;
  if (!t.moved && Math.abs(dx) < 3) return;
  if (!t.moved) $('#rmenu').classList.add('hidden');
  t.moved = true;
  const beat = 60 / S.project.bpm;
  const snap = (x) => (S.settings.snap ? Math.round(x / beat) * beat : x);
  const d = t.d = clamp(snap(t.edge + dx / scale) - t.edge, t.lo, t.hi);
  for (const g of t.items) {
    g.next = t.side === 'l' ? { start: g.start + d, offset: g.offset + d, length: g.length - d } : { start: g.start, offset: g.offset, length: g.length + d };
    const w = Math.max(3, g.next.length * scale);
    g.el.style.left = g.next.start * scale + 'px';
    g.el.style.width = w + 'px';
    clipCanvases(g.el, g.next.offset * scale, w);
  }
  showBand(t.edge + d, 0);      // rayita que cruza todas las pistas: se ve justo dónde va quedando el corte
}
function endTrim() {
  const t = trim;
  setTimeout(() => { trim = null; placeMenu(); }, 0);
  hideDragBand();
  t.items.forEach((g) => g.el.classList.remove('trimming'));
  if (t.moved && Math.abs(t.d) > 1e-9) commit(() => { t.items.forEach((g) => Object.assign(g.r, g.next)); settleRegions(t.items.map((g) => ({ region: g.r, track: g.track }))); });
  else renderStudio();
}
/** Después de mover o estirar: lo que quede debajo de esas regiones se recorta (nunca suenan dos cosas encimadas). */
function settleRegions(list) {
  const set = new Set(list.map((f) => f.region.id));
  for (const t of new Set(list.map((f) => f.track))) {
    const mine = list.filter((f) => f.track === t).map((f) => f.region);
    let others = t.regions.filter((x) => !set.has(x.id));
    for (const r of mine) others = clearRange(others, r.start, r.start + r.length);
    t.regions = [...others, ...mine];
  }
}

// ---------- Arrastrar las agarraderas del fade ----------
let fadeDrag = null;
function startFadeDrag(e, h) {
  const el = h.closest('.region'), f = findRegion(el.dataset.region); if (!f) return;
  const r = f.region, side = h.dataset.fadeh;
  fadeDrag = { el, h, r, side, x0: e.clientX, v0: side === 'in' ? r.fadeIn || 0 : r.fadeOut || 0,
    shape0: side === 'in' ? r.fadeInShape : r.fadeOutShape, moved: false, v: null };
  h.setPointerCapture(e.pointerId);
}
function moveFadeDrag(e) {
  const d = fadeDrag, scale = pps(), dx = e.clientX - d.x0;
  if (!d.moved && Math.abs(dx) < 3) return;
  if (!d.moved) { d.moved = true; $('#rmenu').classList.add('hidden'); closeMore(); d.el.classList.add('fading'); }
  const r = d.r, other = d.side === 'in' ? r.fadeOut || 0 : r.fadeIn || 0;
  let v = d.v0 + (d.side === 'in' ? dx : -dx) / scale;
  v = clamp(v, 0, Math.max(0, r.length - other));
  v = v < 0.004 ? 0 : Math.round(v * 1000) / 1000;
  d.v = v;
  if (d.side === 'in') { r.fadeIn = v; if (v > 0 && !r.fadeInShape) r.fadeInShape = 'suave'; d.h.style.left = v * scale + 'px'; }
  else { r.fadeOut = v; if (v > 0 && !r.fadeOutShape) r.fadeOutShape = 'suave'; d.h.style.right = v * scale + 'px'; }
  d.h.dataset.v = v ? fmtSec(v) : 'Sin fade';
  if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; redrawRegion(r.id); });
}
function endFadeDrag() {
  const d = fadeDrag;
  setTimeout(() => { fadeDrag = null; }, 0);
  d.el.classList.remove('fading');
  const k = d.side === 'in' ? 'fadeIn' : 'fadeOut', ks = k + 'Shape';
  const v = d.r[k], shape = d.r[ks];
  d.r[k] = d.v0; d.r[ks] = d.shape0;
  if (d.moved && v !== d.v0) { commit(() => { d.r[k] = v; d.r[ks] = shape; }); toast(v ? `Fade de ${d.side === 'in' ? 'entrada' : 'salida'}: ${fmtSec(v)} · ⋮ › Fade para cambiar la curva` : 'Fade quitado'); }
  else renderStudio();
}

// Dejar presionada una región (medio segundo) la suma a la selección: así seleccionas varias (como BandLab)
let longPressed = false, lpTimer = 0, lpAt = null;
function cancelLongPress() { clearTimeout(lpTimer); lpTimer = 0; lpAt = null; document.getElementById('lp-ring')?.remove(); }
/** Círculo que se va llenando alrededor del dedo: avisa cuánto falta para que se seleccione. */
function showRing(x, y) {
  const el = document.createElement('div');
  el.id = 'lp-ring'; el.style.left = x + 'px'; el.style.top = y + 'px';
  el.innerHTML = '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="37" pathLength="100"/></svg>';
  document.body.appendChild(el);
}
$('#tracks').addEventListener('pointerdown', (e) => {
  const reg = !S.cut && !S.recording && e.target.closest('[data-region]');
  cancelLongPress();
  if (!reg || e.target.closest('[data-trim],[data-fadeh]') || pinch) return;
  lpAt = { x: e.clientX, y: e.clientY };
  showRing(e.clientX, e.clientY);
  lpTimer = setTimeout(() => {
    lpTimer = 0; document.getElementById('lp-ring')?.remove();
    if (drag && drag.moved) return;
    if (drag) { drag.el.releasePointerCapture?.(e.pointerId); drag = null; }
    const id = reg.dataset.region;
    const cur = selectedIds();
    let next;
    if (cur.includes(id)) next = cur.filter((x) => x !== id);
    else next = [...cur, id];
    S.multi = next.length > 1 ? next : [];
    S.sel = next.length ? { trackId: findRegion(next.includes(S.sel.regionId) ? S.sel.regionId : next[0]).track.id, regionId: next.includes(S.sel.regionId) ? S.sel.regionId : next[0] } : { trackId: reg.dataset.track, regionId: null };
    longPressed = true; setTimeout(() => { longPressed = false; }, 700);
    try { navigator.vibrate && navigator.vibrate(25); } catch (er) {}
    renderStudio();
    toast(next.length > 1 ? `${next.length} seleccionadas · se mueven, dividen y recortan juntas` : 'Región seleccionada');
  }, 480);
}, true);
$('#tracks').addEventListener('pointermove', (e) => {
  if (lpAt && Math.hypot(e.clientX - lpAt.x, e.clientY - lpAt.y) > 9) cancelLongPress();
}, true);
['pointerup', 'pointercancel'].forEach((ev) => $('#tracks').addEventListener(ev, cancelLongPress, true));

$('#tracks').addEventListener('pointerdown', (e) => {
  if (S.recording) return;
  const ch = S.cut && e.target.closest('[data-cut]');
  if (ch) { e.stopPropagation(); startCutDrag(e, ch); return; }
  if (S.cut && e.target.closest('.region.selected')) return; // en modo pedacito la región no se mueve
  const fh = e.target.closest('[data-fadeh]');
  if (fh) { e.stopPropagation(); startFadeDrag(e, fh); return; }
  const knob = e.target.closest('[data-trim]');
  if (knob) { e.stopPropagation(); startTrim(e, knob); return; }
  const el = e.target.closest('.region.selected, .region.msel');
  if (!el) return;
  const found = findRegion(el.dataset.region);
  if (!found) return;
  const ids = selectedIds();
  if (ids.length > 1) {
    // varias seleccionadas: se mueven juntas (de lado)
    const group = ids.map((id) => { const f = findRegion(id); return { ...f, el: document.querySelector(`[data-region="${id}"]`), start0: f.region.start }; });
    drag = { group, el, region: found.region, track: found.track, x0: e.clientX, y0: e.clientY, start0: found.region.start, moved: false, newStart: found.region.start, minStart: Math.min(...group.map((g) => g.start0)), maxEnd: Math.max(...group.map((g) => g.start0 + g.region.length)) };
    el.setPointerCapture(e.pointerId);
    return;
  }
  const rows = [...document.querySelectorAll('#tracks .track-row')];
  const srcRow = el.closest('.track-row');
  drag = { el, region: found.region, track: found.track, x0: e.clientX, y0: e.clientY, start0: found.region.start, moved: false,
    newStart: found.region.start, rows, srcRow, srcTop: srcRow.getBoundingClientRect().top, target: found.track };
  el.setPointerCapture(e.pointerId);
});
$('#tracks').addEventListener('pointermove', (e) => {
  if (cutDrag) return moveCutDrag(e);
  if (trim) return moveTrim(e);
  if (fadeDrag) return moveFadeDrag(e);
  if (!drag) return;
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (drag.group) {
    if (!drag.moved && Math.abs(dx) < 5) return;
    if (!drag.moved) { drag.moved = true; drag.group.forEach((g) => g.el && g.el.classList.add('dragging')); placeMenu(); }
    let d = dx / pps();
    if (S.settings.snap) { const beat = 60 / S.project.bpm; d = Math.round((drag.start0 + d) / beat) * beat - drag.start0; }
    d = Math.max(-drag.minStart, d);
    drag.delta = d;
    drag.group.forEach((g) => { if (g.el) g.el.style.left = (g.start0 + d) * pps() + 'px'; });
    showBand(drag.minStart + d, drag.maxEnd - drag.minStart);
    return;
  }
  if (!drag.moved && Math.abs(dx) < 5 && Math.abs(dy) < 12) return;
  if (!drag.moved) {
    drag.moved = true;
    drag.el.classList.add('dragging');
    drag.srcRow.classList.add('drag-src');      // la región se dibuja encima de las demás pistas
    showDragBand(drag);
    placeMenu();
  }
  let s = Math.max(0, drag.start0 + dx / pps());
  if (S.settings.snap) { const beat = 60 / S.project.bpm; s = Math.round(s / beat) * beat; }
  drag.newStart = s;
  drag.el.style.left = s * pps() + 'px';
  // Arriba/abajo: la región brinca a la pista que tenga el dedo encima (como BandLab)
  const row = drag.rows.find((r) => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY < b.bottom; })
    || (dy < 0 ? drag.rows[0] : drag.rows[drag.rows.length - 1]);
  const tid = row.querySelector('[data-lane]')?.dataset.lane;
  drag.target = S.project.tracks.find((t) => t.id === tid) || drag.track;
  drag.el.style.transform = `translateY(${row.getBoundingClientRect().top - drag.srcTop}px)`;
  showDragBand(drag);
});
/** Franja que marca, en todas las pistas, el tiempo que ocupa lo que arrastras (con largo 0 es solo una rayita). */
function showBand(start, length) {
  let band = document.getElementById('drag-band');
  if (!band) { band = document.createElement('div'); band.id = 'drag-band'; }
  if (band.parentElement !== $('#tracks')) $('#tracks').appendChild(band);
  const lane = document.querySelector('#tracks [data-lane]'); if (!lane) return;
  const lb = lane.getBoundingClientRect(), tb = $('#tracks').getBoundingClientRect();
  band.classList.toggle('line', !length);
  band.style.left = (lb.left - tb.left + start * pps()) + 'px';
  band.style.width = (length ? Math.max(2, length * pps()) : 1) + 'px';
}
function showDragBand(d) { showBand(d.newStart, d.region.length); }
function hideDragBand() { document.getElementById('drag-band')?.remove(); }
const endDrag = () => {
  if (cutDrag) return endCutDrag();
  if (trim) return endTrim();
  if (fadeDrag) return endFadeDrag();
  if (!drag) return;
  const d = drag;
  setTimeout(() => { drag = null; placeMenu(); }, 0);
  if (d.group) {
    d.group.forEach((g) => g.el && g.el.classList.remove('dragging'));
    hideDragBand();
    if (!d.moved || !d.delta) return;
    commit(() => {
      d.group.forEach((g) => { g.region.start = g.start0 + d.delta; });
      settleRegions(d.group);
    });
    return;
  }
  d.el.classList.remove('dragging');
  d.srcRow.classList.remove('drag-src');
  d.el.style.transform = '';
  hideDragBand();
  if (!d.moved) return;
  if (d.target && d.target !== d.track) {
    // Pasó a otra pista: ocupa su lugar ahí (si había audio en ese tiempo, lo reemplaza)
    commit(() => {
      d.track.regions = d.track.regions.filter((x) => x !== d.region);
      d.region.start = d.newStart;
      d.target.regions = [...clearRange(d.target.regions, d.newStart, d.newStart + d.region.length), d.region];
    });
    S.sel.trackId = d.target.id;
    renderStudio();
    tapFeedback();
    toast(`Movida a «${d.target.name}» · ↶ para deshacer`);
  } else if (d.newStart !== d.start0) commit(() => {
    // En la misma pista también se pone encima: lo que tape se recorta (como BandLab), así nunca suenan dos cosas encimadas
    d.region.start = d.newStart;
    d.track.regions = clearRange(d.track.regions, d.newStart, d.newStart + d.region.length, d.region);
  });
};
$('#tracks').addEventListener('pointerup', endDrag);
$('#tracks').addEventListener('pointercancel', endDrag);

// ---------- Barra de edición de región ----------
/** Vibración cortita: confirma con el dedo que el botón sí se picó. */
function tapFeedback() { try { navigator.vibrate && navigator.vibrate(12); } catch (e) {} }
$('#r-close').addEventListener('click', () => { S.sel.regionId = null; renderStudio(); });
$('#r-fx').addEventListener('click', enterCut);

// ---------- Rueda de precisión (como el selector de BandLab): arrastras y el número cambia fino ----------
/**
 * Regla que se desliza con el dedo: cada décima de dB (o centésima de segundo) son varios píxeles,
 * así es fácil caer EXACTO en −6.8. Devuelve { set(v) }.
 */
function makeWheel(host, { min, max, step, pxPerUnit, minor, major, label, value, onChange }) {
  host.innerHTML = '<canvas></canvas><i class="wheel-mark"></i>';
  const cv = host.querySelector('canvas');
  let v = value, drag = null;
  const q = (x) => Math.round(clamp(x, min, max) / step) * step;
  function draw() {
    const W = host.clientWidth, H = host.clientHeight, dpr = DPR();
    if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.font = '500 11px Inter, system-ui, sans-serif'; c.textAlign = 'center';
    const span = W / 2 / pxPerUnit;
    for (let u = Math.ceil((v - span) / minor) * minor; u <= v + span; u += minor) {
      if (u < min - 1e-9 || u > max + 1e-9) continue;
      const x = W / 2 + (u - v) * pxPerUnit;
      const isMajor = Math.abs(u / major - Math.round(u / major)) < 1e-6;
      c.strokeStyle = isMajor ? '#d4d4dc' : '#5a5a66';
      c.lineWidth = isMajor ? 1.5 : 1;
      c.beginPath(); c.moveTo(x, isMajor ? 8 : 16); c.lineTo(x, H - 18); c.stroke();
      if (isMajor) { c.fillStyle = '#a0a0ab'; c.fillText(label(u), x, H - 4); }
    }
  }
  host.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, v }; host.setPointerCapture(e.pointerId); });
  host.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const nv = q(drag.v - (e.clientX - drag.x) / pxPerUnit);
    if (nv !== v) { v = nv; draw(); onChange(v); }
  });
  const up = () => { drag = null; };
  host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
  new ResizeObserver(draw).observe(host);
  return { set(x) { v = q(x); draw(); }, get value() { return v; } };
}
/** Botón que repite mientras lo mantienes apretado (cada vez más rápido). */
function holdRepeat(btn, fn) {
  let t = 0, n = 0;
  const stop = () => { clearTimeout(t); t = 0; };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); n = 0; fn();
    const go = () => { n++; fn(); t = setTimeout(go, n < 6 ? 140 : n < 20 ? 70 : 30); };
    t = setTimeout(go, 380);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
}

// ---------- Panel de región: Ganancia y Fade ----------
const GAIN_MIN = -40, GAIN_MAX = 18;
const toDb = (g) => (g > 0 ? Math.max(GAIN_MIN, 20 * Math.log10(g)) : GAIN_MIN);
const fromDb = (db) => (db <= GAIN_MIN ? 0 : Math.pow(10, db / 20));
const fmtDb = (db) => (db <= GAIN_MIN ? '−∞ dB' : `${db > 0.04 ? '+' : db < -0.04 ? '−' : ''}${Math.abs(db).toFixed(1)} dB`);
const fmtSec = (x) => (x < 1 ? `${Math.round(x * 1000)} ms` : `${x.toFixed(2)} s`);
/** Regiones que edita el panel: la seleccionada, o todas las de la selección múltiple. */
function panelRegions() { return selectedIds().map((id) => findRegion(id)).filter(Boolean); }
let panelWheel = null;
function openPanel(kind) {
  const list = panelRegions(); if (!list.length) return;
  closeMore();
  S.panel = { kind, side: 'in', orig: list.map((f) => snapFade(f.region)) };
  const el = $('#rpanel');
  const many = list.length > 1 ? ` · ${list.length} regiones` : '';
  if (kind === 'gain') {
    el.innerHTML = `<div class="rp-top"><button class="rp-icon" id="rp-play" aria-label="Escuchar">${icon('ic-play', 'sm')}</button>
        <div class="rp-title"><small>Ganancia${many}</small><button class="rp-val" id="rp-val" aria-label="Escribir el valor"></button></div>
        <button class="rp-icon ok" id="rp-ok" aria-label="Listo">${icon('ic-check', 'sm')}</button></div>
      <div class="rp-row"><button class="rp-step" data-step="-1">−1</button><button class="rp-step" data-step="-0.1">−0.1</button>
        <div class="wheel" id="rp-wheel"></div>
        <button class="rp-step" data-step="0.1">+0.1</button><button class="rp-step" data-step="1">+1</button></div>
      <div class="rp-chips">${[-12, -6, -3, 0, 3, 6].map((d) => `<button data-set="${d}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}</button>`).join('')}</div>`;
    panelWheel = makeWheel($('#rp-wheel'), { min: GAIN_MIN, max: GAIN_MAX, step: 0.1, pxPerUnit: 36, minor: 0.5, major: 3,
      label: (u) => (u > 0 ? '+' : '') + Math.round(u), value: toDb(list[0].region.gain ?? 1), onChange: (v) => setPanelValue(v, false) });
  } else {
    const r = list[0].region;
    el.innerHTML = `<div class="rp-top"><button class="rp-icon" id="rp-play" aria-label="Escuchar">${icon('ic-play', 'sm')}</button>
        <div class="rp-seg" role="tablist"><button data-side="in" class="on">Entrada<b id="rp-in"></b></button><button data-side="out">Salida<b id="rp-out"></b></button></div>
        <button class="rp-icon ok" id="rp-ok" aria-label="Listo">${icon('ic-check', 'sm')}</button></div>
      <div class="rp-row"><button class="rp-step" data-step="-0.1">−0.1</button><button class="rp-step" data-step="-0.01">−</button>
        <div class="wheel" id="rp-wheel"></div>
        <button class="rp-step" data-step="0.01">+</button><button class="rp-step" data-step="0.1">+0.1</button></div>
      <div class="rp-chips">${[0, 0.05, 0.1, 0.25, 0.5, 1, 2].map((d) => `<button data-set="${d}">${d === 0 ? 'Sin fade' : fmtSec(d)}</button>`).join('')}</div>
      <div class="rp-shapes" id="rp-shapes"></div>
      <div class="rp-hint" id="rp-shint"></div>`;
    panelWheel = makeWheel($('#rp-wheel'), { min: 0, max: 10, step: 0.01, pxPerUnit: 140, minor: 0.05, major: 0.5,
      label: (u) => (u === 0 ? '0' : u < 1 ? `${Math.round(u * 1000)}` : `${u.toFixed(1)}s`), value: r.fadeIn || 0, onChange: (v) => setPanelValue(v, false) });
  }
  renderEditBar();
  paintPanel();
}
/** Valor actual del panel (dB o segundos de fade del lado activo), según la región principal. */
function panelValue() {
  const f = panelRegions()[0]; if (!f) return 0;
  if (S.panel.kind === 'gain') return toDb(f.region.gain ?? 1);
  return S.panel.side === 'in' ? f.region.fadeIn || 0 : f.region.fadeOut || 0;
}
let panelRaf = 0;
function setPanelValue(v, moveWheel = true) {
  const list = panelRegions(); if (!list.length) return;
  if (S.panel.kind === 'gain') {
    v = clamp(Math.round(v * 10) / 10, GAIN_MIN, GAIN_MAX);
    if (Math.abs(v) < 0.05) v = 0;
    for (const f of list) { f.region.gain = fromDb(v); engine.setRegionGain(f.region.id, f.region.gain); }
  } else {
    for (const f of list) {
      const r = f.region, other = S.panel.side === 'in' ? r.fadeOut || 0 : r.fadeIn || 0;
      const x = clamp(Math.round(v * 100) / 100, 0, Math.max(0, r.length - other));
      if (S.panel.side === 'in') { r.fadeIn = x; if (x > 0 && !r.fadeInShape) r.fadeInShape = 'suave'; }
      else { r.fadeOut = x; if (x > 0 && !r.fadeOutShape) r.fadeOutShape = 'suave'; }
    }
  }
  if (moveWheel && panelWheel) panelWheel.set(panelValue());
  paintPanel();
  if (!panelRaf) panelRaf = requestAnimationFrame(() => { panelRaf = 0; list.forEach((f) => redrawRegion(f.region.id)); });
}
const SHAPE_HINT = {
  suave: 'Curva en "S": entra y sale sin brusquedad. La mejor para voces y pedacitos.',
  natural: 'Como se apaga un sonido de verdad: baja rápido y deja una colita. La clásica para terminar canciones.',
  lineal: 'Línea recta. Sencilla; a la mitad se siente un poco hueca.',
  potente: 'Mantiene el volumen casi hasta el final y cae rápido. Para encimar dos regiones (crossfade).',
};
function snapFade(r) { return { id: r.id, gain: r.gain ?? 1, fadeIn: r.fadeIn || 0, fadeOut: r.fadeOut || 0, fadeInShape: r.fadeInShape, fadeOutShape: r.fadeOutShape }; }
function paintShapes(r) {
  const out = S.panel.side === 'out', cur = (out ? r.fadeOutShape : r.fadeInShape) || 'potente';
  const has = out ? r.fadeOut > 0 : r.fadeIn > 0;
  $('#rp-shapes').innerHTML = Object.entries(FADE_SHAPES).map(([k, v]) => `<button data-shape="${k}" class="${k === cur ? 'on' : ''}" aria-label="Curva ${v.name}">
      <svg viewBox="0 0 100 60" preserveAspectRatio="none"><polyline points="${fadeCurvePath(k, out).map((p) => { const [x, y] = p.split(','); return `${x},${(y * 0.52 + 4).toFixed(1)}`; }).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>
      <span>${v.name}</span></button>`).join('');
  $('#rp-shint').innerHTML = `<b>${out ? 'Salida' : 'Entrada'}</b>: ${out ? 'el volumen baja hasta silencio al final' : 'el volumen sube desde silencio al inicio'} de la región. ${has ? SHAPE_HINT[cur] : 'Elige cuánto dura arriba (o arrastra la agarradera de la esquina de la región).'}`;
}
function paintPanel() {
  if (!S.panel) return;
  const f = panelRegions()[0]; if (!f) return;
  if (S.panel.kind === 'gain') $('#rp-val').textContent = fmtDb(toDb(f.region.gain ?? 1));
  else {
    paintShapes(f.region);
    $('#rp-in').textContent = fmtSec(f.region.fadeIn || 0);
    $('#rp-out').textContent = fmtSec(f.region.fadeOut || 0);
    document.querySelectorAll('#rpanel [data-side]').forEach((b) => b.classList.toggle('on', b.dataset.side === S.panel.side));
  }
  panelPlayIcon();
}
function panelPlayIcon() {
  const b = $('#rp-play'); if (!b) return;
  b.setAttribute('aria-label', engine.playing ? 'Pausar' : 'Escuchar');
  b.innerHTML = `<svg class="i sm"><use href="#${engine.playing ? 'ic-pause' : 'ic-play'}"/></svg>`;
}
function redrawRegion(id) {
  document.querySelectorAll(`[data-region="${id}"] canvas`).forEach((c) => { if (c.width > 1) drawTile(c); });
  const el = document.querySelector(`[data-region="${id}"]`), f = findRegion(id);
  if (el && f) el.querySelectorAll('.r-fade').forEach((x) => x.remove()), el.insertAdjacentHTML('beforeend', fadeHtml(f.region, pps()));
}
function closePanel(save) {
  const P = S.panel; if (!P) return;
  S.panel = null; panelWheel = null;
  const now = P.orig.map((o) => { const f = findRegion(o.id); return f && { f, v: snapFade(f.region) }; }).filter(Boolean);
  const fields = (o) => ({ gain: o.gain, fadeIn: o.fadeIn, fadeOut: o.fadeOut, fadeInShape: o.fadeInShape, fadeOutShape: o.fadeOutShape });
  // se regresa al valor original y, si cambió, se aplica como UN paso de deshacer
  P.orig.forEach((o) => { const f = findRegion(o.id); if (f) Object.assign(f.region, fields(o)); });
  const changed = now.some((n, i) => { const a = n.v, b = P.orig[i]; return Math.abs(a.gain - b.gain) > 1e-6 || a.fadeIn !== b.fadeIn || a.fadeOut !== b.fadeOut || a.fadeInShape !== b.fadeInShape || a.fadeOutShape !== b.fadeOutShape; });
  if (save && changed) commit(() => now.forEach((n) => Object.assign(n.f.region, fields(n.v))));
  else { P.orig.forEach((o) => engine.setRegionGain(o.id, o.gain)); renderStudio(); }
}
$('#rpanel').addEventListener('click', (e) => {
  if (!S.panel) return;
  if (e.target.closest('#rp-ok')) { closePanel(true); tapFeedback(); return; }
  if (e.target.closest('#rp-play')) {
    const f = panelRegions()[0]; if (!f) return;
    if (engine.playing) { stopPlayback(); panelPlayIcon(); return; }
    const r = f.region, pos = engine.position;
    if (pos < r.start || pos > r.start + r.length - 0.05) engine.startPos = Math.max(0, r.start - (S.panel.kind === 'fade' && S.panel.side === 'out' ? Math.min(2, r.length) - r.length : 0.3));
    startPlayback(); panelPlayIcon(); return;
  }
  const side = e.target.closest('[data-side]');
  if (side) { S.panel.side = side.dataset.side; panelWheel && panelWheel.set(panelValue()); paintPanel(); return; }
  const chip = e.target.closest('[data-set]');
  if (chip) { setPanelValue(parseFloat(chip.dataset.set)); tapFeedback(); return; }
  const sh = e.target.closest('[data-shape]');
  if (sh) {
    const k = S.panel.side === 'in' ? 'fadeInShape' : 'fadeOutShape';
    panelRegions().forEach((f) => { f.region[k] = sh.dataset.shape; redrawRegion(f.region.id); });
    paintPanel(); tapFeedback(); return;
  }
  if (e.target.closest('#rp-val')) {
    // escribir el número exacto, ej. -6.8
    const b = $('#rp-val');
    const inp = document.createElement('input');
    inp.className = 'rp-input'; inp.inputMode = 'decimal'; inp.value = panelValue().toFixed(1);
    b.replaceWith(inp); inp.focus(); inp.select();
    const done = () => {
      const v = parseFloat(String(inp.value).replace(',', '.').replace('−', '-'));
      const nb = document.createElement('button'); nb.className = 'rp-val'; nb.id = 'rp-val';
      inp.replaceWith(nb);
      if (isFinite(v)) setPanelValue(v); else paintPanel();
    };
    inp.addEventListener('keydown', (k) => { if (k.key === 'Enter') inp.blur(); });
    inp.addEventListener('blur', done, { once: true });
  }
});
// botones − / + que repiten si los mantienes
new MutationObserver(() => {
  document.querySelectorAll('#rpanel [data-step]:not([data-bound])').forEach((b) => {
    b.dataset.bound = '1';
    holdRepeat(b, () => setPanelValue(panelValue() + parseFloat(b.dataset.step)));
  });
}).observe($('#rpanel'), { childList: true, subtree: true });

// ---------- Menú flotante de la región (como BandLab) ----------
/** Regiones seleccionadas: la principal más las de la selección múltiple (dejar presionado). */
function selectedIds() {
  const ids = S.multi && S.multi.length ? [...S.multi] : [];
  if (S.sel.regionId && !ids.includes(S.sel.regionId)) ids.unshift(S.sel.regionId);
  return ids.filter((id) => findRegion(id));
}
function placeMenu() {
  const m = $('#rmenu');
  const ids = selectedIds();
  const can = ids.length && !S.cut && !S.panel && !live.on && !!S.project;
  if (!ids.length) S.menuOpen = false;               // al quitar la selección, el menú vuelve a esconderse
  paintMenuPill(can);
  const show = can && S.menuOpen && !(drag && drag.moved) && !trim && !fadeDrag;
  const el = show && document.querySelector(`[data-region="${S.sel.regionId || ids[0]}"]`);
  const wrap = $('#rmenu-wrap');
  if (!el || !wrap) { m.classList.add('hidden'); closeMore(); return; }
  const wasHidden = m.classList.contains('hidden');
  m.classList.remove('hidden');
  m.querySelector('.rm-count').textContent = ids.length > 1 ? String(ids.length) : '';
  // Caja del tamaño de la región (en coordenadas de las pistas); el menú va centrado y "pegado" a la
  // pantalla con position: sticky, así siempre se ve aunque la región sea larga.
  const tr = $('#tracks').getBoundingClientRect(), rr = el.getBoundingClientRect(), tl = $('#timeline').getBoundingClientRect();
  const mh = m.offsetHeight || 46, mw = m.offsetWidth || 230;
  const row = el.closest('.track-row');
  const first = row && row === row.parentElement.querySelector('.track-row');
  let top = rr.top - tr.top + (first ? rr.height + 8 : -mh - 8);
  if (ids.length > 1) {
    // con varias, el menú va afuera del grupo (arriba o abajo de todas) para no tapar ninguna ni sus bolitas
    const rows = [...document.querySelectorAll('#tracks .track-row')], on = rows.filter((x) => ids.some((id) => x.querySelector(`[data-region="${id}"]`)));
    if (on.length) top = on[0] === rows[0] ? on[on.length - 1].getBoundingClientRect().bottom - tr.top + 8 : on[0].getBoundingClientRect().top - tr.top - mh - 8;
  }
  // El menú va al INICIO de la región (donde casi siempre trabajas) y nunca se sale de la pantalla:
  // si la región empieza muy a la derecha, el menú se recorre a la izquierda para que se vea completo.
  const off = tr.left + fracNow;                               // pantalla → coordenadas de las pistas
  const Lr = rr.left - off, Rr = rr.right - off;
  const viewL = tl.left + headerW() + 8 - off, viewR = tl.right - 8 - off;
  const start = Math.max(viewL, Math.min(Math.max(Lr, viewL), viewR - mw));
  wrap.style.cssText = `left:${start}px;top:${top}px;width:${Math.max(mw, Rr - start)}px;--hw:${headerW()}px`;
  if (wasHidden) { m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); }
}
// El menú flotante ya no sale solo: al seleccionar una región aparece abajo un botoncito «Menú flotante».
function paintMenuPill(can) {
  const pill = $('#menu-pill'); if (!pill) return;
  pill.classList.toggle('hidden', !can);
  pill.classList.toggle('open', !!S.menuOpen);
  pill.setAttribute('aria-expanded', S.menuOpen ? 'true' : 'false');
  pill.querySelector('span').textContent = S.menuOpen ? 'Ocultar menú' : 'Menú flotante';
}
$('#menu-pill').addEventListener('click', () => {
  S.menuOpen = !S.menuOpen;
  if (!S.menuOpen) closeMore();
  placeMenu(); tapFeedback();
});
let placeRaf = 0;
function schedulePlaceMenu() { if (!placeRaf) placeRaf = requestAnimationFrame(() => { placeRaf = 0; placeMenu(); }); }
addEventListener('resize', schedulePlaceMenu);
// al desplazarte ya no hay que recolocar el menú (se mueve solo); solo se cierra la lista de ⋮
$('#timeline').addEventListener('scroll', () => { if (!$('#rmore').classList.contains('hidden')) closeMore(); }, { passive: true });

function openMore() {
  const ids = selectedIds(); if (!ids.length) return;
  const sameTrack = ids.length > 1 && new Set(ids.map((id) => findRegion(id).track.id)).size === 1;
  const single = ids.length === 1;
  $('#rmore').innerHTML = `
    <button data-more="gain">${icon('ic-volume', 'sm')}<span>Ganancia</span><em>${single ? fmtDb(toDb(findRegion(ids[0]).region.gain ?? 1)) : ''}</em><i>›</i></button>
    <button data-more="fade"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M3 19 9 6h6l6 13"/></svg><span>Fade</span><i>›</i></button>
    <button data-more="tono"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"/></svg><span>Tono y velocidad</span><em>${single ? esc(pitchTag(findRegion(ids[0]).region.pitch)) : ''}</em><i>›</i></button>
    ${sameTrack ? `<button data-more="join"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 6v12M20 6v12M8 12h8M13 9l3 3-3 3M11 9l-3 3 3 3"/></svg><span>Unir</span><i></i></button>` : ''}
    <button data-more="univerb">${icon('ic-sparkle', 'sm')}<span>Univerb</span><em>Reverb</em><i>›</i></button>
    <button data-more="entrecortado"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2"/></svg><span>Entrecortado</span><em>Tremolo + RV</em><i></i></button>
    ${single ? `<button data-more="fx">${icon('ic-sparkle', 'sm')}<span>Efectos de corte</span><i>›</i></button>
    <button data-more="name">${icon('ic-edit', 'sm')}<span>Nombre</span><i></i></button>` : ''}
    <button data-more="nofx" class="${ids.some((id) => findRegion(id)?.region.orig) ? '' : 'dim'}"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg><span>Quitar efectos</span><em>Original</em><i></i></button>
    ${ids.length > 1 ? `<button data-more="none">${icon('ic-close', 'sm')}<span>Quitar selección</span><i></i></button>` : ''}`;
  $('#rmore').dataset.kind = 'more';
  $('#rmore').classList.remove('hidden');
  placeMore();
}
/** Recuadro del botón Copiar: directo abajo, o copiar y pegar donde uno quiera. */
function openCopy() {
  $('#rmore').innerHTML = `
    <button data-more="copydown"><svg class="i sm" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 4h16v5H4zM12 12v8M8.5 16.5 12 20l3.5-3.5"/></svg><span>Poner justo abajo<small>En la pista de abajo, en el mismo tiempo</small></span></button>
    <button data-more="copyfree">${icon('ic-clip', 'sm')}<span>Copiar y elegir dónde<small>Se pega delante de la línea blanca</small></span></button>`;
  $('#rmore').dataset.kind = 'copy';
  $('#rmore').classList.remove('hidden');
  placeMore();
}
function placeMore() {
  const mm = $('#rmore'), b = $('#rmenu').getBoundingClientRect();
  const w = mm.offsetWidth, h = mm.offsetHeight;
  const x = clamp(b.right - w, 8, innerWidth - w - 8);
  let y = b.bottom + 6;
  if (y + h > innerHeight - 8) y = Math.max(8, b.top - h - 6);
  mm.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
}
function closeMore() { $('#rmore').classList.add('hidden'); }
$('#rmenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, ids = selectedIds();
  const isOpen = (kind) => !$('#rmore').classList.contains('hidden') && $('#rmore').dataset.kind === kind;
  if (act === 'more') { isOpen('more') ? closeMore() : openMore(); return; }
  if (act === 'copy' && ids.length === 1) { isOpen('copy') ? closeMore() : openCopy(); return; }
  closeMore();
  if (ids.length > 1) return multiAction(act, ids);
  const btn = { del: '#r-del', split: '#r-split' }[act];
  if (btn) $(btn).click();
});
$('#rmore').addEventListener('click', (e) => {
  const b = e.target.closest('[data-more]'); if (!b) return;
  const k = b.dataset.more;
  closeMore();
  if (k === 'copydown') $('#r-dup').click();
  else if (k === 'copyfree') copyRegion();
  else if (k === 'gain') openPanel('gain');
  else if (k === 'fade') openPanel('fade');
  else if (k === 'tono') regionPitchSheet(selectedIds());
  else if (k === 'join') joinRegions(selectedIds());
  else if (k === 'entrecortado') applyRegionPreset('Entrecortado', selectedIds());
  else if (k === 'univerb') univerbSheet(selectedIds());
  else if (k === 'nofx') removeRegionEffects(selectedIds());
  else if (k === 'fx') enterCut();
  else if (k === 'name') $('#r-rename').click();
  else if (k === 'none') { S.multi = []; renderStudio(); }
});
document.addEventListener('pointerdown', (e) => {
  if (!$('#rmore').classList.contains('hidden') && !e.target.closest('#rmore, #rmenu')) closeMore();
}, true);

/** Acciones con varias regiones seleccionadas a la vez. */
function multiAction(act, ids) {
  const list = ids.map((id) => findRegion(id)).filter(Boolean);
  if (act === 'del') {
    commit(() => list.forEach((f) => { f.track.regions = f.track.regions.filter((x) => x.id !== f.region.id); }));
    S.sel.regionId = null; S.multi = []; renderStudio(); tapFeedback();
    toast(`${list.length} regiones borradas · ↶ para deshacer`);
  } else if (act === 'copy') {
    const base = Math.min(...list.map((f) => f.region.start));
    S.clip = { many: list.map((f) => ({ region: clone(f.region), trackId: f.track.id })), base, region: { name: `${list.length} regiones` } };
    renderPasteBar(); tapFeedback();
    toast(`Copiadas ${list.length} regiones · mueve la línea blanca y toca Pegar`);
  } else if (act === 'split') {
    const pos = engine.position;
    const hit = list.filter((f) => pos > f.region.start + 0.02 && pos < f.region.start + f.region.length - 0.02);
    if (!hit.length) { toast('Pon la línea blanca dentro de las regiones para dividirlas'); return; }
    // como BandLab: quedan seleccionados los pedazos de la derecha (y las que ya estaban enteras de ese lado)
    const after = list.filter((f) => !hit.includes(f) && f.region.start >= pos - 0.02).map((f) => ({ id: f.region.id, trackId: f.track.id }));
    const mainId = S.sel.regionId; let main = null;
    commit(() => hit.forEach((f) => {
      const r = f.region, [, right] = splitPieces(r, pos - r.start);
      r.length = pos - r.start; r.fadeOut = 0; f.track.regions.push(right);
      const it = { id: right.id, trackId: f.track.id };
      after.push(it); if (r.id === mainId) main = it;
    }));
    main = main || after.find((x) => x.id === mainId) || after[0];
    S.sel = { trackId: main.trackId, regionId: main.id };
    S.multi = after.length > 1 ? after.map((x) => x.id) : [];
    S.menuOpen = false;            // el menú se quita para que las puedas mover o recortar luego luego
    renderStudio(); tapFeedback();
    toast('Divididas ✂ · quedó seleccionada la parte derecha');
  }
}

/**
 * Pone un preset de efectos SOLO en esta(s) región(es) (no en toda la pista): se "imprime" el sonido con el
 * efecto en un audio nuevo, incluida la cola del reverb (sin pisar lo que sigue en la pista). ↶ lo deshace.
 */
async function applyRegionPreset(name, ids, custom) {
  const preset = custom || PRESETS.find((x) => x.name === name); if (!preset) return;
  const list = ids.map((id) => findRegion(id)).filter((f) => f && engine.buffers.has(f.region.audioId));
  if (!list.length) return;
  if (engine.playing) stopPlayback();
  const done = busy(`Aplicando ${name}…`);
  try {
    const made = [];
    for (const f of list) {
      const r = f.region, buf = await engine.getBuffer(r.audioId), sr = buf.sampleRate;
      // cola del reverb: hasta 2.5 s, pero sin meterse en la siguiente región de la pista
      const next = Math.min(...f.track.regions.filter((x) => x !== r && x.start >= r.start + r.length - 1e-6).map((x) => x.start), Infinity);
      const tail = Math.max(0, Math.min(2.5, next - (r.start + r.length)));
      const n = Math.ceil((r.length + tail) * sr);
      const ctx = new OfflineAudioContext(2, n, sr);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const g = ctx.createGain(); g.gain.value = r.gain ?? 1;
      scheduleFades(g.gain, r, 0, 0, r.gain ?? 1);
      let node = g;
      src.connect(g);
      for (const e of preset.effects) {
        const fx = EFFECTS[e.type].build(ctx);
        fx.set({ ...defaultParams(e.type), ...e.params, bpm: S.project.bpm });
        node.connect(fx.input); node = fx.output;
      }
      node.connect(ctx.destination);
      src.start(0, r.offset, Math.min(r.length, buf.duration - r.offset));
      const out = await ctx.startRendering();
      // quitar el silencio del final de la cola
      let last = out.length - 1;
      const L = out.getChannelData(0), R = out.getChannelData(1);
      while (last > r.length * sr && Math.abs(L[last]) < 1e-4 && Math.abs(R[last]) < 1e-4) last--;
      const len = Math.max(Math.ceil(r.length * sr), last + 1);
      const fin = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
      fin.copyToChannel(L.subarray(0, len), 0); fin.copyToChannel(R.subarray(0, len), 1);
      const id = uid(), nm = `${r.name} · ${name}`;
      engine.registerBuffer(id, fin);
      await store.saveAudio(id, encodeWavFloat(fin), nm);
      const base = restorePieces(r)[0]?.name || r.name;
      const reg = { ...clone(r), id: uid(), name: `${base} · ${name}`, audioId: id, offset: 0, length: fin.duration, gain: 1, fadeIn: 0, fadeOut: 0,
        orig: makeOrig([r], r.start) };
      delete reg.pitch;
      made.push({ f, region: reg });
    }
    commit(() => made.forEach(({ f, region }) => {
      f.track.regions = [...clearRange(f.track.regions.filter((x) => x.id !== f.region.id), region.start, region.start + region.length), region];
    }));
    S.sel = { trackId: made[0].f.track.id, regionId: made[0].region.id };
    S.multi = made.length > 1 ? made.map((m) => m.region.id) : [];
    done(); renderStudio(); tapFeedback();
    toast(`${name} listo en ${made.length > 1 ? made.length + ' regiones' : 'la región'} ✨ · ↶ para deshacer`);
  } catch (err) { console.error(err); done(); toast('No se pudo aplicar el efecto'); }
}

/** Univerb solo en la(s) región(es): eliges el tipo de sala y cuánto reverb, y se aplica. */
function univerbSheet(ids) {
  const st = { type: S.settings.uvType || 'institute', mix: S.settings.uvMix ?? 35 };
  const types = Object.entries(REVERB_TYPES).filter(([, v]) => !v.hidden);
  openSheet((el) => {
    el.innerHTML = sheetHead('Univerb · solo en la región') + `<div class="sheet-body">
      <div class="uv-types">${types.map(([k, v]) => `<button class="uv-t ${k === st.type ? 'on' : ''}" data-uvt="${k}">${esc(v.label)}</button>`).join('')}</div>
      ${rangeField('Mix', 'uvmix', 0, 100, 1, st.mix, st.mix + ' %')}
      <div class="sub" style="margin:-4px 0 12px">Como el Univerb de la pista (35 % = el de tu preset), pero solo en esta región. La cola del reverb no pisa lo que sigue.</div>
      <button class="chip-btn primary" data-a="uv-ok" style="width:100%;justify-content:center;height:48px">Aplicar Univerb</button>
    </div>`;
    const mx = el.querySelector('[data-range="uvmix"]');
    mx.addEventListener('input', () => { st.mix = +mx.value; el.querySelector('[data-show="uvmix"]').textContent = st.mix + ' %'; });
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const t = e.target.closest('[data-uvt]');
      if (t) { st.type = t.dataset.uvt; el.querySelectorAll('[data-uvt]').forEach((b) => b.classList.toggle('on', b === t)); return; }
      if (e.target.closest('[data-a="uv-ok"]')) {
        S.settings.uvType = st.type; S.settings.uvMix = st.mix; saveSettings();
        closeSheet();
        applyRegionPreset('Univerb', ids, { name: 'Univerb', effects: [{ type: 'reverb', params: { mix: st.mix, type: st.type } }] });
      }
    };
  });
}

// ---------- Tono y velocidad (región y canción completa) ----------
/**
 * Resuelve el audio limpio JUSTO ANTES de aplicar Tono y velocidad (con sus efectos previos intactos:
 * Entrecortado, Univerb, efectos de corte, etc.), distinto de `orig` (que apunta al original sin ningún efecto).
 * Soporta que la región se haya movido, cortado o recortado después de aplicar tono, y también tras recargar.
 */
async function resolveStretchSource(r) {
  const base = r.pitch && r.pitch.base;
  if (base && base.audioId) {
    const buf = await engine.getBuffer(base.audioId).catch(() => null);
    if (buf) {
      const prevVel = r.pitch.vel || 1;
      // Los pedazos vecinos comparten audio (ver groupContiguousTargets): la región pudo crecer más allá de su corte.
      // La cuenta vale en todo ese audio, también antes de outOffset y después de base.length.
      const srcOffset = Math.max(0, Math.min(buf.duration, base.offset + (r.offset - (base.outOffset || 0)) * prevVel));
      const srcLength = Math.max(0, Math.min(r.length * prevVel, buf.duration - srcOffset));
      if (srcLength >= 0.002) {
        return {
          fromBase: true,
          audioId: base.audioId,
          offset: srcOffset,
          length: srcLength,
          baseName: base.name || r.name,
          hadOrig: !!base.hadOrig,
          prevSemi: r.pitch.semi || 0,
          prevVel,
          prevVoz: r.pitch.voz !== false,
        };
      }
    }
  }
  return {
    fromBase: false,
    audioId: r.audioId,
    offset: r.offset,
    length: r.length,
    baseName: r.name,
    hadOrig: !!r.orig,
    prevSemi: 0,
    prevVel: 1,
    prevVoz: true,
  };
}

/** Construye una región restaurada a su audio base (justo antes de Tono), conservando `orig` si había efectos previos. */
function buildRestoredFromPitch(r, t, newStart, fadeScale) {
  const len = t.srcLength;
  const fi = Math.min(len, (r.fadeIn || 0) * fadeScale);
  const fo = Math.min(len - fi, (r.fadeOut || 0) * fadeScale);
  const next = {
    ...clone(r),
    id: r.id,
    name: t.baseName,
    audioId: t.srcAudioId,
    start: newStart,
    offset: t.srcOffset,
    length: len,
    fadeIn: fi,
    fadeOut: fo,
  };
  delete next.pitch;
  if (t.hadOrig && r.orig) {
    next.orig = retimeOrig(r.orig, r.offset, t.srcOffset, t.prevVel, newStart);
  } else {
    delete next.orig;
  }
  return next;
}

/**
 * Procesa una lista de targets (de región o canción) agrupando pedazos contiguos del mismo audio
 * en una sola pasada continua para que no haya bache ni clic en la unión ni se mueva ni una muestra.
 */
async function stretchTargetGroups(targets, { isSong = false, songVel = 1, done, labelFor }) {
  const groups = groupContiguousTargets(targets);
  const cache = new Map();
  const outById = new Map();
  const totalGroups = groups.length;

  for (let gi = 0; gi < totalGroups; gi++) {
    const group = groups[gi];
    const first = group[0];

    if (group.length === 1 && first.returningBase) {
      const newStart = isSong ? first.region.start / songVel : first.region.start;
      const fadeScale = isSong ? 1 / songVel : first.prevVel;
      outById.set(first.region.id, { t: first, region: buildRestoredFromPitch(first.region, first, newStart, fadeScale) });
      continue;
    }

    const buf = await engine.getBuffer(first.srcAudioId);
    const sr = buf.sampleRate;
    const srcStart = first.srcOffset;
    const inSamples = group.map((it) => Math.max(1, Math.round(Math.min(it.srcLength, Math.max(0.01, buf.duration - it.srcOffset)) * sr)));
    const maxAvail = Math.max(1, buf.length - Math.round(srcStart * sr));
    const totalIn = Math.min(maxAvail, inSamples.reduce((a, b) => a + b, 0));
    const totalInSec = totalIn / sr;
    const semi = first.semi, vel = first.vel, cuidarVoz = first.cuidarVoz;
    const cKey = `${first.srcAudioId}|${Math.round(srcStart * sr)}|${totalIn}|${semi}|${vel.toFixed(5)}|${cuidarVoz ? 1 : 0}`;

    let audioId, totalOutSamples;
    if (cache.has(cKey)) {
      ({ audioId, totalOutSamples } = cache.get(cKey));
    } else {
      const lbl = labelFor(gi, totalGroups, first);
      done.set(lbl, gi / totalGroups);
      const fin = await stretchAudioSegment(buf, srcStart, totalInSec, {
        semitonos: semi,
        velocidad: vel,
        cuidarVoz,
        onProgress: (prog) => {
          const tot = (gi + prog) / totalGroups;
          done.set(`${lbl} · ${Math.round(tot * 100)} %`, tot);
        },
      });
      audioId = uid();
      totalOutSamples = fin.length;
      const nm = makePitchName(first.baseName, semi, vel);
      engine.registerBuffer(audioId, fin);
      await store.saveAudio(audioId, encodeWavFloat(fin), nm);
      cache.set(cKey, { audioId, totalOutSamples });
    }

    const cuts = [0];
    let accIn = 0;
    for (let j = 0; j < group.length - 1; j++) {
      accIn += inSamples[j];
      cuts.push(Math.min(totalOutSamples, Math.round(accIn / vel)));
    }
    cuts.push(totalOutSamples);

    const groupNewStart = isSong ? first.region.start / songVel : first.region.start;
    for (let j = 0; j < group.length; j++) {
      const t = group[j], r = t.region;
      const outOffset = cuts[j] / sr;
      const outLen = Math.max(1, cuts[j + 1] - cuts[j]) / sr;
      const newStart = group.length > 1 ? groupNewStart + outOffset : groupNewStart;
      const fadeScale = isSong ? 1 / songVel : (t.prevVel / t.vel);
      const fi = Math.min(outLen, (r.fadeIn || 0) * fadeScale);
      const fo = Math.min(outLen - fi, (r.fadeOut || 0) * fadeScale);
      const relRate = t.vel / (t.useBase ? t.prevVel : 1);
      let orig;
      if (t.hadOrig && r.orig) {
        orig = retimeOrig(r.orig, r.offset, outOffset, 1 / relRate, newStart);
      } else {
        // `antes` y `despues`: cuánto más del mismo original hay en el audio compartido, por si luego jalan la orilla
        orig = makeOrig([{ ...clone(r), start: newStart }], newStart, -Infinity, Infinity, relRate, outOffset);
        const pz = orig.pieces.length === 1 ? orig.pieces[0] : null;
        if (pz && group.length > 1) {
          pz.antes = Math.max(0, pz.offset - srcStart);
          pz.despues = Math.max(0, srcStart + totalInSec - (pz.offset + pz.length));
        }
      }
      const next = {
        ...clone(r),
        id: r.id,
        name: makePitchName(t.baseName, t.semi, t.vel),
        audioId,
        start: newStart,
        offset: outOffset,
        length: outLen,
        fadeIn: fi,
        fadeOut: fo,
        orig,
        pitch: {
          semi: t.semi,
          vel: t.vel,
          voz: t.cuidarVoz,
          base: {
            audioId: t.srcAudioId,
            offset: t.srcOffset,
            length: t.srcLength,
            outOffset,
            name: t.baseName,
            hadOrig: t.hadOrig,
          },
        },
      };
      outById.set(r.id, { t, region: next });
    }
  }
  return outById;
}

function pitchStepperField(label, id, min, max, step, value, shown, defVal) {
  return `<div class="tn-field">
    <div class="tn-top">
      <label for="tn-in-${id}">${label}</label>
      <button type="button" class="tn-val ${value !== defVal ? 'changed' : ''}" data-reset="${id}" data-show="${id}" aria-label="Restablecer ${label}">${shown}</button>
    </div>
    <div class="tn-row">
      <button type="button" class="tn-step" data-step="${id}" data-delta="${-step}" aria-label="Bajar ${label}">−</button>
      <input id="tn-in-${id}" type="range" data-range="${id}" min="${min}" max="${max}" step="${step}" value="${value}">
      <button type="button" class="tn-step" data-step="${id}" data-delta="${step}" aria-label="Subir ${label}">+</button>
    </div>
  </div>`;
}

/** Conecta controles deslizantes con − / +, doble toque para volver al valor original y aviso en vivo. */
function bindPitchControls(el, defs, onChange) {
  for (const [id, cfg] of Object.entries(defs)) {
    const inp = el.querySelector(`[data-range="${id}"]`);
    if (!inp) continue;
    const applyVal = (v) => {
      const nv = clamp(Math.round(v), cfg.min, cfg.max);
      inp.value = nv;
      paintRanges(inp.parentElement);
      onChange(id, nv);
    };
    inp.addEventListener('input', () => onChange(id, clamp(Math.round(parseFloat(inp.value) || cfg.def), cfg.min, cfg.max)));
    inp.addEventListener('change', () => onChange(id, clamp(Math.round(parseFloat(inp.value) || cfg.def), cfg.min, cfg.max)));
    // Doble toque en la barra (funciona tanto con ratón como con dedo en celular)
    let lastTap = 0;
    inp.addEventListener('pointerdown', () => {
      const now = Date.now();
      if (now - lastTap < 320) { applyVal(cfg.def); tapFeedback(); lastTap = 0; }
      else lastTap = now;
    });
    inp.addEventListener('dblclick', () => { applyVal(cfg.def); tapFeedback(); });
    el.querySelectorAll(`[data-step="${id}"]`).forEach((btn) => {
      btn.addEventListener('click', () => { applyVal(parseFloat(inp.value) + parseFloat(btn.dataset.delta)); tapFeedback(); });
    });
    const rst = el.querySelector(`[data-reset="${id}"]`);
    if (rst) rst.addEventListener('click', () => { if (parseFloat(inp.value) !== cfg.def) { applyVal(cfg.def); tapFeedback(); } });
  }
}

/** Hoja «Tono y velocidad» para una o varias regiones seleccionadas. */
async function regionPitchSheet(ids) {
  const list = ids.map((id) => findRegion(id)).filter((f) => f && engine.buffers.has(f.region.audioId));
  if (!list.length) return;
  if (engine.playing) stopPlayback();
  const sources = await Promise.all(list.map((f) => resolveStretchSource(f.region)));
  const allBase = sources.every((s) => s.fromBase);
  const hasPrevFx = sources.some((s) => s.hadOrig);
  const samePitch = allBase && sources.every((s) => s.prevSemi === sources[0].prevSemi
    && Math.round(s.prevVel * 100) === Math.round(sources[0].prevVel * 100)
    && s.prevVoz === sources[0].prevVoz);
  const relative = !samePitch;
  const st = {
    semi: samePitch ? clamp(Math.round(sources[0].prevSemi), -12, 12) : 0,
    velPct: samePitch ? clamp(Math.round(sources[0].prevVel * 100), 50, 200) : 100,
    cuidarVoz: samePitch ? sources[0].prevVoz : true,
    overlapMode: 'shift', // 'shift' = recorrer las que siguen, 'newtrack' = pista nueva abajo
    solo: false,
  };
  const preview = new TonoPreview(engine);
  const tellPhone = () => engine.onstate && engine.onstate(preview.sonando);
  let frame = 0, deb = 0, preparing = false;

  const buildTargets = () => list.map((f, i) => {
    const s = sources[i], vel = st.velPct / 100;
    const canCompose = relative && s.fromBase && (s.prevVel * vel) >= 0.15 && (s.prevVel * vel) <= 6;
    const targetSemi = relative ? (canCompose ? s.prevSemi + st.semi : st.semi) : st.semi;
    const targetVel = relative ? (canCompose ? s.prevVel * vel : vel) : vel;
    const useBase = (!relative && s.fromBase) || canCompose;
    const srcAudioId = useBase ? s.audioId : f.region.audioId;
    const srcOffset = useBase ? s.offset : f.region.offset;
    const srcLength = useBase ? s.length : f.region.length;
    const returningBase = useBase && Math.abs(targetSemi) < 1e-4 && Math.abs(targetVel - 1) < 1e-4;
    return {
      trackId: f.track.id,
      track: f.track,
      region: f.region,
      srcAudioId,
      srcOffset,
      srcLength,
      baseName: useBase ? s.baseName : f.region.name,
      hadOrig: useBase ? s.hadOrig : !!f.region.orig,
      prevVel: useBase ? s.prevVel : 1,
      semi: targetSemi,
      vel: targetVel,
      cuidarVoz: st.cuidarVoz,
      useBase,
      returningBase,
      newLength: srcLength / targetVel,
    };
  });

  const curDurTotal = list.reduce((a, f) => a + f.region.length, 0);
  const title = list.length > 1 ? `Tono y velocidad · ${list.length} regiones` : 'Tono y velocidad';

  openSheet((el) => {
    el.innerHTML = sheetHead(title) + `<div class="sheet-body">
      ${pitchStepperField('Tono', 'tn-semi', -12, 12, 1, st.semi, fmtSemi(st.semi), 0)}
      ${pitchStepperField('Velocidad', 'tn-vel', 50, 200, 1, st.velPct, fmtVel(st.velPct), 100)}
      <button type="button" class="sheet-item tn-switch" data-a="tn-voz" role="switch" aria-checked="${st.cuidarVoz}">
        <span><b>Cuidar la voz</b><small>Evita el efecto ardilla o monstruo al cambiar el tono</small></span>
        <span class="switch ${st.cuidarVoz ? 'on' : ''}"></span>
      </button>
      <div class="tn-card">
        <div class="tn-stat"><span>${list.length > 1 ? 'Duración total' : 'Duración'}</span><b data-tn-dur></b></div>
        ${allBase
          ? `<div class="tn-note">${hasPrevFx ? 'Parte de tu audio con efectos previos para conservar la calidad.' : 'Parte de tu audio original para conservar la máxima calidad.'}</div>`
          : '<div class="tn-note">Doble toque en una barra o toca su número para volver al original.</div>'}
      </div>
      <div class="tn-warn hidden" data-tn-warn>
        <p data-tn-wmsg></p>
        <div class="cmp-ways">
          <button type="button" data-ov="shift" class="on">Recorrer lo que sigue</button>
          <button type="button" data-ov="newtrack">Pista nueva abajo</button>
        </div>
      </div>
      <div class="tn-prev">
        <button type="button" class="tn-play" data-a="tn-play">${icon('ic-play', 'sm')}<span>Escuchar</span></button>
        <div class="tn-mid">
          <div class="tn-status" data-tn-pst>Dentro de la canción</div>
          <div class="cmp-line"><i data-tn-bar></i></div>
        </div>
        <button type="button" class="tn-solo" data-a="tn-solo" aria-pressed="false">Solo</button>
      </div>
      <button type="button" class="btn primary tn-ok" data-a="tn-ok">Aplicar</button>
    </div>`;

    const bar = el.querySelector('[data-tn-bar]');
    const runBar = () => {
      if (bar) bar.style.transform = `scaleX(${preview.largo ? preview.avance / preview.largo : 0})`;
      if (preview.sonando) frame = requestAnimationFrame(runBar);
    };

    const paint = () => {
      const semiEl = el.querySelector('[data-show="tn-semi"]');
      const velEl = el.querySelector('[data-show="tn-vel"]');
      semiEl.textContent = fmtSemi(st.semi); semiEl.classList.toggle('changed', st.semi !== 0);
      velEl.textContent = fmtVel(st.velPct); velEl.classList.toggle('changed', st.velPct !== 100);
      const vz = el.querySelector('[data-a="tn-voz"]');
      vz.setAttribute('aria-checked', String(st.cuidarVoz));
      vz.querySelector('.switch').classList.toggle('on', st.cuidarVoz);

      const targets = buildTargets();
      const newDur = targets.reduce((a, t) => a + t.newLength, 0);
      const diff = newDur - curDurTotal;
      el.querySelector('[data-tn-dur]').textContent = Math.abs(diff) < 0.05
        ? `${fmtDur(curDurTotal)} (igual)`
        : `${fmtDur(curDurTotal)} → ${fmtDur(newDur)} (${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} s)`;

      const hits = detectOverlaps(targets);
      const warn = el.querySelector('[data-tn-warn]');
      warn.classList.toggle('hidden', !hits.length);
      if (hits.length) {
        const nm = hits.length === 1 ? `«${hits[0].region.name}»` : `${hits.length} regiones`;
        el.querySelector('[data-tn-wmsg]').textContent = `Al alargarse, chocaría con ${nm} en esta pista. No se borra nada: elige cómo acomodarlo.`;
        warn.querySelectorAll('[data-ov]').forEach((b) => b.classList.toggle('on', b.dataset.ov === st.overlapMode));
      }

      const pb = el.querySelector('[data-a="tn-play"]');
      pb.classList.toggle('on', preview.sonando);
      pb.querySelector('use').setAttribute('href', preview.sonando ? '#ic-pause' : '#ic-play');
      pb.querySelector('span').textContent = preparing ? 'Preparando…' : preview.sonando ? 'Pausar' : 'Escuchar';
      const sb = el.querySelector('[data-a="tn-solo"]');
      sb.classList.toggle('on', st.solo); sb.setAttribute('aria-pressed', String(st.solo));
      el.querySelector('[data-tn-pst]').textContent = preparing
        ? 'Preparando vista previa…'
        : preview.sonando
          ? `${st.solo ? 'Solo' : 'En la canción'} · ${fmtTime(preview.desde)}–${fmtTime(preview.desde + preview.largo)}`
          : (st.solo ? 'Solo esta región' : 'Dentro de la canción');

      const backToBase = !relative && st.semi === 0 && st.velPct === 100;
      el.querySelector('[data-a="tn-ok"]').textContent = backToBase
        ? (hasPrevFx ? 'Quitar cambio de tono' : 'Volver al audio original')
        : list.length > 1 ? `Aplicar a ${list.length} regiones` : 'Aplicar a la región';
    };

    const startPrev = async () => {
      preparing = true; paint();
      try {
        const ok = await preview.prepararRegion(S.project, buildTargets(), engine.position, st.solo);
        preparing = false;
        if (!ok || !el.isConnected) return;
        preview.tocar();
        cancelAnimationFrame(frame); paint(); runBar(); tellPhone();
      } catch (err) {
        console.error(err); preparing = false; paint(); toast('No se pudo preparar la vista previa');
      }
    };
    const stopPrev = () => {
      clearTimeout(deb);
      const was = preview.sonando;
      preview.parar(); cancelAnimationFrame(frame); preparing = false;
      if (el.isConnected) paint();
      if (was) tellPhone();
    };
    const onParamChanged = () => {
      const was = preview.sonando || preparing;
      preview.invalidar();
      if (preview.sonando) { preview.parar(); cancelAnimationFrame(frame); }
      paint();
      if (was) { clearTimeout(deb); deb = setTimeout(() => { if (el.isConnected) startPrev(); }, 260); }
    };

    bindPitchControls(el, {
      'tn-semi': { min: -12, max: 12, def: 0 },
      'tn-vel': { min: 50, max: 200, def: 100 },
    }, (id, v) => {
      if (id === 'tn-semi') st.semi = v;
      else st.velPct = v;
      onParamChanged();
    });

    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const ov = e.target.closest('[data-ov]');
      if (ov) { st.overlapMode = ov.dataset.ov; tapFeedback(); paint(); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'tn-voz') { st.cuidarVoz = !st.cuidarVoz; tapFeedback(); onParamChanged(); }
      else if (a === 'tn-solo') { st.solo = !st.solo; tapFeedback(); onParamChanged(); }
      else if (a === 'tn-play') { preview.sonando || preparing ? stopPrev() : startPrev(); }
      else if (a === 'tn-ok') {
        const targets = buildTargets();
        const unchanged = targets.every((t, i) => {
          const r = list[i].region;
          const sameS = Math.abs(t.semi - (t.useBase ? sources[i].prevSemi : 0)) < 1e-4;
          const sameV = Math.abs(t.vel - (t.useBase ? sources[i].prevVel : 1)) < 1e-4;
          const sameZ = t.semi === 0 || t.cuidarVoz === (t.useBase ? sources[i].prevVoz : true);
          return sameS && sameV && sameZ && !(!relative && r.pitch && st.semi === 0 && st.velPct === 100);
        });
        if (unchanged) { toast('Mueve el tono o la velocidad para aplicar un cambio'); return; }
        closeSheet();
        applyRegionPitch(targets, st.overlapMode);
      }
    };
    paint();
  });
  sheetLeave = () => {
    clearTimeout(deb); cancelAnimationFrame(frame);
    const was = preview.sonando; preview.destruir(); if (was) tellPhone();
  };
}

/** Aplica Tono y velocidad a las regiones elegidas en un solo paso deshacible (↶). */
async function applyRegionPitch(targets, overlapMode = 'shift') {
  if (!targets.length) return;
  if (engine.playing) stopPlayback();
  const done = busy('Cambiando tono y velocidad…');
  try {
    const outById = await stretchTargetGroups(targets, {
      isSong: false,
      done,
      labelFor: (gi, total) => (total > 1 ? `Procesando ${gi + 1} de ${total}…` : 'Cambiando tono y velocidad…'),
    });
    const made = targets.map((t) => outById.get(t.region.id)).filter(Boolean);

    let totalShifted = 0;
    let createdTracks = 0;
    const hitIds = new Set(detectOverlaps(targets).map((h) => h.track.id));
    commit((p) => {
      const byTrack = new Map();
      for (const m of made) {
        if (!byTrack.has(m.t.track)) byTrack.set(m.t.track, []);
        byTrack.get(m.t.track).push(m);
      }
      for (const [track, items] of byTrack) {
        const oldIds = new Set(items.map((m) => m.t.region.id));
        const rest = track.regions.filter((x) => !oldIds.has(x.id));
        if (overlapMode === 'newtrack' && hitIds.has(track.id)) {
          track.regions = rest;
          const nt = trackLike(track);
          nt.name = `${track.name} · tono`;
          const touched = new Set(items.map((m) => m.region.id));
          nt.regions = settleWithoutOverlap(items.map((m) => m.region), touched).regions;
          const pos = p.tracks.indexOf(track);
          p.tracks.splice(pos + 1, 0, nt);
          createdTracks++;
        } else {
          const touched = new Set(items.map((m) => m.region.id));
          const res = settleWithoutOverlap([...rest, ...items.map((m) => m.region)], touched);
          track.regions = res.regions;
          totalShifted += res.shifted;
        }
      }
    });

    const firstReg = findRegion(made[0].region.id);
    if (firstReg) S.sel = { trackId: firstReg.track.id, regionId: firstReg.region.id };
    S.multi = made.length > 1 ? made.map((m) => m.region.id) : [];
    done(); renderStudio(); tapFeedback();
    if (createdTracks) {
      toast('Tono y velocidad listos ✨ · se movió a una pista nueva abajo para no encimar audio · ↶ para deshacer');
    } else if (totalShifted) {
      toast(`Tono y velocidad listos ✨ · se ${totalShifted === 1 ? 'recorrió 1 región' : `recorrieron ${totalShifted} regiones`} a la derecha · ↶ para deshacer`);
    } else {
      toast(`Tono y velocidad listos en ${made.length > 1 ? made.length + ' regiones' : 'la región'} ✨ · ↶ para deshacer`);
    }
  } catch (err) {
    console.error(err); done(); toast('No se pudo cambiar el tono o la velocidad');
  }
}

/** Hoja «Tono y velocidad de la canción» (todas las pistas + tempo juntos). */
function songPitchSheet() {
  const p = S.project;
  const allRegs = p.tracks.flatMap((t) => t.regions.filter((r) => engine.buffers.has(r.audioId)));
  if (!allRegs.length) { toast('Agrega al menos un audio antes de cambiar la canción'); return; }
  if (engine.playing) stopPlayback();
  const trackCount = p.tracks.filter((t) => t.regions.some((r) => engine.buffers.has(r.audioId))).length;
  const origDur = projectEnd(p);
  const st = { semi: 0, velPct: 100, cuidarVoz: true };
  const preview = new TonoPreview(engine);
  const tellPhone = () => engine.onstate && engine.onstate(preview.sonando);
  let frame = 0, deb = 0, preparing = false;

  openSheet((el) => {
    el.innerHTML = sheetHead('Tono y velocidad de la canción') + `<div class="sheet-body">
      ${pitchStepperField('Tono de toda la canción', 'tc-semi', -12, 12, 1, st.semi, fmtSemi(st.semi), 0)}
      ${pitchStepperField('Velocidad', 'tc-vel', 50, 200, 1, st.velPct, fmtVel(st.velPct), 100)}
      <button type="button" class="sheet-item tn-switch" data-a="tc-voz" role="switch" aria-checked="${st.cuidarVoz}">
        <span><b>Cuidar la voz</b><small>Mantiene las voces naturales al subir o bajar el tono</small></span>
        <span class="switch ${st.cuidarVoz ? 'on' : ''}"></span>
      </button>
      <div class="tn-card">
        <div class="tn-stat"><span>Tempo</span><b data-tc-bpm></b></div>
        <div class="tn-stat"><span>Duración</span><b data-tc-dur></b></div>
        <div class="tn-note">Se ajustan juntas ${trackCount === 1 ? '1 pista' : `las ${trackCount} pistas`} (${allRegs.length} ${allRegs.length === 1 ? 'región' : 'regiones'}) sin desfasarse.</div>
      </div>
      <div class="tn-prev">
        <button type="button" class="tn-play" data-a="tc-play">${icon('ic-play', 'sm')}<span>Escuchar</span></button>
        <div class="tn-mid">
          <div class="tn-status" data-tc-pst>Escucha un pedazo antes de aplicar</div>
          <div class="cmp-line"><i data-tc-bar></i></div>
        </div>
      </div>
      <button type="button" class="btn primary tn-ok" data-a="tc-ok">Aplicar a toda la canción</button>
    </div>`;

    const bar = el.querySelector('[data-tc-bar]');
    const runBar = () => {
      if (bar) bar.style.transform = `scaleX(${preview.largo ? preview.avance / preview.largo : 0})`;
      if (preview.sonando) frame = requestAnimationFrame(runBar);
    };

    const paint = () => {
      const semiEl = el.querySelector('[data-show="tc-semi"]');
      const velEl = el.querySelector('[data-show="tc-vel"]');
      semiEl.textContent = fmtSemi(st.semi); semiEl.classList.toggle('changed', st.semi !== 0);
      velEl.textContent = fmtVel(st.velPct); velEl.classList.toggle('changed', st.velPct !== 100);
      const vz = el.querySelector('[data-a="tc-voz"]');
      vz.setAttribute('aria-checked', String(st.cuidarVoz));
      vz.querySelector('.switch').classList.toggle('on', st.cuidarVoz);

      const vel = st.velPct / 100;
      const newBpm = Math.max(20, Math.min(400, Math.round(p.bpm * vel)));
      el.querySelector('[data-tc-bpm]').textContent = newBpm === p.bpm ? `${p.bpm} BPM (igual)` : `${p.bpm} → ${newBpm} BPM`;
      el.querySelector('[data-tc-dur]').textContent = st.velPct === 100 ? `${fmtDur(origDur)} (igual)` : `${fmtDur(origDur)} → ${fmtDur(origDur / vel)}`;

      const pb = el.querySelector('[data-a="tc-play"]');
      pb.classList.toggle('on', preview.sonando);
      pb.querySelector('use').setAttribute('href', preview.sonando ? '#ic-pause' : '#ic-play');
      pb.querySelector('span').textContent = preparing ? 'Preparando…' : preview.sonando ? 'Pausar' : 'Escuchar';
      el.querySelector('[data-tc-pst]').textContent = preparing
        ? 'Preparando vista previa…'
        : preview.sonando
          ? `Vista previa · ${fmtTime(preview.desde)} a ${fmtTime(preview.desde + preview.largo)}`
          : 'Escucha un pedazo antes de aplicar';
    };

    const startPrev = async () => {
      preparing = true; paint();
      try {
        const ok = await preview.prepararCancion(p, engine.position, { semitonos: st.semi, velocidad: st.velPct / 100, cuidarVoz: st.cuidarVoz });
        preparing = false;
        if (!ok || !el.isConnected) return;
        preview.tocar();
        cancelAnimationFrame(frame); paint(); runBar(); tellPhone();
      } catch (err) {
        console.error(err); preparing = false; paint(); toast('No se pudo preparar la vista previa');
      }
    };
    const stopPrev = () => {
      clearTimeout(deb);
      const was = preview.sonando;
      preview.parar(); cancelAnimationFrame(frame); preparing = false;
      if (el.isConnected) paint();
      if (was) tellPhone();
    };
    const onParamChanged = () => {
      const was = preview.sonando || preparing;
      preview.invalidar();
      if (preview.sonando) { preview.parar(); cancelAnimationFrame(frame); }
      paint();
      if (was) { clearTimeout(deb); deb = setTimeout(() => { if (el.isConnected) startPrev(); }, 260); }
    };

    bindPitchControls(el, {
      'tc-semi': { min: -12, max: 12, def: 0 },
      'tc-vel': { min: 50, max: 200, def: 100 },
    }, (id, v) => {
      if (id === 'tc-semi') st.semi = v;
      else st.velPct = v;
      onParamChanged();
    });

    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'tc-voz') { st.cuidarVoz = !st.cuidarVoz; tapFeedback(); onParamChanged(); }
      else if (a === 'tc-play') { preview.sonando || preparing ? stopPrev() : startPrev(); }
      else if (a === 'tc-ok') {
        if (st.semi === 0 && st.velPct === 100) { toast('Mueve el tono o la velocidad para aplicar un cambio'); return; }
        closeSheet();
        applySongPitch({ semi: st.semi, vel: st.velPct / 100, cuidarVoz: st.cuidarVoz });
      }
    };
    paint();
  });
  sheetLeave = () => {
    clearTimeout(deb); cancelAnimationFrame(frame);
    const was = preview.sonando; preview.destruir(); if (was) tellPhone();
  };
}

/** Aplica Tono y velocidad a TODAS las pistas y al tempo de la canción en un solo commit (un toque de ↶). */
async function applySongPitch({ semi, vel, cuidarVoz }) {
  const p = S.project;
  if (!p) return;
  if (engine.playing) stopPlayback();
  const entries = [];
  for (const track of p.tracks) {
    for (const region of track.regions) {
      if (engine.buffers.has(region.audioId)) entries.push({ track, region });
    }
  }
  if (!entries.length) return;
  const done = busy('Cambiando tono y velocidad de la canción…');
  try {
    const targets = [];
    for (const { track, region: r } of entries) {
      const src = await resolveStretchSource(r);
      const canCompose = src.fromBase && (src.prevVel * vel) >= 0.15 && (src.prevVel * vel) <= 6;
      const targetSemi = canCompose ? src.prevSemi + semi : semi;
      const targetVel = canCompose ? src.prevVel * vel : vel;
      const srcAudioId = canCompose ? src.audioId : r.audioId;
      const srcOffset = canCompose ? src.offset : r.offset;
      const srcLength = canCompose ? src.length : r.length;
      const returningBase = canCompose && Math.abs(targetSemi) < 1e-4 && Math.abs(targetVel - 1) < 1e-4;
      targets.push({
        track,
        region: r,
        srcAudioId,
        srcOffset,
        srcLength,
        baseName: canCompose ? src.baseName : r.name,
        hadOrig: canCompose ? src.hadOrig : !!r.orig,
        prevVel: canCompose ? src.prevVel : 1,
        semi: targetSemi,
        vel: targetVel,
        cuidarVoz,
        useBase: canCompose,
        returningBase,
      });
    }

    const outById = await stretchTargetGroups(targets, {
      isSong: true,
      songVel: vel,
      done,
      labelFor: (gi, total, first) => `Pista ${gi + 1} de ${total} · ${first.track.name}`,
    });

    const newBpm = Math.max(20, Math.min(400, Math.round(p.bpm * vel)));
    commit((proj) => {
      proj.bpm = newBpm;
      engine.bpm = newBpm;
      for (const track of proj.tracks) {
        track.regions = track.regions.map((r) => outById.get(r.id)?.region || r);
      }
    });
    if (S.sel.regionId && outById.has(S.sel.regionId)) S.sel.regionId = outById.get(S.sel.regionId).region.id;
    if (S.multi?.length) S.multi = S.multi.map((id) => outById.get(id)?.region.id || id);
    if (engine.startPos > 0) engine.startPos = engine.startPos / vel;
    done(); renderStudio(); tapFeedback();
    toast(`Canción lista (${newBpm} BPM) ✨ · ↶ para deshacer`);
  } catch (err) {
    console.error(err); done(); toast('No se pudo cambiar el tono o la velocidad de la canción');
  }
}

/** Mezcla lo que suena en una pista entre T0 y T1 (con ganancia y fades) → canales. */
async function mixTrackWindow(track, T0, T1) {
  const hit = track.regions.filter((r) => r.start < T1 - 1e-6 && r.start + r.length > T0 + 1e-6 && engine.buffers.has(r.audioId));
  const first = await engine.getBuffer(hit[0].audioId);
  const sr = first.sampleRate;
  const n = Math.max(1, Math.round((T1 - T0) * sr));
  const chCount = Math.max(1, ...await Promise.all(hit.map(async (r) => (await engine.getBuffer(r.audioId)).numberOfChannels)));
  const chans = Array.from({ length: chCount }, () => new Float32Array(n));
  for (const r of hit) {
    const buf = await engine.getBuffer(r.audioId);
    if (buf.sampleRate !== sr) throw new Error('frecuencias distintas');
    const from = Math.max(T0, r.start), to = Math.min(T1, r.start + r.length);
    const dst = Math.round((from - T0) * sr), len = Math.min(n - dst, Math.round((to - from) * sr));
    const srcAt = Math.round((r.offset + (from - r.start)) * sr);
    const g = r.gain ?? 1, fades = (r.fadeIn || 0) > 0 || (r.fadeOut || 0) > 0, local0 = from - r.start;
    for (let c = 0; c < chCount; c++) {
      const d = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)), o = chans[c];
      for (let i = 0; i < len && srcAt + i < d.length; i++) o[dst + i] += d[srcAt + i] * g * (fades ? fadeAt(r, local0 + i / sr) : 1);
    }
  }
  return { chans, sr, chCount };
}
/** Unir (como BandLab): las regiones de una misma pista se vuelven UNA sola; los huecos quedan en silencio. */
async function joinRegions(ids) {
  const list = ids.map((id) => findRegion(id)).filter(Boolean);
  if (list.length < 2) return;
  const track = list[0].track;
  if (list.some((f) => f.track !== track)) { toast('Para unir, las regiones deben estar en la misma pista'); return; }
  if (engine.playing) stopPlayback();
  const T0 = Math.min(...list.map((f) => f.region.start)), T1 = Math.max(...list.map((f) => f.region.start + f.region.length));
  const done = busy('Uniendo…');
  try {
    const { chans, sr, chCount } = await mixTrackWindow(track, T0, T1);
    const buf = new AudioBuffer({ length: chans[0].length, numberOfChannels: chCount, sampleRate: sr });
    chans.forEach((ch, c) => buf.copyToChannel(ch, c));
    const id = uid(), name = `${list.sort((a, b) => a.region.start - b.region.start)[0].region.name} · unida`;
    engine.registerBuffer(id, buf);
    await store.saveAudio(id, encodeWavFloat(buf), name);
    const merged = { id: uid(), name, audioId: id, start: T0, offset: 0, length: buf.duration };
    commit(() => { track.regions = [...clearRange(track.regions, T0, T1), merged]; });
    S.sel = { trackId: track.id, regionId: merged.id }; S.multi = [];
    done(); renderStudio(); tapFeedback();
    toast(`${list.length} regiones unidas en una ✨ · ↶ para deshacer`);
  } catch (err) { console.error(err); done(); toast('No se pudieron unir'); }
}

$('#cutbar').innerHTML = `<div class="cut-head"><b>Marca el pedacito</b><span>Arrastra las orillas amarillas · ej. la sílaba "ca"</span></div>
  <div class="cut-fx">${CUT_FX.map((x) => `<button class="cut-btn" data-cfx="${x.id}"><b>${x.name}</b><small>${x.hint}</small></button>`).join('')}</div>
  <div class="cut-actions"><button class="chip-btn" id="cut-play">${icon('ic-play', 'sm')}Escuchar</button><button class="chip-btn primary" id="cut-done">Listo</button></div>`;
$('#cutbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cfx]'); if (b) return applyCut(b.dataset.cfx);
  if (e.target.closest('#cut-play')) return previewCut();
  if (e.target.closest('#cut-done')) return exitCut();
});
$('#r-del').addEventListener('click', () => {
  const f = findRegion(S.sel.regionId); if (!f) return;
  commit(() => { f.track.regions = f.track.regions.filter((r) => r !== f.region); });
  S.sel.regionId = null; renderStudio();
  tapFeedback(); toast('Región borrada · ↶ para deshacer');
});
/** Sombras de los fades sobre la región: triángulo oscuro al inicio y al final. */
/** Dibujo del fade encima de la región: la curva REAL (la misma con la que suena) y oscuro lo que se apaga. */
function fadeCurvePath(shape, out) {
  const f = (FADE_SHAPES[shape] || FADE_SHAPES.potente).f, pts = [];
  for (let i = 0; i <= 32; i++) { const x = i / 32, g = f(out ? 1 - x : x); pts.push(`${(x * 100).toFixed(2)},${(100 - g * 100).toFixed(2)}`); }
  return pts;
}
function fadeHtml(r, scale) {
  const fi = r.fadeIn || 0, fo = r.fadeOut || 0;
  const one = (side, w, shape) => {
    const pts = fadeCurvePath(shape, side === 'out');
    return `<svg class="r-fade ${side}" style="width:${w * scale}px" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M${pts.join('L')}L${side === 'out' ? '100,0L0,0' : '100,0L0,0'}Z" fill="rgba(0,0,0,.5)"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>`;
  };
  return (fi > 0 ? one('in', fi, r.fadeInShape) : '') + (fo > 0 ? one('out', fo, r.fadeOutShape) : '');
}
/** Agarraderas del fade (arriba, en las esquinas), como BandLab: arrastras y el fade crece o se achica. */
function fadeHandles(r, scale) {
  return `<i class="r-fh in" data-fadeh="in" style="left:${(r.fadeIn || 0) * scale}px" aria-label="Fade de entrada: arrastra"></i>`
    + `<i class="r-fh out" data-fadeh="out" style="right:${(r.fadeOut || 0) * scale}px" aria-label="Fade de salida: arrastra"></i>`;
}
/** Corta una región en dos (en `at` segundos desde su inicio). El fade de entrada se queda en el pedazo
 *  izquierdo y el de salida en el derecho. El izquierdo conserva la id. */
function splitPieces(r, at) {
  const left = { ...clone(r), length: at, fadeOut: 0 };
  const right = { ...clone(r), id: uid(), start: r.start + at, offset: r.offset + at, length: r.length - at, fadeIn: 0 };
  return [left, right];
}
// ---------- Regresar una región a como era antes de los efectos ----------
// Cuando se le "hornea" un efecto a una región (Entrecortado, Univerb, efectos de corte, tono y velocidad),
// la región nueva guarda `orig`: de qué audio(s) original(es) salió, en qué segundo quedaba su inicio (t0)
// y, si cambió la velocidad, el factor `rate` de cada pieza (sin `rate` = 1, compatible con proyectos viejos).
// Así, aunque después la muevas, la cortes o la recortes, se puede volver al pedazo exacto del audio original.
const ORIG_KEYS = ['audioId', 'name', 'start', 'offset', 'length', 'gain', 'fadeIn', 'fadeOut', 'fadeInShape', 'fadeOutShape'];
function origPiece(r) { const o = {}; ORIG_KEYS.forEach((k) => { if (r[k] !== undefined) o[k] = r[k]; }); return o; }
/** Entradas originales `{ piece, rate, relStart }` que corresponden a la ventana actual de `r`. */
function restoreEntries(r) {
  if (!r.orig) return [{ piece: origPiece(r), rate: 1, relStart: 0 }];
  const W0 = r.orig.t0 + r.offset, W1 = W0 + r.length;      // su ventana, en el tiempo de cuando se horneó
  const out = [];
  for (const o of r.orig.pieces) {
    const rate = o.rate || 1;
    const oEnd = o.start + o.length / rate;
    const a = Math.max(W0, o.start - (o.antes || 0) / rate), b = Math.min(W1, oEnd + (o.despues || 0) / rate);
    if ((b - a) * rate < 0.002) continue;
    const relStart = a - W0;
    const p = { ...o, start: r.start + relStart * rate, offset: o.offset + (a - o.start) * rate, length: (b - a) * rate,
      fadeIn: a > o.start + 1e-6 ? 0 : o.fadeIn || 0, fadeOut: b < oEnd - 1e-6 ? 0 : o.fadeOut || 0 };
    delete p.rate; delete p.antes; delete p.despues;
    out.push({ piece: p, rate, relStart });
  }
  return out;
}
/** Los pedazos ORIGINALES (sin efectos) que corresponden a la ventana de tiempo de la región `r`, ya en su lugar actual. */
function restorePieces(r) { return restoreEntries(r).map((e) => e.piece); }
/** Lo que se guarda en `orig` al hornear un efecto sobre las regiones `rs`, recortado a [T0, T1], con velocidad `multRate` y desplazamiento `outOffset`. */
function makeOrig(rs, anchorStart, T0 = -Infinity, T1 = Infinity, multRate = 1, outOffset = 0) {
  const pieces = [];
  for (const r of rs) {
    const ra = Math.max(T0, r.start), rb = Math.min(T1, r.start + r.length);
    if (rb - ra < 0.002) continue;
    const sub = (ra > r.start + 1e-6 || rb < r.start + r.length - 1e-6)
      ? { ...r, start: ra, offset: r.offset + (ra - r.start), length: rb - ra,
        fadeIn: ra > r.start + 1e-6 ? 0 : r.fadeIn || 0, fadeOut: rb < r.start + r.length - 1e-6 ? 0 : r.fadeOut || 0 }
      : r;
    for (const { piece: p, rate: prevRate, relStart } of restoreEntries(sub)) {
      const totalRate = prevRate * multRate;
      const entry = { ...p, start: anchorStart + ((sub.start - anchorStart) + relStart) / multRate };
      if (Math.abs(totalRate - 1) > 1e-6) entry.rate = totalRate;
      pieces.push(entry);
    }
  }
  return { t0: anchorStart - outOffset, pieces };
}
/**
 * Pasa `orig` a un audio nuevo de la misma región que va `k` veces más lento: el segundo `de` del audio viejo es el segundo `a` del nuevo.
 * Conserva todo el original, no solo lo que se ve ahora: así se puede recortar, volver a jalar y quitar efectos.
 */
function retimeOrig(orig, de, a, k, newStart) {
  const t0 = newStart - a;
  return { t0, pieces: orig.pieces.map((p) => {
    const q = { ...p, start: t0 + a + (p.start - orig.t0 - de) * k }, rate = (p.rate || 1) / k;
    if (Math.abs(rate - 1) > 1e-6) q.rate = rate; else delete q.rate;
    return q;
  }) };
}
/** Quita TODOS los efectos de las regiones: vuelven a su audio original (con su ganancia y fades de antes). */
function removeRegionEffects(ids) {
  const list = ids.map((id) => findRegion(id)).filter((f) => f && f.region.orig);
  if (!list.length) {
    const old = ids.some((id) => / · /.test(findRegion(id)?.region.name || ''));
    return toast(old ? 'Ese efecto se puso antes de la v0.55 y no guardó su original: usa ↶ o vuelve a poner el audio' : 'Este pedazo no tiene efectos puestos');
  }
  if (engine.playing) stopPlayback();
  const newIds = [], missingAudio = new Set();
  commit(() => list.forEach(({ track, region: r }) => {
    const back = restorePieces(r).map((p) => {
      if (p.audioId && !engine.buffers.has(p.audioId)) missingAudio.add(p.audioId);
      return { ...p, id: uid() };
    });
    newIds.push(...back.map((b) => b.id));
    track.regions = [...track.regions.filter((x) => x.id !== r.id), ...back];
  }));
  if (newIds.length) { S.sel = { trackId: findRegion(newIds[0]).track.id, regionId: newIds[0] }; S.multi = newIds.length > 1 ? newIds : []; }
  renderStudio(); tapFeedback();
  if (missingAudio.size) {
    Promise.all([...missingAudio].map((aid) => engine.getBuffer(aid).catch(() => null))).then(() => renderStudio());
  }
  toast(`Listo: ${list.length > 1 ? 'las regiones quedaron' : 'la región quedó'} como el original ✨ · ↶ para deshacer`);
}
/** Deja libre el tiempo [T0, T1] en una pista: lo que había ahí se recorta (lo de antes y lo de después se queda). */
function clearRange(regions, T0, T1, keep) {
  const out = [];
  for (const x of regions) {
    if (x === keep) { out.push(x); continue; }
    const end = x.start + x.length;
    if (end <= T0 + 1e-6 || x.start >= T1 - 1e-6) { out.push(x); continue; }
    if (x.start < T0 - 1e-6) out.push(splitPieces(x, T0 - x.start)[0]);
    if (end > T1 + 1e-6) out.push(splitPieces(x, T1 - x.start)[1]);
  }
  return out;
}
// ---------- Copiar y pegar: lo copiado se pega empezando en la línea blanca, hacia la derecha ----------
function copyRegion() {
  const f = findRegion(S.sel.regionId); if (!f) return;
  S.clip = { region: clone(f.region), trackId: f.track.id };
  S.menuOpen = false; placeMenu();
  renderPasteBar(); tapFeedback();
  toast('Copiado ✓ · mueve la canción y toca la pista donde lo quieres');
}
/** Pista nueva con el volumen, paneo y efectos de otra (para copias). */
function trackLike(src) {
  const p = S.project;
  if (!src) return makeTrack(p, 'voice', 'Pegado');
  return { ...makeTrack(p, src.type, `${src.name} · copia`), volume: src.volume, pan: src.pan,
    effects: (src.effects || []).map((e) => ({ ...clone(e), id: uid() })), regions: [] };
}
// Como en BandLab: con algo copiado, tocas una pista (o el espacio vacío de abajo) y sale «Pegar» junto al dedo.
let bubNew = false;
function showPasteBub(x, y, isNew) {
  const b = $('#paste-bub');
  bubNew = isNew;
  b.querySelector('span').textContent = isNew ? 'Pegar en pista nueva' : S.clip.many ? 'Pegar en sus pistas' : 'Pegar';
  b.classList.remove('hidden');
  b.style.left = clamp(x - b.offsetWidth / 2, 8, innerWidth - b.offsetWidth - 8) + 'px';
  b.style.top = clamp(y - b.offsetHeight - 14, 8, innerHeight - b.offsetHeight - 8) + 'px';
}
function hidePasteBub() { $('#paste-bub').classList.add('hidden'); }
$('#paste-bub').addEventListener('click', () => { hidePasteBub(); pasteRegion(bubNew); });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#paste-bub')) hidePasteBub(); }, true);
$('#timeline').addEventListener('scroll', hidePasteBub, { passive: true });
$('#timeline').addEventListener('click', (e) => {
  if (!S.clip || S.clip.many || S.recording || S.cut || S.panel || live.on || S.mixerOpen) return;
  if (e.target.closest('.track-row, #ruler, button, a, input, #menu-layer')) return;
  showPasteBub(e.clientX, e.clientY, true);
});
/** Pista donde se pega: la que tengas seleccionada; si no, la pista de donde lo copiaste. */
function pasteTarget() {
  const p = S.project; if (!p || !S.clip) return null;
  const sel = S.sel.regionId ? findRegion(S.sel.regionId)?.track : p.tracks.find((t) => t.id === S.sel.trackId);
  return sel || p.tracks.find((t) => t.id === S.clip.trackId) || p.tracks[0] || null;
}
function pasteRegion(inNew = false) {
  const p = S.project; if (!p || !S.clip) return;
  if (S.recording) return;
  if (S.clip.many) {
    // varias: cada una a su pista original, respetando su distancia en el tiempo; la primera empieza en la línea
    const at = Math.max(0, engine.playing ? engine.visualPosition() : engine.position);
    const fallback = pasteTarget();
    const made = [];
    commit(() => {
      for (const c of S.clip.many) {
        const t = p.tracks.find((x) => x.id === c.trackId) || fallback || p.tracks[0];
        if (!t) continue;
        const copy = { ...clone(c.region), id: uid(), start: at + (c.region.start - S.clip.base) };
        t.regions = [...clearRange(t.regions, copy.start, copy.start + copy.length), copy];
        made.push({ t, copy });
      }
    });
    if (made.length) { S.sel = { trackId: made[0].t.id, regionId: made[0].copy.id }; S.multi = made.map((m) => m.copy.id); }
    renderStudio(); tapFeedback();
    toast(`${made.length} regiones pegadas · ↶ para deshacer`);
    return;
  }
  let target = inNew ? null : pasteTarget();
  const at = Math.max(0, engine.playing ? engine.visualPosition() : engine.position);
  const copy = { ...clone(S.clip.region), id: uid(), start: at };
  commit(() => {
    if (!target) { target = trackLike(findTrack(S.clip.trackId)); p.tracks.push(target); }
    target.regions = [...clearRange(target.regions, at, at + copy.length), copy];
  });
  S.sel = { trackId: target.id, regionId: copy.id };
  renderStudio(); tapFeedback();
  toast(`Pegado en «${target.name}» · ↶ para deshacer`);
}
$('#r-copy').addEventListener('click', copyRegion);
$('#paste-go').addEventListener('click', () => pasteRegion());
$('#paste-x').addEventListener('click', () => { S.clip = null; renderPasteBar(); });

$('#r-dup').addEventListener('click', () => {
  const f = findRegion(S.sel.regionId); if (!f) return;
  // La copia va JUSTO ABAJO: en la pista de abajo, en el mismo tiempo exacto. Si ahí ya había audio,
  // la copia lo reemplaza solo en ese pedacito (lo de antes y lo de después se queda igual).
  // Si es la última pista, se crea una pista nueva debajo con los mismos efectos.
  const src = f.track, p = S.project, r = f.region;
  const T0 = r.start, T1 = r.start + r.length;
  const copy = { ...clone(r), id: uid() };
  const idx = p.tracks.indexOf(src);
  let below = p.tracks[idx + 1];
  let created = false;
  commit(() => {
    if (!below) {
      below = trackLike(src);
      p.tracks.push(below); created = true;
    }
    below.regions = [...clearRange(below.regions, T0, T1), copy];
  });
  S.sel = { trackId: below.id, regionId: copy.id };
  renderStudio();
  tapFeedback();
  toast(created ? 'Copia puesta justo abajo, en una pista nueva · ↶ para deshacer' : `Copia puesta justo abajo, en «${below.name}» · ↶ para deshacer`);
});
$('#r-split').addEventListener('click', () => {
  const f = findRegion(S.sel.regionId); if (!f) return;
  const r = f.region, pos = engine.position;
  if (pos <= r.start + 0.02 || pos >= r.start + r.length - 0.02) { toast('Pon el cursor dentro de la región para dividirla'); return; }
  const cut = pos - r.start;
  const [, right] = splitPieces(r, cut);
  commit(() => { r.length = cut; r.fadeOut = 0; f.track.regions.push(right); });
  S.sel.regionId = right.id; renderStudio();
  tapFeedback(); toast('Dividida en la línea blanca ✂');
});
$('#r-rename').addEventListener('click', async () => {
  const f = findRegion(S.sel.regionId); if (!f) return;
  const n = await dialog({ title: 'Nombre de la región', value: f.region.name, ok: 'Guardar' });
  if (n) commit(() => { f.region.name = n; }, { restart: false });
});

// =====================================================================
// Hojas del estudio
// =====================================================================
function rangeField(label, id, min, max, step, value, shown) {
  return `<div class="field"><label>${label}<b data-show="${id}">${shown}</b></label>
    <input type="range" data-range="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`;
}
function bindRanges(el, handlers) {
  el.querySelectorAll('[data-range]').forEach((r) => {
    const h = handlers[r.dataset.range];
    if (!h) return;
    r.addEventListener('pointerdown', beginLive);
    r.addEventListener('focus', beginLive);
    r.addEventListener('input', () => {
      beginLive();
      const shown = h(parseFloat(r.value));
      const b = el.querySelector(`[data-show="${r.dataset.range}"]`);
      if (b && shown !== undefined) b.textContent = shown;
      liveChange();
    });
    r.addEventListener('change', () => { endLive(); renderStudio(); });
  });
}

// ---------- Eliminar pista completa ----------
async function deleteTrack(trackId) {
  const t = findTrack(trackId); if (!t) return;
  const ok = await dialog({ title: `¿Eliminar "${t.name}"?`, text: 'Se borra la pista completa con todo su audio. Puedes recuperarla con Deshacer.', ok: 'Eliminar', danger: true });
  if (!ok) return;
  commit((p) => { p.tracks = p.tracks.filter((x) => x.id !== trackId); });
  S.sel = { trackId: null, regionId: null };
  closeSheet();
  renderStudio();
  toast('Pista eliminada');
}

// ---------- Pista ----------
function trackSheet(trackId) {
  openSheet((el) => {
    const t = findTrack(trackId);
    if (!t) return closeSheet();
    el.innerHTML = sheetHead(`<span style="color:${t.color}">●</span> ${esc(t.name)}`) + `<div class="sheet-body">
      <div class="field"><label>Nombre</label><input class="text-input" id="t-name" value="${esc(t.name)}" maxlength="40"></div>
      <div class="field"><label>Color</label><div class="swatches">
        ${COLORS.map((c) => `<button class="swatch ${c === vc(t.color) ? 'on' : ''}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}
      </div></div>
      ${rangeField('Volumen', 'vol', 0, 1.5, 0.01, t.volume, volToDb(t.volume) + ' dB')}
      ${rangeField('Paneo', 'pan', -1, 1, 0.02, t.pan, fmtPan(t.pan))}
      <button class="sheet-item" data-a="fx">${icon('ic-sparkle')}Efectos<span class="hint">${(t.effects || []).length || 'Ninguno'}</span></button>
      <button class="sheet-item" data-a="import">${icon('ic-upload')}Importar audio en esta pista</button>
      <button class="sheet-item" data-a="type">${icon(TYPES[t.type].icon)}Tipo de pista<span class="hint">${TYPES[t.type].label}</span></button>
      <button class="sheet-item" data-a="up">${icon('ic-up')}Subir pista</button>
      <button class="sheet-item" data-a="down">${icon('ic-down')}Bajar pista</button>
      <button class="sheet-item" data-a="dup">${icon('ic-copy')}Duplicar pista</button>
      <button class="sheet-item danger" data-a="del">${icon('ic-delete')}Eliminar pista</button>
    </div>`;
    const name = $('#t-name', el);
    const saveName = () => { const v = name.value.trim(); if (v && v !== t.name) { commit(() => { t.name = v; }, { restart: false }); refreshSheet(); } };
    name.addEventListener('change', saveName);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    bindRanges(el, {
      vol: (v) => { t.volume = v; return volToDb(v) + ' dB'; },
      pan: (v) => { t.pan = Math.abs(v) < 0.04 ? 0 : v; return fmtPan(t.pan); },
    });
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const c = e.target.closest('[data-color]');
      if (c) { commit(() => { t.color = c.dataset.color; }, { restart: false }); refreshSheet(); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'fx') effectsSheet(t.id);
      if (a === 'import') { closeSheet(); pickFiles(t.id); }
      if (a === 'type') typeSheet(t.id);
      if (a === 'up' || a === 'down') {
        const i = S.project.tracks.indexOf(t), j = a === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= S.project.tracks.length) return;
        commit((p) => { [p.tracks[i], p.tracks[j]] = [p.tracks[j], p.tracks[i]]; }, { restart: false });
      }
      if (a === 'dup') {
        const copy = { ...clone(t), id: uid(), name: t.name + ' copia', color: nextColor(S.project) };
        copy.regions.forEach((r) => { r.id = uid(); });
        copy.effects.forEach((x) => { x.id = uid(); });
        commit((p) => { p.tracks.splice(p.tracks.indexOf(t) + 1, 0, copy); });
        closeSheet(); toast('Pista duplicada');
      }
      if (a === 'del') deleteTrack(t.id);
    };
  });
}

function typeSheet(trackId) {
  openSheet((el) => {
    const t = findTrack(trackId);
    el.innerHTML = sheetHead('Tipo de pista') + `<div class="sheet-body">${Object.entries(TYPES).map(([k, v]) =>
      `<button class="sheet-item" data-type="${k}">${icon(v.icon)}${v.label}${k === t.type ? '<span class="hint">✓</span>' : ''}</button>`).join('')}</div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return trackSheet(trackId);
      const b = e.target.closest('[data-type]'); if (!b) return;
      commit(() => { t.type = b.dataset.type; }, { restart: false });
      trackSheet(trackId);
    };
  });
}

// ---------- Agregar pista ----------
function addTrackSheet() {
  openSheet((el) => {
    el.innerHTML = sheetHead('Agregar pista') + `<div class="sheet-body">
      <button class="sheet-item" data-a="rec">${icon('ic-mic')}Grabar voz<span class="hint">Micrófono</span></button>
      <button class="sheet-item" data-a="import">${icon('ic-upload')}Importar audio<span class="hint">MP3, WAV…</span></button>
      <div class="sub" style="padding:12px 6px 4px">Pista vacía</div>
      ${Object.entries(TYPES).map(([k, v]) => `<button class="sheet-item" data-type="${k}">${icon(v.icon)}${v.label}</button>`).join('')}
    </div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      const type = e.target.closest('[data-type]')?.dataset.type;
      if (a === 'import') { closeSheet(); pickFiles(null); return; }
      if (a === 'rec' || type) {
        const t = makeTrack(S.project, a === 'rec' ? 'VOCAL' : type);
        commit((p) => { p.tracks.push(t); });
        S.sel = { trackId: t.id, regionId: null };
        closeSheet(); renderStudio();
        const tl = $('#timeline'); tl.scrollTo({ top: tl.scrollHeight, behavior: 'smooth' });
        if (a === 'rec') toast('Pista lista: toca el botón rojo para grabar 🎙️');
      }
    };
  });
}
$('#add-track').addEventListener('click', addTrackSheet);
$('#tb-mic').addEventListener('click', () => {
  const t = makeTrack(S.project, 'VOCAL');
  commit((p) => { p.tracks.push(t); }, { restart: false });
  S.sel = { trackId: t.id, regionId: null };
  renderStudio();
  const tl = $('#timeline'); tl.scrollTo({ top: tl.scrollHeight, behavior: 'smooth' });
  toast('Pista de voz lista: toca el botón rojo para grabar 🎙️');
});
$('#tb-metro').addEventListener('click', () => {
  S.settings.metronome = engine.metronome = !S.settings.metronome;
  saveSettings();
  $('#tb-metro').classList.toggle('on', S.settings.metronome);
  toast(S.settings.metronome ? 'Metrónomo encendido' : 'Metrónomo apagado');
  if (engine.playing) startPlayback();
});
$('#tb-export').addEventListener('click', () => exportSong());
function paintSnap() { $('#snap-btn').classList.toggle('on', !!S.settings.snap); }
$('#snap-btn').addEventListener('click', () => {
  S.settings.snap = !S.settings.snap; saveSettings(); paintSnap();
  toast(S.settings.snap ? 'Imán encendido: los bloques se acomodan al ritmo' : 'Imán apagado: movimiento libre');
});
paintSnap();

// ---------- Mezclador (panel de tarjetas de color, como en BandLab) ----------
function knobSvg(pan) {
  const dots = [-135, -90, -45, 0, 45, 90, 135].map((d) => {
    const r = (d - 90) * Math.PI / 180;
    return `<circle cx="${(24 + 21 * Math.cos(r)).toFixed(1)}" cy="${(24 + 21 * Math.sin(r)).toFixed(1)}" r="1.6" fill="#fff"/>`;
  }).join('');
  const ang = pan * 135;
  return `<svg viewBox="0 0 48 48" class="knob-svg">${dots}<circle cx="24" cy="24" r="15.5" fill="#fff"/>
    <line x1="24" y1="24" x2="24" y2="12" stroke="rgba(0,0,0,.8)" stroke-width="3" stroke-linecap="round" transform="rotate(${ang} 24 24)"/></svg>`;
}
function renderMixer() {
  const p = S.project, panel = $('#mixer');
  if (!p || !panel) return;
  const scroll = panel.scrollTop;
  const html = p.tracks.map((t, i) => `
    <div class="mix-row ${t.muted ? 'muted' : ''}" style="--i:${i}">
      <div class="mix-card" style="background:${vc(t.color)}">
        <div class="mc-top">
          <span class="mc-num">${i + 1}</span>
          <span class="mc-name">${esc(t.name)}</span>
          <button class="mc-fx" data-mfx="${t.id}">${fxLabel(t)}</button>
          <div class="mc-ms"><button class="${t.muted ? 'on' : ''}" data-mm="${t.id}" style="${t.muted ? `color:${shade(t.color, 0.6)}` : ''}">M</button><button class="${t.solo ? 'on' : ''}" data-ms="${t.id}" style="${t.solo ? `color:${shade(t.color, 0.6)}` : ''}">S</button></div>
          <button class="mc-more" data-mmore="${t.id}" aria-label="Opciones de ${esc(t.name)}">${icon('ic-more')}</button>
        </div>
        <div class="mc-bottom">
          <div class="mc-volw"><input type="range" class="mc-vol" data-mvol="${t.id}" min="0" max="1.5" step="0.001" value="${t.volume}" aria-label="Volumen de ${esc(t.name)}" style="--fill:${shade(t.color, 0.62)}"><span class="mc-db${volShort(t.volume).length > 4 ? ' largo' : ''}" aria-hidden="true">${volShort(t.volume)}</span></div>
          <div class="knob" data-knob="${t.id}" role="slider" aria-label="Paneo de ${esc(t.name)}" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="${t.pan}">
            ${knobSvg(t.pan)}<span class="kl">L</span><span class="kr">R</span>
          </div>
        </div>
      </div>
      <button class="mix-icon" data-mhead="${t.id}" style="color:${vc(t.color)}">${icon(TYPES[t.type]?.icon || 'ic-other')}</button>
    </div>`).join('') + `<div class="mix-row" style="--i:${p.tracks.length}"><button class="mix-master level" data-a="automix">${icon('ic-sparkle', 'sm')}Mezcla automática</button><button class="mix-master" data-a="level">Nivelar volumen</button><button class="mix-master" data-a="master">Volumen general · ${volToDb(p.masterVolume ?? 1)} dB</button></div>`;
  // Se cambia solo lo que cambió. Rehacer las tarjetas repetía su animación de entrada: al picarle a S o M
  // recién abierto el mezclador, todas desaparecían y volvían a entrar.
  const next = panel.cloneNode(false);
  next.innerHTML = html;
  if (panel.children.length === next.children.length) [...panel.children].forEach((row, i) => patchNode(row, next.children[i]));
  else panel.replaceChildren(...next.childNodes);
  panel.scrollTop = scroll;
  paintRanges(panel);
}
/** Deja el nodo `a` igual que `b` tocando solo lo diferente (así no se reinician animaciones ni toques). */
function patchNode(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT') { if (a.value !== b.value) a.value = b.value; return; }
  const ac = [...a.childNodes], bc = [...b.childNodes];
  if (ac.length !== bc.length) { a.replaceChildren(...bc); return; }
  ac.forEach((x, i) => patchNode(x, bc[i]));
}
// Animación de abrir/cerrar el mezclador: las tarjetas salen desde la izquierda una tras otra.
let mixerAnim = null;
function toggleMixer(open = !S.mixerOpen, animate = true) {
  const panel = $('#mixer');
  if (open === S.mixerOpen && !mixerAnim) return;
  S.mixerOpen = open;
  $('#open-mixer').classList.toggle('on', open);
  clearTimeout(mixerAnim); mixerAnim = null;
  panel.classList.remove('opening', 'closing');
  if (open) {
    panel.classList.remove('hidden');
    renderMixer();
    panel.scrollTop = $('#timeline').scrollTop;   // las tarjetas quedan justo encima de cada pista
    if (!animate) return;
    void panel.offsetWidth;                // reinicia la animación
    panel.classList.add('opening');
    const n = S.project ? S.project.tracks.length : 0;
    mixerAnim = setTimeout(() => { panel.classList.remove('opening'); mixerAnim = null; }, 420 + n * 40);
  } else {
    if (!animate || panel.classList.contains('hidden')) { panel.classList.add('hidden'); return; }
    panel.classList.add('closing');
    mixerAnim = setTimeout(() => { panel.classList.add('hidden'); panel.classList.remove('closing'); mixerAnim = null; }, 280 + (S.project ? S.project.tracks.length : 0) * 18);
  }
}
$('#open-mixer').addEventListener('click', () => toggleMixer());

(() => {
  const panel = $('#mixer');
  panel.addEventListener('click', async (e) => {
    const get = (attr) => { const el = e.target.closest(`[${attr}]`); return el && findTrack(el.getAttribute(attr)); };
    let t;
    if ((t = get('data-mm'))) return commit(() => { t.muted = !t.muted; }, { restart: false });
    if ((t = get('data-ms'))) return commit(() => { t.solo = !t.solo; }, { restart: false });
    if ((t = get('data-mfx'))) return effectsSheet(t.id);
    if ((t = get('data-mmore'))) { S.sel = { trackId: t.id, regionId: null }; renderStudio(); return trackSheet(t.id); }
    if ((t = get('data-mhead'))) { S.sel = { trackId: t.id, regionId: null }; return renderStudio(); }
    if (e.target.closest('[data-a="level"]')) return levelSheet();
    if (e.target.closest('[data-a="automix"]')) return autoMixSheet();
    if (e.target.closest('[data-a="master"]')) {
      const v = await dialog({ title: 'Volumen general (dB)', value: volToDb(S.project.masterVolume ?? 1), type: 'number', ok: 'Guardar' });
      if (v === null) return;
      const db = clamp(Number(v), -40, 3.5);
      if (Number.isFinite(db)) { S.project.masterVolume = Math.pow(10, db / 20); engine.setMasterVolume(S.project.masterVolume); touch(); renderMixer(); }
    }
  });
  // Volumen
  // Cuadrito con los decibeles encima de la bolita mientras la mueves (como BandLab)
  const bubble = (input) => {
    let b = input.parentElement.querySelector('.db-bubble');
    if (!b) { b = document.createElement('span'); b.className = 'db-bubble'; input.parentElement.appendChild(b); }
    const v = parseFloat(input.value), max = parseFloat(input.max) || 1.5;
    const TH = 34; // tamaño de la bolita
    const x = input.offsetLeft + TH / 2 + (v / max) * (input.offsetWidth - TH);
    b.style.left = x + 'px';
    b.textContent = volToDb(v) + ' dB';
    b.classList.add('show');
  };
  const hideBubble = () => panel.querySelectorAll('.db-bubble.show').forEach((b) => b.classList.remove('show'));
  panel.addEventListener('pointerdown', (e) => { if (e.target.matches('.mc-vol')) { beginLive(); bubble(e.target); } });
  panel.addEventListener('input', (e) => {
    if (!e.target.matches('.mc-vol')) return;
    beginLive();
    findTrack(e.target.dataset.mvol).volume = parseFloat(e.target.value);
    paintRanges(e.target.parentElement);
    const num = e.target.parentElement.querySelector('.mc-db');
    num.textContent = volShort(parseFloat(e.target.value));
    num.classList.toggle('largo', num.textContent.length > 4);
    bubble(e.target);
    liveChange();
  });
  panel.addEventListener('change', (e) => { if (e.target.matches('.mc-vol')) { endLive(); hideBubble(); } });
  ['pointerup', 'pointercancel'].forEach((ev) => panel.addEventListener(ev, () => setTimeout(hideBubble, 350)));
  // Perilla de paneo: arrastra a los lados (o arriba/abajo); doble toque = al centro
  let knob = null, lastTap = 0;
  panel.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-knob]');
    if (!el) return;
    e.preventDefault();
    const t = findTrack(el.dataset.knob);
    const now = Date.now();
    if (now - lastTap < 300) { beginLive(); t.pan = 0; liveChange(); endLive(); el.querySelector('svg').outerHTML = knobSvg(0); lastTap = 0; return; }
    lastTap = now;
    beginLive();
    knob = { el, t, x: e.clientX, y: e.clientY, pan: t.pan };
    el.setPointerCapture(e.pointerId);
  });
  panel.addEventListener('pointermove', (e) => {
    if (!knob) return;
    const d = (e.clientX - knob.x - (e.clientY - knob.y)) / 120;
    let v = clamp(knob.pan + d, -1, 1);
    if (Math.abs(v) < 0.04) v = 0;
    knob.t.pan = v;
    knob.el.querySelector('svg').outerHTML = knobSvg(v);
    liveChange();
  });
  const endKnob = () => { if (knob) { knob = null; endLive(); } };
  panel.addEventListener('pointerup', endKnob);
  panel.addEventListener('pointercancel', endKnob);
})();

// ---------- Efectos ----------
function fmtParam(def, v) {
  if (def.options) return def.options[v];
  const decimals = def.step < 1 ? 1 : 0;
  if (def.key === 'speed') return `${Number(v).toFixed(decimals)} % · ${tremoloHz(v).toFixed(1)} Hz`;
  return `${Number(v).toFixed(decimals)}${def.unit ? ' ' + def.unit : ''}`;
}
function effectsSheet(trackId) {
  openSheet((el) => {
    const t = findTrack(trackId);
    if (!t) return closeSheet();
    const mine = S.settings.myPresets || [];
    el.innerHTML = sheetHead(`<span style="color:${t.color}">●</span> Efectos · ${esc(t.name)}`) + `<div class="sheet-body">
      <form class="word-box" data-words>
        <div class="word-label">${icon('ic-sparkle', 'sm')} Pídelo con palabras</div>
        <div class="word-row"><input class="text-input" name="w" placeholder="Ej. voz trap con mucho eco" autocomplete="off" maxlength="120">
          <button class="btn primary" type="submit">Crear</button></div>
        <div class="word-examples">${WORD_EXAMPLES.map((x) => `<button type="button" class="word-ex" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      </form>
      <div class="sub" style="margin:6px 0 8px">O elige un preset</div>
      <div class="preset-row">
        ${PRESETS.map((p, i) => `<button class="preset" data-preset="${i}">${esc(p.name)}</button>`).join('')}
        ${mine.map((p, i) => `<button class="preset" data-mypreset="${i}" style="box-shadow:0 0 0 1px ${t.color} inset">★ ${esc(p.name)}</button>`).join('')}
      </div>
      ${(t.effects || []).map((fx) => {
        const def = EFFECTS[fx.type];
        return `<div class="fx-card ${fx.enabled ? '' : 'off'}">
          <div class="fx-head">
            <button class="switch ${fx.enabled ? 'on' : ''}" data-toggle="${fx.id}" aria-label="Encender o apagar"></button>
            <div class="names"><b>${def.label}</b><span class="tag">${def.sub}</span></div>
            <button class="icon-btn" data-delfx="${fx.id}" aria-label="Quitar efecto">${icon('ic-delete')}</button>
          </div>
          ${def.params.map((pd) => pd.options
            ? `<div class="field"><label>${pd.label}</label><select class="text-input" data-sel="${fx.id}:${pd.key}">
                ${Object.entries(pd.options).map(([k, v]) => `<option value="${k}" ${fx.params[pd.key] === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`
            : `<div class="field"><label>${pd.label}<b class="value-box" data-show="${fx.id}:${pd.key}">${fmtParam(pd, fx.params[pd.key])}</b></label>
                <input type="range" data-range="${fx.id}:${pd.key}" min="${pd.min}" max="${pd.max}" step="${pd.step}" value="${fx.params[pd.key]}"></div>`).join('')}
        </div>`;
      }).join('') || '<div class="empty" style="padding:20px">Sin efectos. Elige un preset de arriba o agrega uno.</div>'}
    </div>
    <div class="sheet-foot row-btns">
      <button class="btn primary" data-a="add">${icon('ic-add', 'sm')}Agregar efecto</button>
      <button class="btn" data-a="save">${icon('ic-save', 'sm')}Guardar preset</button>
    </div>
    ${(t.effects || []).length ? `<button class="btn" data-a="clearfx" style="width:calc(100% - 32px);margin:0 16px 12px;justify-content:center">${icon('ic-delete', 'sm')}Quitar todos los efectos de la pista</button>` : ''}`;
    const handlers = {};
    (t.effects || []).forEach((fx) => EFFECTS[fx.type].params.forEach((pd) => {
      if (!pd.options) handlers[`${fx.id}:${pd.key}`] = (v) => { fx.params[pd.key] = v; t.presetName = null; return fmtParam(pd, v); };
    }));
    bindRanges(el, handlers);
    const applyWords = (text) => {
      const words = text.trim();
      if (!words) return toast('Escribe cómo quieres que suene');
      const { effects, notes } = effectsFromWords(words);
      commit(() => {
        t.effects = effects.map((x) => makeEffect(x.type, x.params));
        t.presetName = words.charAt(0).toUpperCase() + words.slice(1, 28);
      }, { restart: false });
      toast(`Listo: ${effects.map((x) => EFFECTS[x.type].label).join(' + ')}${notes.length ? ' · ' + notes.join(', ') : ''}`);
      refreshSheet();
    };
    el.querySelector('[data-words]').addEventListener('submit', (e) => { e.preventDefault(); applyWords(e.target.w.value); });
    el.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => { el.querySelector('[data-words] input').value = b.dataset.ex; applyWords(b.dataset.ex); }));
    el.querySelectorAll('[data-sel]').forEach((s) => s.addEventListener('change', () => {
      const [id, key] = s.dataset.sel.split(':');
      const fx = t.effects.find((x) => x.id === id);
      commit(() => { fx.params[key] = s.value; t.presetName = null; }, { restart: false, render: false });
    }));
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const pr = e.target.closest('[data-preset]'), my = e.target.closest('[data-mypreset]');
      if (pr || my) {
        const preset = pr ? PRESETS[pr.dataset.preset] : mine[my.dataset.mypreset];
        commit(() => { t.effects = preset.effects.map((x) => makeEffect(x.type, x.params)); t.presetName = preset.name; }, { restart: false });
        toast(`Preset "${preset.name}" aplicado`);
        return refreshSheet();
      }
      const tg = e.target.closest('[data-toggle]');
      if (tg) { const fx = t.effects.find((x) => x.id === tg.dataset.toggle); commit(() => { fx.enabled = !fx.enabled; t.presetName = null; }, { restart: false }); return refreshSheet(); }
      const del = e.target.closest('[data-delfx]');
      if (del) { commit(() => { t.effects = t.effects.filter((x) => x.id !== del.dataset.delfx); t.presetName = null; }, { restart: false }); return refreshSheet(); }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'add') addEffectSheet(trackId);
      if (a === 'clearfx') {
        commit(() => { t.effects = []; t.presetName = null; }, { restart: false });
        toast('Pista sin efectos, como el original ✨ · ↶ para deshacer');
        return refreshSheet();
      }
      if (a === 'save') {
        if (!t.effects.length) return toast('Agrega efectos antes de guardar el preset');
        const name = await dialog({ title: 'Guardar preset', value: '', placeholder: 'Ej. Mi voz trap', ok: 'Guardar' });
        if (!name) return;
        S.settings.myPresets = [...mine, { name, effects: t.effects.map((x) => ({ type: x.type, params: { ...x.params } })) }];
        saveSettings(); refreshSheet(); toast('Preset guardado ★');
      }
    };
  });
}
function addEffectSheet(trackId) {
  openSheet((el) => {
    el.innerHTML = sheetHead('Agregar efecto') + `<div class="sheet-body">${Object.entries(EFFECTS).map(([k, v]) =>
      `<button class="sheet-item" data-fx="${k}">${icon('ic-sparkle')}<div><div>${v.label}</div><div class="sub">${v.sub}</div></div></button>`).join('')}</div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return effectsSheet(trackId);
      const b = e.target.closest('[data-fx]'); if (!b) return;
      const t = findTrack(trackId);
      commit(() => { t.effects = [...(t.effects || []), makeEffect(b.dataset.fx)]; t.presetName = null; }, { restart: false });
      effectsSheet(trackId);
    };
  });
}
$('#open-fx').addEventListener('click', () => {
  const id = S.sel.trackId || S.project.tracks[0]?.id;
  if (!id) return toast('Primero agrega una pista');
  effectsSheet(id);
});

// ---------- Nivelar volumen ----------
// Mide la sonoridad real (LUFS) de cada pista y ajusta su ganancia para que todas suenen igual de fuerte.
const levelPick = new Set();
function levelSheet() {
  const p = S.project;
  const withAudio = p.tracks.filter((t) => t.regions.length);
  if (withAudio.length < 1) return toast('Primero agrega audio a tus pistas');
  levelPick.clear();
  withAudio.forEach((t) => levelPick.add(t.id));
  openSheet((el) => {
    el.innerHTML = sheetHead('Nivelar volumen') + `<div class="sheet-body">
      <p class="sub" style="margin:0 0 12px;line-height:1.5">Arcadia escucha cada pista y mide qué tan fuerte la percibe el oído (LUFS, el mismo estándar de Spotify y YouTube). Luego sube o baja cada una para que todas queden al mismo nivel.</p>
      <div class="sub" style="margin:4px 0 6px">Pistas a nivelar</div>
      ${withAudio.map((t) => `<button class="sheet-item lv-item" data-pick="${t.id}">
        <span class="lv-check ${levelPick.has(t.id) ? 'on' : ''}" style="--c:${t.color}"></span>
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.name)}</span>
        <span class="hint" data-lv="${t.id}"></span></button>`).join('')}
    </div>
    <div class="sheet-foot row-btns">
      <button class="btn" data-a="measure">Solo medir</button>
      <button class="btn primary" data-a="go">${icon('ic-sparkle', 'sm')}Nivelar</button>
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const pk = e.target.closest('[data-pick]');
      if (pk) {
        const id = pk.dataset.pick;
        levelPick.has(id) ? levelPick.delete(id) : levelPick.add(id);
        pk.querySelector('.lv-check').classList.toggle('on', levelPick.has(id));
        return;
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'measure' || a === 'go') runLevel(el, a === 'go');
    };
  });
}

async function runLevel(el, apply) {
  const p = S.project;
  const picked = p.tracks.filter((t) => levelPick.has(t.id) && t.regions.length);
  if (apply && picked.length < 2) return toast('Elige al menos 2 pistas para nivelarlas entre sí');
  if (!picked.length) return toast('Elige al menos una pista');
  if (engine.playing) stopPlayback();
  const done = busy('Escuchando tus pistas…');
  let results;
  try {
    results = [];
    for (const t of picked) results.push({ t, lufs: await engine.trackLoudness(t) });
  } catch (err) {
    console.error(err); done(); return toast('No se pudo analizar el audio');
  }
  done();
  const valid = results.filter((r) => Number.isFinite(r.lufs));
  // Meta: el promedio de las pistas elegidas → todas quedan iguales sin cambiar mucho el volumen total.
  const target = valid.reduce((a, r) => a + r.lufs, 0) / Math.max(1, valid.length);
  results.forEach((r) => {
    const span = el.querySelector(`[data-lv="${r.t.id}"]`);
    if (!span) return;
    if (!Number.isFinite(r.lufs)) { span.textContent = 'Silencio'; return; }
    const change = clamp(target - r.lufs, -20, 20);
    span.innerHTML = apply
      ? `${r.lufs.toFixed(1)} LUFS → <b style="color:${Math.abs(change) < 0.5 ? 'var(--text-2)' : change > 0 ? 'var(--sync)' : 'var(--mute)'}">${change >= 0 ? '+' : ''}${change.toFixed(1)} dB</b>`
      : `${r.lufs.toFixed(1)} LUFS`;
  });
  if (!apply) return toast(valid.length > 1 ? `Diferencia entre la más fuerte y la más bajita: ${(Math.max(...valid.map((r) => r.lufs)) - Math.min(...valid.map((r) => r.lufs))).toFixed(1)} dB` : 'Medición lista');
  commit(() => {
    valid.forEach((r) => {
      const factor = Math.pow(10, clamp(target - r.lufs, -20, 20) / 20);
      r.t.regions.forEach((reg) => { reg.gain = clamp((reg.gain ?? 1) * factor, 0.05, 10); });
    });
  }, { restart: true });
  toast(`¡Listo! ${valid.length} pistas niveladas a ${target.toFixed(1)} LUFS ✨`);
}

// ---------- Mezcla automática: "acomodar a todos en el escenario" ----------
// Cada pista tiene un papel: la voz principal va al frente y en medio, los coros un poco más bajitos
// y a los lados, el beat atrás en medio… Arcadia mide cada pista y ajusta volumen y paneo.
const ROLES = {
  lead:   { label: 'Voz principal', db: 0, pans: [0] },
  vocal2: { label: 'Segunda voz / dueto', db: -1.5, pans: [-0.2, 0.2] },
  choir:  { label: 'Coros / adlibs', db: -6, pans: [-0.45, 0.45] },
  inst:   { label: 'Instrumental / beat', db: -2, pans: [0] },
  drums:  { label: 'Batería', db: -3, pans: [0] },
  bass:   { label: 'Bajo / 808', db: -4, pans: [0] },
  other:  { label: 'Otro', db: -5, pans: [-0.25, 0.25] },
  skip:   { label: 'No tocar' },
};
function guessRole(t, firstVocal) {
  if (t.mixRole && ROLES[t.mixRole]) return t.mixRole;
  const type = t.type === 'OTHER' ? guessType(t.name) : t.type;
  if (type === 'VOCAL') return firstVocal ? 'lead' : 'vocal2';
  return { CHOIR: 'choir', INSTRUMENTAL: 'inst', DRUMS: 'drums', BASS: 'bass' }[type] || 'other';
}
function autoMixSheet() {
  const p = S.project;
  const tracks = p.tracks.filter((t) => t.regions.length);
  if (tracks.length < 2) return toast('Necesitas al menos 2 pistas con audio');
  let seenVocal = false;
  const roles = new Map();
  tracks.forEach((t) => { const r = guessRole(t, !seenVocal && !p.tracks.some((x) => x.mixRole === 'lead' && x !== t)); if (r === 'lead') seenVocal = true; roles.set(t.id, r); });
  openSheet((el) => {
    el.innerHTML = sheetHead(`${icon('ic-sparkle')} Mezcla automática`) + `<div class="sheet-body">
      <p class="sub" style="margin:0 0 12px;line-height:1.5">Como en un concierto: la voz principal al frente y en medio, los coros más bajitos y a los lados, el beat atrás. Dime qué es cada pista y Arcadia acomoda el volumen y el paneo.</p>
      ${tracks.map((t) => `<div class="am-row">
        <span class="am-dot" style="background:${t.color}"></span>
        <div class="am-name"><b>${esc(t.name)}</b><span class="sub" data-am="${t.id}"></span></div>
        <select class="text-input am-sel" data-role="${t.id}">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${roles.get(t.id) === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </div>`).join('')}
    </div>
    <div class="sheet-foot"><button class="btn primary" style="width:100%" data-a="go">${icon('ic-sparkle', 'sm')}Mezclar</button></div>`;
    el.querySelectorAll('[data-role]').forEach((sel) => sel.addEventListener('change', () => roles.set(sel.dataset.role, sel.value)));
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      if (e.target.closest('[data-a="go"]')) runAutoMix(el, tracks, roles);
    };
  });
}
async function runAutoMix(el, tracks, roles) {
  const use = tracks.filter((t) => roles.get(t.id) !== 'skip');
  if (use.length < 2) return toast('Elige al menos 2 pistas para mezclar');
  if (engine.playing) stopPlayback();
  const done = busy('Escuchando y acomodando tus pistas…');
  const loud = new Map();
  try { for (const t of use) loud.set(t.id, await engine.trackLoudness(t)); }
  catch (err) { console.error(err); done(); return toast('No se pudo analizar el audio'); }
  done();
  const valid = use.filter((t) => Number.isFinite(loud.get(t.id)));
  const lead = valid.find((t) => roles.get(t.id) === 'lead');
  // Referencia: la voz principal se queda donde está; si no hay, el promedio.
  const ref = lead ? loud.get(lead.id) : valid.reduce((a, t) => a + loud.get(t.id) - ROLES[roles.get(t.id)].db, 0) / Math.max(1, valid.length);
  const panCount = {};
  const plan = valid.map((t) => {
    const role = ROLES[roles.get(t.id)];
    const change = clamp(ref + role.db - loud.get(t.id), -20, 20);
    const n = panCount[roles.get(t.id)] = (panCount[roles.get(t.id)] ?? -1) + 1;
    return { t, role: roles.get(t.id), change, pan: role.pans[n % role.pans.length] };
  });
  commit(() => {
    tracks.forEach((t) => { t.mixRole = roles.get(t.id); });
    plan.forEach(({ t, change, pan }) => {
      const f = Math.pow(10, change / 20);
      t.regions.forEach((r) => { r.gain = clamp((r.gain ?? 1) * f, 0.05, 10); });
      t.volume = 0.85;
      t.pan = pan;
    });
  }, { restart: true });
  plan.forEach(({ t, change, pan }) => {
    const span = el.querySelector(`[data-am="${t.id}"]`);
    if (span) span.innerHTML = `<b style="color:${Math.abs(change) < 0.5 ? 'var(--text-2)' : change > 0 ? 'var(--sync)' : 'var(--mute)'}">${change >= 0 ? '+' : ''}${change.toFixed(1)} dB</b> · ${fmtPan(pan)}`;
  });
  if (S.mixerOpen) renderMixer();
  toast(`¡Listo! ${plan.length} pistas acomodadas 🎛️ (puedes deshacer)`);
}

// ---------- Transiciones: subidas, golpes y bajadas para los cambios de parte ----------
function transitionSheet() {
  openSheet((el) => {
    el.innerHTML = sheetHead('Agregar transición') + `<div class="sheet-body">
      <p class="sub" style="margin:0 0 8px;line-height:1.5">Pon la línea blanca donde entra la parte nueva. Va en su propia pista, al tempo de la canción (${S.project.bpm} BPM).</p>
      ${Object.entries(TRANSITIONS).map(([k, v]) => `<button class="sheet-item" data-tr="${k}">${icon('ic-wave')}${v.label}<span class="hint">${v.hint}</span></button>`).join('')}
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const kind = e.target.closest('[data-tr]')?.dataset.tr;
      if (!kind) return;
      closeSheet();
      try { await addTransition(kind, engine.position); toast(`${TRANSITIONS[kind].label} lista ✨`); }
      catch (err) { console.error(err); toast('No se pudo agregar la transición'); }
    };
  });
}
async function addTransition(kind, at) {
  const sr = 48000, chans = makeTransition(kind, S.project.bpm, sr), len = chans[0].length / sr;
  const buf = new AudioBuffer({ length: chans[0].length, numberOfChannels: 2, sampleRate: sr });
  chans.forEach((d, c) => buf.copyToChannel(d, c));
  const id = uid(), name = TRANSITIONS[kind].label, cut = TRANSITIONS[kind].ends ? Math.max(0, len - at) : 0;
  engine.registerBuffer(id, buf);
  await store.saveAudio(id, encodeWavFloat(buf), name);
  commit((p) => {
    let t = p.tracks.find((x) => x.name === 'Transiciones');
    if (!t) { t = makeTrack(p, 'OTHER', 'Transiciones'); t.volume = 0.5; p.tracks.push(t); }
    t.regions.push({ id: uid(), name, audioId: id, start: TRANSITIONS[kind].ends ? at - len + cut : at, offset: cut, length: len - cut });
  });
}

// ---------- Masterizar (la pulida final de toda la canción) ----------
function paintMasterBtn() { $('#tb-master').classList.toggle('on', !!(S.project && S.project.mastering && S.project.mastering.enabled)); }
function masterSheet() {
  const p = S.project;
  if (!p.mastering) p.mastering = defaultMastering();
  openSheet((el) => {
    const m = p.mastering;
    el.innerHTML = sheetHead(`${icon('ic-sparkle')} Masterizar`) + `<div class="sheet-body">
      <p class="sub" style="margin:0 0 6px;line-height:1.5">La pulida final: tu canción suena más fuerte, clara y pareja, como las de Spotify. Se aplica a toda la canción y también al exportar.</p>
      <button class="sheet-item" data-a="toggle"><b style="flex:1">Masterización</b><span class="switch ${m.enabled ? 'on' : ''}"></span></button>
      <div class="sub" style="margin:8px 0 8px">Estilo</div>
      <div class="mp-list">${Object.entries(MASTER_PRESETS).map(([k, v]) => `
        <button class="mp-opt ${m.preset === k ? 'on' : ''}" data-mp="${k}"><b>${v.label}</b><span>${v.desc}</span></button>`).join('')}
      </div>
      ${rangeField('Intensidad', 'mint', 0, 100, 1, m.intensity, m.intensity + ' %')}
      <div class="sub" style="margin:16px 0 0">Ajuste final de tono (opcional)</div>
      ${rangeField('Graves · bajo y bombo', 'mlow', -6, 6, 0.5, m.low, (m.low > 0 ? '+' : '') + m.low + ' dB')}
      ${rangeField('Medios · la voz', 'mmid', -6, 6, 0.5, m.mid, (m.mid > 0 ? '+' : '') + m.mid + ' dB')}
      ${rangeField('Agudos · el brillo', 'mhigh', -6, 6, 0.5, m.high, (m.high > 0 ? '+' : '') + m.high + ' dB')}
    </div>
    <div class="sheet-foot"><button class="btn primary" data-a="compare" style="width:100%">${icon('ic-volume', 'sm')}Comparar antes y después</button></div>`;
    const db = (v) => (v > 0 ? '+' : '') + v + ' dB';
    const live = (fn) => (v) => { const out = fn(v); engine.setMastering(m); return out; };
    bindRanges(el, {
      mint: live((v) => { m.intensity = v; if (!m.enabled) { m.enabled = true; refreshMasterSwitch(el, m); } return v + ' %'; }),
      mlow: live((v) => { m.low = v; return db(v); }),
      mmid: live((v) => { m.mid = v; return db(v); }),
      mhigh: live((v) => { m.high = v; return db(v); }),
    });
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      if (e.target.closest('[data-a="compare"]')) return compareSheet();
      const opt = e.target.closest('[data-mp]');
      if (opt) {
        commit(() => { m.preset = opt.dataset.mp; m.enabled = true; }, { restart: false });
        engine.setMastering(m); paintMasterBtn(); return refreshSheet();
      }
      if (e.target.closest('[data-a="toggle"]')) {
        commit(() => { m.enabled = !m.enabled; }, { restart: false });
        engine.setMastering(m); paintMasterBtn(); refreshSheet();
        toast(m.enabled ? `Master: ${MASTER_PRESETS[m.preset].label} ✨` : 'Master apagado (sonido original)');
      }
    };
  });
}
function refreshMasterSwitch(el, m) { el.querySelector('[data-a="toggle"] .switch')?.classList.toggle('on', m.enabled); paintMasterBtn(); }
$('#tb-master').addEventListener('click', masterSheet);

// ---------- Antes y después (al mismo volumen) ----------
let comparing = null;
async function compareSheet() {
  const p = S.project, ways = opciones(p);
  if (S.recording) return;
  if (!projectEnd(p)) return toast('Primero agrega audio a tus pistas');
  if (!ways.length) return toast('Todavía no hay nada que comparar: enciende el master o pon un efecto');
  if (engine.playing) stopPlayback();
  const at = engine.position, c = new Comparador(engine);
  let way = ways[0];
  const prepare = async (w) => {
    const done = busy('Preparando las dos versiones…');
    try {
      const ok = await c.preparar(p, w, at);
      if (!ok) toast('Ese pedazo está en silencio: pon la línea blanca donde suene la canción');
      return ok;
    } catch (err) { console.error(err); toast('No se pudo preparar la comparación'); return false; } finally { done(); }
  };
  if (!(await prepare(way)) || S.project !== p) return;
  let frame = 0;
  const tellPhone = () => engine.onstate && engine.onstate(c.sonando);
  openSheet((el) => {
    const d = c.diferencia, near = Math.abs(d) < 0.5;
    const names = { todo: 'Efectos y master', master: 'Solo el master' };
    el.innerHTML = sheetHead('Antes y después') + `<div class="sheet-body">
      ${ways.length > 1 ? `<div class="cmp-ways">${ways.map((w) => `<button class="${w === way ? 'on' : ''}" data-way="${w}" aria-pressed="${w === way}">${names[w]}</button>`).join('')}</div>` : ''}
      <div class="cmp-ab">
        <button data-ab="antes"><b>Antes</b><span>${way === 'todo' ? (ways.length > 1 || p.mastering?.enabled ? 'Sin efectos ni master' : 'Sin efectos') : 'Sin master'}</span></button>
        <button data-ab="despues"><b>Después</b><span>Como está ahora</span></button>
      </div>
      <div class="cmp-play"><button class="icon-btn" data-a="play" aria-label="Reproducir o pausar">${icon('ic-play')}</button>
        <div class="cmp-line"><i></i></div><span class="hint">${fmtTime(c.desde)} a ${fmtTime(c.desde + c.largo)}</span></div>
      <button class="sheet-item" data-a="match" role="switch" aria-checked="${c.parejo}"><b style="flex:1">Mismo volumen</b><span class="switch ${c.parejo ? 'on' : ''}"></span></button>
      <p class="sub" data-note style="margin:4px 0 0;line-height:1.5"></p>
      <p class="sub" style="margin:10px 0 0;line-height:1.5">Para comparar otra parte, cierra, mueve la línea blanca y vuelve a entrar.</p>
    </div>`;
    const paint = () => {
      el.querySelectorAll('[data-ab]').forEach((b) => { const on = b.dataset.ab === c.cual; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      el.querySelector('[data-a="play"] use').setAttribute('href', c.sonando ? '#ic-pause' : '#ic-play');
      const sw = el.querySelector('[data-a="match"]'); sw.setAttribute('aria-checked', c.parejo); sw.querySelector('.switch').classList.toggle('on', c.parejo);
      const says = near ? 'Las dos suenan casi igual de fuerte.' : `«Después» suena ${Math.abs(d).toFixed(1)} dB más ${d > 0 ? 'fuerte' : 'bajito'}.`;
      el.querySelector('[data-note]').textContent = says + (near ? '' : c.parejo ? ' Aquí ya están parejas, para que elijas por cómo suena y no por el volumen.' : ' Así la oyes con su volumen real, y lo más fuerte suele parecer mejor.');
    };
    const bar = el.querySelector('.cmp-line i');
    const run = () => { bar.style.transform = `scaleX(${c.avance / c.largo})`; if (c.sonando) frame = requestAnimationFrame(run); };
    const play = (on) => { if (on === c.sonando) return; on ? c.tocar() : c.parar(); cancelAnimationFrame(frame); paint(); run(); tellPhone(); };
    comparing = { get playing() { return c.sonando; }, play, position: () => c.desde + c.avance };
    paint(); run();
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const ab = e.target.closest('[data-ab]'); if (ab) { c.elegir(ab.dataset.ab); play(true); return paint(); }
      const w = e.target.closest('[data-way]');
      if (w && w.dataset.way !== way) {
        const was = c.sonando; play(false);
        const mine = comparing;
        if (await prepare(w.dataset.way) && comparing === mine) { way = w.dataset.way; refreshSheet(); if (was) comparing.play(true); }
        return;
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'play') play(!c.sonando);
      if (a === 'match') { c.emparejar(!c.parejo); paint(); }
    };
  });
  sheetLeave = () => { const was = c.sonando; comparing = null; c.parar(); cancelAnimationFrame(frame); if (was) tellPhone(); };
}

// ---------- Menú del proyecto ----------
/**
 * Calibrar con tus oídos: suenan clics y tocas el círculo cada vez que oyes uno. Con eso se mide cuánto
 * tarda DE VERDAD tu celular (o tu bocina) en sonar, y la línea blanca se ajusta para ir exacta con lo que
 * escuchas. Algunos celulares (y la app instalada) informan mal su retraso; esto lo corrige.
 */
function calibrateSync() {
  if (engine.playing) stopPlayback();
  const ctx = engine.ensure();
  const N = 20, GAP = 0.7, SKIP = 4;
  let t0 = 0, taps = [], running = false, timer = 0;
  openSheet((el) => {
    el.innerHTML = sheetHead('Calibrar sincronía') + `<div class="sheet-body calib">
      <div class="sub">${outRoute.key !== 'default' ? `Calibrando: <b>${esc(routeLabel())}</b>. ` : 'Usa la bocina o audífonos con los que trabajas. '} Toca el círculo <b>justo cuando escuches</b> cada clic (sin adelantarte). Son ${N} clics.</div>
      <button class="calib-pad" id="calib-pad" aria-label="Tocar al escuchar el clic"><b id="calib-n">Empezar</b><small id="calib-sub">toca para iniciar</small></button>
      <div class="sub" id="calib-res" style="text-align:center;min-height:40px"></div>
    </div>`;
    const pad = el.querySelector('#calib-pad');
    const start = async () => {
      try { await ctx.resume(); } catch (e) {}
      taps = []; running = true;
      t0 = ctx.currentTime + 1.0;
      for (let i = 0; i < N; i++) {
        const at = t0 + i * GAP;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = i % 4 === 0 ? 1500 : 1000;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.7, at + 0.002); g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
        o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + 0.06);
      }
      el.querySelector('#calib-n').textContent = '0';
      el.querySelector('#calib-sub').textContent = `de ${N} clics`;
      el.querySelector('#calib-res').textContent = '';
      timer = setTimeout(finish, (1.0 + N * GAP + 0.8) * 1000);
    };
    const finish = () => {
      running = false; clearTimeout(timer);
      // a qué clic corresponde cada toque (el más cercano), sin los primeros 4 (para agarrar el ritmo)
      const d = taps.map((t) => { const k = Math.round((t - t0) / GAP); return { k, d: t - (t0 + k * GAP) }; })
        .filter((x) => x.k >= SKIP && x.k < N && x.d > -0.2 && x.d < 0.6).map((x) => x.d).sort((a, b) => a - b);
      const res = el.querySelector('#calib-res');
      el.querySelector('#calib-n').textContent = 'Otra vez';
      el.querySelector('#calib-sub').textContent = 'toca para repetir';
      if (d.length < 8) { res.innerHTML = 'Faltaron toques. Inténtalo otra vez, tocando en cada clic.'; return; }
      const med = d[d.length >> 1], spread = d[Math.floor(d.length * 0.8)] - d[Math.floor(d.length * 0.2)];
      if (spread > 0.12) { res.innerHTML = 'Los toques variaron mucho. Inténtalo otra vez, con calma, en cada clic.'; return; }
      const measured = Math.round(med * 1000);
      const reported = Math.round(engine.reportedLatency() * 1000);
      const sync = clamp(Math.round((measured - reported) / 5) * 5, -400, 600);
      setRouteSync(sync, measured);
      res.innerHTML = `${outRoute.key !== 'default' ? `<b>${esc(routeLabel())}</b>: ` : ''}Tu sonido tarda <b>${measured} ms</b> en llegar a tus oídos (el celular decía ${reported} ms).<br>Listo: la línea blanca ya va al tiempo de lo que escuchas ✅`;
      tapFeedback();
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!running) { start(); return; }
      // momento del toque en el reloj del audio (con la hora exacta del toque, no la de ahora)
      const t = ctx.currentTime + (e.timeStamp - performance.now()) / 1000;
      taps.push(t);
      pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
      el.querySelector('#calib-n').textContent = String(Math.min(N, taps.length));
      if (taps.length >= N) setTimeout(finish, 300);
    });
    el.onclick = (e) => { if (e.target.closest('[data-x]')) { running = false; clearTimeout(timer); closeSheet(); } };
  });
}
/**
 * Calibración AUTOMÁTICA: suenan unos chirridos y el micrófono del celular los escucha. Se mide la vuelta
 * completa (salida + micrófono) y se le resta lo que tarda el micrófono, que se aprende con la bocina.
 */
function autoCalibrate() {
  if (engine.playing) stopPlayback();
  const ctx = engine.ensure();
  const bt = outRoute.type === 'bluetooth', head = bt || outRoute.type === 'wired' || outRoute.type === 'usb';
  let busy = false;
  openSheet((el) => {
    el.innerHTML = sheetHead('Calibrar automático 🎙️') + `<div class="sheet-body calib">
      <div class="sub">${outRoute.key !== 'default' ? `Calibrando: <b>${esc(routeLabel())}</b>.<br>` : ''}${head
        ? 'Sube el volumen, ponte en un lugar callado y <b>pega un audífono al micrófono de abajo del celular</b>. Van a sonar 8 chirridos cortos y yo solito mido el retraso.'
        : 'Sube el volumen y deja el celular quieto en un lugar callado. Van a sonar 8 chirridos cortos y yo solito mido el retraso.'}</div>
      <button class="calib-pad" id="ac-go" aria-label="Empezar calibración automática"><b id="ac-n">Empezar</b><small id="ac-sub">toca para iniciar</small></button>
      <div class="ac-bar"><i id="ac-bar"></i></div>
      <div class="sub" id="ac-res" style="text-align:center;min-height:44px"></div>
      <button class="chip-btn" data-a="ac-taps" style="width:100%;justify-content:center;height:44px">Mejor con toques</button>
    </div>`;
    const go = el.querySelector('#ac-go'), res = el.querySelector('#ac-res'), bar = el.querySelector('#ac-bar');
    go.addEventListener('click', async () => {
      if (busy) return; busy = true;
      res.textContent = ''; el.querySelector('#ac-n').textContent = 'Escuchando…'; el.querySelector('#ac-sub').textContent = 'no hagas ruido';
      try {
        const m = await measureLoop(ctx, (f) => { bar.style.width = (f * 100).toFixed(0) + '%'; }, native.isApp() ? native.normalAudio : null);
        const reported = Math.round(engine.reportedLatency() * 1000);
        const by = S.settings.syncBy || {};
        let mic;
        if (!head) {
          // Con la bocina: lo que tarda en sonar lo sabe Android (más lo que hayas calibrado con toques),
          // así que de aquí se aprende lo que tarda el micrófono, para usarlo después con los audífonos.
          const spkSync = S.settings.syncMs || 0;
          const guess = m.loopMs - (reported + spkSync);
          if (guess >= 0 && guess < 150) { mic = S.settings.micInMs = Math.round(guess); saveSettings(); }
          else mic = m.inMs ?? 15;
        } else mic = S.settings.micInMs ?? m.inMs ?? 20;
        const out = Math.max(0, m.loopMs - mic);
        const sync = clamp(Math.round((out - reported) / 5) * 5, -400, 600);
        setRouteSync(sync, Math.round(out));
        res.innerHTML = `Tu sonido tarda <b>${Math.round(out)} ms</b> en llegar a tus oídos (el celular decía ${reported} ms).<br>Listo: la línea blanca ya va al tiempo ✅ <small style="opacity:.6">(${m.hits}/8 chirridos, ±${m.spread} ms)</small>` + modeNote(m.mode)
          + (head && S.settings.micInMs == null ? '<br><small style="opacity:.7">Tip: haz esta misma calibración una vez con la bocina (sin audífonos) y la de los audífonos sale aún más exacta.</small>' : '');
        tapFeedback();
      } catch (e) {
        res.innerHTML = esc(e.message || 'No se pudo medir. Inténtalo otra vez.') + modeNote(e.mode);
      }
      busy = false; bar.style.width = '0%';
      el.querySelector('#ac-n').textContent = 'Otra vez'; el.querySelector('#ac-sub').textContent = 'toca para repetir';
    });
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      if (e.target.closest('[data-a="ac-taps"]')) { closeSheet(); setTimeout(calibrateSync, 250); }
    };
  });
}
/** Notita para saber si Android puso "modo llamada" al abrir el micrófono (ayuda a encontrar fallas). */
function modeNote(m) {
  if (!m || m.modeBefore == null || (m.modeBefore === 0 && !m.scoBefore)) return '';
  return `<br><small style="opacity:.6">Android había puesto modo llamada (${m.modeBefore}${m.scoBefore ? ', SCO' : ''}) → lo regresé a música (${m.mode}).</small>`;
}
/** Números de la línea blanca: si se vuelve a trabar, Abraham le saca captura a esto y se ve la causa. */
function lineDiagSheet() {
  const c = engine.ensure();
  const paint = (el) => {
    const d = engine.diag, ts = c.getOutputTimestamp ? c.getOutputTimestamp() : {};
    const row = (k, v) => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #222"><span>${k}</span><b style="font-variant-numeric:tabular-nums">${v}</b></div>`;
    el.querySelector('#ld').innerHTML = row('Versión', VERSION) + row('Sonando', engine.playing ? 'sí' : 'no')
      + row('Línea / audio', `${engine.visualPosition().toFixed(2)} s / ${engine.position.toFixed(2)} s`)
      + row('Reloj del audio', c.currentTime.toFixed(2) + ' s') + row('Estado del audio', c.state)
      + row('Retraso que dice Android', `${Math.round((c.outputLatency || 0) * 1000)} + ${Math.round((c.baseLatency || 0) * 1000)} ms`)
      + row('Medida de salida', `${(ts.contextTime || 0).toFixed(2)} s · hace ${Math.round(performance.now() - (ts.performanceTime || 0))} ms`)
      + row('Sincronía', `${engine.syncMs || 0} ms · ${esc(routeLabel())}`)
      + row('Cuadros perdidos (vigilante)', lineDiag.stalls) + row('Medidas raras descartadas', d.badTs)
      + row('Retraso absurdo', d.badLat ? `${d.badLat} (${d.lastBadLat})` : 0) + row('Línea rescatada', d.frozen)
      + row('Errores', lineDiag.errors ? `${lineDiag.errors}: ${esc(lineDiag.lastError)}` : 0);
  };
  openSheet((el) => {
    el.innerHTML = sheetHead('Diagnóstico de la línea') + `<div class="sheet-body"><div class="sub">Si la línea blanca se traba, abre esto <b>mientras suena</b> y mándame captura 📸</div><div id="ld" style="font-size:14px"></div></div>`;
    paint(el);
    const iv = setInterval(() => { if (!el.isConnected) return clearInterval(iv); paint(el); }, 300);
    el.onclick = (e) => { if (e.target.closest('[data-x]')) closeSheet(); };
  });
}
function syncLabel(v) { return v === 0 ? 'Automático' : (v > 0 ? `línea ${v} ms más lenta` : `línea ${-v} ms más rápida`); }
function projectSheet() {
  openSheet((el) => {
    const p = S.project;
    el.innerHTML = sheetHead('Proyecto') + `<div class="sheet-body">
      <button class="sheet-item" data-a="rename">${icon('ic-edit')}Renombrar<span class="hint">${esc(p.title)}</span></button>
      <button class="sheet-item" data-a="bpm">${icon('ic-timer')}Tempo<span class="hint">${p.bpm} BPM</span></button>
      <button class="sheet-item" data-a="tonocancion">${icon('ic-note')}Tono y velocidad de la canción<span class="hint">todas las pistas</span></button>
      <button class="sheet-item" data-a="metro">${icon('ic-timer')}Metrónomo<span class="switch ${S.settings.metronome ? 'on' : ''}" style="margin-left:auto"></span></button>
      <button class="sheet-item" data-a="snap">${icon('ic-tune')}Ajustar a la cuadrícula<span class="switch ${S.settings.snap ? 'on' : ''}" style="margin-left:auto"></span></button>
      ${rangeField('Compensar retraso al grabar', 'lat', 0, 400, 5, S.settings.latencyMs, S.settings.latencyMs + ' ms')}
      <div class="sub" style="margin:-4px 0 10px">Si tu voz grabada queda atrasada respecto a la pista, súbelo poco a poco.</div>
      <button class="sheet-item" data-a="linediag">${icon('ic-metro')}Diagnóstico de la línea<span class="hint">si la línea se traba</span></button>
      <button class="sheet-item" data-a="autocalib">${icon('ic-metro')}Calibrar automático 🎙️<span class="hint">5 segundos</span></button>
      <button class="sheet-item" data-a="calib">${icon('ic-metro')}Calibrar sincronía con tus oídos<span class="hint">${S.settings.calibMs != null ? `medido: ${S.settings.calibMs} ms` : '20 segundos'}</span></button>
      ${outRoute.key !== 'default' ? `<div class="sub" style="margin:4px 0 -2px">Sonando por: <b>${esc(routeLabel())}</b> (cada aparato guarda su propia sincronía)</div>` : ''}
      ${rangeField('Sincronía: línea blanca y sonido', 'sync', -400, 600, 5, S.settings.syncMs || 0, syncLabel(S.settings.syncMs || 0))}
      <div class="sub" style="margin:-4px 0 10px">Dale play y muévelo: si la línea pasa por la onda <b>antes</b> de que se escuche, súbelo (con audífonos Bluetooth casi siempre hace falta). Si se escucha antes, bájalo.${engine.ctx ? ` Tu celular dice que tarda <b>${Math.round(((engine.ctx.baseLatency || 0) + (engine.ctx.outputLatency || 0)) * 1000)} ms</b> en sonar (ya está compensado).` : ''}</div>
      <button class="sheet-item" data-a="master">${icon('ic-sparkle')}Masterizar (pulida final)<span class="hint">${p.mastering && p.mastering.enabled ? 'Encendido' : 'Apagado'}</span></button>
      <button class="sheet-item" data-a="compare">${icon('ic-volume')}Antes y después<span class="hint">al mismo volumen</span></button>
      <button class="sheet-item" data-a="automix">${icon('ic-sparkle')}Mezcla automática</button>
      <button class="sheet-item" data-a="level">${icon('ic-sparkle')}Nivelar volumen de las pistas</button>
      <button class="sheet-item" data-a="trans">${icon('ic-wave')}Agregar transición<span class="hint">subida, golpe…</span></button>
      <button class="sheet-item" data-a="export">${icon('ic-download')}Exportar canción (WAV)</button>
      <button class="sheet-item" data-a="sync">${icon('ic-cloud-up')}Claude ve mis proyectos<span class="hint">${cloudText()[0]}</span></button>
      <div class="sub" style="text-align:center;padding:14px 0 4px">Arcadia v${VERSION}</div>
    </div>`;
    const sy = el.querySelector('[data-range="sync"]');
    sy.addEventListener('input', () => { setRouteSync(+sy.value); el.querySelector('[data-show="sync"]').textContent = syncLabel(+sy.value); });
    const lat = el.querySelector('[data-range="lat"]');
    lat.addEventListener('input', () => { S.settings.latencyMs = +lat.value; el.querySelector('[data-show="lat"]').textContent = lat.value + ' ms'; saveSettings(); });
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'rename') { const t = await dialog({ title: 'Renombrar proyecto', value: p.title, ok: 'Guardar' }); if (t) commit(() => { p.title = t; }, { restart: false }); refreshSheet(); }
      if (a === 'bpm') {
        const v = await dialog({ title: 'Tempo (BPM)', value: String(p.bpm), type: 'number', ok: 'Guardar' });
        const n = Math.round(Number(v));
        if (v && n >= 40 && n <= 240) commit(() => { p.bpm = n; }, { restart: false });
        else if (v) toast('Escribe un tempo entre 40 y 240');
        refreshSheet();
      }
      if (a === 'tonocancion') songPitchSheet();
      if (a === 'calib') { closeSheet(); calibrateSync(); return; }
      if (a === 'autocalib') { closeSheet(); autoCalibrate(); return; }
      if (a === 'linediag') { closeSheet(); lineDiagSheet(); return; }
      if (a === 'metro') { S.settings.metronome = engine.metronome = !S.settings.metronome; saveSettings(); refreshSheet(); if (engine.playing) startPlayback(); }
      if (a === 'snap') { S.settings.snap = !S.settings.snap; saveSettings(); refreshSheet(); }
      if (a === 'export') { closeSheet(); exportSong(); }
      if (a === 'level') levelSheet();
      if (a === 'trans') transitionSheet();
      if (a === 'master') masterSheet();
      if (a === 'compare') compareSheet();
      if (a === 'automix') autoMixSheet();
      if (a === 'sync') cloudSheet();
    };
  });
}
$('#menu').addEventListener('click', projectSheet);
$('#title-btn').addEventListener('click', projectSheet);
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);

// =====================================================================
// Importar, grabar y exportar
// =====================================================================
let importTarget = null;
function pickFiles(trackId) { importTarget = trackId; $('#file-input').value = ''; $('#file-input').click(); }
$('#import-btn').addEventListener('click', () => pickFiles(null));

/** ¿Es un video? (MP4, MOV, WebM…) — de esos solo se toma el sonido. */
const isVideo = (f) => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name);
/** Del video se guarda solo el audio (WAV): ocupa mucho menos que el video y carga más rápido. */
function audioOnlyBlob(buf) {
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > peak) peak = v; } }
  return new Blob([peak > 1 ? encodeWavFloat(buf) : encodeWav(buf)], { type: 'audio/wav' }); // si pasa de 0 dB, sin recortarlo
}

function guessType(name) {
  const n = name.toLowerCase();
  if (/coro|choir|backing|harmon/.test(n)) return 'CHOIR';
  if (/voz|vocal|voice|acapella|lead/.test(n)) return 'VOCAL';
  if (/drum|bater|perc|kick|snare/.test(n)) return 'DRUMS';
  if (/bass|bajo|808/.test(n)) return 'BASS';
  if (/inst|beat|music|pista|track/.test(n)) return 'INSTRUMENTAL';
  return 'OTHER';
}

$('#file-input').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  const vids = files.filter(isVideo).length;
  const done = busy(files.length > 1 ? `Importando ${files.length} pistas…` : vids ? 'Sacando el audio del video…' : 'Importando audio…');
  const target = importTarget && findTrack(importTarget);
  const added = [], failed = [];
  try {
    for (const file of files) {
      const audioId = uid();
      const video = isVideo(file);
      let buf;
      try { buf = await engine.addBuffer(audioId, await file.arrayBuffer()); }
      catch (err) { console.error(err); failed.push(file.name); continue; }
      if (video) {
        const name = file.name.replace(/\.[^.]+$/, '') + '.wav';
        await store.saveAudio(audioId, audioOnlyBlob(buf), name);
      } else await store.saveAudio(audioId, file, file.name);
      const name = file.name.replace(/\.[^.]+$/, '');
      added.push({ name, audioId, length: buf.duration });
    }
    if (!added.length) throw new Error('nada');
    commit((p) => {
      added.forEach((a, i) => {
        const region = { id: uid(), name: a.name, audioId: a.audioId, start: target ? engine.position : 0, offset: 0, length: a.length };
        if (target && i === 0) { target.regions.push(region); return; }
        const t = makeTrack(p, guessType(a.name), a.name.slice(0, 40));
        t.regions.push(region);
        p.tracks.push(t);
      });
    });
    if (failed.length) toast(`Listo ${added.length} ✨ · No se pudo leer: ${failed.join(', ')}`);
    else toast(added.length > 1 ? `${added.length} pistas importadas ✨` : vids ? 'Audio sacado del video ✨' : 'Audio importado ✨');
  } catch (err) {
    console.error(err);
    toast(vids ? 'No se pudo sacar el audio: ¿el video tiene sonido?' : 'No se pudo leer ese archivo de audio');
  } finally {
    done();
  }
});

async function toggleRecord() {
  if (S.recording) {
    const rec = S.recording;
    S.recording = null;
    $('#record').classList.remove('on');
    const blob = await engine.stopRecording();
    stopPlayback();
    if (!blob || !blob.size) { renderStudio(); return toast('No se grabó audio'); }
    const done = busy('Guardando toma…');
    try {
      const audioId = uid();
      const buf = await engine.addBuffer(audioId, await blob.arrayBuffer());
      await store.saveAudio(audioId, blob, 'grabacion');
      const lat = S.settings.latencyMs / 1000 + engine.recordLatency();
      const t = findTrack(rec.trackId);
      const n = t.regions.length + 1;
      commit(() => {
        t.regions.push({ id: uid(), name: `Toma ${n}`, audioId, start: rec.start, offset: Math.min(lat + 0.06, buf.duration / 2), length: Math.max(0.1, buf.duration - lat - 0.06) });
      }, { restart: false });
      toast('¡Toma guardada! 🎙️');
    } catch (err) {
      console.error(err); toast('No se pudo guardar la grabación'); renderStudio();
    } finally { done(); }
    return;
  }
  // Empezar a grabar
  let t = findTrack(S.sel.trackId);
  if (!t) {
    t = makeTrack(S.project, 'VOCAL');
    commit((p) => { p.tracks.push(t); }, { restart: false });
    S.sel = { trackId: t.id, regionId: null };
  }
  try {
    if (engine.playing) stopPlayback();
    await engine.ready();
    await engine.loadProject(S.project);
    await engine.startRecording();
  } catch (err) {
    console.error(err);
    return toast('No se pudo usar el micrófono. Revisa los permisos del navegador.');
  }
  S.recording = { trackId: t.id, start: engine.position };
  $('#record').classList.add('on');
  renderStudio();
  startPlayback();
}
$('#record').addEventListener('click', toggleRecord);

// ---------- Exportar: audio WAV o video MP4 con imagen ----------
const LOGO_URL = './img/logo.jpg';
const COVER_ID = 'cover:default';
/** Imagen predeterminada: la que elegiste, o tu logo si no has elegido ninguna. */
async function defaultCover() {
  try { const rec = await store.loadAudio(COVER_ID); if (rec?.blob) return { blob: rec.blob, custom: true }; } catch (e) {}
  const res = await fetch(LOGO_URL);
  return { blob: await res.blob(), custom: false };
}
function cleanName(ext) { return `${S.project.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'Arcadia'}.${ext}`; }

async function exportSong() {
  if (!projectEnd(S.project)) return toast('Agrega audio antes de exportar');
  if (engine.playing) stopPlayback();
  openSheet((el) => {
    el.innerHTML = sheetHead('Exportar canción') + `<div class="sheet-body">
      <button class="sheet-item" data-a="wav">${icon('ic-download')}<span>Audio WAV<small>La mejor calidad, sin imagen</small></span></button>
      <button class="sheet-item" data-a="mp4">${icon('ic-film')}<span>Video MP4 con imagen<small>Para Instagram, WhatsApp, YouTube…</small></span></button>
    </div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'wav') exportWavFlow();
      if (a === 'mp4') coverSheet();
    };
  });
}

async function exportWavFlow() {
  closeSheet();
  const done = busy('Mezclando tu canción…');
  try {
    const blob = await engine.exportWav(S.project);
    done();
    resultSheet(blob, cleanName('wav'), 'audio/wav', 'WAV');
  } catch (err) {
    console.error(err); done(); toast('No se pudo exportar la canción');
  }
}

/** Elegir la imagen del video: la predeterminada (tu logo) u otra. */
async function coverSheet() {
  if (!videoSupported()) return toast('Este navegador no puede crear video. Actualiza Chrome.');
  const def = await defaultCover();
  let chosen = def.blob, isOther = false, saveDefault = false;
  let url = URL.createObjectURL(chosen);
  const render = (el) => {
    el.innerHTML = sheetHead('Imagen del video') + `<div class="sheet-body">
      <div class="cover-prev"><img src="${url}" alt="Imagen del video"></div>
      <div class="sub cover-note">${isOther ? 'Imagen nueva' : (def.custom ? 'Tu imagen predeterminada' : 'Tu logo (imagen predeterminada)')}</div>
      <button class="sheet-item" data-a="pick">${icon('ic-image')}Elegir otra imagen</button>
      ${isOther ? `<label class="sheet-item cover-check"><input type="checkbox" data-a="save" ${saveDefault ? 'checked' : ''}> Usarla como predeterminada desde ahora</label>` : ''}
      ${!isOther && def.custom ? `<button class="sheet-item" data-a="logo">${icon('ic-undo')}Volver a mi logo</button>` : ''}
      <div class="sheet-foot"><button class="btn primary" data-a="go">Crear video MP4</button></div>
    </div>`;
  };
  openSheet((el) => {
    render(el);
    el.onchange = (e) => { if (e.target.matches('[data-a="save"]')) saveDefault = e.target.checked; };
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) { URL.revokeObjectURL(url); return closeSheet(); }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'pick') {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          URL.revokeObjectURL(url);
          chosen = f; isOther = true; saveDefault = true; url = URL.createObjectURL(f);
          render(el);
        };
        inp.click();
      }
      if (a === 'logo') {
        try { await store.saveAudio(COVER_ID, null, 'logo'); } catch (err) {}
        const res = await fetch(LOGO_URL); chosen = await res.blob();
        def.custom = false; URL.revokeObjectURL(url); url = URL.createObjectURL(chosen);
        render(el); toast('Listo: tu logo vuelve a ser la imagen predeterminada');
      }
      if (a === 'go') {
        if (isOther && saveDefault) { try { await store.saveAudio(COVER_ID, chosen, 'portada'); } catch (err) {} }
        URL.revokeObjectURL(url);
        exportMp4Flow(chosen);
      }
    };
  });
}

async function exportMp4Flow(imageBlob) {
  closeSheet();
  const done = busy('Mezclando tu canción…');
  const say = (t) => { const b = document.querySelector('.busy > div'); if (b) b.lastChild.textContent = t; };
  try {
    const img = await createImageBitmap(imageBlob);
    const mix = await engine.renderMix(S.project, 48000);
    say('Creando el video… 0 %');
    const { blob, audioCodec } = await makeMp4(mix, img, (p) => say(`Creando el video… ${Math.round(p * 100)} %`));
    img.close?.();
    done();
    if (audioCodec !== 'aac') console.warn('Audio en Opus: este navegador no tiene AAC');
    resultSheet(blob, cleanName('mp4'), 'video/mp4', 'MP4');
  } catch (err) {
    console.error(err); done(); toast('No se pudo crear el video: ' + (err.message || err));
  }
}

/** En la app: guarda en Descargas › Arcadia o abre "Compartir" de Android. */
async function saveOrShare(blob, fileName, type, action) {
  const done = busy(action === 'save' ? 'Guardando…' : 'Preparando…');
  try {
    await native.saveFile(blob, fileName, type, action);
    if (action === 'save') toast('Guardado en Descargas › Arcadia ✅');
  } catch (err) {
    console.error(err);
    if (!/cancel/i.test(String(err && err.message))) toast('No se pudo guardar el archivo');
  } finally { done(); }
}
/** Descarga normal (Chrome) o guardar en Descargas (app). */
function downloadBlob(blob, fileName, type) {
  if (native.isApp()) return saveOrShare(blob, fileName, type, 'save');
  const u = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = u; link.download = fileName; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

function resultSheet(blob, fileName, type, kind) {
  const file = new File([blob], fileName, { type });
  const app = native.isApp();
  const canShare = app || (navigator.canShare && navigator.canShare({ files: [file] }));
  openSheet((el) => {
    el.innerHTML = sheetHead('Tu canción está lista 🎉') + `<div class="sheet-body">
      <div class="sub" style="margin-bottom:8px">${esc(fileName)} · ${(blob.size / 1048576).toFixed(1)} MB</div>
      <button class="sheet-item" data-a="dl">${icon('ic-download')}${app ? 'Guardar en Descargas' : 'Descargar ' + kind}</button>
      ${canShare ? `<button class="sheet-item" data-a="share">${icon('ic-share')}Compartir (WhatsApp, Drive…)</button>` : ''}
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (app && (a === 'dl' || a === 'share')) return saveOrShare(blob, fileName, type, a === 'dl' ? 'save' : 'share');
      if (a === 'dl') {
        const u = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = u; link.download = fileName; document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(u), 60000);
      }
      if (a === 'share') { try { await navigator.share({ files: [file], title: S.project.title }); } catch (err) {} }
    };
  });
}

// =====================================================================
// Navegación (con #, así el botón "atrás" del cel funciona)
// =====================================================================
async function openProject(p) {
  player.hide();
  S.project = p;
  S.sel = { trackId: null, regionId: null };
  S.cut = null;
  S.undo = []; S.redo = [];
  toggleMixer(false, false);
  engine.startPos = 0;
  engine.chains.forEach((c) => { try { c.vol.disconnect(); c.pan.disconnect(); } catch (e) {} });
  engine.chains.clear();
  engine.setMasterVolume(p.masterVolume ?? 1);
  $('#library').classList.add('hidden');
  $('#studio').classList.remove('hidden');
  renderStudio();
  $('#timeline').scrollLeft = 0;
  await engine.loadProject(p);
  if (S.project === p) renderStudio();
}

// =====================================================================
// Recibir pistas desde Abraham CT Music ("Mandar a Arcadia")
// =====================================================================
// Solo se aceptan pistas que vengan de tu página (nadie más puede mandarte archivos por este link).
const TRUSTED_SOURCES = [inbox.QUIMERA];
let incoming = null;
function takeIncoming() {
  const m = location.hash.match(/^#recibir=(.+)$/);
  if (!m) return false;
  // Se borra del historial de inmediato: el link trae el permiso para bajar la pista.
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const d = JSON.parse(decodeURIComponent(m[1]));
    const u = new URL(d.u);
    if (!TRUSTED_SOURCES.includes(u.origin)) throw new Error('origen no permitido');
    if (d.bandeja) { inbox.link(String(d.bandeja)); incoming = { inbox: true }; return true; }
    incoming = { url: u.href, name: String(d.n || 'Pista').replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 80), from: String(d.de || 'Abraham CT Music').slice(0, 40) };
  } catch (err) {
    console.warn('Link de envío inválido', err);
    incoming = null;
    toast('Ese link de envío no es válido');
  }
  return true;
}

function sendSheet() {
  if (!incoming) return;
  const item = incoming;
  const list = S.projects.filter((p) => !p.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  let showAll = false, creating = false;
  const row = (p) => `<button class="sheet-item send-proj" data-pid="${esc(p.id)}">
      <i class="send-dot" style="background:${p.color || '#888'}"></i>
      <span>${esc(p.title)}<small>${p.tracks.length} ${p.tracks.length === 1 ? 'pista' : 'pistas'} · ${timeAgo(p.updatedAt)}</small></span></button>`;
  const render = (el) => {
    const shown = showAll ? list : list.slice(0, 3);
    el.innerHTML = sheetHead('¿A qué proyecto mandar?') + `<div class="sheet-body">
      <div class="send-item">${icon('ic-wave')}<span>${esc(item.name)}<small>De ${esc(item.from)}</small></span></div>
      ${creating ? `<div class="send-new">
          <input class="text-input" id="send-title" maxlength="60" placeholder="Nombre del proyecto nuevo" autocomplete="off">
          <button class="btn primary" data-a="create">Crear</button>
        </div>`
      : `<button class="sheet-item send-create" data-a="new">${icon('ic-add')}Crear proyecto</button>`}
      ${list.length ? `<div class="send-label">${showAll ? 'Todos tus proyectos' : 'Recientes'}</div>
        <div class="send-list${showAll ? ' all' : ''}">${shown.map(row).join('')}</div>` : '<div class="sub">Todavía no tienes proyectos: crea uno.</div>'}
      ${!showAll && list.length > 3 ? `<button class="btn ghost send-more" data-a="all">Mostrar todos (${list.length})</button>` : ''}
    </div>`;
    if (creating) setTimeout(() => el.querySelector('#send-title')?.focus(), 60);
  };
  openSheet((el) => {
    render(el);
    el.onkeydown = (e) => { if (e.key === 'Enter' && e.target.id === 'send-title') el.querySelector('[data-a="create"]').click(); };
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) { incoming = null; return closeSheet(); }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'all') { showAll = true; render(el); return; }
      if (a === 'new') { creating = true; render(el); return; }
      if (a === 'create') {
        const title = (el.querySelector('#send-title').value || '').trim();
        if (!title) { el.querySelector('#send-title').focus(); return toast('Ponle nombre al proyecto'); }
        const p = makeProject(title.slice(0, 60));
        S.projects.unshift(p);
        await store.saveProject(p);
        return deliver(item, p);
      }
      const pid = e.target.closest('[data-pid]')?.dataset.pid;
      if (pid) deliver(item, S.projects.find((p) => p.id === pid));
    };
  });
}

function timeAgo(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'ahorita';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

/** Baja la pista directo de tu página (sin pasar por Descargas) y la mete al proyecto. */
async function deliver(item, project) {
  if (!project) return;
  closeSheet();
  incoming = null;
  const done = busy('Trayendo la pista…');
  const say = (t) => { const b = document.querySelector('.busy > div'); if (b) b.lastChild.textContent = t; };
  try {
    const res = await fetch(item.url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = +res.headers.get('content-length') || 0;
    const reader = res.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      parts.push(value); got += value.length;
      say(total ? `Trayendo la pista… ${Math.round((got / total) * 100)} %` : `Trayendo la pista… ${(got / 1048576).toFixed(1)} MB`);
    }
    const blob = new Blob(parts, { type: res.headers.get('content-type') || 'audio/wav' });
    say('Preparando la pista…');
    const audioId = uid();
    const buf = await engine.addBuffer(audioId, await blob.arrayBuffer());
    await store.saveAudio(audioId, blob, item.name);
    const add = (p) => {
      const t = makeTrack(p, guessType(item.name), item.name.slice(0, 40));
      t.regions.push({ id: uid(), name: item.name, audioId, start: 0, offset: 0, length: buf.duration });
      p.tracks.push(t);
    };
    if (S.project === project) commit(add);
    else { add(project); project.updatedAt = Date.now(); await store.saveProject(project); }
    done();
    if (location.hash !== '#p-' + project.id) location.hash = 'p-' + project.id;
    else renderStudio();
    toast(`«${item.name}» llegó a ${project.title} ✨`);
  } catch (err) {
    console.error(err);
    done();
    toast('No se pudo traer la pista. Revisa tu internet e inténtalo otra vez.');
  }
}

// =====================================================================
// Bandeja de Quimera: proyectos completos que llegan solos
// =====================================================================
const box = { items: [], state: '', at: 0, adding: null, progress: 0 };   // state: '' | 'busy' | 'offline' | 'expired'; adding: id del que está entrando
const boxKey = (p) => `${p.id}@${p.at}`;
// Los que bajaron bien pero no se pudieron guardar (dañados, sin espacio): no se vuelven a bajar solos cada vez que abres.
// Los que ya entraron: si se cortó la red al avisarle a Quimera, no entran dos veces; solo se le vuelve a avisar.
const boxList = (name) => { try { return JSON.parse(localStorage.getItem('arcadia.quimera.' + name) || '[]'); } catch (e) { return []; } };
function mark(name, p, on) { try { localStorage.setItem('arcadia.quimera.' + name, JSON.stringify([...(on ? [boxKey(p)] : []), ...boxList(name).filter((k) => k !== boxKey(p))].slice(0, 50))); } catch (e) {} }
const failed = (p) => boxList('fallidos').includes(boxKey(p));
const setFailed = (p, on) => mark('fallidos', p, on);
const fmtMB = (b) => `${Math.max(1, Math.round(b / 1048576))} MB`;
const boxPct = () => `${Math.round(box.progress * 100)} %`;
/** En la Biblioteca y en silencio: guardar un proyecto nunca pisa lo que editas ni corta lo que oyes. */
const boxFree = () => !S.project && !engine.playing && !player.playing;

function renderInboxBanner() {
  const el = $('#inbox'), bad = box.items.filter(failed).length, now = box.items.find((p) => p.id === box.adding);
  el.classList.toggle('has-new', box.items.length > 0);
  const [t, s] = !inbox.linked() ? ['Quimera', 'Conéctala para que tus proyectos lleguen solos']
    : box.state === 'expired' ? ['Quimera', 'Hay que volver a conectarla']
      : now ? ['Trayendo un proyecto', `${now.title} · ${boxPct()}`]
        : bad ? [bad === 1 ? 'Un proyecto no pudo entrar' : `${bad} proyectos no pudieron entrar`, 'Toca para revisarlo']
          : box.items.length ? ['Proyecto nuevo', `${box.items[0].title} · entra solo`]
            : box.state === 'busy' ? ['Quimera', 'Revisando tu bandeja…']
              : box.state === 'offline' ? ['Quimera', 'Sin conexión. Toca para reintentar']
                : ['Quimera', box.at ? 'Conectada. No hay proyectos nuevos' : 'Conectada. Toca para revisar'];
  el.querySelector('b').textContent = t;
  el.querySelector('span').textContent = s;
}

/** Pregunta por proyectos nuevos. Sola, máximo cada 10 minutos: cada consulta despierta el servidor de Quimera y gasta un poquito. */
async function checkInbox(force) {
  if (!inbox.linked() || box.state === 'busy' || box.adding || (!force && Date.now() - box.at < 10 * 60 * 1000)) return;
  box.state = 'busy'; renderInboxBanner();
  try {
    const all = await inbox.list(), got = boxList('recibidos');
    for (const p of all) if (got.includes(boxKey(p))) inbox.done(p).catch(() => {});
    box.items = all.filter((p) => !got.includes(boxKey(p))); box.state = ''; box.at = Date.now();
  }
  catch (err) { console.warn('Bandeja', err); box.state = err.status === 401 ? 'expired' : 'offline'; if (box.state === 'expired') box.items = []; }
  renderInboxBanner();
}
/** Mete a la Biblioteca todo lo que espera, uno por uno y sin preguntar. */
async function takeInbox() {
  while (inbox.linked() && !box.adding && boxFree()) {
    const item = box.items.find((p) => !failed(p));
    if (!item || !await addFromInbox(item)) return;
  }
}
/** Al abrir o regresar: los proyectos entran solos. */
async function autoInbox() { await checkInbox(false); await takeInbox(); }
async function openInbox() {
  inboxSheet();
  if (!inbox.linked()) return;
  await checkInbox(true);
  if ($('#overlay .inbox-body')) inboxSheet();
  await takeInbox();
}

function inboxSheet() {
  openSheet((el) => {
    const on = inbox.linked() && box.state !== 'expired';
    el.innerHTML = sheetHead(box.items.length ? 'Proyectos nuevos' : 'Quimera') + `<div class="sheet-body inbox-body">
      ${!on ? `<div class="sub inbox-note">${box.state === 'expired' ? 'El permiso ya no sirve. Vuelve a conectar Arcadia desde Quimera.' : 'Conecta Arcadia una sola vez y los proyectos que armes en Quimera entrarán solos.'}</div>
        <ol class="inbox-steps"><li>Abre Quimera y toca tu saldo, arriba.</li><li>Baja hasta «Arcadia» y toca <b>Conectar Arcadia</b>.</li></ol>
        <a class="btn primary inbox-main" href="${inbox.QUIMERA}/" target="_blank" rel="noopener">Abrir Quimera</a>`
    : box.items.length ? box.items.map((p) => `<div class="inbox-item" data-id="${esc(p.id)}">
          <div class="inbox-info"><b>${esc(p.title)}</b><small>${p.tracks.length} ${p.tracks.length === 1 ? 'pista' : 'pistas'} · ${fmtMB(p.bytes)} · ${timeAgo(p.at)}</small><small>${esc(p.tracks.join(', '))}</small></div>
          ${failed(p) ? `<div class="inbox-btns"><button class="btn ghost" data-a="drop">Descartar</button><button class="btn primary" data-a="add">Intentar otra vez</button></div>`
        : `<div class="inbox-bar" role="progressbar" aria-label="Descargando" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><small class="inbox-now" role="status">Entra solo a tu Biblioteca</small>`}
        </div>`).join('')
      : `<div class="sub inbox-note" role="status">${box.state === 'busy' ? 'Revisando tu bandeja…' : box.state === 'offline' ? 'No se pudo conectar con Quimera. Revisa tu internet.' : 'No hay proyectos nuevos. En Quimera, abre una conversión de la Biblioteca y toca «Mandar proyecto a Arcadia».'}</div>
        ${box.state === 'busy' ? '' : '<button class="btn primary inbox-main" data-a="again">Revisar otra vez</button>'}`}
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const btn = e.target.closest('[data-a]'); if (!btn) return;
      if (btn.dataset.a === 'again') return openInbox();
      if (box.adding) return toast('Espera a que termine de entrar el otro proyecto');
      const item = box.items.find((p) => p.id === btn.closest('[data-id]').dataset.id);
      if (!item) return;
      if (btn.dataset.a === 'drop') {
        if (btn.dataset.sure === undefined) { btn.dataset.sure = ''; btn.textContent = '¿Seguro?'; return; }
        try { await inbox.done(item); } catch (err) { return toast('No se pudo descartar. Revisa tu internet.'); }
        setFailed(item, false);
        box.items = box.items.filter((p) => p !== item); renderInboxBanner();
        return box.items.length ? inboxSheet() : closeSheet();
      }
      setFailed(item, false); inboxSheet();
      await takeInbox();
    };
  });
}

/** Pinta el avance donde se vea: en el letrero y, si está abierta, en la hoja. */
function paintInbox(text) {
  renderInboxBanner();
  const row = [...document.querySelectorAll('#overlay .inbox-item')].find((r) => r.dataset.id === box.adding), bar = row?.querySelector('.inbox-bar');
  if (!bar) return;
  bar.firstElementChild.style.transform = `scaleX(${box.progress})`; bar.setAttribute('aria-valuenow', Math.round(box.progress * 100));
  row.querySelector('.inbox-now').textContent = text || `Bajando… ${boxPct()}`;
}

/** Baja y guarda un proyecto. Devuelve si quedó. */
async function addFromInbox(item) {
  box.adding = item.id; box.progress = 0; paintInbox();
  let updated = false, kept = false, down = false;
  try {
    const file = await inbox.download(item, (f) => { box.progress = f; paintInbox(); });
    down = true;
    while (!boxFree()) { paintInbox('Entra cuando regreses a la Biblioteca'); await new Promise((r) => setTimeout(r, 500)); }
    paintInbox('Guardando…');
    const res = await inbox.importNew(file, store, uid, S.projects);
    const id = res.ids[0]; updated = res.replaced.length > 0; kept = res.kept.length > 0;
    const all = await store.loadProjects(), loaded = all.find((p) => p.id === id);
    if (!loaded) throw new Error('No quedó guardado');
    S.projects = [loaded, ...all.filter((p) => res.kept.includes(p.id)), ...S.projects.filter((p) => p.id !== id)];
  } catch (err) {
    console.error(err);
    box.adding = null;
    if (down) setFailed(item, true);          // bajó completo y aun así no entró: no insistir solo
    if (err.status === 404) box.items = box.items.filter((p) => p !== item);
    if (err.status === 401) { box.state = 'expired'; box.items = []; }
    renderInboxBanner();
    if ($('#overlay .inbox-body')) inboxSheet();
    if (err.status !== 404) toast(err.name === 'QuotaExceededError' ? 'No hay espacio en el celular para el proyecto nuevo' : down ? `«${item.title}» no pudo entrar. Tus proyectos siguen igual.` : 'Se cortó la descarga del proyecto nuevo. Se intenta otra vez al regresar.');
    return err.status === 404;
  }
  // Ya está guardado aquí. Si no se puede avisar a Quimera, solo se queda la copia en la bandeja.
  mark('recibidos', item, true);
  try { await inbox.done(item); } catch (err) { console.warn('Bandeja', err); }
  box.adding = null;
  box.items = box.items.filter((p) => p !== item);
  renderInboxBanner();
  if (!S.project) renderLibrary();
  toast(kept ? `«${item.title}» actualizado. Lo que habías movido quedó como «(mi versión)»` : updated ? `«${item.title}» actualizado ✨` : `«${item.title}» ya está en Arcadia ✨`);
  if ($('#overlay .inbox-body')) { if (box.items.length) inboxSheet(); else closeSheet(); }
  return true;
}
$('#inbox').addEventListener('click', openInbox);

// =====================================================================
// Nube de Arcadia: Claude puede abrir tus proyectos directo (js/nube.js)
// =====================================================================
const cloud = createCloud({
  store, version: VERSION, cover: 'cover:',
  projects: () => S.projects, current: () => S.project,
  idle: () => !engine.playing && !S.recording && !player.playing && !live.on && !comparing,
  keep: (s) => native.uploading(s),          // en la app, la subida sigue aunque te salgas
  onChange: () => { if ($('#overlay .cloud-body')) paintCloud(); if (!S.project && !cloud.st.busy) renderLibrary(); },
});
/** [corto, largo] de cómo va. */
function cloudText() {
  const { all, up } = cloud.counts(), s = cloud.st, mb = (b) => (b / 1048576).toFixed(b < 10485760 ? 1 : 0);
  if (!inbox.linked()) return ['Sin conectar', 'Primero conecta Arcadia con Quimera, una sola vez.'];
  if (!cloud.on()) return ['Apagado', 'Claude no puede ver tus proyectos.'];
  if (s.busy) return ['Subiendo…', s.busy === 'x' ? 'Revisando qué falta…' : s.paused ? 'En pausa mientras suena. Sigue sola cuando pares.' : `Subiendo «${s.busy}» · ${s.total ? `${mb(s.sent)} de ${mb(s.total)} MB` : 'revisando…'}\n${up} de ${all} proyectos listos`];
  if (s.error) return ['Con un problema', { permiso: 'El permiso ya no sirve. Vuelve a conectar Arcadia desde Quimera.', llena: 'La nube está llena. Dile a Claude para que la limpie.', red: 'Se cortó la conexión. Sigue sola donde se quedó en un momento.' }[s.error]];
  if (s.waiting === 'wifi') return ['Espera wifi', `${up} de ${all} arriba. Los demás suben solos cuando tengas wifi.`];
  if (s.waiting === 'red') return ['Sin internet', `${up} de ${all} arriba. Los demás suben cuando regrese el internet.`];
  return up >= all ? ['Al día', all ? `Claude ya puede ver ${all === 1 ? 'tu proyecto' : `tus ${all} proyectos`}.` : 'Tus proyectos van a subir solos.'] : [`${up} de ${all}`, `${up} de ${all} arriba. Los demás suben solos en un momento.`];
}
function paintCloud() {
  const el = $('#overlay .cloud-body'); if (!el) return;
  el.querySelector('.cloud-now').textContent = cloudText()[1];
  const bar = el.querySelector('.inbox-bar'), go = el.querySelector('[data-a="now"]');
  bar.hidden = !cloud.st.busy; bar.firstElementChild.style.transform = `scaleX(${cloud.st.progress})`;
  bar.setAttribute('aria-valuenow', Math.round(cloud.st.progress * 100));
  if (go) { go.hidden = !!cloud.st.busy || !cloud.pending().length; go.textContent = cloud.st.waiting === 'wifi' ? 'Subir ahora con mis datos' : 'Subir ahora'; }
}
function cloudSheet() {
  openSheet((el) => {
    const linked = inbox.linked(), on = cloud.on();
    el.innerHTML = sheetHead('Claude ve mis proyectos') + `<div class="sheet-body cloud-body">
      <p class="sub">Dile a Claude «mira mi proyecto» con el nombre de la canción y lo abre directo: pistas, cortes, efectos y volúmenes. Lo que él cambie regresa solo a tu Biblioteca.</p>
      <div class="inbox-note sub cloud-now" role="status"></div>
      <div class="inbox-bar" role="progressbar" aria-label="Subiendo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><i></i></div>
      ${!linked ? `<a class="btn primary inbox-main" href="${inbox.QUIMERA}/" target="_blank" rel="noopener">Abrir Quimera</a><p class="sub">Ahí toca tu saldo, arriba, y luego «Conectar Arcadia».</p>` : `
      ${on ? '<button class="btn primary inbox-main" data-a="now">Subir ahora</button>' : ''}
      <button class="sheet-item" data-a="toggle">${icon(on ? 'ic-cloud-done' : 'ic-cloud-up')}${on ? 'Dejar de subir' : 'Activar'}</button>
      <button class="sheet-item danger" data-a="wipe">${icon('ic-delete')}Borrar lo que está en la nube</button>
      <p class="sub">Se guarda en tu propia cuenta de Modal. Sube con wifi y nunca mientras algo suena o grabas. ${native.isApp() ? 'Puedes salirte de la app: verás el avance en tus notificaciones.' : 'Deja Arcadia abierta mientras sube; si te sales, sigue donde se quedó.'}</p>`}
    </div>`;
    paintCloud();
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const b = e.target.closest('[data-a]'), a = b?.dataset.a;
      if (a === 'now') cloud.run(true);
      if (a === 'toggle') { cloud.setOn(!on); cloudSheet(); cloud.run(); }
      if (a === 'wipe') {
        if (b.dataset.sure === undefined) { b.dataset.sure = ''; b.lastChild.textContent = '¿Seguro? Tus proyectos del celular se quedan'; return; }
        try { await cloud.wipe(); toast('La copia de la nube se borró. Tu celular sigue igual.'); cloudSheet(); } catch (err) { toast('No se pudo borrar. Revisa tu internet.'); }
      }
    };
  });
}

async function route() {
  if (takeIncoming()) {
    await route();
    if (incoming?.inbox) { incoming = null; await openInbox(); }
    else if (incoming) sendSheet();
    return;
  }
  closeSheet();
  const m = location.hash.match(/^#p-(.+)$/);
  const p = m && S.projects.find((x) => x.id === m[1] && !x.deletedAt);
  if (S.recording) await toggleRecord();
  if (engine.playing) stopPlayback();
  if (p) {
    if (S.project !== p) await openProject(p);
  } else {
    if (S.project) { clearTimeout(saveTimer); await store.saveProject(S.project); }
    S.project = null;
    $('#studio').classList.add('hidden');
    $('#library').classList.remove('hidden');
    renderLibrary();
    player.refresh();
    takeInbox();                              // lo que llegó mientras editabas
  }
}
$('#back').addEventListener('click', () => { location.hash = ''; });
window.addEventListener('hashchange', route);
window.addEventListener('pagehide', () => { if (S.project) store.saveProject(S.project); });

// =====================================================================
// Arranque
// =====================================================================
// ---------- Reproductor (la pantalla "Reproduciendo" de Opsound) ----------
const COVER_PREFIX = 'cover:';
if (/[?&]debug\b/.test(location.search)) window.__arcadia = { S: () => S, engine, store, render: () => renderStudio(), live: { start: liveZoomStart, frame: liveZoomFrame, end: liveZoomEnd, paintWave } };
const player = createPlayer({
  engine, projectEnd, toast, esc, openSheet, closeSheet, sheetHead,
  projects: () => S.projects,
  async coverFor(p) {
    if (p.cover) { try { const rec = await store.loadAudio(COVER_PREFIX + p.id); if (rec?.blob) return rec.blob; } catch (e) {} }
    return (await defaultCover()).blob;
  },
  async setCover(p, blob) {
    if (blob) await store.saveAudio(COVER_PREFIX + p.id, blob, 'portada');
    p.cover = !!blob;
    p.updatedAt = Date.now();
    await store.saveProject(p);
  },
  openStudio(p) { location.hash = '#p-' + p.id; },
});
// ---------- Respaldo: todos tus proyectos en un archivo (para pasarlos de Chrome a la app) ----------
function backupSheet() {
  const app = native.isApp();
  const n = S.projects.length;
  openSheet((el) => {
    el.innerHTML = sheetHead('Respaldo y app') + `<div class="sheet-body">
      <div class="sub" style="margin-bottom:8px">Guarda <b>todos</b> tus proyectos (con sus audios y portadas) en un solo archivo. Con él los pasas de Chrome a la app de Android, o a otro celular.</div>
      <button class="sheet-item" data-a="save">${icon('ic-download')}Guardar respaldo (${n} proyecto${n === 1 ? '' : 's'})</button>
      <button class="sheet-item" data-a="load">${icon('ic-cloud-up')}Cargar un respaldo</button>
      <button class="sheet-item" data-a="cloud">${icon('ic-cloud-done')}Claude ve mis proyectos<span class="hint">${cloudText()[0]}</span></button>
      ${app ? `<button class="sheet-item" data-a="upd">${icon('ic-sync')}Buscar actualización<span class="hint" id="app-build"></span></button>`
            : `<a class="sheet-item" href="${APK_URL}" target="_blank" rel="noopener">${icon('ic-download')}Descargar la app de Android</a>`}
    </div>`;
    if (app) native.appInfo().then((i) => { const b = el.querySelector('#app-build'); if (b) b.textContent = `v${i.versionName}`; }).catch(() => {});
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'save') { closeSheet(); saveBackup(); }
      if (a === 'load') { closeSheet(); $('#backup-input').value = ''; $('#backup-input').click(); }
      if (a === 'cloud') cloudSheet();
      if (a === 'upd') { closeSheet(); checkAppUpdate(true); }
    };
  });
}
async function saveBackup() {
  const done = busy('Armando tu respaldo…');
  try {
    const { blob, projects, audios } = await makeBackup(S.projects, store, { cover: COVER_PREFIX, defaultCover: COVER_ID });
    const d = new Date(), pad = (x) => String(x).padStart(2, '0');
    const name = `Arcadia-respaldo-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.arcadia`;
    done();
    await downloadBlob(blob, name, 'application/octet-stream');
    toast(`Respaldo listo: ${projects} proyectos, ${audios} audios (${(blob.size / 1048576).toFixed(0)} MB)`);
  } catch (err) { console.error(err); done(); toast('No se pudo armar el respaldo'); }
}
$('#backup-input').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  const done = busy('Cargando tu respaldo…');
  try {
    const r = await restoreBackup(file, store, S.projects);
    S.projects = await store.loadProjects();
    renderLibrary();
    toast(`¡Listo! ${r.added} proyecto${r.added === 1 ? "" : "s"} nuevo${r.added === 1 ? "" : "s"}${r.updated ? `, ${r.updated} actualizados` : ''} ✨`);
  } catch (err) { console.error(err); toast(err.message?.includes('respaldo') ? err.message : 'No se pudo leer ese respaldo'); }
  finally { done(); }
});
$('#lib-backup').addEventListener('click', backupSheet);

// ---------- Actualizaciones de la app (como Opsound) ----------
const APK_URL = 'https://github.com/Abrahamx87/Arcadia/releases/latest/download/Arcadia.apk';
async function checkAppUpdate(manual) {
  if (!native.isApp()) return;
  let info;
  try { info = await native.checkUpdate(); } catch (e) { if (manual) toast('No se pudo revisar (¿hay internet?)'); return; }
  if (!info || !info.available) { if (manual) toast(`Ya tienes la versión más nueva (v${info?.installedName || ''}) ✅`); return; }
  openSheet((el) => {
    const mb = info.size ? ` · ${(info.size / 1048576).toFixed(1)} MB` : '';
    el.innerHTML = sheetHead('Nueva versión de Arcadia 🎉') + `<div class="sheet-body">
      <div class="sub" style="margin-bottom:6px">v${esc(info.installedName)} → <b>v${esc(info.versionName)}</b>${mb}</div>
      <div class="upd-notes">${esc(info.notes || '').replace(/\n/g, '<br>')}</div>
      <div class="upd-bar hidden"><i></i></div><div class="sub upd-txt"></div>
      <button class="chip-btn primary upd-go" data-a="go">Actualizar</button>
    </div>`;
    el.onclick = async (e) => {
      if (e.target.closest('[data-x]')) return closeSheet();
      const go = e.target.closest('[data-a="go"]');
      if (!go || go.disabled) return;
      go.disabled = true; go.textContent = 'Descargando…';
      const bar = el.querySelector('.upd-bar'), txt = el.querySelector('.upd-txt');
      bar.classList.remove('hidden');
      try {
        await native.downloadUpdate((p) => {
          const f = p.total ? p.done / p.total : 0;
          bar.firstElementChild.style.transform = `scaleX(${f})`;
          txt.textContent = `${(p.done / 1048576).toFixed(1)} de ${(p.total / 1048576).toFixed(1)} MB${p.speed ? ` · ${(p.speed / 1048576).toFixed(1)} MB/s` : ''}`;
        });
        txt.textContent = 'Instalando… la app se va a reiniciar sola';
        const r = await native.installUpdate();
        if (r && r.needsPermission) {
          txt.textContent = 'Activa "Permitir de esta fuente" para Arcadia y vuelve a tocar Actualizar';
          go.disabled = false; go.textContent = 'Actualizar';
        }
      } catch (err) {
        txt.textContent = (err && err.message) || 'No se pudo descargar';
        go.disabled = false; go.textContent = 'Reintentar';
      }
    };
  });
}

// ---------- Que Android sepa que Arcadia está sonando (tarjeta arriba, pausar otras apps, bocinas) ----------
const focus = createMediaFocus({
  onExternalPause() {
    if (S.recording) return;                                  // grabando no se corta nada
    if (comparing) comparing.play(false);
    else if (player.project && player.playing) player.toggle();
    else if (engine.playing) stopPlayback();
  },
});
let studioMetaFor = null;
function syncMediaSession() {
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
  const inPlayer = !!player.project;
  if (ms) ms.playbackState = engine.playing ? 'playing' : 'paused';
  if (native.isApp()) return syncNativeMedia();
  if (inPlayer) return focus.position(player.dur(), player.pos());
  if (!S.project) return;
  const end = projectEnd(S.project);
  focus.position(end, engine.playing ? engine.visualPosition() : engine.position);
  if (ms && studioMetaFor !== S.project.id) {               // en el estudio: el nombre del proyecto y su portada
    studioMetaFor = S.project.id;
    const p = S.project;
    try { ms.metadata = new MediaMetadata({ title: p.title, artist: 'Abraham', album: 'Arcadia · Estudio' }); } catch (e) {}
    player.coverUrl?.(p).then((url) => {
      if (url && studioMetaFor === p.id && !player.project) {
        try { ms.metadata = new MediaMetadata({ title: p.title, artist: 'Abraham', album: 'Arcadia · Estudio', artwork: [{ src: url, sizes: '512x512', type: 'image/jpeg' }] }); } catch (e) {}
      }
    }).catch(() => {});
  }
}
/** En la app de Android: la sesión de música la lleva Android (tarjeta, bloqueo, panel de bocinas). */
async function syncNativeMedia() {
  const p = player.project || S.project;
  if (!p) return;
  const inPlayer = !!player.project;
  native.media({
    title: p.title, artist: 'Abraham', album: inPlayer ? 'Arcadia' : 'Arcadia · Estudio',
    playing: engine.playing || !!comparing?.playing,
    position: inPlayer ? player.pos() : comparing ? comparing.position() : (engine.playing ? engine.visualPosition() : engine.position),
    duration: inPlayer ? player.dur() : projectEnd(p),
    hasNext: inPlayer,
    artworkUrl: await player.coverUrl(p).catch(() => null),
  });
}
engine.onstate = (on) => {
  if (!native.isApp()) { if (on) focus.on(); else focus.off(); }
  if (player.project) studioMetaFor = null;
  syncMediaSession();
};
const mediaActions = {
  play() { if (comparing) return comparing.play(true); if (player.project) { if (!player.playing) player.toggle(); } else if (S.project && !engine.playing && !S.recording) startPlayback(); },
  pause() { if (comparing) return comparing.play(false); if (player.project) { if (player.playing) player.toggle(); } else if (engine.playing && !S.recording) stopPlayback(); },
  next() { if (player.project) player.next(); },
  prev() { if (player.project) player.prev(); else if (S.project && !S.recording) seek(0); },
  seek(t) { if (player.project) player.seekSec(t); else if (S.project && !S.recording) seek(t); },
};
if ('mediaSession' in navigator) {
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {} };
  set('play', mediaActions.play);
  set('pause', mediaActions.pause);
  set('nexttrack', mediaActions.next);
  set('previoustrack', mediaActions.prev);
  set('seekto', (e) => mediaActions.seek(e.seekTime));
}
// Botones de la tarjeta de Android, audífonos, o "otra app empezó a sonar" (en la app instalada)
native.onMediaAction((action, e) => {
  if (action === 'focusLost') return !S.recording && mediaActions.pause();
  if (action === 'seek') return mediaActions.seek(e.seekTime);
  mediaActions[action] && mediaActions[action]();
});

(() => { const sp = $('#splash'); if (!sp) return; setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 500); }, 1100); })();
$('#app-version').textContent = 'v' + VERSION;
(async function init() {
  try { S.projects = await store.loadProjects(); } catch (e) { S.projects = []; }
  if (!S.projects.length && !S.settings.seeded) {
    const demo = demoProject();
    S.projects.push(demo);
    await store.saveProject(demo);
    S.settings.seeded = true; saveSettings();
  }
  store.askPersistence();
  renderInboxBanner();
  await route();
  setTimeout(autoInbox, 1500);
  setTimeout(() => cloud.run(), 6000);              // ponerse al día al abrir
  setInterval(() => cloud.run(), 20000);            // sin cambios no pide nada a internet
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => cloud.wake(), 400); });
  window.addEventListener('online', () => cloud.wake());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(autoInbox, 1200); });
  if (native.isApp()) {
    document.body.classList.add('is-app');
    native.watchIncoming((hash) => { location.hash = hash; }); // llega una pista de Abraham CT Music
    native.watchRoute(applyRoute); // bocina / cable / Bluetooth: cada uno con su sincronía
    setTimeout(() => checkAppUpdate(false), 2500);
    // Android casi nunca cierra la app: al regresar a ella (desde recientes o el ícono) también se revisa,
    // máximo una vez cada 10 minutos.
    let lastCheck = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 10 * 60 * 1000) return;
      lastCheck = Date.now();
      setTimeout(() => { if (!$('#overlay .scrim:not(.closing)')) checkAppUpdate(false); }, 800);
    });
    // Primera vez en la app sin proyectos tuyos: recordatorio de traerlos de Chrome
    if (!S.settings.appWelcome) {
      S.settings.appWelcome = true; saveSettings();
      if (S.projects.length <= 1) toast('¿Tus proyectos están en Chrome? Toca ⟳ arriba › Guardar respaldo allá, y aquí › Cargar un respaldo');
    }
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
    // Cuando llega una versión nueva, recarga una sola vez para usarla (si no estás grabando ni reproduciendo).
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || S.recording || engine.playing) return;
      reloaded = true;
      location.reload();
    });
  }
})();
