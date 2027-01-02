// Respaldo de Arcadia: TODOS tus proyectos con sus audios y portadas en un solo archivo (.arcadia).
// Sirve para pasar tus proyectos de Chrome a la app de Android (o a otro celular), y como copia de seguridad.
//
// Formato: "ARCADIA1" + 4 bytes (largo del índice) + índice JSON + los audios uno tras otro.
// Se arma con pedazos de Blob, así no se copia todo a la memoria (aunque pese cientos de MB).

const MAGIC = 'ARCADIA1';

/** Arma el archivo de respaldo. */
export async function makeBackup(projects, store, { cover = 'cover:', defaultCover = 'cover:default' } = {}) {
  const ids = new Set([defaultCover]);
  const addId = (id) => { if (id && !String(id).startsWith('demo:')) ids.add(id); };
  for (const p of projects) {
    ids.add(cover + p.id);
    for (const t of p.tracks || []) for (const r of t.regions || []) {
      addId(r.audioId);
      addId(r.pitch?.base?.audioId);
      for (const op of r.orig?.pieces || []) addId(op.audioId);
    }
  }
  const audio = [], parts = [];
  let offset = 0;
  for (const id of ids) {
    const rec = await store.loadAudio(id);
    if (!rec || !rec.blob) continue;
    audio.push({ id, name: rec.name || '', type: rec.blob.type || '', size: rec.blob.size, offset });
    parts.push(rec.blob);
    offset += rec.blob.size;
  }
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, at: Date.now(), projects, audio }));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.length, true);
  return {
    blob: new Blob([MAGIC, len, head, ...parts], { type: 'application/octet-stream' }),
    projects: projects.length, audios: audio.length,
  };
}

/** Lee un respaldo y guarda lo que trae. Si un proyecto ya existe, se queda la versión más nueva.
 *  Con `own` (tus proyectos), uno que trae `enlace` ACTUALIZA al que ya tiene ese enlace en vez de entrar aparte; si tú ya lo habías
 *  movido, tu versión se queda como copia.
 *  Uno que trae `para` (lo regresa Claude) actualiza el proyecto con ese id; `deVersion` dice qué versión tomó, para saber si tú lo
 *  moviste mientras. Solo trae los audios nuevos: los demás ya están en el celular.
 *  Con `fresh` (una función que da identificadores) todo entra como nuevo y no toca nada de lo que ya hay. */
export async function restoreBackup(file, store, existing, { fresh = null, titles = [], own = [] } = {}) {
  const magic = new TextDecoder().decode(await file.slice(0, 8).arrayBuffer());
  if (magic !== MAGIC) throw new Error('Ese archivo no es un respaldo de Arcadia');
  const n = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(await file.slice(12, 12 + n).arrayBuffer()));
  const base = 12 + n, kept = [], replaced = [];
  if (fresh) {
    if (!(index.projects || []).length) throw new Error('El archivo no trae proyectos');
    const ids = new Map((index.audio || []).map((a) => [a.id, fresh()]));
    for (const a of index.audio || []) a.id = ids.get(a.id);
    for (const p of index.projects) {
      const back = p.para && own.find((x) => x.id === p.para && !x.deletedAt);
      const old = back || (p.enlace && own.find((x) => x.enlace === p.enlace && !x.deletedAt));
      const from = back ? p.deVersion || 0 : old ? old.enlazadoAt || 0 : 0, isBack = !!p.para;
      delete p.para; delete p.deVersion;
      if (back) p.enlace = back.enlace;
      p.updatedAt = Date.now();
      if (p.enlace) p.enlazadoAt = p.updatedAt;       // para saber después si tú lo moviste
      if (old) {
        if ((old.updatedAt || 0) > from) {
          let name = `${old.title} (mi versión)`;
          for (let k = 2; titles.includes(name); k++) name = `${old.title} (mi versión ${k})`;
          kept.push({ ...JSON.parse(JSON.stringify(old)), id: fresh(), title: name, enlace: undefined, enlazadoAt: undefined });
        }
        p.id = old.id; p.title = old.title; p.createdAt = old.createdAt; replaced.push(old.id);
      } else {
        p.id = fresh();
        const title = p.title;
        for (let k = 2; titles.includes(p.title); k++) p.title = `${title} (${k})`;
      }
      for (const t of p.tracks || []) for (const r of t.regions || []) {
        if (ids.has(r.audioId)) r.audioId = ids.get(r.audioId);
        else if (!String(r.audioId).startsWith('demo:') && !(isBack && (await store.loadAudio(r.audioId))?.blob)) throw new Error('Al proyecto le falta un audio');
        if (r.pitch?.base?.audioId && ids.has(r.pitch.base.audioId)) r.pitch.base.audioId = ids.get(r.pitch.base.audioId);
        for (const op of r.orig?.pieces || []) if (ids.has(op.audioId)) op.audioId = ids.get(op.audioId);
      }
    }
  }
  for (const a of index.audio || []) {
    const part = file.slice(base + a.offset, base + a.offset + a.size, a.type);
    // Se copia a la memoria del navegador antes de guardar: así no depende de que el archivo siga existiendo.
    await store.saveAudio(a.id, new Blob([await part.arrayBuffer()], { type: a.type }), a.name);
  }
  for (const p of kept) await store.saveProject(p);      // primero se pone a salvo lo tuyo
  const have = new Map(existing.map((p) => [p.id, p]));
  let added = 0, updated = 0;
  for (const p of index.projects || []) {
    const old = have.get(p.id);
    if (old && (old.updatedAt || 0) >= (p.updatedAt || 0)) continue;
    await store.saveProject(p);
    old ? updated++ : added++;
  }
  return { added, updated, audios: (index.audio || []).length, ids: (index.projects || []).map((p) => p.id), kept: kept.map((p) => p.id), replaced };
}
