# Pruebas de Arcadia

Se corren con un servidor local (`python3 -m http.server 8765` en esta carpeta) y Playwright.
Abren Arcadia con `?debug` para poder medir el audio por dentro.

| Archivo | Qué revisa |
|---|---|
| `auditoria_efectos_corte.py` | Cada efecto de corte (reversa, reverb al revés, bajo el agua, trabado, frenón): todo lo de fuera del pedacito queda IGUAL y en su lugar, deshacer regresa exacto, regiones sin huecos ni encimadas, se puede seguir recortando, y al recargar suena igual. Necesita `/tmp/voz48.wav` (cualquier audio de 48 kHz de 20 s). |
| `auditoria_efectos_pista.py` | Que ningún efecto de pista atrase el audio (el compresor se compensa) y que el delay caiga a tiempo con el BPM. Necesita `/tmp/click48.wav` (un clic en el segundo 1). |
| `robot_al_azar.py [semilla]` | Cientos de acciones al azar (tocar, dividir, duplicar, borrar, recortar, efectos, deshacer, play, zoom, mezclador, biblioteca, reproductor) buscando errores o estados rotos. |
