# Ultracode: varios agentes sin quemar el cupo

Vale cuando el host tiene ultracode encendido, cuando la persona pide un workflow o varios agentes, y para cualquier trabajo en paralelo.

## Qué manda, en orden
1. Seguridad, gates y aprobaciones: siempre.
2. Lo que la persona pida con palabras en esta sesión («usá 10», «sin tope»).
3. Los topes de `contracts/model-routing.json` § enjambre.
4. La preferencia general del host. Que el host diga que el costo no importa no cambia los tres de arriba.

El freno de cupo (`SKILL.md` § Cupo) no está en esa lista: «sin tope» cambia cuántos agentes van, no el freno del 85 %. Más de 4 agentes
se hacen en olas seguidas de 4: el flujo no acepta más por vez.

**Encendido** (el host lo avisa en un mensaje de sistema) o pedido con palabras = permiso ya dado para lanzar el flujo sin volver a
preguntar. **Apagado**: se planifica igual, porque no gasta IA, pero lanzar pide el sí. Hasta 4 lectores para investigar no lo piden.

## Cuándo no
Una pregunta, un archivo, un arreglo que ya se sabe cuál es, la spec, las aprobaciones, y las rondas de brainstormings o de EGM (van en su
orden). Un cambio literal en muchos archivos lo hace un script. Las áreas de riesgo (plata, seguridad, autenticación, migraciones de datos,
trading) van de a una, por la fase 7, y marca, spec, plan y diseño, en su propia fase: `enjambre.mjs` ya las deja afuera.

## Construir varias tareas
Una ola es un lanzamiento del flujo. Los merges de acá son locales, a la rama de trabajo; el push sigue siendo uno, al final.
1. Todo commiteado, la suite en verde y las tareas en `docs/tasks.json`. Corré `node scripts/enjambre.mjs construir --probar "<suite>"`
   (`--preparar "npm ci"` si cada copia necesita instalar; `--max 1` si las suites comparten puerto, base o archivos). Imprime un JSON con:
   `decision`, `workflow` (qué lanzar), `integrar` (nivel y `comandos` de cada tarea), `al_final`, `siguiente` (la próxima ola, o nada), `ayuda` y `afuera` (qué no va y por qué).
2. Decile a la persona en una línea cuántos agentes van y qué quedó `afuera`. Si la decisión es `nada`, no se lanza nada.
   Con ultracode apagado y sin que lo haya pedido, esperá su sí.
3. Lanzá `Workflow` con `scriptPath` y `args` **tal cual** los imprimió. Un intento por agente. Vuelve el `estado` de cada tarea (`hecho`, `parcial`,
   `bloqueado`, o `sin_respuesta` si el agente se cortó) y `no_integrar`, la lista de las que no están en `hecho`.
4. Integrá de a una las que volvieron en `hecho`; las de `no_integrar` van al paso 6. Primero mirá la evidencia del rojo: la salida en el reporte o el recibo en `.ia-stack/red-receipts/` de su rama. Si
   no hay ninguna y la tarea tiene `test_files`, es una falla: anotala para el paso 6 y seguí con la próxima. Si no los tiene, integrala igual: alcanza con la suite en verde. Después sus `comandos`, en orden. Si uno falla, esa tarea se frena y se sigue con las otras, que no comparten archivos:
   - el merge choca: `git merge --abort`; · la suite da rojo después del merge: `git revert -m 1 --no-edit HEAD`.
5. Corré lo de `al_final`, una vez por ola; incluye marcar `done` sólo lo integrado y commitear `docs/tasks.json`. Se quitan sólo los worktrees de lo integrado: los otros pueden tener trabajo sin commitear.
6. Lo que falló (`parcial`, sin evidencia del rojo o suite en rojo): escribí el bloque FALLA (`skills/encargo.md`) en `<carpeta>/<id>.falla.md`, con la `carpeta` de los `args`, (git no la ve) y replanificá con
   `--falla <id>:<nivel que falló>:<ese archivo>`; sube un nivel, en rama nueva. Un
   merge que choca no es culpa del modelo: se trata como `sin_respuesta`. Anotá la escalada (`SKILL.md` § Modelos) y
   commiteala antes de replanificar.
   `bloqueado` porque falta un dato, un permiso o una decisión tampoco sube de nivel: resolvelo o preguntá, y repetila como `sin_respuesta`, con la respuesta en la tarea (`docs/tasks.json`), commiteada antes de replanificar. Mientras esperás la respuesta, ponela en `blocked` y commiteá, como se explica abajo.
   `sin_respuesta` no es una falla: si dejó algo útil sin commitear, commitealo en su worktree; después apartá la rama sin borrarla (si no llegó a crearla, nada que apartar),
   `git branch -m enjambre/<ola>-<id> guardado/<ola>-<id>`, y repetila con la misma `--falla` con la que se lanzó, si tenía. Si le pasa dos veces a
   la misma tarea, o si falló el nivel fuerte, decide la persona. Mientras espera, ponela en `status: "blocked"` en `docs/tasks.json` y commiteá:
   el planificador sólo toma las `pending`. Cuando haya respuesta, sumala a la tarea, volvela a `pending`, commiteá,
   apartá su rama con ese `git branch -m` si todavía existe y repetila con la misma `--falla` con la que se lanzó, si tenía.
