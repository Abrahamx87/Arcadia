"""La copia en la nube de los proyectos de Arcadia, para que Claude los abra directo. Sin Modal: se prueba en cualquier computadora.

Carpeta (Volume `arcadia-estudio`):
  proyectos/<id>.json    {v, recibido, app, project, audio: [{id, name, type, size}]}
  audios/<id>            cada audio, una sola vez aunque lo usen varios proyectos
  partes/<id>~<tam>~<peso>/<n>  audios a medio subir: al regresar sigue desde ahí
  salida/<id>.arcadia    lo que Claude deja listo; Arcadia lo recoge y lo retira
  paquetes/<id>.arcadia  un proyecto completo en un archivo, para que Claude lo baje
"""
from __future__ import annotations

import json
import re
import shutil
import struct
import time
from pathlib import Path
from urllib.parse import quote

ID = re.compile(r"^[\w:.-]{1,140}$")
TROZO = 4 * 1024 * 1024
MAX_AUDIO = 1024 ** 3              # 1 GB por audio
MAX_TOTAL = 200 * 1024 ** 3        # freno: el primer TiB es gratis, pero un error no debe llenarlo
SUBIDA = (1024 * 1024, TROZO)       # tamaños de pedazo al subir: 1 MB (v0.70) y 4 MB (v0.69)
HUERFANO_S = 7 * 24 * 3600         # un audio que ya no usa ningún proyecto se borra a la semana
MAGIA = b"ARCADIA1"


class Falta(ValueError):
    """Error con el código HTTP que le toca."""

    def __init__(self, codigo: int, texto: str):
        super().__init__(texto)
        self.codigo = codigo


def _seguro(i: str) -> str:
    """Nombre de archivo para un identificador. Nunca puede salirse de su carpeta."""
    if not isinstance(i, str) or not ID.match(i) or set(i) <= {"."}:
        raise Falta(400, "Identificador inválido.")
    return quote(i, safe="")


