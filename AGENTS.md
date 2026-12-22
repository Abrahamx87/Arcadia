# AGENTS.md · Arcadia: contexto completo para cualquier IA

## 0. Si eres una IA nueva (ChatGPT, Codex, Kimi, Claude u otra): empieza aquí

Este archivo es el punto de entrada de este repositorio. Abraham trabaja varios proyectos que se conectan entre sí;
este bloque es igual en todos sus repos para que tengas el mapa completo sin adivinar. Después de este bloque viene
lo específico de **este** proyecto. _Última actualización: 12 de diciembre de 2026 (hecha por Claude)._

### Quién es Abraham y cómo trabajar con él
- Abraham (GitHub **Abrahamx87**, marca **Abraham CT**) es el dueño de todo y decide. Estudia Ingeniería en
  Ciberseguridad, pero en estos proyectos se considera **poco técnico**: explícale con palabras sencillas, paso a
  paso, y toma tú las decisiones técnicas recomendando la mejor opción.
- Habla siempre en **español**, con tono alegre y positivo. Cuando le des opciones, ponlas con incisos a), b), c).
- Cada vez que le pidas entrar a algún lado (GitHub, Actions, una página, una app), dale **el link exacto**.
- Trabaja casi siempre **desde su celular Samsung Galaxy S25 Ultra** (One UI), a veces desde su laptop
  (Dell Latitude 5320 con Windows 11 y Kubuntu, sin tarjeta gráfica dedicada). Escucha con la bocina del celular.
- Prioriza la **calidad sobre la rapidez**: prefiere que tardes más pero que quede profesional. Es muy detallista
  (nota mini ruidos, desfases, tirones de animación). Que todo se sienta fluido y "de app profesional".
- Sus apps y webs son **para uso personal**: no se publican en tiendas ni se monetizan.
- No le gusta entrar a GitHub: prefiere **aprobar desde el chat**. Explícale qué cambia y pregúntale antes de
  algo que no se pueda deshacer (fusionar, publicar, borrar).
- Hace música con IA para su canal de YouTube **Abraham CT Music** (corridos tumbados/bélicos, covers con voces
  clonadas, lyric videos y miniaturas). Artistas confían en él: errores de sincronía o calidad son inaceptables.

### Mapa de proyectos (todos en https://github.com/Abrahamx87)
| Proyecto | Qué es | Repo | Rama de trabajo |
|---|---|---|---|
| **Opsound** | Reproductor de música local para Android (Kotlin + Compose + Media3) | https://github.com/Abrahamx87/mi-reproductor (público) | `main` |
| **Arcadia** | Estudio multipista estilo BandLab: web (PWA) + APK con Capacitor | https://github.com/Abrahamx87/Arcadia (público) | `main` |
| **Abraham CT Music** (web, antes "ABRAHAM MUSIC IA") | Plataforma propia tipo Kits AI: aislar voces, convertir/clonar voces (Applio/RVC) en Modal | https://github.com/Abrahamx87/Abraham-CT-IA (**privado**) | ramas + PR a `main` |
| **Exynos** (antes CapCraft) | Editor de video Android tipo CapCut (fork de capcraft-android, Rust + Kotlin) | https://github.com/Abrahamx87/capcraft-android (público) | **`espanol`** |
| **lyric-render** | Motor de lyric videos/miniaturas en Python + nube de proyectos de Exynos + "oídos" (`tools/escuchar.py`) | https://github.com/Abrahamx87/lyric-render (**privado**) | `main` |

Cómo se conectan:
- La web **Abraham CT Music** tiene «✈ Mandar a Arcadia» en cada pista: abre la app Arcadia (`arcadia://recibir`)
  o la web de Arcadia con `#recibir={u,n,de}`, y Arcadia baja la pista al proyecto que Abraham elija.
- **Opsound** sirve de selector de canciones: cuando una página (por ejemplo la web) pide un audio, Opsound aparece
  junto a «Archivos» para elegir desde su biblioteca.
