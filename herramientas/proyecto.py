#!/usr/bin/env python3
"""Para la IA: abrir, escuchar y regresar un proyecto de la nube de Arcadia (cómo bajarlo: AGENTS.md › Nube).

  python3 herramientas/proyecto.py ver     x.arcadia             resumen: pistas, cortes, efectos y volúmenes
  python3 herramientas/proyecto.py sacar   x.arcadia carpeta     proyecto.json + audios/ (para medir o editar)
  python3 herramientas/proyecto.py mezcla  x.arcadia salida.wav  lo exporta con el motor real de Arcadia (Chrome)
  python3 herramientas/proyecto.py vuelta  x.arcadia proyecto.json salida.arcadia [audio_id=archivo ...]
        arma el regreso: actualiza ESE proyecto en su celular. Solo viajan los audios nuevos.
"""
import functools
import http.server
import json
import mimetypes
import pathlib
import struct
import sys
import threading

RAIZ = pathlib.Path(__file__).resolve().parent.parent


def leer(ruta):
    datos = pathlib.Path(ruta).read_bytes()
    if datos[:8] != b'ARCADIA1':
        sys.exit('Ese archivo no es un proyecto de Arcadia')
    n = struct.unpack('<I', datos[8:12])[0]
    indice = json.loads(datos[12:12 + n])
    return indice, {a['id']: datos[12 + n + a['offset']:12 + n + a['offset'] + a['size']] for a in indice['audio']}


def usados(p):
    for t in p['tracks']:
        for r in t['regions']:
            yield r['audioId']
            if ((r.get('pitch') or {}).get('base') or {}).get('audioId'):
                yield r['pitch']['base']['audioId']
            for x in (r.get('orig') or {}).get('pieces') or []:
                yield x['audioId']


def ver(ruta):
    indice, _ = leer(ruta)
    p, nombres = indice['projects'][0], {a['id']: a['name'] for a in indice['audio']}
    print(f"{p['title']} · {p['bpm']} BPM · master {(p.get('mastering') or {}).get('enabled') and p['mastering'] or 'apagado'} · id {p['id']}")
    for i, t in enumerate(p['tracks'], 1):
        marca = ' [silenciada]' * bool(t.get('muted')) + ' [solo]' * bool(t.get('solo'))
        print(f"\n{i}. {t['name']} ({t['type']}) volumen {t['volume']:.3f} pan {t.get('pan', 0):+.2f}{marca}")
        for e in t.get('effects') or []:
            print('   efecto:', json.dumps({k: v for k, v in e.items() if k != 'id'}, ensure_ascii=False))
        for r in sorted(t['regions'], key=lambda r: r['start']):
            print(f"   {r['start']:8.2f} → {r['start'] + r['length']:8.2f} s  desde {r.get('offset', 0):.2f}  ganancia {r.get('gain', 1):.2f}  {r['name']}  [{nombres.get(r['audioId'], r['audioId'])}]")


def sacar(ruta, carpeta):
    indice, audios = leer(ruta)
    d = pathlib.Path(carpeta)
    (d / 'audios').mkdir(parents=True, exist_ok=True)
    (d / 'proyecto.json').write_text(json.dumps(indice['projects'][0], ensure_ascii=False, indent=1))
    for a in indice['audio']:
        fin = mimetypes.guess_extension((a['type'] or '').split(';')[0]) or pathlib.Path(a['name']).suffix or '.bin'
        nombre = ''.join(c if c.isalnum() or c in '-_' else '_' for c in a['id']) + fin
        (d / 'audios' / nombre).write_bytes(audios[a['id']])
        print(a['id'], '→', d / 'audios' / nombre, '·', a['name'])


def vuelta(ruta, editado, salida, *nuevos):
    original = leer(ruta)[0]['projects'][0]
    p = json.loads(pathlib.Path(editado).read_text())
    if p['id'] != original['id']:
        sys.exit('El proyecto editado no es el mismo que el original')
    traidos = dict(x.split('=', 1) for x in nuevos)
    faltan = {i for i in usados(p) if not i.startswith('demo:')} - set(usados(original)) - set(traidos)
    if faltan:
        sys.exit(f'Falta decir qué archivo es cada audio nuevo: {sorted(faltan)}')
    p['para'], p['deVersion'] = original['id'], original.get('updatedAt') or 0
    audio, partes, offset = [], [], 0
    for i, archivo in traidos.items():
        b = pathlib.Path(archivo).read_bytes()
        audio.append(dict(id=i, name=pathlib.Path(archivo).name, type=mimetypes.guess_type(archivo)[0] or 'audio/wav', size=len(b), offset=offset))
        partes.append(b)
        offset += len(b)
    cabeza = json.dumps(dict(v=1, at=0, projects=[p], audio=audio), ensure_ascii=False).encode()
    pathlib.Path(salida).write_bytes(b'ARCADIA1' + struct.pack('<I', len(cabeza)) + cabeza + b''.join(partes))
    print(f'{salida}: {len(audio)} audio(s) nuevo(s). Súbelo a /salida/<nombre>.arcadia del Volume, con permiso de Abraham.')


def mezcla(ruta, salida):
    import base64

    from playwright.sync_api import sync_playwright

    class Callado(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Callado, directory=str(RAIZ)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    pid = leer(ruta)[0]['projects'][0]['id']
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome')
        pg = b.new_page()
        pg.goto(f'http://localhost:{s.server_port}/index.html?debug')
        pg.wait_for_function('window.__arcadia && __arcadia.S().projects.length')
        pg.set_input_files('#backup-input', ruta)
        pg.wait_for_function('id => __arcadia.S().projects.some((p) => p.id === id)', arg=pid, timeout=300000)
        pg.evaluate('id => { location.hash = "p-" + id; }', pid)
        pg.wait_for_function('() => { const a = __arcadia, p = a.S().project; return p && p.tracks.every((t) => t.regions.every((r) => a.engine.buffers.get(r.audioId))); }', timeout=300000)
        texto = pg.evaluate("""async () => { const a = __arcadia, w = await a.engine.exportWav(a.S().project), b = w instanceof Blob ? w : new Blob([w]);
          return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(b); }); }""")
        b.close()
    pathlib.Path(salida).write_bytes(base64.b64decode(texto))
    print(salida, 'listo')


if __name__ == '__main__':
    ordenes = dict(ver=ver, sacar=sacar, mezcla=mezcla, vuelta=vuelta)
    if len(sys.argv) < 3 or sys.argv[1] not in ordenes:
        sys.exit(__doc__)
    ordenes[sys.argv[1]](*sys.argv[2:])