class Estudio:
    def __init__(self, base: Path):
        self.base = Path(base)

    def _dir(self, nombre: str) -> Path:
        d = self.base / nombre
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _escribir(self, destino: Path, datos: bytes) -> None:
        destino.parent.mkdir(parents=True, exist_ok=True)
        parcial = destino.with_name(destino.name + ".parcial")
        parcial.write_bytes(datos)
        parcial.replace(destino)               # de un golpe: nadie lee uno a medias

    # ---------- del celular a la nube ----------
    def guardar_proyecto(self, datos: bytes) -> dict:
        """Guarda el proyecto solo si ya están todos sus audios; si no, dice cuáles faltan y no cambia nada."""
        try:
            d = json.loads(datos)
            proyecto, audio = d["project"], d["audio"]
            pid = _seguro(proyecto["id"])
            pedidos = {_seguro(a["id"]): (a["id"], int(a["size"])) for a in audio}
            assert isinstance(proyecto["tracks"], list)
            tam = int(d.get("tam") or TROZO)
            assert tam in SUBIDA
        except Falta:
            raise
        except Exception:
            raise Falta(400, "El proyecto llegó mal.")
        hay = self._dir("audios")
        faltan = [i for n, (i, peso) in pedidos.items() if not (hay / n).is_file() or (hay / n).stat().st_size != peso]
        if faltan:
            # lo que ya llegó de cada uno: el celular sigue donde se quedó en vez de empezar de cero
            return {"ok": False, "faltan": faltan, "partes": {i: self._llegaron(_seguro(i), tam, pedidos[_seguro(i)][1]) for i in faltan}}
        cuerpo = {"v": 1, "recibido": int(time.time() * 1000), "app": str(d.get("app") or "")[:20], "project": proyecto,
                  "audio": [{"id": a["id"], "name": str(a.get("name") or "")[:200], "type": str(a.get("type") or "")[:60], "size": int(a["size"])} for a in audio],
                  "perdidos": [str(x)[:140] for x in d.get("perdidos") or []][:200]}
        self._escribir(self._dir("proyectos") / f"{pid}.json", json.dumps(cuerpo, ensure_ascii=False).encode())
        self.limpiar()
        return {"ok": True}

    def _llegaron(self, nombre: str, tam: int, peso: int) -> list[int]:
        caja = self.base / "partes" / f"{nombre}~{tam}~{peso}"
        return sorted(int(x.name) for x in caja.iterdir() if x.name.isdigit()) if caja.is_dir() else []

    def guardar_parte(self, audio_id: str, n: int, de: int, datos: bytes, tam: int = TROZO, peso: int = 0) -> dict:
        nombre = _seguro(audio_id)
        if tam not in SUBIDA or not (1 <= de <= MAX_AUDIO // tam and 0 <= n < de) or not datos or len(datos) > tam or (n < de - 1 and len(datos) != tam):
            raise Falta(400, "Pedazo inválido.")
        if n == 0 and sum(a.stat().st_size for a in self._dir("audios").iterdir()) > MAX_TOTAL:
            raise Falta(507, "La nube de Arcadia está llena.")
        listo = self._dir("audios") / nombre
        if peso and listo.is_file() and listo.stat().st_size == peso:
            return {"listo": True}               # un pedazo repetido de un audio que ya quedó completo
        caja = self.base / "partes" / f"{nombre}~{tam}~{max(0, peso)}"
        self._escribir(caja / str(n), datos)
        for vieja in caja.iterdir():             # restos de otra versión del mismo audio
            if vieja.name.isdigit() and int(vieja.name) >= de:
                vieja.unlink()
        faltan = [i for i in range(de) if not (caja / str(i)).is_file()]
        if faltan:
            return {"listo": False, "faltan": faltan}
        destino = self._dir("audios") / nombre
        parcial = destino.with_name(nombre + ".parcial")
        with open(parcial, "wb") as f:
            for i in range(de):
                f.write((caja / str(i)).read_bytes())
        parcial.replace(destino)
        shutil.rmtree(caja, ignore_errors=True)
        return {"listo": True}

    def quitar(self, proyecto_id: str) -> dict:
        r = self._dir("proyectos") / f"{_seguro(proyecto_id)}.json"
        habia = r.is_file()
        r.unlink(missing_ok=True)
        (self._dir("paquetes") / f"{_seguro(proyecto_id)}.arcadia").unlink(missing_ok=True)
        self.limpiar(0)                          # lo borró él: sus audios también se van ya
        return {"ok": True, "habia": habia}

    def quitar_todo(self) -> dict:
        for nombre in ("proyectos", "audios", "partes", "paquetes"):
            shutil.rmtree(self.base / nombre, ignore_errors=True)
        return {"ok": True}

    def limpiar(self, edad: float = HUERFANO_S) -> None:
        usados = set()
        for p in self._dir("proyectos").glob("*.json"):
            try:
                usados |= {_seguro(a["id"]) for a in json.loads(p.read_bytes())["audio"]}
            except (ValueError, KeyError, OSError):
                return                           # si uno no se puede leer, no se borra nada
        ahora = time.time()
        for caja in self._dir("partes").iterdir():           # subidas abandonadas
            if ahora - max((x.stat().st_mtime for x in caja.iterdir()), default=caja.stat().st_mtime) >= HUERFANO_S:
                shutil.rmtree(caja, ignore_errors=True)
        for a in self._dir("audios").iterdir():
            if a.name not in usados and ahora - a.stat().st_mtime >= edad:
                a.unlink(missing_ok=True)

    # ---------- para Claude ----------
    def listar(self) -> list[dict]:
        salida = []
        for r in self._dir("proyectos").glob("*.json"):
            d = json.loads(r.read_bytes())
            p = d["project"]
            salida.append({"id": p["id"], "titulo": p.get("title"), "bpm": p.get("bpm"), "pistas": [t.get("name") for t in p["tracks"]],
                           "editado": p.get("updatedAt"), "recibido": d["recibido"], "mb": round(sum(a["size"] for a in d["audio"]) / 1048576, 1),
                           "en_eliminados": bool(p.get("deletedAt")), "perdidos": len(d.get("perdidos") or [])})
        return sorted(salida, key=lambda x: -(x["editado"] or 0))

    def empaquetar(self, proyecto_id: str) -> str:
        """Junta un proyecto con sus audios en paquetes/<id>.arcadia (se abre igual que un respaldo). Devuelve la ruta."""
        nombre = _seguro(proyecto_id)
        r = self._dir("proyectos") / f"{nombre}.json"
        if not r.is_file():
            raise Falta(404, "Ese proyecto no está en la nube.")
        d = json.loads(r.read_bytes())
        audio, offset = [], 0
        for a in d["audio"]:
            audio.append({**a, "offset": offset})
            offset += a["size"]
        indice = json.dumps({"v": 1, "at": d["recibido"], "projects": [d["project"]], "audio": audio}, ensure_ascii=False).encode()
        destino = self._dir("paquetes") / f"{nombre}.arcadia"
        parcial = destino.with_suffix(".parcial")
        with open(parcial, "wb") as f:
            f.write(MAGIA + struct.pack("<I", len(indice)) + indice)
            for a in audio:
                with open(self._dir("audios") / _seguro(a["id"]), "rb") as g:
                    shutil.copyfileobj(g, f, 1 << 20)
        parcial.replace(destino)
        return f"/paquetes/{destino.name}"

    # ---------- de regreso al celular ----------
    def salidas(self) -> list[dict]:
        lista = []
        for r in self._dir("salida").glob("*.arcadia"):
            try:
                with open(r, "rb") as f:
                    cabeza = f.read(12)
                    if cabeza[:8] != MAGIA:
                        raise ValueError("no es un proyecto de Arcadia")
                    largo = struct.unpack("<I", cabeza[8:])[0]
                    indice = json.loads(f.read(largo))
                st, p = r.stat(), indice["projects"][0]
                if st.st_size != 12 + largo + max((a["offset"] + a["size"] for a in indice.get("audio") or []), default=0):
                    raise ValueError("incompleto")
                lista.append({"id": r.stem, "titulo": str(p.get("title") or "Proyecto")[:80], "pistas": [t["name"] for t in p["tracks"]],
                              "bytes": st.st_size, "partes": -(-st.st_size // TROZO), "fecha": st.st_mtime})
            except Exception as error:           # uno dañado no tumba la lista
                print(f"[salida] {r.name}: {error}", flush=True)
        return sorted(lista, key=lambda x: -x["fecha"])

    def _salida(self, i: str) -> Path:
        if not re.match(r"^[\w-]{1,140}$", i or ""):
            raise Falta(404, "Ese proyecto ya no está.")
        return self._dir("salida") / f"{i}.arcadia"

    def parte_salida(self, i: str, n: int) -> bytes:
        r = self._salida(i)
        datos = b""
        if n >= 0 and r.is_file():
            with open(r, "rb") as f:
                f.seek(n * TROZO)
                datos = f.read(TROZO)
        if not datos:
            raise Falta(404, "Ese proyecto ya no está.")
        return datos

    def recibido(self, i: str) -> dict:
        r = self._salida(i)
        habia = r.is_file()
        r.unlink(missing_ok=True)
        return {"ok": True, "habia": habia}