- **Exynos** sube/baja proyectos a la "nube" (carpeta `proyectos/` del repo privado **lyric-render**, con un token
  que Abraham pone dentro de la app). Ahí una IA puede editar el `concat.json` y Abraham ve los cambios en la app.
- Opsound, Arcadia y Exynos se **actualizan solos dentro de la app** desde GitHub Releases (sin desinstalar).
  Abraham quiere que las actualizaciones lleguen en segundos y descarguen rápido.

### Reglas que aplican en todos los repos
- **Secretos jamás** en el repo, commits, capturas ni chat (tokens de GitHub/Modal, llaves de firma, API keys).
  Los pone Abraham en *Settings → Secrets* de GitHub o en el Secret de Modal.
- **Identidad de commits:** usa la identidad de tu propia herramienta (bot). **Nunca** pongas como autor un correo
  inventado tipo `abraham@users.noreply.github.com`: GitHub lo asoció a otra persona real y confundió a Abraham.
- **Documenta al mismo tiempo que trabajas:** al terminar cada cambio, actualiza la sección «Estado y pendientes»
  de este archivo (y en Abraham-CT-IA, `docs/ESTADO.md` y `docs/BITACORA.md`). Escribe qué se hizo, qué se probó de
  verdad y qué falta, para que la siguiente IA continúe sin adivinar.
- Si algo no lo pudiste probar (celular real, GPU, compilación), **dilo claro**; nunca des a entender que se probó.
- Antes de cada commit revisa que no vayan audios, modelos, videos pesados ni secretos.


---

## 1. Arcadia (este repo)

Estudio musical multipista **estilo BandLab**, hecho solo para Abraham porque se hartó de los anuncios y funciones
de pago de BandLab. Primero se hizo como web (PWA en GitHub Pages) para probar desde el celular, y desde la v0.36
también es **APK** (Capacitor) que sale en el panel de bocinas de Samsung, como Opsound. Usa Arcadia muchísimo más
en el celular que en la compu.

- Abrir la web: https://abrahamx87.github.io/Arcadia/
- Último APK: https://github.com/Abrahamx87/Arcadia/releases/latest/download/Arcadia.apk
- Compilaciones: https://github.com/Abrahamx87/Arcadia/actions
- App Android: `com.abraham.arcadia`; esquema `arcadia://`

### Cómo se trabaja y se publica
- Todo es HTML/CSS/JS sin frameworks: `index.html`, `css/app.css`, `js/*.js`, `sw.js` (funciona sin internet).
- **Versión:** constante `VERSION` en `js/app.js` (hoy `0.58`). Súbela en cada cambio y escribe el commit así:
  `v0.51: qué cambió, en palabras de Abraham`.
- Cada push a `main` publica la web en GitHub Pages y arma el APK (`.github/workflows/apk.yml`), que la app detecta
  sola (Respaldo y app › Buscar actualización; también al regresar a la app). Los cambios solo en `.md` o `pruebas/`
  **no** arman APK.
- Si cambias `sw.js` o archivos en caché, sube también la versión de la caché para que el celular reciba lo nuevo.
- Carpeta `apk/`: configuración de Capacitor (`capacitor.config.json`), código Java nativo (sesión de música de
  Android, abrir enlaces `arcadia://recibir`, actualizaciones) y `preparar.py`.
- Pruebas automáticas en `pruebas/` (Python + navegador sin pantalla; ver `pruebas/LEEME.md`): auditorías de efectos,
  copiar/pegar, menú con scroll, zoom en vivo, robot al azar, calibrar sincronía.

