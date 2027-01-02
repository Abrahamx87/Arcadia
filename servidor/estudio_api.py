"""Las rutas de la nube de Arcadia. `disco` guarda (commit) y refresca (reload) el Volume; en las pruebas no hace nada."""
from __future__ import annotations

import hashlib
import re
import threading
import time
from typing import Callable

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.requests import ClientDisconnect

from estudio_datos import TROZO, Estudio, Falta

ORIGENES = ["https://abrahamx87.github.io", "https://localhost"]     # la web y la app de Android (Capacitor)
TOKEN = re.compile(r"^[0-9a-f]{40}$")
MAX_JSON = 8 * 1024 * 1024
VALE_S = 24 * 3600                                                    # cada cuánto se vuelve a preguntar a Quimera


def crear_api(estudio: Estudio, es_valido: Callable[[str], bool | None], guardar=lambda: None, refrescar=lambda: None) -> FastAPI:
    """`es_valido(permiso)`: True, False, o None si Quimera no contestó."""
    api = FastAPI(title="Nube de Arcadia", docs_url=None, redoc_url=None, openapi_url=None)
    candado = threading.Lock()                # un solo contenedor: escribir y refrescar el disco nunca se cruzan
    conocidos: dict[str, tuple[bool, float]] = {}
    intentos: list[float] = []
    candado_permiso = threading.Lock()

    def permiso(x_bandeja: str | None = Header(default=None)) -> None:
        if not x_bandeja or not TOKEN.match(x_bandeja):
            raise HTTPException(401, "Sin permiso.")
        huella = hashlib.sha256(x_bandeja.encode()).hexdigest()       # el permiso nunca se guarda ni se escribe en registros
        with candado_permiso:
            bien, hora = conocidos.get(huella, (False, 0.0))
            if not (bien and time.time() - hora < VALE_S):
                ahora = time.time()
                intentos[:] = [t for t in intentos if ahora - t < 60]
                if len(intentos) >= 10:
                    raise HTTPException(429, "Demasiados intentos. Espera un minuto.")
                intentos.append(ahora)
                r = es_valido(x_bandeja)
                if r is None:
                    raise HTTPException(503, "No se pudo revisar el permiso. Intenta más tarde.")
                if not r:
                    conocidos.pop(huella, None)
                    raise HTTPException(401, "Sin permiso.")
                conocidos[huella] = (True, ahora)

    def cuerpo(tope: int):
        async def leer(request: Request, _=Depends(permiso)) -> bytes:
            datos = bytearray()
            try:
                async for pedazo in request.stream():
                    datos += pedazo
                    if len(datos) > tope:
                        raise HTTPException(413, "Demasiado grande.")
            except ClientDisconnect:              # se salió de la app o se fue la red: es normal, no un error del servidor
                raise HTTPException(408, "La conexión se cortó.")
            return bytes(datos)
        return leer

    @api.exception_handler(Falta)
    async def falta(_, error: Falta):
        return JSONResponse({"detail": str(error)}, status_code=error.codigo)

    def escribe(f, *a):
        with candado:
            r = f(*a)
            guardar()
            return r

    @api.post("/proyecto")
    def proyecto(datos: bytes = Depends(cuerpo(MAX_JSON))):
        return escribe(estudio.guardar_proyecto, datos)

    @api.post("/audio")
    def audio(id: str, n: int, de: int, tam: int = TROZO, peso: int = 0, datos: bytes = Depends(cuerpo(TROZO))):
        with candado:
            r = estudio.guardar_parte(id, n, de, datos, tam, peso)
            if r["listo"]:
                guardar()
            return r

    @api.post("/quitar", dependencies=[Depends(permiso)])
    def quitar(id: str):
        return escribe(estudio.quitar, id)

    @api.post("/quitar-todo", dependencies=[Depends(permiso)])
    def quitar_todo():
        return escribe(estudio.quitar_todo)

    @api.get("/salida", dependencies=[Depends(permiso)])
    def salida():
        with candado:
            refrescar()
            return JSONResponse({"proyectos": estudio.salidas()}, headers={"Cache-Control": "no-store"})

    @api.get("/salida/{i}/parte/{n}", dependencies=[Depends(permiso)])
    def parte(i: str, n: int):
        with candado:
            return Response(estudio.parte_salida(i, n), media_type="application/octet-stream", headers={"Cache-Control": "no-store"})

    @api.post("/salida/{i}/recibido", dependencies=[Depends(permiso)])
    def recibido(i: str):
        return escribe(estudio.recibido, i)

    api.add_middleware(CORSMiddleware, allow_origins=ORIGENES, allow_methods=["GET", "POST"], allow_headers=["X-Bandeja"], max_age=7200)
    return api
