// Reproductor de Arcadia: la pantalla "Reproduciendo" de Opsound (estilo BandLab clásico) para escuchar
// tus proyectos completos, con sus efectos y su master, sin entrar al estudio.
//   · Mini reproductor abajo de la Biblioteca (línea de progreso, portada, título y ▶/❚❚)
//   · Pantalla completa: portada difuminada de fondo, portada grande, barra delgada y controles.

const ICONS = {
  down: '<path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/>',
  more: '<path d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
  play: '<path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/>',
  pause: '<rect x="5.6" y="4.6" width="4.6" height="14.8" rx="1"/><rect x="13.8" y="4.6" width="4.6" height="14.8" rx="1"/>',
  prev: '<path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/>',
  next: '<path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/>',
  shuffle: '<path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>',
  repeat: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/>',
  repeatOne: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z"/>',
  queue: '<path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>',
  studio: '<path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/>',
  note: '<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>',
};
const svg = (name, cls = '') => `<svg class="pl-i ${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[name]}</svg>`;
const ACCENT_DEFAULT = '#4FC3F7'; // azul de Opsound
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Color de acento sacado de la portada, ajustado para leerse bien sobre fondo oscuro (como Opsound). */
function accentFrom(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let best = null, bestScore = -1;
    for (let i = 0; i < d.length; i += 4) {
      const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      const score = s * (1 - Math.abs(l - 0.5) * 1.6);
      if (score > bestScore) { bestScore = score; best = [h, s, l]; }
    }
    if (!best || best[1] < 0.18) return ACCENT_DEFAULT; // portada gris: azul de siempre
    return `hsl(${Math.round(best[0] * 360)} ${Math.round(Math.min(0.9, Math.max(0.45, best[1])) * 100)}% ${Math.round(Math.min(0.75, Math.max(0.62, best[2])) * 100)}%)`;
  } catch (e) { return ACCENT_DEFAULT; }
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
/** Fondo: la portada chiquita (32 px) → al estirarla con blur queda suave y casi no cuesta. */
function tinyBlur(img) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  c.getContext('2d').drawImage(img, 0, 0, 32, 32);
  return c.toDataURL('image/jpeg', 0.8);
}

