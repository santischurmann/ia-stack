# Fase 9 · Cierre

## Para qué
Dejar el proyecto sin residuos y anotar lo que costó más de lo esperado.

## Entra
- Fase 8 terminada, o trabajo abandonado a propósito.
- `.ia-stack/ESTADO.md` con la cola de tareas.

## Pasos
Rutas: `scripts/...` de los pasos 2, 6, 7 y 8 (en un proyecto instalado: `.ia-stack/runtime/scripts/...`).
1. Respaldo verificado antes de borrar nada: `git bundle create <carpeta-fuera-del-repo>/respaldo.bundle
   --all` y después `git bundle verify <carpeta-fuera-del-repo>/respaldo.bundle`.
2. Residuos de pruebas, en una sola llamada: `node scripts/limpiar-temporales.mjs listar --borrar --tests <raíz del proyecto>`.
   Muestra cada carpeta (del temporal del sistema, fuera del repo) y borra sólo las viejas; las que tienen un fuente adentro no se tocan.
   Si sale REJECTED «no se pudo derivar un solo prefijo», no hay nada que limpiar: seguí con el paso 3.
   Lo que creaste vos en esta sesión (capturas, builds y demás temporales propios) lo borrás sin preguntar,
   nombrándolo uno por uno. Nunca fuentes ni archivos de la persona.
3. Cerrá los procesos y navegadores que abriste, por su PID.
4. Archivá las subsesiones terminadas. Las «en pausa» no se tocan. Lo pendiente vuelve a la cola; en trabajo abandonado, sus tareas pasan a `.ia-stack/historial.md` (paso 5): no vuelven a la cola de `ESTADO.md` ni quedan en `docs/tasks.json`.
5. Pasá a `.ia-stack/historial.md` (si no existe, crealo) lo que ya no hace falta en `ESTADO.md` (la línea «Remoto: ninguno, por decisión de la persona» de `## Cómo retomar` no se mueve).
6. Si hubo una escalada o un retrabajo (preview extra, push de corrección, reclasificación),
   anotá sólo lo que no se anotó en su fase (buscá en `.ia-stack/LECCIONES.md` la causa y el archivo antes de anotar): `node scripts/leccion.mjs anotar --tipo escalada|retrabajo --sintoma <t> --causa <t>
   --archivo <ruta>`. Acá sólo se anota; las repetidas se muestran en la fase 0 y pasan a regla con
   `leccion.mjs promover` (comando completo y salidas en el paso 5 de la fase 0) si la persona ya lo decidió.
7. Siempre, haya habido escalada o no, validá los dos archivos (cuentan las ediciones a mano):
   `node scripts/verify-lessons.mjs check .ia-stack/LECCIONES.md` y
   `node scripts/verify-lessons.mjs check-reglas .ia-stack/REGLAS.md`. Si sale REJECTED, corregí el
   bloque que nombra y volvé a correr. AVISO de `check-reglas`: mostráselo a la persona, no frena. VACÍO: no hay archivo, seguí.
8. Anotá el cierre: `node scripts/metricas.mjs cierre --retrabajos <n> --escaladas <n>`. Es una
   línea en `metricas.jsonl`. `--retrabajos <n>` = bloques `· retrabajo` y `--escaladas <n>` = bloques `· escalada`
   de `.ia-stack/LECCIONES.md` con fecha posterior al último `cierre` de `.ia-stack/metricas.jsonl` (el `ts` es ISO 8601 en UTC:
   pasalo a fecha argentina; las del mismo día del último cierre no cuentan, salvo que las hayas anotado en esta sesión: `LECCIONES.md` guarda sólo la fecha, sin hora, así que las que otra sesión anotó ese día después del cierre no se distinguen y quedan sin contar (hueco conocido); sin `cierre` previo, contá todos).
9. Reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por `1 · Pedido` (la próxima tarea arranca ahí; así la sesión siguiente no repite el cierre).
10. Commit local de `.ia-stack/` (ESTADO, historial, LECCIONES, REGLAS y metricas), de lo nuevo o cambiado en `docs/` (los documentos que escribieron las fases 1 a 7, si quedó algo) y de la doc viva, sin push: `git add .ia-stack` y, de `docs/`, sólo los de las fases que existan y cambiaron: `pedido.md`, `caio.md`, `research.md`, `marca.md`, `spec.md`, `plan.md`, `tasks.json` y `phase-decisions.json`; la hoja de marca (fase 4) y el preview (fase 6) no tienen ruta fija: van por la suya (la de la hoja, en «Hoja de marca:» de `docs/marca.md`) si están en el árbol; fuera del árbol, no van (nunca `git add docs` a secas: sumaría cambios de la persona); la doc viva (`CLAUDE.md` o `AGENTS.md`) si es nueva (sin seguimiento) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `.ia-stack/REGLAS.md`, y los archivos del instalador (`.gitignore`, `.agents/`, `.claude/skills/`, `AGENTS.md`) si cambiaron (reinstalación); cualquier otro cambio: frená y decide la persona; después `git commit`.
11. Decile a la persona qué quedó hecho, qué quedó pendiente y dónde está cada cosa.
12. Hook del gate 1: si `.claude/settings.local.json` tiene el `PreToolUse` de `pretooluse-red.mjs`, ofrecé sacarlo vos (la app pide permiso para editar `.claude/settings.local.json`) y pedile que reinicie la sesión; si quedara, en el próximo pedido frenaría la maqueta de la fase 6 y el boceto de la fase 1. Avisale que en la fase 7 de ese pedido se vuelve a sumar.

## Entrega
Una línea en `.ia-stack/metricas.jsonl` y `ESTADO.md` listo para que otra sesión retome.

## Gate
Ninguno propio. Si el cierre encuentra algo sin respaldo, no borra: pregunta. Sin respaldo = archivos no versionados o ignorados que el bundle del paso 1 no cubre, salvo lo que creaste vos en esta sesión (paso 2) y las carpetas viejas de pruebas del temporal del sistema que borra `limpiar-temporales.mjs`, fuera del repo.

## Modelo
Script. Nivel barato para redactar la lección; lo que hace devops (cerrar procesos y sesiones, archivar) va en nivel medio (`contracts/sesiones.json`).

## Preguntas
- ¿Encontré algo sin respaldo: qué hago? — respaldarlo y recién después borrarlo (recomendada) | dejarlo como está | decime qué es y lo decido yo
