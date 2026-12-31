"""Los frenos para Antigravity y los de git: bloquean, preguntan y dejan pasar lo mismo que los de Claude Code."""
import json
import os
import pathlib
import subprocess
import sys
import tempfile

from _comun import revisar, terminar

RAIZ = pathlib.Path(__file__).resolve().parent.parent
LLAVE = 'gh' + 'p_' + 'a' * 36      # de mentira, y partida para que la revisión no la confunda con una real


def freno(nombre, **args):
    r = subprocess.run([sys.executable, '-B', str(RAIZ / '.agents/hooks/freno.py')], capture_output=True, text=True,
                       input=json.dumps({'toolCall': {'name': nombre, 'args': args}}))
    return json.loads(r.stdout)['decision'] if r.returncode == 0 else f'salió con {r.returncode}'


for que, espera, nombre, args in [
    ('correr pruebas pasa', 'allow', 'run_command', {'CommandLine': 'python3 pruebas/correr.py --rapida'}),
    ('subir una rama pasa', 'allow', 'run_command', {'CommandLine': 'git push -u origin reto/tono'}),
    ('subir a main pregunta', 'force_ask', 'run_command', {'CommandLine': 'git push origin HEAD:main'}),
    ('unir un PR pregunta', 'force_ask', 'run_command', {'CommandLine': 'gh pr merge 9 --merge'}),
    ('escribir código pasa', 'allow', 'write_file', {'Path': 'js/estirar.js', 'Content': 'export const a = 1;'}),
    ('escribir una llave se bloquea', 'deny', 'write_file', {'Path': 'js/x.js', 'Content': f"const k='{LLAVE}'"}),
    ('editar con una llave se bloquea', 'deny', 'edit_file', {'Path': str(RAIZ / 'js/app.js'), 'Target': 'a', 'Replacement': LLAVE}),
    ('si el freno no entiende el pedido, bloquea', 'deny', 'run_command', {}),
]:
    d = freno(nombre, **args)
    revisar(que, d == espera, '' if d == espera else d)

# Los de git, en un repo de mentira
with tempfile.TemporaryDirectory() as t:
    t = pathlib.Path(t)
    limpio = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    def g(*a): return subprocess.run(['git', '-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', *a], cwd=t / 'r', env=limpio, capture_output=True, text=True)
    subprocess.run(['git', 'init', '-q', '--bare', str(t / 'nube')], check=True)
    subprocess.run(['git', 'init', '-q', '-b', 'main', str(t / 'r')], check=True)
    for f in ('.githooks/pre-commit', '.githooks/pre-push', 'pruebas/_prohibido.py'):
        d = t / 'r' / f
        d.parent.mkdir(exist_ok=True); d.write_bytes((RAIZ / f).read_bytes()); d.chmod(0o755)
    g('config', 'core.hooksPath', '.githooks'); g('remote', 'add', 'origin', str(t / 'nube'))
    g('add', '-A'); revisar('git deja guardar código', g('commit', '-qm', 'a').returncode == 0)
    (t / 'r/voz.wav').write_text('x'); g('add', '-A')
    revisar('git no deja guardar un audio', g('commit', '-qm', 'b').returncode != 0)
    g('rm', '-qf', 'voz.wav'); (t / 'r/a.js').write_text(LLAVE); g('add', '-A')
    revisar('git no deja guardar una llave', g('commit', '-qm', 'c').returncode != 0)
    revisar('git no deja subir a main', g('push', 'origin', 'HEAD:main').returncode != 0)
    revisar('git deja subir otra rama', g('push', 'origin', 'HEAD:reto/x').returncode == 0)
terminar()