export function createPlayer(d) {
  // d: { engine, projectEnd, projects(), coverFor(p) → Promise<Blob>, setCover(p, blob|null), openStudio(p), toast, esc, openSheet, closeSheet, sheetHead }
  const st = { p: null, open: false, shuffle: false, loop: 'off', raf: 0, coverUrl: null, accent: ACCENT_DEFAULT, drag: null, lastSec: -1, starting: false };

  // ---------- Mini reproductor ----------
  const mini = document.createElement('div');
  mini.id = 'mini-player';
  mini.className = 'hidden';
  mini.innerHTML = `<div class="mp-line"><i></i></div>
    <div class="mp-row"><img class="mp-cover" alt=""><div class="mp-text"><b></b><span></span></div>
    <button class="mp-btn" data-pl="toggle" aria-label="Reproducir">${svg('play')}</button></div>`;
  document.getElementById('library').appendChild(mini);

  // ---------- Pantalla completa ----------
  const full = document.createElement('div');
  full.id = 'now-playing';
  full.setAttribute('aria-hidden', 'true');
  full.innerHTML = `<div class="np-bg"><div class="np-bg-img"></div></div>
    <div class="np-col">
      <header class="np-head">
        <button class="np-ico" data-pl="close" aria-label="Cerrar">${svg('down')}</button>
        <div class="np-from"><small>Reproduciendo desde</small><b>Mis proyectos</b></div>
        <button class="np-ico" data-pl="menu" aria-label="Más opciones">${svg('more')}</button>
      </header>
      <div class="np-cover-wrap"><div class="np-cover" data-pl="cover"><img alt="Portada"></div></div>
      <div class="np-title"><div><b class="np-name"></b><span class="np-artist">Abraham</span></div>
        <button class="np-studio" data-pl="studio">${svg('studio')}Studio</button></div>
      <div class="np-seek" role="slider" aria-label="Posición" tabindex="0"><div class="np-track"><i class="np-fill"></i></div><i class="np-thumb"></i></div>
      <div class="np-times"><span class="np-now">0:00</span><span class="np-dur">0:00</span></div>
      <div class="np-ctrls">
        <button class="np-ico np-side" data-pl="shuffle" aria-label="Aleatorio">${svg('shuffle')}</button>
        <div class="np-mid">
          <button class="np-ico np-skip" data-pl="prev" aria-label="Anterior">${svg('prev')}</button>
          <button class="np-play" data-pl="toggle" aria-label="Reproducir">${svg('play')}</button>
          <button class="np-ico np-skip" data-pl="next" aria-label="Siguiente">${svg('next')}</button>
        </div>
        <button class="np-ico np-side" data-pl="loop" aria-label="Repetir">${svg('repeat')}</button>
      </div>
      <div class="np-foot"><span></span><button class="np-ico" data-pl="queue" aria-label="Fila de reproducción">${svg('queue')}</button></div>
    </div>`;
  document.body.appendChild(full);

  const $m = (s) => mini.querySelector(s), $f = (s) => full.querySelector(s);
  const list = () => d.projects().filter((p) => !p.deletedAt && p.tracks.some((t) => t.regions.length)).sort((a, b) => b.updatedAt - a.updatedAt);
  const coverUrls = new Map();
  const dur = () => (st.p ? d.projectEnd(st.p) : 0);
  const pos = () => (d.engine.playing ? d.engine.visualPosition() : d.engine.startPos || 0);

  async function setCover(p) {
    try {
      const blob = await d.coverFor(p);
      if (st.p !== p) return;
      if (st.coverUrl) URL.revokeObjectURL(st.coverUrl);
      st.coverUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.src = st.coverUrl;
      await img.decode();
      if (st.p !== p) return;
      $m('.mp-cover').src = st.coverUrl;
      $f('.np-cover img').src = st.coverUrl;
      $f('.np-bg-img').style.backgroundImage = `url(${tinyBlur(img)})`;
      st.accent = accentFrom(img);
      full.style.setProperty('--np-accent', st.accent);
      mini.style.setProperty('--np-accent', st.accent);
      mediaMeta(p);
    } catch (e) { console.warn('portada', e); }
  }

  function paintMeta() {
    const p = st.p;
    $m('.mp-text b').textContent = p.title;
    $m('.mp-text span').textContent = 'Abraham';
    $f('.np-name').textContent = p.title;
    $f('.np-dur').textContent = fmt(dur());
    const many = list().length > 1;
    $f('[data-pl="next"]').disabled = !many && st.loop !== 'all';
  }
  function paintButtons() {
    const on = d.engine.playing && !!st.p;
    mini.querySelector('[data-pl="toggle"]').innerHTML = svg(on ? 'pause' : 'play');
    mini.querySelector('[data-pl="toggle"]').setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
    $f('.np-play').innerHTML = svg(on ? 'pause' : 'play');
    $f('.np-play').setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
    $f('[data-pl="shuffle"]').classList.toggle('on', st.shuffle);
    const lb = $f('[data-pl="loop"]');
    lb.classList.toggle('on', st.loop !== 'off');
    lb.innerHTML = svg(st.loop === 'one' ? 'repeatOne' : 'repeat');
    document.querySelectorAll('[data-play]').forEach((b) => b.classList.toggle('playing', on && b.dataset.play === st.p?.id));
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  }
  function paintProgress() {
    const t = st.drag != null ? st.drag * dur() : pos();
    const f = dur() > 0 ? Math.min(1, Math.max(0, t / dur())) : 0;
    $m('.mp-line i').style.transform = `scaleX(${f})`;
    $f('.np-fill').style.transform = `scaleX(${f})`;
    $f('.np-thumb').style.left = (f * 100) + '%';
    const sec = Math.floor(t);
    if (sec !== st.lastSec) { st.lastSec = sec; $f('.np-now').textContent = fmt(t); }
  }

  function loop() {
    st.raf = requestAnimationFrame(loop);
    paintProgress();
    if (d.engine.playing && st.p && d.engine.visualPosition() >= dur() + 0.25) ended();
  }
  function ended() {
    if (st.loop === 'one') return playFrom(st.p, 0);
    const n = neighbor(1);
    if (n) return start(n);
    d.engine.stop(); d.engine.startPos = 0; paintButtons();
  }
  function neighbor(step) {
    const l = list();
    if (!st.p || !l.length) return null;
    if (st.shuffle && l.length > 1) {
      let n; do { n = l[Math.floor(Math.random() * l.length)]; } while (n.id === st.p.id);
      return n;
    }
    const i = l.findIndex((p) => p.id === st.p.id);
    const j = i + step;
    if (j >= 0 && j < l.length) return l[j];
    if (st.loop === 'all') return l[(j + l.length) % l.length];
    return null;
  }

  async function playFrom(p, from) {
    if (st.starting) return;
    st.starting = true;
    try {
      d.engine.ensure();
      if (d.engine.playing) d.engine.stop();
      await d.engine.loadProject(p);
      d.engine.setMasterVolume(p.masterVolume ?? 1);
      d.engine.setMastering(p.mastering);
      d.engine.play(p, Math.max(0, Math.min(from, dur())));
    } catch (e) {
      console.error(e); d.toast('No se pudo reproducir este proyecto');
    } finally { st.starting = false; }
    paintButtons();
    if (!st.raf) st.raf = requestAnimationFrame(loop);
    // Con la pantalla apagada no hay cuadros de animación: este reloj lento pasa a la siguiente canción igual
    if (!st.bg) st.bg = setInterval(() => {
      if (document.hidden && d.engine.playing && st.p && !st.starting && d.engine.visualPosition() >= dur() + 0.25) ended();
    }, 500);
  }
  /** Empieza a sonar un proyecto desde el inicio. */
  async function start(p) {
    const changed = st.p !== p;
    st.p = p;
    mini.classList.remove('hidden');
    document.body.classList.add('has-mini');
    paintMeta();
    if (changed) setCover(p);
    st.lastSec = -1;
    await playFrom(p, 0);
  }
  function toggle() {
    if (!st.p) return;
    if (d.engine.playing) { d.engine.startPos = d.engine.stop(); paintButtons(); }
    else {
      const from = (d.engine.startPos || 0) >= dur() - 0.05 ? 0 : (d.engine.startPos || 0);
      playFrom(st.p, from);
    }
  }
  function seekTo(f) {
    const t = Math.max(0, Math.min(1, f)) * dur();
    if (d.engine.playing) playFrom(st.p, t);
    else { d.engine.startPos = t; paintProgress(); }
  }
  /** Para que el estudio u otra parte de la app pueda callar al reproductor. */
  function stop() {
    if (d.engine.playing && st.p) d.engine.stop();
    close(false);
    paintButtons();
  }
  function hide() {
    stop();
    st.p = null;
    mini.classList.add('hidden');
    document.body.classList.remove('has-mini');
  }

  function openFull() {
    if (!st.p || st.open) return;
    st.open = true;
    full.classList.add('open');
    full.setAttribute('aria-hidden', 'false');
    history.pushState({ arcadiaPlayer: 1 }, '');
  }
  function close(viaHistory = true) {
    if (!st.open) return;
    st.open = false;
    full.classList.remove('open');
    full.setAttribute('aria-hidden', 'true');
    if (viaHistory && history.state && history.state.arcadiaPlayer) history.back();
  }
  // Botón "atrás" del celular: cierra el reproductor
  window.addEventListener('popstate', () => { if (st.open) { st.open = true; close(false); } });

  // ---------- Menú ⋮ y fila ----------
  function menu() {
    const p = st.p;
    d.openSheet((el) => {
      el.innerHTML = d.sheetHead(d.esc(p.title)) + `<div class="sheet-body">
        <button class="sheet-item" data-m="studio">Abrir en el Studio</button>
        <button class="sheet-item" data-m="queue">Ver fila de reproducción</button>
        <button class="sheet-item" data-m="cover">Cambiar portada</button>
        ${p.cover ? '<button class="sheet-item" data-m="nocover">Usar la portada predeterminada</button>' : ''}
        <button class="sheet-item" data-m="lib">Volver a la biblioteca</button>
      </div>`;
      el.onclick = (e) => {
        if (e.target.closest('[data-x]')) return d.closeSheet();
        const a = e.target.closest('[data-m]')?.dataset.m;
        if (!a) return;
        d.closeSheet();
        if (a === 'studio') goStudio();
        if (a === 'queue') queue();
        if (a === 'lib') close();
        if (a === 'cover') {
          const inp = document.createElement('input');
          inp.type = 'file'; inp.accept = 'image/*';
          inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; await d.setCover(p, f); setCover(p); d.toast('Portada cambiada'); };
          inp.click();
        }
        if (a === 'nocover') { d.setCover(p, null).then(() => setCover(p)); }
      };
    });
  }
  function queue() {
    const l = list();
    d.openSheet((el) => {
      el.innerHTML = d.sheetHead('Fila de reproducción') + `<div class="sheet-body pl-queue">${l.map((p) => `
        <button class="sheet-item${p.id === st.p?.id ? ' on' : ''}" data-q="${p.id}">
          <i class="q-dot" style="background:${p.color || '#888'}"></i><span>${d.esc(p.title)}<small>${fmt(d.projectEnd(p))}</small></span>
          ${p.id === st.p?.id ? svg(d.engine.playing ? 'pause' : 'play', 'q-now') : ''}</button>`).join('')}</div>`;
      el.onclick = (e) => {
        if (e.target.closest('[data-x]')) return d.closeSheet();
        const id = e.target.closest('[data-q]')?.dataset.q;
        if (!id) return;
        d.closeSheet();
        const p = l.find((x) => x.id === id);
        if (p === st.p) toggle(); else start(p);
      };
    });
  }
  function goStudio() {
    const p = st.p;
    stop();
    d.openStudio(p);
  }

  // ---------- Toques ----------
  mini.addEventListener('click', (e) => {
    if (e.target.closest('[data-pl="toggle"]')) { e.stopPropagation(); return toggle(); }
    openFull();
  });
  full.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pl]')?.dataset.pl;
    if (a === 'close') close();
    if (a === 'menu') menu();
    if (a === 'toggle') toggle();
    if (a === 'prev') {
      // Como en los reproductores: si ya avanzó más de 3 s, regresa al inicio.
      if (pos() > 3) return seekTo(0);
      const n = neighbor(-1); if (n) start(n); else seekTo(0);
    }
    if (a === 'next') { const n = neighbor(1); if (n) start(n); }
    if (a === 'shuffle') { st.shuffle = !st.shuffle; paintButtons(); d.toast(st.shuffle ? 'Aleatorio encendido' : 'Aleatorio apagado'); }
    if (a === 'loop') { st.loop = st.loop === 'off' ? 'all' : st.loop === 'all' ? 'one' : 'off'; paintButtons(); paintMeta();
      d.toast(st.loop === 'off' ? 'Repetir apagado' : st.loop === 'all' ? 'Repetir todos' : 'Repetir este proyecto'); }
    if (a === 'queue') queue();
    if (a === 'studio') goStudio();
  });

  // Portada: tocar = pausa; deslizar a los lados = cambiar de proyecto
  const cover = $f('.np-cover');
  let cv = null;
  cover.addEventListener('pointerdown', (e) => { cv = { x: e.clientX, dx: 0, id: e.pointerId }; cover.setPointerCapture(e.pointerId); cover.style.transition = 'none'; });
  cover.addEventListener('pointermove', (e) => {
    if (!cv) return;
    cv.dx = e.clientX - cv.x;
    cover.style.transform = `translateX(${cv.dx}px)`;
    cover.style.opacity = String(1 - Math.min(0.6, Math.abs(cv.dx) / (cover.clientWidth * 1.6)));
  });
  const coverUp = () => {
    if (!cv) return;
    const dx = cv.dx, limit = cover.clientWidth * 0.25;
    cv = null;
    cover.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1), opacity .28s';
    cover.style.transform = ''; cover.style.opacity = '';
    if (Math.abs(dx) < 6) return toggle();
    if (dx < -limit) { const n = neighbor(1); if (n) start(n); }
    else if (dx > limit) { const n = neighbor(-1); if (n) start(n); }
  };
  cover.addEventListener('pointerup', coverUp);
  cover.addEventListener('pointercancel', () => { cv = null; cover.style.transform = ''; cover.style.opacity = ''; });

  // Barra: tocar salta; arrastrar mueve la bolita (crece) y al soltar salta ahí
  const seek = $f('.np-seek');
  const frac = (e) => { const r = seek.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  seek.addEventListener('pointerdown', (e) => { seek.setPointerCapture(e.pointerId); st.drag = frac(e); seek.classList.add('drag'); paintProgress(); });
  seek.addEventListener('pointermove', (e) => { if (st.drag == null) return; st.drag = frac(e); paintProgress(); });
  const seekUp = () => { if (st.drag == null) return; const f = st.drag; st.drag = null; seek.classList.remove('drag'); seekTo(f); };
  seek.addEventListener('pointerup', seekUp);
  seek.addEventListener('pointercancel', () => { st.drag = null; seek.classList.remove('drag'); });
  seek.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') seekTo((pos() + 5) / dur());
    if (e.key === 'ArrowLeft') seekTo((pos() - 5) / dur());
  });

  // ---------- Pantalla de bloqueo / audífonos ----------
  function mediaMeta(p) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: p.title, artist: 'Abraham', album: 'Arcadia',
        artwork: st.coverUrl ? [{ src: st.coverUrl, sizes: '512x512', type: 'image/jpeg' }] : [] });
    } catch (e) {}
  }
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    const set = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) {} };
    set('play', () => { if (st.p && !d.engine.playing) toggle(); });
    set('pause', () => { if (st.p && d.engine.playing) toggle(); });
    set('nexttrack', () => { const n = neighbor(1); if (n) start(n); });
    set('previoustrack', () => { const n = neighbor(-1); if (n) start(n); else seekTo(0); });
    set('seekto', (e) => { if (st.p && dur()) seekTo(e.seekTime / dur()); });
  }

  return {
    start, toggle, stop, hide, openFull,
    get project() { return st.p; },
    next() { const n = neighbor(1); if (n) start(n); },
    /** Portada de un proyecto como enlace (para la tarjeta de Android cuando suena el estudio). */
    async coverUrl(p) {
      if (coverUrls.has(p.id)) return coverUrls.get(p.id);
      const blob = await d.coverFor(p);
      const url = blob ? URL.createObjectURL(blob) : null;
      if (url) coverUrls.set(p.id, url);
      return url;
    },
    prev() { const n = neighbor(-1); if (n) start(n); else seekTo(0); },
    seekSec(t) { if (st.p && dur()) seekTo(t / dur()); },
    dur, pos,
    get playing() { return !!st.p && d.engine.playing; },
    refresh() { if (st.p) { if (!d.projects().includes(st.p) || st.p.deletedAt) hide(); else paintMeta(); } paintButtons(); },
  };
}
