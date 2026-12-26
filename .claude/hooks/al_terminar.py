#!/usr/bin/env python3
"""Cuando Claude dice que terminó: si tocó la app, corre la revisión rápida y lo regresa a corregir si algo falla."""
import json
import pathlib
import subprocess
import sys

RAIZ = pathlib.Path(__file__).resolve().parents[2]
if json.load(sys.stdin).get('stop_hook_active'):
    sys.exit(0)     # ya se le avisó una vez en este turno: no dar vueltas sin fin
cambios = subprocess.run(['git', 'status', '--porcelain', '--', 'js', 'css', 'img', 'icons', 'index.html', 'sw.js', 'manifest.webmanifest', 'apk'],
                         cwd=RAIZ, capture_output=True, text=True).stdout
if not cambios.strip():
    sys.exit(0)
r = subprocess.run([sys.executable, '-B', str(RAIZ / 'pruebas/revision_rapida.py')], cwd=RAIZ, capture_output=True, text=True)
if r.returncode:
    print('La revisión rápida de Arcadia falló. Corrígelo antes de terminar:\n' + r.stdout + r.stderr, file=sys.stderr)
    sys.exit(2)
