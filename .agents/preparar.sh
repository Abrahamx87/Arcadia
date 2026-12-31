#!/usr/bin/env bash
# Deja lista la máquina de una IA en la nube (Antigravity u otra): frenos de git, Playwright y Google Chrome.
# Se puede correr las veces que sea. No necesita ninguna llave.
set -u
cd "$(dirname "$0")/.."
chmod +x .githooks/*
git config core.hooksPath .githooks && echo "✅ Frenos de git puestos"
python3 -m pip install --quiet -r pruebas/requisitos.txt || python3 -m pip install --quiet --break-system-packages -r pruebas/requisitos.txt
command -v google-chrome >/dev/null || python3 -m playwright install --with-deps chrome
falta=0
command -v google-chrome >/dev/null && echo "✅ $(google-chrome --version)" || { echo "❌ Falta Google Chrome: las pruebas con navegador no van a correr"; falta=1; }
command -v node >/dev/null && echo "✅ Node $(node --version)" || echo "⚠️ Falta Node: no se revisará la escritura del JavaScript"
python3 pruebas/correr.py --rapida || falta=1
exit $falta
