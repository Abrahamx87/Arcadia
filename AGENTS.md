# AGENTS.md · Arcadia: contexto completo para cualquier IA

## 0. Si eres una IA nueva (ChatGPT, Codex, Kimi, Claude u otra): empieza aquí

Este archivo es el punto de entrada de este repositorio. Abraham trabaja varios proyectos que se conectan entre sí;
este bloque es igual en todos sus repos para que tengas el mapa completo sin adivinar. Después de este bloque viene
lo específico de **este** proyecto. _Última actualización: 26 de diciembre de 2026 (hecha por Claude)._

### Quién es Abraham y cómo trabajar con él
- Abraham (GitHub **Abrahamx87**, marca **Abraham CT**) es el dueño de todo y decide. Estudia Ingeniería en
  Ciberseguridad, pero en estos proyectos se considera **poco técnico**: explícale con palabras sencillas, paso a
  paso, y toma tú las decisiones técnicas recomendando la mejor opción.
- Habla siempre en **español**, con tono alegre y positivo. Cuando le des opciones, ponlas con incisos a), b), c).
- Cada vez que le pidas entrar a algún lado (GitHub, Actions, una página, una app), dale **el link exacto**.
- Trabaja casi siempre **desde su celular Samsung Galaxy S25 Ultra** (One UI), a veces desde su laptop
  (Dell Latitude 5320, solo con Kubuntu, sin tarjeta gráfica dedicada). Escucha con la bocina del celular.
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
| **Quimera** (web, antes "Abraham CT Music" y "ABRAHAM MUSIC IA") | Plataforma propia tipo Kits AI: aislar voces, convertir/clonar voces (Applio/RVC) en Modal | https://github.com/Abrahamx87/Abraham-CT-IA (**privado**) | ramas + PR a `main` |
| **Exynos** (antes CapCraft) | Editor de video Android tipo CapCut (fork de capcraft-android, Rust + Kotlin) | https://github.com/Abrahamx87/capcraft-android (público) | **`espanol`** |
| **AbraFit** | App de gimnasio para Android (basada en LibreFit) | https://github.com/Abrahamx87/AbraFit (público) | `main` |
| **lyric-render** | Motor de lyric videos/miniaturas en Python + nube de proyectos de Exynos + "oídos" (`tools/escuchar.py`) | https://github.com/Abrahamx87/lyric-render (**privado**) | `main` |

Cómo se conectan:
- La web **Quimera** tiene «✈ Mandar a Arcadia» en cada pista: abre la app Arcadia (`arcadia://recibir`)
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
- **Todo cambio va en una rama y un PR.** Nada directo a `main`: llegar ahí publica. Abraham aprueba desde el chat; explícale
  qué cambia y únelo tú cuando diga que sí. En rojo no se une.
- **Versión:** constante `VERSION` en `js/app.js`. Súbela en cada cambio de la app, junto con la caché de `sw.js` (0.61 →
  `arcadia-v61`), y escribe el commit así: `v0.51: qué cambió, en palabras de Abraham`.
- Cada push a `main` publica la web en GitHub Pages y arma el APK (`.github/workflows/apk.yml`), que la app detecta
  sola (Respaldo y app › Buscar actualización; también al regresar a la app). Los cambios solo en `.md`,
  `pruebas/`, `.claude/` o `.github/` **no** arman APK.
- Carpeta `apk/`: configuración de Capacitor (`capacitor.config.json`), código Java nativo (sesión de música de
  Android, abrir enlaces `arcadia://recibir`, actualizaciones) y `preparar.py`.

