# Pruebas de Arcadia

```
pip install -r pruebas/requisitos.txt      # una vez; también se necesita Google Chrome
python3 pruebas/correr.py                  # todas
python3 pruebas/correr.py copiar_pegar     # una
python3 pruebas/correr.py --rapida         # segundos, sin navegador
```

`correr.py` levanta su propio servidor y crea los audios de ejemplo. Abre Arcadia con `?debug` para medir el audio por dentro.
Cada cosa revisada sale como `OK` o `FALLA`; con una sola falla, la prueba termina en rojo. `PENDIENTE` es un error conocido
que todavía no se arregla. Si una prueba falla se intenta una segunda vez, y si pasa se avisa.

| Archivo | Qué revisa |
|---|---|
| `revision_rapida.py` | Código sin errores de escritura, versión y caché juntas, archivos para funcionar sin internet, nada de llaves ni audios |
| `frenos.py` | Los frenos de Claude Code: qué bloquean, qué preguntan y qué dejan pasar |
| `frenos_antigravity.py` | Los mismos frenos en Antigravity y en git, con cualquier IA |
| `auditoria_efectos_corte.py` | Efectos de corte: lo de fuera del pedacito queda igual, deshacer regresa exacto y al recargar suena igual |
| `herramientas_estudio.py` | Eses, espacio para la voz, doblador, eco de lado a lado y limitador: cuánto cambian y qué dejan igual |
| `antes_despues.py` | Las dos versiones suenan igual de fuerte y a la par, y comparar no cambia el proyecto |
| `tono_y_velocidad.py` | Examen del reto `docs/retos/tono-y-velocidad.md`: afinación, tiempo, voz natural, deshacer y quitar efectos |
| `tono_orillas.py` | Cambiar el tono, jalar las orillas con el dedo y volver a cambiarlo o quitarlo: cada golpe sigue en su lugar |
| `tono_y_velocidad_extra.py` | Casos extra de tono y velocidad: vista previa en vivo, selección múltiple, traslapes sin borrar audio, re-edición desde el original y pantalla de 360 px |
| `tono_efectos_y_uniones.py` | Regresión: conservar Entrecortado, Univerb y efectos de corte al reajustar tono (incluso tras cortar/mover o recargar) y uniones contiguas sin bache ni clic |
| `uniones_sin_huecos.py` | Al dividir, los pedazos quedan pegados sin perder ni una muestra |
| `auditoria_efectos_pista.py` | Ningún efecto atrasa el audio y el delay cae a tiempo con el BPM |
| `fades_y_quitar_efectos.py` | Curvas de fade exactas y «Quitar efectos» regresa el original |
| `copiar_con_opciones.py`, `copiar_pegar.py` | Copiar, pegar en la línea blanca, pista nueva y deshacer |
| `menu_con_scroll.py`, `menu_ganancia_fade.py` | Menú flotante, ganancia, fades, selección múltiple y unir |
| `edicion_en_grupo.py` | Varias seleccionadas: se dividen, se mueven y se recortan juntas, sin encimar audio |
| `mezclador_sin_parpadeo.py` | S y M no vuelven a meter las tarjetas del mezclador; la bolita mide lo que debe y el número cabe |
| `nube_claude.py` | Ida y vuelta con la nube: sube solo, Claude lo baja, lo cambia y regresa al mismo proyecto |
| `volumen_en_bolita.py` | El número de volumen va dentro de la bolita |
| `pausa_sin_brinco.py` | La línea blanca no brinca al pausar |
| `linea_con_reloj_trabado.py`, `linea_trabada_casos.py` | La línea avanza aunque Android falle |
| `bluetooth_sincronia.py`, `calibrar_automatico.py`, `calibrar_sincronia.py` | Sincronía por aparato y calibración (con audífonos simulados) |
| `zoom_en_vivo.py` | El zoom con dos dedos no se congela (la velocidad solo se informa) |
| `robot_al_azar.py [semilla]` | Unas 250 acciones al azar buscando errores |

Para una prueba nueva, copia una corta (`copiar_pegar.py`) y usa `revisar` y `terminar` de `_comun.py`.
