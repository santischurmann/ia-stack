# Encargo a un subagente

Un encargo le pasa a otro agente una tarea chica con todo lo que necesita y nada más. Nunca se
manda la conversación entera.

## Topes
Rutas: `scripts/...` (en un proyecto instalado: `.ia-stack/runtime/scripts/...`); lo mismo con `contracts/`, `skills/` y `phases/`.
- Hasta 4.000 tokens y 3 archivos (`contracts/model-routing.json`, sección `encargo`).
- Comprobalo: `node scripts/verify-brief-size.mjs check <encargo.md>`. El archivo declara sus
  archivos en una sola línea `ARCHIVOS: a, b, c` (`ARCHIVOS: ninguno` si no hay).
- Si no entra, partí la tarea.
- Un dueño por tarea y un área por tarea (el tipo de trabajo, de `contracts/sesiones.json` § areas): antes de lanzar, mirá la cola de `.ia-stack/ESTADO.md`; si la tarea ya tiene dueño, no la lances.

## Plantilla
Copiala y completá. Modo breve (`skills/modo-breve.md`).

```
TAREA: <una frase: qué hay que lograr; si viene del plan, su id y el Feature slug>
ARCHIVOS: <hasta 3 rutas, contando lo que lee, lo que toca y las pruebas>
NO TOCAR: <rutas o áreas prohibidas; por defecto también `.ia-stack/ESTADO.md` y `docs/tasks.json`, que edita el orquestador en el checkout principal>
CONTEXTO: <sólo lo necesario: criterio de aceptación, decisión tomada, fragmento que trajo un lector; en un worktree, la ruta absoluta del checkout principal (`<raíz>`) y, como primer paso, `git switch -c <rama> <commit de la rama de trabajo>` y el comando que instala dependencias (un worktree no trae lo ignorado por git); si escribe código, como primera lectura la ruta completa de `skills/tdd.md` (las guías del protocolo no cuentan en los 3 archivos) y los comandos `verify-red` y `emit` completos. Si escribe en un worktree, antes de reportar commitea en su rama todo lo de la tarea, sea código o no, y el recibo; en el checkout principal, el orquestador corre el control de alcance y commitea. La ruta del handoff ya completa>
VERIFICAR: <comando exacto y salida esperada>
CHECKLIST: <los ítems de `checklist` del área en `contracts/sesiones.json`, uno por línea; sin área, los criterios de aceptación de la tarea, cada uno con el comando que lo verifica>
NIVEL: barato | medio | fuerte
REPORTE: <pegá acá los bloques «Formato del reporte» y FALLA de abajo; FALLA va al final, sólo si algo falló>
```

## Elegir el nivel
- Barato: leer, buscar, logs, git, edición mecánica, documentación.
- Medio: pruebas, pantallas, un patrón que ya existe en el código, y código sin señal clara.
- Fuerte: marca, spec, plan, rondas de brainstormings y de EGM (`skills/brainstorm-egm.md`), plata, seguridad, autenticación, migraciones, trading, revisión antes de publicar.
- El orquestador reparte; no construye ni lee código. Sólo hace él mismo las tareas sin área que no son código.
- Si el encargo falla: subí un nivel (barato → medio → fuerte, según `escalada.por_falla` del
  contrato) y pegá la falla exacta al encargo nuevo. Si falla el fuerte, frená
  y preguntale a la persona, aunque queden intentos. Un error de cupo no es una falla: se espera, con la hora de reinicio anotada en ESTADO.md. `bloqueado` con una pregunta en SIGUE y el choque de un merge tampoco son falla ni intento: se resuelve o se pregunta, y se relanza en el mismo nivel.
- Tope por área: `max_intentos` en `contracts/sesiones.json` (sale de esa escalada; nunca más de 3).
  Al llegar, la tarea vuelve al orquestador con el reporte de escalada: qué se intentó, por qué falló y qué se propone; no se relanza: decide la persona.
- Como el rechazo cuenta como intento, el rechazo del revisor cuenta como falla: el intento siguiente sube un nivel según `escalada.por_falla` y lleva el bloque FALLA con lo que objetó.
- Sin área y sin código: la hace el orquestador. Sin área y con código (`contracts/sesiones.json` § sin_area): nivel medio y 2 intentos; si el piso por riesgo sube el nivel
  (`contracts/model-routing.json` § piso_por_riesgo), los intentos se cuentan desde el nivel nuevo.
- El área trabaja con el modo y el permiso de su `herramientas` (lectura o escritura).

```
FALLA
comando: <el que se corrió>
salida: <el mensaje de error entero y lo primero de la traza, hasta 20 líneas, sin claves; el resto, su ruta>
archivo:línea: <dónde rompe>
ya probado: <qué se intentó y por qué no alcanzó>
```

