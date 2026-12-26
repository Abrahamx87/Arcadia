#!/usr/bin/env python3
"""Corre las pruebas de Arcadia y dice con claridad qué pasó y qué falló.

  python3 pruebas/correr.py                 todas (unos 5 minutos)
  python3 pruebas/correr.py copiar_pegar    solo las que digas
  python3 pruebas/correr.py --rapida        solo la revisión de segundos (sin navegador)

Levanta su propio servidor, así que no hay que preparar nada. Necesita `pip install playwright` y Google Chrome.
"""
import functools
import http.server
import os
import pathlib
import subprocess
import sys
import threading
import time

AQUI = pathlib.Path(__file__).resolve().parent
RAIZ = AQUI.parent
LIMITE = 240  # segundos por prueba


class Callado(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def una(nombre, entorno):
    t = time.time()
    try:
        r = subprocess.run([sys.executable, str(AQUI / f'{nombre}.py')], cwd=RAIZ, env=entorno, timeout=LIMITE,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
        return r.returncode == 0, r.stdout, time.time() - t
    except subprocess.TimeoutExpired as e:
        previo = e.stdout or ''
        previo = previo.decode('utf-8', 'replace') if isinstance(previo, bytes) else previo
        return False, previo + f'\nSe tardó más de {LIMITE} s', time.time() - t


def main():
    pedidas = [pathlib.Path(a).stem for a in sys.argv[1:] if not a.startswith('--')]
    existentes = sorted(p.stem for p in AQUI.glob('*.py') if p.stem not in ('correr', 'revision_rapida') and p.stem[0] != '_')
    raras = [p for p in pedidas if p not in existentes + ['revision_rapida']]
    if raras:
        sys.exit(f"No existe: {', '.join(raras)}. Hay: {', '.join(existentes)}")
    nombres = ['revision_rapida'] if '--rapida' in sys.argv else (pedidas or ['revision_rapida'] + existentes)

    servidor = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Callado, directory=str(RAIZ)))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    entorno = {**os.environ, 'ARCADIA_URL': f'http://localhost:{servidor.server_port}', 'PYTHONIOENCODING': 'utf-8',
               'PYTHONDONTWRITEBYTECODE': '1'}
    fallas, dudosas, pendientes = [], [], []
    for n in nombres:
        ok, salida, seg = una(n, entorno)
        if not ok and n != 'revision_rapida':
            # Un segundo intento separa un tropiezo de la máquina de una falla real. Siempre se avisa.
            print(f'… {n} falló; segundo intento\n{salida.strip()}\n', flush=True)
            ok, salida, seg = una(n, entorno)
            if ok:
                dudosas.append(n)
        print(f"{'✅' if ok else '❌'} {n} ({seg:.0f} s)", flush=True)
        if not ok:
            fallas.append(n)
            print(salida.strip() + '\n', flush=True)
        pendientes += [f'{n}: {x[10:]}' for x in salida.splitlines() if x.startswith('PENDIENTE ')]
        if ok and pedidas:
            print(salida.strip() + '\n', flush=True)
    servidor.shutdown()
    print(f'\n{len(nombres) - len(fallas)} de {len(nombres)} pasaron.')
    if dudosas:
        print('⚠️ Pasaron hasta el segundo intento: ' + ', '.join(dudosas))
    for x in pendientes:
        print('📌 Error conocido, sin arreglar todavía: ' + x)
    if fallas:
        sys.exit('❌ Fallaron: ' + ', '.join(fallas))


if __name__ == '__main__':
    main()
