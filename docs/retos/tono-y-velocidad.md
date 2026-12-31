# Reto: «Tono y velocidad»

Arcadia no puede cambiar el tono ni la velocidad de un audio. BandLab sí, y Abraham lo necesita para acomodar voces e instrumentales
que vienen en otra nota o en otro tempo. Tu misión es que se oiga profesional, no solo que exista.

## Qué hay que lograr
1. **En una región** (menú flotante › ⋮ › «Tono y velocidad»), también con varias seleccionadas.
   - Tono de −12 a +12 semitonos. Velocidad de 50 % a 200 %. Uno no altera al otro.
   - «Cuidar la voz»: la persona sigue sonando como ella, sin efecto ardilla ni monstruo. Encendido de fábrica.
   - Botón para **escuchar antes de aplicar**, dentro de la canción. Dice cuánto va a durar.
2. **En toda la canción** (⋮ › Proyecto › «Tono y velocidad de la canción»): todas las pistas y el tempo juntos, sin desfasarse.
3. Todo se deshace con un solo ↶. «Quitar efectos» regresa el original aunque después muevan, corten o recorten la región.
4. Funciona sin internet y se siente fluido en un S25 Ultra con una canción de 4 minutos.

## El examen
`python3 pruebas/correr.py tono_y_velocidad`. Hoy reprueba, y se comprobó que sí se puede aprobar. **No lo edites:** si crees que pide algo
imposible, explícalo con mediciones en tu informe. Puedes sumar pruebas tuyas en otro archivo.

Para que el examen pueda usar tu trabajo, respeta estos nombres:

| Pieza | Nombre |
|---|---|
| Motor | `js/estirar.js` exporta `async estirar(chans, sr, { semitonos = 0, velocidad = 1, cuidarVoz = true })`; recibe y devuelve un arreglo de `Float32Array`, de largo `Math.round(n / velocidad)` |
| Opción de la región | `data-more="tono"` |
| Sus controles | `data-range="tn-semi"` (−12 a 12), `data-range="tn-vel"` (50 a 200, en %), botón `data-a="tn-ok"` |
| Opción de la canción | `data-a="tonocancion"` en `projectSheet` |
| Sus controles | `data-range="tc-semi"`, `data-range="tc-vel"`, botón `data-a="tc-ok"` |

## Dónde se tropieza uno
- `restorePieces` y `makeOrig` suponen que un segundo del efecto es un segundo del original. Con otra velocidad ya no es cierto.
- Todo cambiador de tono tiene atraso propio: hay que compensarlo o la voz entra tarde.
- Si una región crece, puede encimarse con la siguiente de su pista. No borres audio en silencio: decide qué es lo mejor y avísale.
- Los proyectos y regiones guardados antes de este cambio deben abrir y sonar igual.
- Volver a cambiar el tono de algo ya cambiado: parte del original cuando se pueda, para no degradar dos veces.
- Una librería es válida si su licencia permite usarla (guarda la licencia), va dentro del repo y está en `sw.js`. Revisa también que
  `apk/preparar.py` la incluya. Una candidata: `signalsmith-stretch` 1.3.2 (MIT). Compárala con otra opción antes de decidir.

## Cómo entregar
1. Rama `gemini/tono-y-velocidad`, que sale de `reto/tono-y-velocidad`. Sube `VERSION` y la caché de `sw.js` juntas.
2. `python3 pruebas/correr.py` completo en verde. Actualiza `AGENTS.md` (Estado y pendientes) y `pruebas/LEEME.md`.
3. PR hacia `main` **sin unirlo**: unirlo publica la app. Abraham decide.
4. Informe para Abraham, en español sencillo: qué hace, cómo se usa, qué mediste, qué no pudiste probar y capturas de las dos pantallas.
