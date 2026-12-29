# Fase 7 · Construir

## Para qué
Convertir la spec en código que funciona, de a una tarea, siempre con la prueba roja primero.

## Entra
- `docs/spec.md` congelada, o `docs/pedido.md` en tamaño chico.
- Preview o boceto aprobado, si hay pantallas.
- Hook del gate 1 al entrar a la fase 7: si el runner es `node --test` y el `PreToolUse` de `pretooluse-red.mjs` no está en `.claude/settings.local.json`, ofrecé sumarlo vos (la app pide permiso para editar `.claude/settings.local.json`) y pedile que reinicie la sesión (matcher `Write|Edit`, comando `node "$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs"`). Forma: `{"matcher":"Write|Edit","hooks":[{"type":"command","command":"node \"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs\""}]}` dentro del arreglo `"hooks"."PreToolUse"` (si no existe, se crea; si existe, se suma sin pisar los que ya tiene); antes no va porque frena la maqueta y el boceto. Se saca en la fase 9.

## Pasos
1. Escribí `docs/plan.md` con `templates/plan.md`: una tarea por fila, con su prueba y el nivel de
   modelo. Los archivos de cada tarea van en `docs/tasks.json` (`templates/tasks.json`); el campo
   `preview` de cada una dice la pieza aprobada (`preview`, `boceto`; el gate las lee como `<slug>-preview`, `<slug>-boceto`, las del pedido activo) o «no-aplica: <motivo>».
   Glosario: `alto_requisito` = clase de tarea que exige diseño revisado; `description` = texto de la tarea en `docs/tasks.json`;
   rojo = escribir la prueba que falla; verde = el código mínimo que la pasa; limpio = ordenar sin cambiar conducta.
2. Tarea de clase `alto_requisito` o en área de riesgo (la clase sale de su `description` con
   `scripts/clasificar-tarea.mjs`): ronda de brainstormings del diseño y EGM sobre su plan, es decir
   su fila de `docs/plan.md`, su entrada de `docs/tasks.json` y la spec que toca (en chico, `pedido.md`)
   (`skills/brainstorm-egm.md`), registrada con `--pieza plan-<id>`. Siempre nivel fuerte; una por
   tarea, no por paso. Si el cupo no alcanza, la tarea pasa a «en pausa» en la cola de
   `ESTADO.md` con el motivo, su entrada sale de `docs/tasks.json` hasta retomarla (si no, el paso 3
   frena a todas) y las demás siguen: la ronda no se recorta. Al retomarla, su entrada vuelve y se
   corre de nuevo el paso 3 antes de su rojo. Si se retoma en un pedido con otro slug, re-aprobá su preview y repetí la ronda EGM de `plan-<id>`: lo del slug viejo no cuenta.
3. Antes del primer rojo, corré `node scripts/verify-aprobacion-humana.mjs tareas docs/tasks.json
   .ia-stack/APROBACIONES.md` (en un proyecto instalado: `.ia-stack/runtime/scripts/...`). Mira todas las tareas: frena si una tarea no declara pieza aprobada o «no-aplica: <motivo>» (una visible nunca es «no-aplica») o si
   una de alto requisito no tiene el EGM de `plan-<id>` convergido. Si `ESTADO.md` no declara el tamaño, sumá
   `--tamano <chico|medio|grande>`. La ronda de brainstormings (5 pasos de `skills/brainstorm-egm.md`) no la verifica ningún script.
4. Agrupá las tareas. Cada grupo puede ir a una subsesión con un encargo (encargo = instrucción escrita y acotada que recibe la subsesión: `skills/encargo.md`),
   revisado con `node scripts/verify-brief-size.mjs check <encargo.md>`.
5. Por cada tarea seguí el orden de `skills/tdd.md`: rojo, verde, bordes, limpio, alcance y commit local.
6. Si el diff real excede el tamaño fijado, frená: reclasificá con `node scripts/tamano.mjs --diff
   <base>`, subí la versión de `pedido.md`, o de `spec.md` si existe, y anotá el retrabajo con
   `node scripts/leccion.mjs anotar --tipo retrabajo --sintoma <t> --causa <t> --archivo <ruta>`.
   Si el tamaño nuevo suma fases o rondas, se hacen antes de seguir.
7. Si una prueba falla, ver Escalada en `SKILL.md`.
8. Al terminar un grupo, archivá la subsesión y actualizá `ESTADO.md`.
9. Al terminar todos los grupos, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido. Después, commit de la fase (`node scripts/cerrar-fase.mjs --fase 7`) y seguí con esa fase sin preguntar (`skills/modo-continuo.md`).

## Entrega
Código y pruebas en commits locales. Nada se publica todavía.

## Gate
Gate 1 (test rojo visto antes del código): `node scripts/verify-red.mjs check --test <archivo de test> --command "<runner>"` y el hook
`scripts/pretooluse-red.mjs`. Gate 2 (el diff toca sólo lo de la tarea):
`node scripts/verify-scope-diff.mjs check --tasks <docs/tasks.json> --task <id> --base <ref de git>`. Gate 3 por tarea: el paso 3. El gate 1 está protegido.
`--command` tiene que coincidir exacto con `contracts/red-adapters.json` (`node --test`, `pytest`, `vitest`): `npx vitest run` no vale.
Ojo: el hook sólo admite `node --test`; con pytest o Vitest no instales el hook de pretooluse-red y usá sólo `verify-red.mjs check`.

## Modelo
Medio para rojo, verde y limpio (paso 1; roles `red`, `green` y `refactor`); barato sólo para edición mecánica
y documentación; fuerte en alto requisito o área de riesgo. Sube un nivel por falla.

## Preguntas
Ninguna.
