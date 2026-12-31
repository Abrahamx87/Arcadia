#!/usr/bin/env python3
"""Los mismos frenos de Claude Code (.claude/hooks/frenos.py), traducidos a Antigravity. Las reglas viven solo allá.

Antigravity deja pasar la acción si el freno se descompone: por eso aquí cualquier error termina en «deny».
"""
import json
import pathlib
import subprocess
import sys

RAIZ = pathlib.Path(__file__).resolve().parents[2]


def responder(que, razon=''):
    print(json.dumps({'decision': que, 'reason': razon}, ensure_ascii=False))
    sys.exit(0)


def main():
    accion = json.load(sys.stdin)['toolCall']
    a = accion.get('args') or {}
    nombre = accion['name']
    ruta = str(RAIZ / a.get('Path', '.'))      # si ya es completa, se queda igual
    if nombre == 'run_command':
        pedido = {'tool_name': 'Bash', 'tool_input': {'command': a['CommandLine']}}
    elif nombre == 'write_file':
        pedido = {'tool_name': 'Write', 'tool_input': {'file_path': ruta, 'content': a.get('Content', '')}}
    elif nombre == 'edit_file':
        pedido = {'tool_name': 'Edit', 'tool_input': {'file_path': ruta, 'new_string': a.get('Replacement', '')}}
    else:
        responder('allow')
    r = subprocess.run([sys.executable, '-B', str(RAIZ / '.claude/hooks/frenos.py')], input=json.dumps(pedido),
                       capture_output=True, text=True, timeout=15)
    if r.returncode:
        responder('deny', r.stderr.strip() or 'El freno falló')
    if not r.stdout.strip():
        responder('allow')
    d = json.loads(r.stdout)['hookSpecificOutput']
    responder({'ask': 'force_ask'}.get(d['permissionDecision'], d['permissionDecision']), d['permissionDecisionReason'])


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as x:
        responder('deny', f'El freno falló ({type(x).__name__}: {x}). Revisa .agents/hooks/freno.py')
