# Fase 1 · Pedido

## Para qué
Entender qué quiere la persona y dejarlo por escrito con criterios que se puedan comprobar.

## Entra
- Lo que la persona pidió, con sus palabras.
- `.ia-stack/ESTADO.md`.

## Pasos
1. Hacé una sola tanda de preguntas, cada una con opciones y la recomendada primero: qué quiere
   lograr, para quién, qué tiene hecho, qué no debe pasar y «¿toca plata, seguridad,
   autenticación, migra datos o trading?».
2. Si hay al menos dos enfoques razonables, brainstorming (`skills/brainstorm-egm.md`), cada uno con costo,
   riesgo y qué deja afuera; la persona elige o mezcla. **mínimo**: lo justo para que ande;
   **equilibrado**: lo pedido sin extras; **ambicioso**: lo pedido más lo que conviene a futuro.
3. Repetí el pedido en 3 líneas y pedí confirmación. Si no coincide, corregí y repetí una vez.
4. Fijá el tamaño con las respuestas: `node scripts/tamano.mjs --archivos <n> [--pantalla-nueva]
   [--proyecto-nuevo] [--riesgo plata|seguridad|auth|migracion]` (en un proyecto instalado: `.ia-stack/runtime/scripts/...`); trading va como `plata`. Para un cambio ya hecho:
   contá los archivos con `git diff --name-only <base>` y pasalos con `--archivos <n>`. Ante la duda, el tamaño mayor.
5. Escribí `docs/pedido.md` con `templates/pedido.md`: qué, para quién, qué no, y criterios de
   aceptación numerados, cada uno con una forma de comprobarlo.
6. Anotá en `.ia-stack/ESTADO.md` el Feature slug (uno nuevo por pedido: las aprobaciones y las rondas EGM se atan a él; reemplazá la línea `**Feature slug:**` existente (debe haber una sola), en minúsculas, dígitos y guiones, o los gates frenan), el tamaño, el recorrido (recorrido = qué fases se corren según el tamaño: `SKILL.md` § Recorrido), `## Pruebas` y `## Cómo retomar`.
7. Pedí la aprobación 1: que la persona escriba en el chat **«apruebo pedido v1»**. El hook
   `node scripts/aprobar.mjs hook` la registra en `.ia-stack/APROBACIONES.md`. Sin hook:
   `node scripts/aprobar.mjs registrar --tipo pedido --pieza <slug>-pedido --ref v1 --texto "<lo que escribió>"`.
8. Al terminar, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido. Después, commit de la fase (`node scripts/cerrar-fase.mjs --fase 1`) y seguí con esa fase sin preguntar (`skills/modo-continuo.md`).

## Entrega
`docs/pedido.md` aprobado. En tamaño chico, este archivo hace de spec: llevá el qué, el qué no y
los criterios con el mismo detalle que llevaría una spec.

## Gate
Aprobación 1, registrada en `APROBACIONES.md`. No hay script que frene acá.
Chico con cambio visible: mostrá un boceto, pedí **«apruebo boceto v1»** y declaralo en el campo
`preview` de la tarea en `docs/tasks.json` (valor `boceto`, que el gate lee como `<slug>-boceto`; el archivo se crea en ese momento desde `templates/tasks.json`). Sin eso la fase 7 no arranca.
Sin hook: `node scripts/aprobar.mjs registrar --tipo boceto --pieza <slug>-boceto --ref v1 --texto "…"`.

## Modelo
Sesión principal. Nada se delega: la conversación con la persona no se reparte.

## Preguntas
- ¿Toca plata, seguridad, autenticación, migra datos o trading? (ante la duda, sí: activa el piso por riesgo) (piso por riesgo = usa un modelo más fuerte como mínimo) — sí, al menos una, o dudás (recomendada) | no, ninguna
- ¿Qué enfoque tomamos? (si hay dos razonables) — equilibrado, lo pedido sin extras (recomendada) | mínimo, lo justo para que ande | ambicioso, lo pedido más lo que conviene a futuro | mezcla, partes de cada uno
- ¿El pedido en 3 líneas es lo que querés? — sí, coincide (recomendada) | no, corregir
- ¿Aprobás el pedido? — apruebo pedido v1 (recomendada) | cambios puntuales que te digo
