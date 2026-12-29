# Fase 4 · Marca

## Para qué
Definir cómo se ve y cómo suena el producto antes de dibujar pantallas, para no rehacerlas.

## Entra
- `docs/pedido.md` y `docs/research.md` aprobados.
- Sólo si el producto tiene pantallas. Sin pantallas, esta fase no corre.
- En chico no corre. En tamaño medio no corre: la marca se lee de los tokens de diseño (tokens de diseño = valores fijos de colores,
  tipografías, espaciados y radios) que el proyecto ya tiene. Si es medio sin tokens, la fase corre entera.

## Pasos
1. Pedí a la persona un logo, una imagen o una referencia que le guste. Si no tiene, ofrecé tres
   referencias del research y que elija.
2. En tamaño grande, ronda de brainstormings sobre la identidad (`skills/brainstorm-egm.md`): siempre nivel fuerte; la persona elige.
3. Definí tres atributos (por ejemplo: cercana, precisa, sobria) y la paleta con el uso de cada
   color. Por cada par texto y fondo corré `node scripts/contraste.mjs <hex> <hex>` (en un proyecto instalado: `.ia-stack/runtime/scripts/...`): la relación
   tiene que ser ≥ 4,5:1 (el script avisa que no alcanza).
4. Elegí tipografías: una para títulos y una para texto, con su licencia.
5. Logo mejorado: mejorá el que hay sin cambiar su idea; si no hay, proponé uno simple.
6. Tono de voz: cómo habla el producto, con tres frases de ejemplo.
7. Convertí todo en tokens de diseño (colores, tipografías, espaciados, radios), escribí
   `docs/marca.md` con `templates/marca.md`, armá una hoja de marca que se abra en el navegador,
   mostrala y aceptá una sola ronda de cambios.
8. Pedí la aprobación 3: que la persona escriba **«apruebo marca v1»** (sin hook: `node scripts/aprobar.mjs
   registrar --tipo marca --pieza <slug>-marca --ref v1 --texto "<lo que escribió>"`).
9. Al terminar, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido. Después, commit de la fase (`node scripts/cerrar-fase.mjs --fase 4 --rutas <hoja de marca>`) y seguí con esa fase sin preguntar (`skills/modo-continuo.md`).

## Entrega
`docs/marca.md` y la hoja de marca, con los tokens listos para usar en el preview.

## Gate
Aprobación 3 (paso 8). No hay otro script que frene acá.

## Modelo
Nivel fuerte. La marca se decide una vez y condiciona todo lo que sigue.

## Preguntas
- ¿Tenés un logo, una imagen o una referencia que te guste? — sí, te la paso (recomendada) | no, elijo entre tres referencias del research
- ¿Qué cambiás de la hoja de marca (una sola ronda)? — nada, así está bien (recomendada) | cambios puntuales que te digo
- ¿Qué identidad elegís del brainstorming? (sólo en tamaño grande) — la mejor puntuada (recomendada) | otra de las propuestas | una mezcla
- ¿Aprobás la marca? — apruebo marca v1 (recomendada) | cambios puntuales que te digo
