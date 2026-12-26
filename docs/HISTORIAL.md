# Historial de Arcadia

Lo ya terminado, movido desde `AGENTS.md` sin cambiarle nada. Lo más reciente se queda allá.

- v0.51: al pausar, la línea se desliza hasta donde termina el sonido (antes brincaba ~0.4 s en el APK); solo el
    dedo/rueda mueve la canción con el scroll (los scroll que provoca la app ya no cambian la posición).
- v0.52: sincronía propia por aparato (`S.settings.syncBy`: `speaker`, `wired`, `usb`, `bt:<nombre>`). El APK avisa
    el cambio de salida (`ArcadiaNativePlugin.audioRoute` + evento `route`, `js/native.js › watchRoute`). Bluetooth
    nuevo arranca con `getOutputLatency` oculto de Android (si existe) o 220 ms y ofrece calibrar.
- v0.53: calibración automática con el micrófono (`js/autocalib.js`): 8 chirridos, correlación, vuelta completa
    menos lo que tarda el micrófono (`S.settings.micInMs`, se aprende calibrando con la bocina). Probado solo con
    micrófono simulado en el navegador (detecta 250 ms extra con ±0 ms); **falta probar en el S25 Ultra con audífonos
    Bluetooth reales** (riesgo: que Android pase los audífonos a "modo llamada" al abrir el micrófono).
- v0.54: chirridos ~9 dB más fuertes (80 ms casi planos) y, en el APK, `normalAudio()` regresa Android a modo
    música si al abrir el micrófono lo pasó a "modo llamada" (los Bluetooth se oían bajito). Sin probar en el celular.
- v0.55 (19 dic): **Quitar efectos** en ⋮ (regresa la región al audio original: al hornear un efecto la región
    guarda `orig = {t0, pieces}`; `restorePieces` funciona aunque la muevas o la cortes) y «Quitar todos los efectos de
    la pista» en la hoja de efectos. **Fades profesionales**: 4 curvas (`FADE_SHAPES` en engine.js: suave = S/coseno
    (nueva por defecto), natural = x², lineal, potente = seno/igual potencia, la de antes; las regiones viejas la
    conservan), curva real dibujada sobre la región, agarraderas arrastrables en las esquinas de arriba (como BandLab)
    y selector de curva con explicación en el panel. Probado en navegador (ganancias exactas: suave mitad 0.5,
    natural mitad 0.25); falta probar el arrastre con el dedo en el celular.
- v0.56: el menú flotante ya no sale solo: al seleccionar aparece abajo el botoncito «Menú flotante» (`#menu-pill`,
    `S.menuOpen`; se esconde al quitar la selección). «Quitar efectos» siempre está en ⋮ (gris si no hay nada que
    quitar; los efectos puestos antes de la v0.55 no guardaron su original).
- v0.57: arreglo de la línea blanca congelada mientras suena: `heardTime()` ya no confía en un
    `getOutputTimestamp` viejo/trabado de Android (debe ser fresco, avanzar y tener 0–0.6 s de atraso creíble).
    Reproducido en navegador con un reloj trabado (antes 00:00.0 tras 2 s, ahora 00:01.9).
- v0.58: la línea se volvió a trabar en su celular. Se blindaron las otras dos causas posibles: Android deja de dar
    cuadros de animación (vigilante `setInterval` que mueve la línea y re-arma rAF; `tick` agenda primero y atrapa
    errores) y retraso de salida absurdo (>0.8 s → 0.15 s; rescate si el audio lleva >1.6 s y la línea no arranca).
    Nuevo «Diagnóstico de la línea» en ⋮ › Proyecto (contadores en `engine.diag` y `lineDiag`) para que mande captura.
    Causa real en su celular aún sin confirmar.
- Antes: v0.50 (Entrecortado y Univerb en los ⋮ del menú flotante, aplicados solo a la región con su cola).