### Cómo comprobar tu trabajo (hazlo siempre)
- **Segundos:** `python3 pruebas/correr.py --rapida` (código, versión, archivos y secretos).
- **Una función:** `python3 pruebas/correr.py copiar_pegar` (la lista está en `pruebas/LEEME.md`).
- **Todo, antes del PR:** `python3 pruebas/correr.py`. GitHub lo repite en cada PR (`.github/workflows/pruebas.yml`).
- Función nueva o error corregido = su prueba, con `revisar(...)`. Primero mírala fallar sin el arreglo.
- Las pruebas usan Chrome de escritorio. No comprueban el APK, el Bluetooth real ni el S25 Ultra: dilo cuando aplique.
- **Frenos**: bloquean guardar llaves, audios, videos o modelos, y le preguntan a Abraham antes de publicar. No los rodees
  (nada de `--no-verify`). Reglas en `.claude/hooks/frenos.py`; `.agents/hooks/` las traduce para Antigravity y `.githooks/` las
  aplica en git con cualquier IA. Si tu herramienta no corre ninguno, cúmplelas a mano.
- **IA en la nube (Antigravity u otra):** `bash .agents/preparar.sh` deja lista la máquina. Habilidades del proyecto en `.agents/skills/`:
  `probar-arcadia`, `sonido-arcadia` e `interfaz-arcadia`. Úsalas.

### Archivos principales
| Archivo | Qué hace |
|---|---|
| `js/app.js` | Interfaz: biblioteca, estudio, hojas, menú flotante de región |
| `js/engine.js` | Motor de audio (Web Audio): reproducir, grabar, exportar |
| `js/effects.js` | Efectos y presets (Univerb, Exciter, ST Tremolo, compresor, delay, EQ…) |
| `js/cutfx.js` | Efectos de corte "en su lugar" (reverse, frenón, trabado, bajo el agua…) |
| `js/master.js` | Masterización (5 estilos) |
| `js/comparar.js` | Antes y después al mismo volumen |
| `js/estirar.js` / `js/estirar-worker.js` / `js/tono.js` | Cambio de tono y velocidad sin internet (Signalsmith Stretch 1.3.2 WASM, licencia MIT en `js/vendor/`) y vista previa en vivo |
| `js/wordfx.js` | Pedir efectos con palabras |
| `js/studio-worklet.js` | De-esser, espacio para la voz y limitador (muestra por muestra) |
| `js/transiciones.js` | Subidas, golpes y bajadas hechas en la app |
| `js/pitch-worklet.js` | Cambio de tono para el Shimmer (eco angelical) |
| `js/store.js` / `js/backup.js` | Guardado local (IndexedDB) y respaldo |
| `js/native.js` / `js/mediafocus.js` / `js/player.js` | Puente con la app Android, foco de audio, reproductor |
| `js/video.js` / `js/mp4mux.js` | Importar videos (saca el audio) y exportar MP4 con el logo |

### Qué hace hoy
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
- Recibe pistas de la web Quimera («Mandar a Arcadia»): ventanita «¿A qué proyecto mandar?» con 3 recientes,
  «Mostrar todos» y «Crear proyecto».

### Gustos de Abraham para esta app
- Todo como BandLab; es muy quisquilloso con ruidos y sincronía: un error de reproducción es inaceptable porque
  trabaja canciones de artistas.
- No le interesan el ecualizador visual ni efectos de una sola perilla.

### Nube: abrir un proyecto de Abraham directo («mira mi proyecto…»)
Arcadia sube sola una copia de sus proyectos a la app de Modal `arcadia-estudio`, espacio `abraham-ct-music` (código en `servidor/`).
Una IA con el conector de Modal entra así (`-e abraham-ct-music`):
1. **Lista:** `modal.Function.from_name("arcadia-estudio","listar").remote()` → id, título, pistas, tamaño y fecha de edición.
2. **Bajar:** `modal.Function.from_name("arcadia-estudio","empaquetar").remote(id)` devuelve la ruta; `modal-volume-url download arcadia-estudio <ruta>`
   da un link de un solo uso para `curl`.
3. **Abrir:** `python3 herramientas/proyecto.py ver | sacar | mezcla` (la mezcla sale del motor real de Arcadia).
4. **Regresar un cambio (con permiso de Abraham):** edita `proyecto.json`, `herramientas/proyecto.py vuelta …` y sube el archivo a
   `/salida/<nombre>.arcadia` con `modal-volume-url upload`. Entra solo al mismo proyecto; si él lo movió mientras, queda «(mi versión)».
