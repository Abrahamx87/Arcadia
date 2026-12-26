#!/usr/bin/env python3
"""Frenos de Arcadia. Claude Code lo ejecuta ANTES de cada acción.

- Bloquea: guardar llaves, audios, videos o modelos en el repo (es público).
- Pregunta a Abraham: todo lo que publica (llegar a main, unir un PR, crear o borrar una versión).
- Lo demás pasa sin molestar.
"""
import json
import pathlib
import re
import subprocess
import sys

RAIZ = pathlib.Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(RAIZ / 'pruebas'))
from _prohibido import ARCHIVOS, secreto  # noqa: E402

PUBLICA = 'Esto publica Arcadia (la web y el APK que se actualiza en el celular). Abraham, ¿lo apruebas?'


def decidir(que, razon):
    print(json.dumps({'hookSpecificOutput': {'hookEventName': 'PreToolUse', 'permissionDecision': que,
                                             'permissionDecisionReason': razon}}, ensure_ascii=False))
    sys.exit(0)


def git(*a):
    return subprocess.run(['git', *a], cwd=RAIZ, capture_output=True, text=True).stdout


def sin_textos(cmd):
    """Quita mensajes y textos largos: un commit que solo MENCIONA «git push origin main» no publica nada."""
    cmd = re.sub(r"<<-?\s*(['\"]?)(\w+)\1.*?\n\s*\2\b", ' ', cmd, flags=re.S)
    return re.sub(r"(\s(?:-m|-am|--message|--body|--title|--notes|-b|-t)[ =]?)(\"(?:[^\"\\]|\\.)*\"|'[^']*')", r'\1TEXTO', cmd)


def revisar_commit(cmd):
    if not re.search(r'\bgit\b[^;&|\n]*\bcommit\b', cmd):
        return
    todo = bool(re.search(r'\bgit\b[^;&|\n]*\badd\b', cmd) or re.search(r'\bcommit\b[^;&|\n]*\s(-[a-z]*a[a-z]*|--all)\b', cmd))
    archivos = set(git('diff', '--cached', '--name-only', '--diff-filter=d', '-z').split('\0'))
    if todo:
        archivos |= set(git('ls-files', '-m', '-o', '--exclude-standard', '-z').split('\0'))
    archivos = {a for a in archivos if a}
    malos = sorted(a for a in archivos if ARCHIVOS.search(a))
    if malos:
        decidir('deny', f"No se guardan audios, videos, modelos ni llaves en el repo público: {', '.join(malos[:5])}. Sácalos del commit.")
    for a in sorted(archivos):
        textos = [git('show', f':{a}')]
        if todo and (RAIZ / a).is_file():
            textos.append((RAIZ / a).read_bytes().decode('utf-8', 'ignore'))
        tipo = next(filter(None, map(secreto, textos)), None)
        if tipo:
            decidir('deny', f'{a} contiene una {tipo}. Quítala: los secretos los pone Abraham en GitHub › Settings › Secrets.')


def revisar_publicar(cmd):
    for m in re.finditer(r'\bgit\b[^;&|\n]*?\bpush\b([^;&|\n]*)', cmd):
        resto = m[1]
        destinos = [p for p in resto.split() if not p.startswith('-')][1:]   # sin el nombre del remoto
        a_main = any(re.fullmatch(r"\+?(?:[^:]*:)?(?:refs/heads/)?main", d.strip('"\'')) for d in destinos)
        en_main = git('branch', '--show-current').strip() == 'main' and (not destinos or 'HEAD' in destinos)
        if a_main or en_main or re.search(r'--(all|mirror)\b', resto):
            decidir('ask', PUBLICA)
    if re.search(r'\bgh\s+pr\s+merge\b|/pulls/\d+/merge\b|\bgh\s+release\s+(create|delete|edit|upload)\b|\bgh\s+workflow\s+run\b', cmd):
        decidir('ask', PUBLICA)


def main():
    d = json.load(sys.stdin)
    herramienta, e = d.get('tool_name', ''), d.get('tool_input') or {}
    if herramienta == 'Bash':
        cmd = sin_textos(e.get('command', ''))
        revisar_commit(cmd)
        revisar_publicar(cmd)
    elif herramienta.startswith('mcp__'):
        if re.search('merge|release', herramienta) or e.get('branch') == 'main':
            decidir('ask', PUBLICA)
        tipo = secreto(json.dumps(e, ensure_ascii=False))
        if tipo:
            decidir('deny', f'Ese contenido lleva una {tipo}. No se escribe en el repo.')
    else:
        ruta = pathlib.Path(e.get('file_path') or '.')
        if RAIZ in ruta.resolve().parents:      # solo cuida este repo
            nuevo = ' '.join([str(e.get('content', '')), str(e.get('new_string', '')), json.dumps(e.get('edits', ''))])
            tipo = secreto(nuevo)
            if tipo:
                decidir('deny', f'Ese texto lleva una {tipo}. No se escribe en el repo.')


if __name__ == '__main__':
    try:
        main()
    except SystemExit:
        raise
    except Exception as x:   # si el freno se descompone, frena en vez de dejar pasar
        print(f'El freno falló ({type(x).__name__}: {x}). Revisa .claude/hooks/frenos.py', file=sys.stderr)
        sys.exit(2)
