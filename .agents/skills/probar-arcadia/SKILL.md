---
name: probar-arcadia
description: Comprueba un cambio de Arcadia antes de decir que está listo. Úsala siempre después de tocar js/, css/, index.html, sw.js o apk/, y al escribir una prueba nueva.
---
# Probar Arcadia

«Terminado» significa: las pruebas pasan, viste la pantalla y puedes enseñar la evidencia.

1. **Mientras trabajas:** `python3 pruebas/correr.py --rapida` y la prueba de lo que tocas (`python3 pruebas/correr.py nombre`).
2. **Prueba nueva:** copia la forma de una existente en `pruebas/`, con `revisar(...)` y `terminar(errs)`. Mírala fallar sin tu cambio.
   Mide el sonido con números (nota, milésimas, dB), no con «se ve bien». Agrégala a la tabla de `pruebas/LEEME.md`.
3. **Mira la pantalla:** toma capturas a 412×900 con `device_scale_factor=2`, ábrelas y revísalas: nada cortado, nada encimado.
4. **Todo:** `python3 pruebas/correr.py` (5 a 10 minutos). No corras dos a la vez: la medición de tiempos se altera.
5. **Informe:** qué pasó, qué no se pudo probar (S25 Ultra, Bluetooth, APK) y las capturas.

Si una prueba vieja falla, el error es de tu cambio hasta demostrar lo contrario. Nunca la aflojes ni la borres para que pase.
