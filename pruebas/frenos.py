# Los frenos de .claude/hooks: en una copia vacía se intenta de todo y se mira qué bloquean, qué preguntan y qué dejan pasar.
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
from _comun import revisar, terminar

RAIZ = pathlib.Path(__file__).resolve().parent.parent
FALSA = 'gh' + 'p_' + 'x' * 36          # se arma en partes para que esta prueba no parezca una llave

with tempfile.TemporaryDirectory() as tmp:
    R = pathlib.Path(tmp).resolve()
    shutil.copytree(RAIZ / '.claude', R / '.claude')
    (R / 'pruebas').mkdir()
    shutil.copy(RAIZ / 'pruebas/_prohibido.py', R / 'pruebas')
    git = lambda *a: subprocess.run(['git', *a], cwd=R, check=True, capture_output=True)
    git('init', '-q', '-b', 'main'); git('config', 'user.email', 'prueba@example.invalid'); git('config', 'user.name', 'Prueba')
    git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'rama')

    def freno(herramienta, **entrada):
        r = subprocess.run([sys.executable, str(R / '.claude/hooks/frenos.py')], cwd=R, text=True, capture_output=True,
                           input=json.dumps({'tool_name': herramienta, 'tool_input': entrada}))
        if r.returncode:
            return f'código {r.returncode}: {r.stderr[:200]}'
        return json.loads(r.stdout)['hookSpecificOutput']['permissionDecision'] if r.stdout.strip() else 'pasa'

    def caso(esperado, que, herramienta='Bash', **e):
        d = freno(herramienta, **e)
        revisar(f'{esperado}: {que}', d == esperado, '' if d == esperado else d)

    for c in ('git push origin main', 'git push -u origin HEAD:main', 'git push --force origin rama:refs/heads/main', 'cd x && git push origin main',
              'git push --all origin', 'gh pr merge 3 --merge', 'gh api repos/a/b/pulls/3/merge -X PUT', 'gh release delete v1', 'gh workflow run apk.yml'):
        caso('ask', c, command=c)
    for c in ('git push -u origin rama', 'git push origin arreglo/main-menu', 'git status', 'ls', 'git commit -m "explica git push origin main"',
              'gh api repos/a/b/pulls -X POST', 'python3 pruebas/correr.py', 'git fetch origin main'):
        caso('pasa', c, command=c)
    caso('ask', 'unir un PR con el conector', 'mcp__github__merge_pull_request', pullNumber=3)

    (R / 'voz.wav').write_bytes(b'RIFF')
    caso('deny', 'guardar un audio', command='git add -A && git commit -m x')
    caso('pasa', 'commit que no incluye el audio suelto', command='git commit -m x')
    (R / 'voz.wav').unlink()
    (R / 'nota.txt').write_text(FALSA)
    caso('deny', 'guardar una llave', command='git add nota.txt && git commit -m x')
    git('add', 'nota.txt')
    caso('deny', 'llave ya preparada', command='git commit -m x')
    git('rm', '-q', '--cached', 'nota.txt'); (R / 'nota.txt').unlink()
    caso('deny', 'escribir una llave', 'Write', file_path=str(R / 'js.js'), content='x=' + FALSA)
    caso('deny', 'editar y meter una llave', 'Edit', file_path=str(R / 'js.js'), old_string='a', new_string=FALSA)
    caso('pasa', 'editar código normal', 'Edit', file_path=str(R / 'js.js'), old_string='a', new_string='const a = 1')
    git('checkout', '-q', 'main')
    caso('ask', 'git push a secas estando en main', command='git push')
    r = subprocess.run([sys.executable, str(R / '.claude/hooks/frenos.py')], cwd=R, text=True, capture_output=True, input='basura')
    revisar('si el freno se descompone, frena', r.returncode == 2, r.returncode)
terminar()