- Son canciones de artistas: no las copies a repos, artifacts ni otros servicios, y borra lo bajado al terminar.
- Sin secretos: el permiso del celular es el de la bandeja, y el servidor le pregunta a Quimera si sirve. Publicar: `modal deploy -e
  abraham-ct-music servidor/estudio_modal.py`, con permiso de Abraham. Si cambia la dirección, va en `NUBE` de `js/bandeja.js`.

### Estado y pendientes
- En revisión, la v0.70 (1 ene 2027), rama `nube/subida-resistente`: **la subida a la nube ya no se traba al salirte** (reporte de Abraham con capturas).
  - Causa, vista en los registros de Modal: Android corta la conexión al salirte, cada audio volvía a empezar de cero (40 MB tirados) y luego
    la app esperaba minutos. Ahora: pedazos de 1 MB, 3 a la vez; el servidor dice cuáles ya tiene (`partes`) y solo van los que faltan;
    al regresar (`cloud.wake`) se sueltan las peticiones colgadas y sigue de inmediato. Salirte no cuenta como falla.
  - En el APK, `UploadService.java` (servicio `dataSync` con notificación) evita que Android congele la app mientras sube.
  - El servidor acepta también a la v0.69 (pedazos de 4 MB). Hay que publicarlo ANTES que la app.
  - `bandeja_quimera.py` tocaba el servidor real desde GitHub; ya no.
  - Probado: Chrome, y el APK compila (Gradle, depuración). **Falta** verlo en el S25 Ultra: que siga con la pantalla apagada.
- v0.69 (1 ene 2027, publicada): **Claude ve mis proyectos** (`js/nube.js`, `servidor/`, `herramientas/proyecto.py`).
  - Sube con wifi, en silencio y 40 s después del último cambio; cada audio una sola vez y por pedazos. Lo que va a Eliminados sale de la nube.
    Se ve y se apaga en ⟳ › «Claude ve mis proyectos», donde también se borra todo lo de la nube.
  - `restoreBackup` acepta `para`/`deVersion`: el regreso actualiza ese proyecto y solo trae audios nuevos.
  - Probado en Chrome contra el servidor real corriendo en local (`pruebas/nube_claude.py`). El servidor se publicó el 1 ene 2027
    con permiso de Abraham y se probó en Modal (rechaza permisos falsos; guarda, empaqueta y regresa 20 MB idénticos en un disco de
    prueba). **Falta:** la primera subida desde el S25 Ultra, con proyectos pesados.