### Archivos principales
| Archivo | Qué hace |
|---|---|
| `js/app.js` | Interfaz: biblioteca, estudio, hojas, menú flotante de región |
| `js/engine.js` | Motor de audio (Web Audio): reproducir, grabar, exportar |
| `js/effects.js` | Efectos y presets (Univerb, Exciter, ST Tremolo, compresor, delay, EQ…) |
| `js/cutfx.js` | Efectos de corte "en su lugar" (reverse, frenón, trabado, bajo el agua…) |
| `js/master.js` | Masterización (5 estilos) |
| `js/wordfx.js` | Pedir efectos con palabras |
| `js/pitch-worklet.js` | Cambio de tono para el Shimmer (eco angelical) |
| `js/store.js` / `js/backup.js` | Guardado local (IndexedDB) y respaldo |
| `js/native.js` / `js/mediafocus.js` / `js/player.js` | Puente con la app Android, foco de audio, reproductor |
| `js/video.js` / `js/mp4mux.js` | Importar videos (saca el audio) y exportar MP4 con el logo |

### Qué hace hoy (v0.50, 12 dic 2026)
- Biblioteca → Mis proyectos → abrir en el estudio (flujo como BandLab); papelera, renombrar, duplicar.
- Multipista con formas de onda reales: el silencio se ve como línea hiper delgada y se notan hasta los mini ruidos.
  Zoom en vivo al pellizcar (pirámide de picos), sin parpadeo.
- Regiones: mover (también entre pistas), dividir, duplicar (abajo, mismo tiempo), copiar/pegar en la línea blanca,
  unir, ganancia precisa, fade, selección múltiple, menú flotante de región (vidrio, nunca se sale de la pantalla).
- Efectos por pista y por región: Univerb y Exciter (sus favoritos), ST Tremolo, preset «Entrecortado»
  (Tremolo → Exciter → Univerb 35 %), efectos típicos de corridos (reverse de la primera sílaba, reverb al revés,
  bajo el agua, trabado, frenón).
- Masterizar, mezcla automática, nivelar volumen (LUFS), shimmer, pedir efectos con palabras.
- Calibrar sincronía con los oídos de Abraham (clics + toques) para que la línea blanca vaya exacta con lo que suena;
  al pausar la línea llega hasta donde de verdad termina el sonido.
- Colores vivos como BandLab, negro puro; solo la pista seleccionada se pinta de su color.
- Importar MP3/WAV/M4A y videos; grabar; exportar WAV y MP4 (con su logo «Abraham CT» con dirigible como imagen).
- Recibe pistas de la web Abraham CT Music («Mandar a Arcadia»): ventanita «¿A qué proyecto mandar?» con 3 recientes,
  «Mostrar todos» y «Crear proyecto».

### Gustos de Abraham para esta app
- Todo como BandLab; es muy quisquilloso con ruidos y sincronía: un error de reproducción es inaceptable porque
  trabaja canciones de artistas.
- No le interesan el ecualizador visual ni efectos de una sola perilla.

### Estado y pendientes
- Al día con la v0.60 (22 dic 2026):
  - v0.60: un solo botón Copiar en el menú flotante; abre un recuadro (`openCopy`, reutiliza `#rmore` con `data-kind`):
    «Poner justo abajo» (lo que hacía Duplicar) o «Copiar y elegir dónde». Con algo copiado, tocar una pista muestra
    «Pegar» junto al dedo (`showPasteBub`) y pega en la línea blanca; tocar el espacio vacío de abajo = pista nueva
    (`trackLike`: mismos efectos). Con varias regiones copia directo. Probado en Chromium táctil
    (`pruebas/copiar_con_opciones.py`); falta verlo en el S25 Ultra.
  - v0.59: la bolita de volumen del mezclador muestra el número en dB (34 px; paso del control 0.001 para que la posición
    respete valores como -6.8). Probado en Chromium (`pruebas/volumen_en_bolita.py`); falta verlo en el S25 Ultra.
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
- Pendiente acordado para más adelante: **aislador de voces dentro de Arcadia que funcione sin internet** (con el
  chip del celular) como respaldo cuando se acaben los créditos de la web.
- Ideas del README: recortar bordes de regiones, automatización.
