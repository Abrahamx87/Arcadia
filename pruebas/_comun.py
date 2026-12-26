"""Piezas compartidas por las pruebas de Arcadia: dirección local, audios de ejemplo y resultado claro (pasa / falla).

Cada prueba llama a revisar(...) por cada cosa que debe cumplirse y termina con terminar(errores).
Si algo no se cumple, la prueba sale con código 1: así GitHub y cualquier IA se enteran sin tener que leer números.
"""
import math
import os
import pathlib
import struct
import sys
import tempfile
import wave

URL = os.environ.get('ARCADIA_URL', 'http://localhost:8765') + '/index.html'
SALIDA = pathlib.Path(os.environ.get('ARCADIA_CAPTURAS') or pathlib.Path(tempfile.gettempdir()) / 'arcadia-pruebas')
SALIDA.mkdir(parents=True, exist_ok=True)
_fallas = []


def captura(nombre):
    """Ruta para guardar una captura de pantalla de la prueba."""
    return str(SALIDA / nombre)


def revisar(que, cumple, detalle=''):
    """Anota si algo se cumple. No se detiene en la primera falla: muestra todas."""
    print(f"{'OK   ' if cumple else 'FALLA'} {que}" + (f' → {detalle}' if detalle != '' else ''))
    if not cumple:
        _fallas.append(que)
    return bool(cumple)


def pendiente(que, cumple, detalle=''):
    """Error ya conocido y anotado en AGENTS.md: se muestra siempre, pero todavía no pone la prueba en rojo.
    Al arreglarlo, cámbialo por revisar(...) para que no vuelva."""
    print(f"{'OK   ' if cumple else 'PENDIENTE'} {que}" + (f' → {detalle}' if detalle != '' else ''))


def cerca(a, b, margen):
    return abs(float(a) - float(b)) <= margen


def terminar(errores=()):
    """Última línea de cada prueba: los errores de JavaScript también cuentan como falla."""
    revisar('sin errores de JavaScript', not errores, list(errores)[:5] or '')
    if _fallas:
        print(f'\n{len(_fallas)} falla(s): ' + '; '.join(_fallas))
        sys.exit(1)


def abrir_menu(pg):
    """Desde la v0.56 el menú flotante sale al tocar el botoncito «Menú flotante»."""
    if not pg.evaluate("__arcadia.S().menuOpen"):
        pg.click('#menu-pill')
        pg.wait_for_timeout(200)


def _wav(nombre, segundos, muestra, sr=48000):
    ruta = SALIDA / nombre
    if not ruta.exists():
        datos = b''.join(struct.pack('<h', int(max(-1, min(1, muestra(i / sr))) * 32767)) for i in range(int(segundos * sr)))
        with wave.open(str(ruta), 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(datos)
    return str(ruta)


def voz_ejemplo():
    """20 s a 48 kHz que suben, bajan y cambian de tono como una voz (sintética: nada con derechos)."""
    def m(t):
        fase = 2 * math.pi * (180 * t - 30 / (2 * math.pi * 0.7) * math.cos(2 * math.pi * 0.7 * t))
        return (0.35 * math.sin(fase) + 0.12 * math.sin(2 * fase)) * (0.55 + 0.45 * math.sin(2 * math.pi * 1.3 * t))
    return _wav('voz48.wav', 20, m)


def clic_ejemplo():
    """Un clic de 1 ms en el segundo 1, para medir retrasos."""
    return _wav('clic48.wav', 4, lambda t: 0.9 if 1 <= t < 1.001 else 0)


# Hace creer a la página que está dentro del APK, para simular bocina y audífonos Bluetooth.
APP_SIMULADA = """
window.__ls={};window.__route={type:'speaker',name:'Bocina del celular'};
const plug=new Proxy({},{get:(t,k)=>{
  if(k==='addListener')return (ev,fn)=>{(__ls[ev]||=[]).push(fn);return {remove(){}}};
  if(k==='audioRoute')return async()=>__route;
  if(k==='appInfo')return async()=>({versionName:'x',versionCode:1});
  if(k==='checkUpdate')return async()=>({available:false});
  if(k==='takeLaunchUrl')return async()=>({});
  if(k==='then')return undefined;
  return async()=>({});}});
window.Capacitor={isNativePlatform:()=>true,Plugins:{ArcadiaNative:plug}};
window.__fire=(r)=>{__route=r;(__ls.route||[]).forEach(f=>f(r))};
"""