- En revisión, la v0.68 (31 dic 2026), rama `gemini/tono-y-velocidad` (saliendo de `reto/tono-y-velocidad`): **Tono y velocidad** (`js/estirar.js`, `js/estirar-worker.js`, `js/tono.js`, `js/vendor/signalsmith-stretch.js`).
  - Motor: Signalsmith Stretch 1.3.2 WASM (licencia MIT guardada en `js/vendor/signalsmith-stretch.LICENSE.txt`), elegido tras compararlo con SoundTouchJS (WSOLA + LPC monofónico, MPL-2.0), Bungee (sin preservación de formantes en versión libre) y Rubber Band (GPL-2.0). Corre en Web Worker con progreso real en `busy(...)` y respaldo en hilo principal.
  - En regiones (menú flotante › ⋮ › «Tono y velocidad», individual y selección múltiple): tono de −12 a +12 semitonos, velocidad de 50 % a 200 %, «Cuidar la voz» encendido de fábrica (`formantBase = 100 Hz`), botones `−`/`+` (≥ 44 px), doble toque / toque en valor para volver al original, vista previa en vivo dentro de la canción o «Solo», y aviso antes de aplicar si la región al crecer chocaría con otra («Recorrer lo que sigue» por defecto o «Pista nueva abajo», sin borrar audio).
  - En toda la canción (⋮ › Proyecto › «Tono y velocidad de la canción»): ajusta todas las pistas, sus posiciones y el tempo (`bpm`) juntos sin desfasarse, con vista previa en vivo.
  - **Conservación de efectos previos (`pitch.base` separado de `orig`):** `r.pitch.base` guarda el audio justo anterior a aplicar Tono (conservando Entrecortado, Univerb y efectos de corte), mientras `r.orig` (con `rate` por pieza y `t0 = anchorStart - outOffset`) sigue apuntando al original crudo para «Quitar efectos». Reajustar tono (región o canción) o volver a 0 st / 100 % conserva los efectos previos incluso tras mover, cortar, recortar o guardar y recargar; «Quitar efectos» devuelve el pedazo exacto del original (y recarga desde IndexedDB si falta en memoria). `js/backup.js` también respalda y remapea `pitch.base` y `orig.pieces`.
  - **Uniones contiguas sin bache ni clic:** `groupContiguousTargets` agrupa pedazos contiguos del mismo audio fuente en la misma pista para estirarlos en una sola pasada continua cortada en la muestra exacta (sin mover la frontera ni una muestra: el bache bajó de −3.15 dB / clic 14.34× a −0.62 dB / 1.00× en +2 st, y de −5.59 dB / 7.91× a −0.54 dB / 1.00× en +3 st 80 %). Además, `stretchAudioSegment` añade hasta 0.25 s de contexto real cuando el `AudioBuffer` continúa antes o después del segmento.
  - **Orillas después del tono (corregido por Claude):** como los pedazos vecinos comparten audio, una región puede crecer más allá de su corte.
    `resolveStretchSource` hace la cuenta en todo el audio compartido (no la limites a `pitch.base`: la voz se adelantaba más de 1 s al reajustar) y
    `orig` guarda `antes`/`despues` (cuánto más del original hay a los lados) o se pasa completo con `retimeOrig`. Prueba con arrastres reales: `pruebas/tono_orillas.py`.
  - Funciona 100 % sin internet (`sw.js` en `arcadia-v68`) y entra completo en el APK (`.github/workflows/apk.yml` copia `js/` entero; `apk/preparar.py` no quita nada de `assets/public/js/`).
  - Probado en Chrome de escritorio: todas las pruebas en verde (`pruebas/tono_y_velocidad.py` sin editar, `pruebas/tono_orillas.py`, `pruebas/tono_y_velocidad_extra.py`, `pruebas/tono_efectos_y_uniones.py` y toda la suite), capturas revisadas a 412×900 y 360×740, y audio estéreo de 4 min a 44.1 kHz procesado en 12.2 s (19.7× tiempo real) con la pantalla a 59.7 fps. Falta probar en el Samsung S25 Ultra real, con audífonos Bluetooth reales y compilación/instalación del APK.
- 31 dic 2026, rama `harness/antigravity`: preparación para que Antigravity (Gemini) trabaje aquí con las mismas reglas que Claude. No
  cambia la app. Probado con `pruebas/frenos_antigravity.py`, con pedidos simulados; falta verlo dentro de Antigravity, cuya
  documentación no aclara si los agentes remotos corren `hooks.json`. Por eso también están los frenos de git.
- En revisión, la v0.67 (30 dic 2026), rama `estudio/antes-despues`: **Antes y después, al mismo volumen** (`js/comparar.js`).
  - Entra por Masterizar › «Comparar antes y después» y por ⋮. Toma 20 s desde la línea blanca, los prepara en las dos versiones y los
    toca juntos (una en silencio): se cambia al instante. Compara «Efectos y master» o «Solo el master». No cambia el proyecto.
  - «Antes» conserva volúmenes, lados y efectos de corte (esos ya son parte del audio); solo quita efectos de pista y master.
  - `renderMix` acepta un pedazo (`range`). Una hoja que suena se apaga con `sheetLeave` al cerrarla o cambiar de hoja.
  - El medidor LUFS ahora usa los filtros exactos de BS.1770 (`kWeighting`): antes fallaba hasta 0.4 dB con mucho bajo. También afecta
    a «Nivelar volumen» y «Mezcla automática» de ahora en adelante; lo ya nivelado no se mueve.
  - Probado en Chrome (`pruebas/antes_despues.py`, con un medidor aparte). Falta el S25 Ultra: cuánto tarda en preparar con muchas pistas.
