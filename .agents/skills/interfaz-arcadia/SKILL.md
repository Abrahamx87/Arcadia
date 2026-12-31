---
name: interfaz-arcadia
description: Cómo se ve y se siente Arcadia. Úsala al crear o cambiar hojas, menús, botones, perillas, textos o animaciones de la app.
---
# Interfaz de Arcadia

Referencia: BandLab en un Samsung S25 Ultra, con el pulgar.

- **Reutiliza** `openSheet`, `sheetHead`, `rangeField`, `chip-btn`, `sheet-item`, `icon`, `toast`, `busy` y `tapFeedback`. Mira `univerbSheet` como modelo.
- **Negro puro**, colores vivos, y el color de la pista solo en la pista seleccionada. Nada de degradados morados ni brillos de adorno.
- **Dedo:** botones de 44 px o más. Un control que se arrastra necesita también − y +, y doble toque para volver a cero.
- **Palabras** sencillas en español, de músico y no de programador. Di qué va a pasar y cuánto va a durar.
- **Escuchar antes de aplicar** siempre que se pueda. Al terminar: `toast('… listo ✨ · ↶ para deshacer')`.
- **Animaciones** cortas (150 a 250 ms) con `transform` y `opacity`. Nada parpadea al tocar.
- Revisa letra grande, pantalla angosta (360 px) y que el teclado no tape nada.
