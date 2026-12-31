---
name: sonido-arcadia
description: Reglas para tocar el audio de Arcadia sin meter clics, desfases ni cambios de volumen. Úsala al modificar engine.js, effects.js, master.js, cutfx.js, worklets, regiones, exportar, tono o velocidad.
---
# Sonido de Arcadia

Abraham trabaja canciones de artistas: un clic o un desfase es inaceptable.

- **Dos caminos, un resultado.** Lo que suena con ▶ (`play`) y lo que se exporta (`renderMix`) deben coincidir. Si cambias uno, revisa el otro.
- **Uniones.** Usa `playPiece`: recibe la hora en que termina el pedazo. No pases la duración a `src.start` (regresan los clics de la v0.61).
- **Audio original intacto.** Un efecto crea un audio nuevo: `engine.registerBuffer(id, buf)` + `store.saveAudio(id, encodeWavFloat(buf), nombre)`.
  Guarda `orig: makeOrig(...)` para que «Quitar efectos» funcione aunque después muevan, corten o recorten la región.
- **Un cambio = un `commit(...)`** = un toque de ↶. Prepara todo el audio antes y haz el `commit` al final; si algo falla, el proyecto queda igual.
- **Cuida** frecuencias distintas (44.1 y 48 kHz), mono y estéreo (`toStereo` evita +3 dB), ganancia, fades y el atraso propio del efecto.
- **Celular.** Canciones de 4 minutos y 12 pistas: libera memoria, procesa por pedazos y muestra avance con `busy(...)`.
- **Historia.** `grep` en `docs/HISTORIAL.md` antes de tocar sincronía, fades o la línea blanca.