- En revisión, la v0.66 (29 dic 2026), rama `arreglo/mezclador-parpadeo`:
  - Al picarle a S o M menos de ~0.8 s después de abrir el mezclador, todas las tarjetas desaparecían y volvían a entrar: `renderMixer`
    rehacía el HTML y la animación `.opening` empezaba de nuevo. Ahora cambia solo lo diferente (`patchNode`).
  - La bolita de volumen mide 34 px de verdad. En la v0.59 `input[type=range]::-webkit-slider-thumb` le ganaba a `.mc-vol` y se quedaba en
    22 px: el número se salía y no iba centrado.
  - Probado en Chrome (`pruebas/mezclador_sin_parpadeo.py`, falla con la v0.65); falta el S25 Ultra.
- En revisión, la v0.65 (29 dic 2026), rama `bandeja/importar-sola`: **los proyectos de la bandeja entran solos** (lo pidió Abraham: «que solo me
  tenga que meter a la aplicación y ya esté allá adentro»). Al abrir o regresar, sin botón «Agregar» (`takeInbox` en `js/app.js`).
  - Espera a que estés en la Biblioteca y en silencio. Un dañado o sin espacio no se vuelve a bajar solo (`arcadia.quimera.fallidos`). Si se
    corta la red al avisar a Quimera, no entra dos veces (`arcadia.quimera.recibidos`).
  - Pregunta máximo cada 10 minutos (antes 30). Sigue haciendo falta «Conectar Arcadia» una sola vez.
  - Probado en Chrome (`pruebas/bandeja_quimera.py`); falta el S25 Ultra.
- v0.64 (28 dic 2026, publicada): **edición en grupo** como BandLab (de un video de Abraham).
  - Con varias seleccionadas (dejar presionado; ahora sale un círculo, `showRing`), todas tienen bolitas: al jalar una se recortan todas lo
    mismo (`trim.items`; el tope lo pone la que tiene menos audio, para que sigan alineadas). Al dividir quedan seleccionados los
    pedazos de la derecha. Al mover sale la franja en todas las pistas y al recortar una rayita (`showBand`).
  - El menú flotante sale afuera del grupo, para no tapar bolitas. Se cierra al dividir varias.
  - Estirar una región sobre la de al lado ahora recorta la de abajo (`settleRegions`), también con una sola: antes sonaban encimadas.
  - Probado en Chrome (`pruebas/edicion_en_grupo.py`); falta el S25 Ultra.
- En revisión, la v0.63 (27 dic 2026), rama `estudio/productor`: **herramientas de estudio**. Nacieron de producir una canción completa
  con el motor de Arcadia: lo que hizo falta se agregó a la app.
  - Efectos nuevos: «Suavizar eses», «Espacio para la voz» (va en el instrumental y escucha a las pistas que no lo tienen, por
    `ms.key` en `js/engine.js`), «Doblador» y «Eco de lado a lado». Preset «Voz de estudio». Masters «Estudio · Reggaetón» y
    «Estudio · Corrido», con limitador propio y `mastering.trim` (dB extra). Procesadores en `js/studio-worklet.js`.
  - `js/transiciones.js`: subida, plato al revés, golpe y bajada (⋮ › Agregar transición), al tempo y en su propia pista. El eco de lado a
    lado tiene «Se aparta al cantar». El limitador busca picos entre muestras.
  - **Mismo proyecto, actualizado:** un `.arcadia` cuyo proyecto trae `enlace` reemplaza al que ya tiene ese enlace. Si Abraham lo movió, su
    versión se guarda como «(mi versión)». Así una IA corrige la canción y el cambio cae en SU proyecto (`restoreBackup` con `own`).
  - **Al producir una canción:** usa las voces y coros que ya trae el proyecto; no inventes coros. Las voces crudas pueden no coincidir con la
    interpretación final: compáralas con el máster antes de usarlas. Una transición llamativa, máximo una o dos veces.
  - **Al producir, además:** primero lista TODAS las pistas del proyecto original (también coros). Lo que se agrega tiene que oírse:
    mide cada pista contra voz + música, no basta con que esté puesta. Compara volumen, contraste y color con el máster original.
  - Los proyectos sin estos efectos usan el mismo camino de siempre. Un efecto que abre una voz en mono debe entrar por `toStereo`:
    sin eso la pista sube 3 dB sola.
  - Probado en Chrome (`pruebas/herramientas_estudio.py`) y abriendo un proyecto de 12 pistas en tamaño de celular. Falta el S25 Ultra
    (que no se trabe con muchas pistas) y el oído de Abraham.
