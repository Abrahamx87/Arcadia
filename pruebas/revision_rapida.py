"""Revisión de segundos, sin navegador: lo que rompe la app o filtra algo antes siquiera de abrirla."""
import json
import pathlib
import re
import shutil
import subprocess
import sys

from _prohibido import ARCHIVOS, secreto

RAIZ = pathlib.Path(__file__).resolve().parent.parent
fallas = []


def revisar(que, malos):
    print(f"{'FALLA' if malos else 'OK   '} {que}" + (f" → {'; '.join(malos)}" if malos else ''))
    if malos:
        fallas.append(que)


js = sorted((RAIZ / 'js').glob('*.js'))
node = shutil.which('node')
if node:
    malos = []
    for f in js + [RAIZ / 'sw.js']:
        modo = 'commonjs' if f.name == 'sw.js' else 'module'
        r = subprocess.run([node, f'--input-type={modo}', '--check', '-'], input=f.read_text('utf-8'), capture_output=True, text=True)
        if r.returncode:
            malos.append(f.name + ': ' + next((x for x in r.stderr.splitlines() if 'Error' in x), 'no se puede leer'))
    revisar('el código JavaScript no tiene errores de escritura', malos)
else:
    print('AVISO no hay Node: no se revisó la escritura del JavaScript')

app, sw = (RAIZ / 'js/app.js').read_text('utf-8'), (RAIZ / 'sw.js').read_text('utf-8')
v, c = re.search(r"VERSION = '([\d.]+)'", app), re.search(r"CACHE = 'arcadia-v(\d+)'", sw)
igual = v and c and v[1].split('.')[-1] == c[1]
revisar('la versión de js/app.js y la de la caché (sw.js) van juntas',
        [] if igual else [f"app {v and v[1]}, caché v{c and c[1]}: si no coinciden, el celular puede quedarse con lo viejo"])

guardados = set(re.findall(r"'\./([^']+)'", sw))
revisar('todo lo que guarda sw.js existe', [f for f in sorted(guardados) if not (RAIZ / f).is_file()])
revisar('todos los js funcionan sin internet (están en sw.js)', [f'js/{f.name}' for f in js if f'js/{f.name}' not in guardados])

malos = []
for f in ('manifest.webmanifest', 'apk/capacitor.config.json'):
    try:
        json.loads((RAIZ / f).read_text('utf-8'))
    except ValueError as e:
        malos.append(f'{f}: {e}')
revisar('los archivos de configuración se pueden leer', malos)

lista = subprocess.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=RAIZ, capture_output=True, text=True)
archivos = [a for a in lista.stdout.split('\0') if a and (RAIZ / a).is_file()]
revisar('git respondió', [] if archivos else ['no se pudo leer la lista de archivos'])
revisar('no hay audios, videos, modelos ni llaves de firma', [a for a in archivos if ARCHIVOS.search(a)])
malos = []
for a in archivos:
    tipo = secreto((RAIZ / a).read_bytes().decode('utf-8', 'ignore'))
    if tipo:
        malos.append(f'{a} ({tipo})')
revisar('no hay contraseñas ni llaves escritas', malos)

if fallas:
    sys.exit(1)
