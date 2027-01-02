"""Publica la nube de Arcadia en Modal, en el espacio `abraham-ct-music` (aparte de Quimera: no puede ver sus datos).

    modal deploy -e abraham-ct-music servidor/estudio_modal.py

Sin GPU, sin min_containers y con un solo contenedor. No hay secretos: el permiso del celular es el mismo de la bandeja
de Quimera, y este servidor le pregunta a Quimera si sirve."""
from pathlib import Path

import modal

AQUI = Path(__file__).parent
QUIMERA = "https://uknowmjau--amia-web.us-east.modal.run/api/bandeja"
app = modal.App("arcadia-estudio")
volumen = modal.Volume.from_name("arcadia-estudio", create_if_missing=True, version=2)
imagen = (modal.Image.debian_slim(python_version="3.12").pip_install("fastapi==0.170.9")
          .add_local_file(AQUI / "estudio_datos.py", "/root/estudio_datos.py").add_local_file(AQUI / "estudio_api.py", "/root/estudio_api.py"))
comun = dict(image=imagen, volumes={"/estudio": volumen}, max_containers=1)


@app.function(**comun, cpu=0.25, memory=512, timeout=150, scaledown_window=60)
@modal.concurrent(max_inputs=8)
@modal.asgi_app()
def web():
    import urllib.error
    import urllib.request

    from estudio_api import crear_api
    from estudio_datos import Estudio

    def es_valido(permiso: str):
        try:
            pedido = urllib.request.Request(QUIMERA, headers={"X-Bandeja": permiso})
            with urllib.request.urlopen(pedido, timeout=60) as r:
                return r.status == 200
        except urllib.error.HTTPError as error:
            return False if error.code in (401, 403) else None
        except Exception:
            return None

    return crear_api(Estudio(Path("/estudio")), es_valido, volumen.commit, volumen.reload)


@app.function(**comun, cpu=0.25, memory=512, timeout=120)
def listar() -> list:
    from estudio_datos import Estudio
    volumen.reload()
    return Estudio(Path("/estudio")).listar()


@app.function(**comun, cpu=0.5, memory=512, timeout=600)
def empaquetar(proyecto_id: str) -> str:
    from estudio_datos import Estudio
    volumen.reload()
    ruta = Estudio(Path("/estudio")).empaquetar(proyecto_id)
    volumen.commit()
    return ruta