- Al día con la v0.62 (27 dic 2026):
  - v0.62: **bandeja de Quimera** (`js/bandeja.js`). El letrero de la Biblioteca trae los proyectos completos que Abraham arma en
    Quimera («Mandar proyecto a Arcadia»). Se conecta una vez con el link `#recibir={u,bandeja,id}`; el permiso queda en
    `localStorage` y solo sirve para la bandeja. Pregunta al abrir o regresar, máximo cada 30 minutos (cada consulta le cuesta un
    poquito en Modal). Baja por pedazos y siempre entra como proyecto nuevo (`restoreBackup` con `fresh`). Probado en Chromium táctil
    (`pruebas/bandeja_quimera.py`) y junto con el servidor de Quimera en local; falta verlo en el S25 Ultra.
  - v0.61: las uniones entre pedazos ya no truenan. Al dividir o poner un efecto de corte, a veces el pedazo de antes se pasaba
    una muestra y se encimaba con el siguiente (9 de 120 uniones al exportar). Ahora cada pedazo recibe la hora en que termina,
    no su duración (`playPiece` en `js/engine.js`; lo usan `play` y `renderMix`). No regreses a pasar la duración en
    `src.start`. Probado en Chrome (`pruebas/uniones_sin_huecos.py`); falta oírlo en el S25 Ultra.
  - v0.60: un solo botón Copiar en el menú flotante; abre un recuadro (`openCopy`, reutiliza `#rmore` con `data-kind`):
    «Poner justo abajo» (lo que hacía Duplicar) o «Copiar y elegir dónde». Con algo copiado, tocar una pista muestra
    «Pegar» junto al dedo (`showPasteBub`) y pega en la línea blanca; tocar el espacio vacío de abajo = pista nueva
    (`trackLike`: mismos efectos). Con varias regiones copia directo. Probado en Chromium táctil
    (`pruebas/copiar_con_opciones.py`); falta verlo en el S25 Ultra.
  - v0.59: la bolita de volumen del mezclador muestra el número en dB (34 px; paso del control 0.001 para que la posición
    respete valores como -6.8). Probado en Chromium (`pruebas/volumen_en_bolita.py`); falta verlo en el S25 Ultra.
- Falta confirmar en el S25 Ultra: la línea blanca trabada (v0.58; si pasa otra vez, pedir captura de «Diagnóstico de la
  línea» en ⋮ › Proyecto), la calibración con audífonos Bluetooth reales (v0.53 y v0.54), arrastrar los fades con el dedo
  (v0.55), y lo de la v0.59 y v0.60.
- Historia de las versiones v0.50 a v0.58, con el porqué de cada arreglo: `docs/HISTORIAL.md`. Búscala con `grep` antes de tocar
  sincronía, fades o la línea blanca; no hace falta leerla entera.
- Pendiente acordado para más adelante: **aislador de voces dentro de Arcadia que funcione sin internet** (con el
  chip del celular) como respaldo cuando se acaben los créditos de la web.
- Ideas del README: recortar bordes de regiones, automatización.