## Si el host lo tiene
- Subagente: `model` y `effort` iguales al contrato; `maxTurns` sólo con el tope que fije la persona
  (el contrato no trae uno); `isolation: worktree` si escribe en paralelo con otro (con su puerto y
  su base de prueba). Al terminar, con el worktree como carpeta actual: `node "<raíz>/scripts/verify-scope-diff.mjs" check --tasks "<raíz>/docs/tasks.json" --task <id> --base $(git merge-base HEAD <rama de trabajo>) --ignore .ia-stack/red-receipts/<feature>/<id>.json`.
  Lo corre el orquestador (o quien mergea) y mira sólo la salida: correr un gate no es leer código. `--ignore` saca el recibo del gate 1 (el del test rojo), que no es alcance de la tarea (lo escribe `pretooluse-red.mjs emit` en la carpeta actual; `<feature>` = el slug de la feature activa). `emit` y el hook leen el Feature slug del `.ia-stack/ESTADO.md` de la carpeta actual (`emit` rechaza si no coincide; el hook sin slug niega escrituras) y en el worktree ESTADO.md es el del último commit: antes de crear los worktrees, el orquestador commitea `.ia-stack/ESTADO.md` (con el Feature slug) en la rama de trabajo (así entra en el merge-base y verify-scope-diff no lo cuenta).
  `emit` corre con el worktree como carpeta actual: `node "<raíz>/.ia-stack/runtime/scripts/pretooluse-red.mjs" emit --feature <slug> --task <id> --tests <a,b> --files <a,b> --command "<cmd>"` en un proyecto instalado (en el repo de IA Stack, `<raíz>/scripts/...`); si el host lo corre en el checkout principal, el recibo queda ahí: no se commitea en la rama y entra en el `git add` de la fase 8 paso 5 (`phases/08-publicar.md`). Si quedó en el worktree, sin commitear `git merge` no lo lleva y `git worktree remove` rechaza el worktree: el subagente hace `git add -- .ia-stack/red-receipts/<feature>/<id>.json` y lo commitea en la rama de su tarea (`--ignore` lo saca igual, versionado o no).
  `<raíz>` = la carpeta del checkout principal (en un proyecto instalado, `<raíz>/.ia-stack/runtime/scripts/verify-scope-diff.mjs`: `.ia-stack/runtime/` está en `.gitignore` y no llega al worktree, y el plan puede no estar versionado).
  rama de trabajo = la rama donde se integran las tareas, la del checkout principal; el merge-base evita contar lo que otra tarea ya mergeó.
  `tasks.json` es el plan de tareas (`docs/tasks.json`) e `<id>` es el `id` de la tarea en ese plan. Si pasa y VERIFICAR está en verde, su rama se mergea en local a la de trabajo con `git merge --no-ff --no-edit <rama>`, se repite la suite y se quita el worktree; la revisión independiente mira el conjunto antes de publicar. Si algo no pasa, el merge choca (`git merge --abort`) o la suite falla ya mergeada (`git revert -m 1 --no-edit HEAD`), la tarea se relanza en un worktree nuevo, siempre con `isolation: worktree`, después de commitear en su rama lo suelto del viejo. Primer paso: si no llegó a mergearse (por una falla, o por un `bloqueado` ya resuelto), `git switch -c <rama nueva> <rama anterior>`, y sigue desde ahí; si chocó o se revirtió, `git switch -c <rama nueva> <rama de trabajo>`, y se rehace mirando lo hecho con `git show <rama anterior>:<archivo>` (git da por integrados los commits revertidos y no los volvería a traer); si ya está integrada y la rechaza el revisor, también desde la de trabajo, y se corrige encima. Si falló, va con el bloque FALLA. El worktree viejo se quita cuando el reemplazo quedó integrado; su rama, sólo con el sí de la persona.
- Workflows, ultracode y varios agentes a la vez: `skills/ultracode.md`. Subagentes livianos: `skills/ahorro.md` § Al delegar.
- Code Mode: sólo si la persona lo activó (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`, `claude` en terminal).
- Advisor: no (factura aparte y saca a Fable del orquestador; Fable = modelo del orquestador (`contracts/model-routing.json` § niveles.orquestador)). Skills desde MCP: no (beta; el
  protocolo se instala como archivos).

## Formato del reporte
```
ESTADO: hecho | parcial | bloqueado <hecho: sólo con evidencia; parcial: algo falló, y va FALLA; bloqueado: sólo falta un dato, un permiso o una decisión, sin FALLA>
CAMBIOS: <archivo:línea, uno por línea>
CHECKLIST: <cada ítem del encargo: cumple, no cumple o no aplica>
EVIDENCIA: <comando y salida real, o `archivo:línea` si era sólo leer; si el reporte pasa de 40 líneas, la salida entera va a la ruta de handoff del CONTEXTO y acá esa ruta; si sos de sólo lectura, lo que no entró va en NO REVISADO. Claves y datos personales: `[oculto]`>
NO REVISADO: <qué no miró; nunca vacío>
SIGUE: <próximo paso o pregunta>
```
- Largo y destino: `skills/modo-breve.md`.
- Sin evidencia, el estado no puede ser «hecho».
- Quien construyó no revisa su propio trabajo: el revisor es una sesión de nivel fuerte distinta
  de la que construyó (puede ser el mismo modelo). Si no hay otra sesión, se abre una nueva de nivel
  fuerte; si no se puede, la persona revisa sólo si sabe leer código; si no, decide publicar sin
  revisión con eso anotado en `limits` del recibo (`skills/recibo-y-seguridad.md`). Las fallas del revisor las corrige el área que construyó y el
  rechazo cuenta como un intento de su `max_intentos`; si construyó el nivel fuerte, se frena y se pregunta.