7. Una sola replanificación por ola, después de mirar el cupo (§ Topes): el comando de `siguiente` (si no hay, el del paso 1) más un `--falla` por
   tarea que falló; las cortadas y los choques repiten el que ya llevaban, si tenían. Es una ola nueva y sigue estos mismos pasos. Cuando el reemplazo quedó integrado, y antes de quitar el worktree viejo, commiteá en su rama lo que quedó suelto (nunca `--force`); las ramas viejas se borran sólo con el sí de la persona.

«Hecho» es lo que dice el agente; lo prueban los comandos del paso 4.

## Revisar un cambio grande
`node scripts/enjambre.mjs revisar --base <ref>` reparte el diff en lotes, tapa las claves y saca lo generado. Se lanza como en los pasos 2 y 3 de arriba, también con su sí si ultracode está apagado. Un solo agente
de control juzga todos los hallazgos juntos. Con `--base todo` revisa el repo entero, sólo si la persona lo pide. Leé el resultado así:
- `confirmado`: se arregla. `rechazado`: se descarta. `dudoso` o `sin_verificar`: se le muestra a la persona, no se da por cierto ni por falso.
- `sin_revisar` lista los lotes que nadie terminó: relanzá una vez el mismo `Workflow` dejando en `args.items` sólo esos; si siguen así, nombráselos a la persona y no digas que está limpio.
- Si trae `siguiente`, quedaron lotes: corré ese comando tal cual o decí cuáles no se miraron. Arreglá recién con todas las tandas
  leídas: si commiteás en el medio, frena, porque los revisores leerían otro código.

## Investigar
Hasta 4 preguntas independientes: un `ia-lector` por pregunta sobre el código o un `ia-investigador` si es en la web, todos en un mismo mensaje. Cada
afirmación vuelve con su fuente. Lo que cambie una decisión se comprueba antes de usarlo: con un comando, abriendo la línea citada o con otro lector.

## Topes
- Por ola: 4 agentes y, al revisar, 1 de control. Esfuerzo `medium`. Nada de paneles por hallazgo ni «hasta que no aparezca nada más».
- Antes de cada ola, el ritmo de `SKILL.md` § Cupo: encima del ritmo no se abre; al 85 % de la ventana de 5 h se frena y se avisa la hora de
  reinicio. Con el cupo «desconocido», una ola y se pregunta.
- Tras 3 olas en un mismo pedido, salvo que haya dicho «sin tope» o un número que pida más: mostrá el gasto con `node scripts/rastro.mjs --ultimas 1` y preguntá.
- Si se corta en la misma sesión, se retoma con `resumeFromRunId` y los `args` de `plan.json` (en la `carpeta` de esos `args`). En una sesión nueva: la
  rama `enjambre/<ola>-<id>` dice la carpeta, `.ia-stack/enjambre/<ola>/plan.json`, que guarda el JSON entero del paso 1 (`integrar`, `al_final`); integrá por el paso 4 sólo lo commiteado y con recibo del rojo (o sin `test_files`). El `estado` se perdió: compará el diff de la rama con los criterios de `<carpeta>/<id>.md` y mirá que su worktree no tenga cambios sin commitear; si falta algo, es `sin_respuesta`. Lo que ya figure
  en `git log --merges` no se mergea otra vez: si fue revertido, es una falla (paso 6); si no, corré la suite una vez: en verde, todas van al paso 5; en rojo, `git revert -m 1 --no-edit <sha del merge>` sólo del más reciente, que es una falla (paso 6), y volvé a correrla antes de juzgar el anterior; lo demás es `sin_respuesta`.

## Sin la herramienta Workflow
Los mismos encargos (`<carpeta>/<id>.md`) y agentes con la herramienta de subagentes, hasta 4 a la vez (sin reporte = `sin_respuesta`), cada constructor con `isolation:
worktree`; el encargo ya trae el comando que crea la rama. En otro host, de a uno, en `git worktree add --detach <ruta> <base>`; `<base>` = el commit de la rama de trabajo desde el que planificaste (campo `base` de la salida).

## Límites
Esto es una instrucción, no un candado: los topes cuentan agentes, no tokens, y `ia-constructor` tiene consola. Por eso se verifica antes de integrar.
