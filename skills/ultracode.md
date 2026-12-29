# Ultracode: varios agentes sin quemar el cupo

Vale cuando el host tiene ultracode encendido, cuando la persona pide un workflow o varios agentes, y para cualquier trabajo en paralelo.

## Qué manda, en orden
1. Seguridad, gates y aprobaciones: siempre.
2. Lo que la persona pida con palabras en esta sesión («usá 10», «sin tope»).
3. Los topes de `contracts/model-routing.json` § enjambre.
4. La preferencia general del host. Que el host diga que el costo no importa no cambia los tres de arriba.

**Encendido** = permiso ya dado para lanzar el flujo de abajo sin volver a preguntar. **Apagado**: se planifica igual, porque no
gasta IA, pero lanzar pide el sí de la persona.

## Cuándo no
Una pregunta, un archivo, un arreglo que ya se sabe cuál es, la spec, las aprobaciones, y las rondas de brainstormings o de EGM (van en su
orden). Un cambio literal en muchos archivos lo hace un script, no agentes. Plata, seguridad y alto requisito van de a una, por la fase 7.

## Construir varias tareas
1. Todo commiteado y las tareas en `docs/tasks.json`. Corré `node scripts/enjambre.mjs construir --probar "<suite>"`
   (`--preparar "npm ci"` si cada copia necesita instalar; `--max 1` si el proyecto no aguanta suites a la vez).
2. Decile a la persona en una línea cuántos agentes van y qué quedó `afuera`. Si la decisión es `nada`, no se lanza nada.
3. Lanzá `Workflow` con `scriptPath` y `args` **tal cual** los imprimió. Son 4 agentes como mucho, un intento cada uno.
4. Integrá de a una tarea con los `comandos` impresos, en ese orden y frenando en el primero que falle. `<wt>` es la carpeta que muestra
   `git worktree list` para esa rama. Si la suite da rojo después del merge: `git revert -m 1 --no-edit HEAD`.
5. Corré lo de `al_final`: revisar lo integrado, marcar `done` en `docs/tasks.json` y quitar los worktrees.
6. Lo que falló vuelve con `--falla <id>:<nivel que falló>:<archivo con el bloque FALLA>` y sube un nivel. `sin_respuesta` no es una falla: se
   replanifica igual. Si falló el nivel fuerte, decide la persona.

«Hecho» es lo que dice el agente; lo prueban los comandos del paso 4.

## Revisar un cambio grande
`node scripts/enjambre.mjs revisar --base <ref>` reparte el diff en lotes, tapa las claves y saca lo generado. Se lanza igual. Un solo control
juzga todos los hallazgos juntos: no uno por hallazgo. Con `--base todo` revisa el repo entero, sólo si la persona lo pide. Leé el resultado así:
- `confirmado`: se arregla. `rechazado`: se descarta. `dudoso` o `sin_verificar`: se le muestra a la persona, no se da por cierto ni por falso.
- Un lote `sin_respuesta` es «no revisado», nunca «limpio».
- Si trae `siguiente`, quedaron lotes: seguí con ese comando o decí cuáles no se miraron.

## Investigar
Hasta 4 preguntas independientes: un `ia-lector` por pregunta sobre el código o un `ia-investigador` si es en la web, todos en un mismo mensaje. Cada
afirmación vuelve con su fuente. Lo que cambie una decisión, comprobalo vos antes de usarlo.

## Topes
- Por ola: 4 agentes y 1 control. Esfuerzo `medium`. Nada de paneles por hallazgo ni «hasta que no aparezca nada más».
- Tras 3 olas en un mismo pedido, o al 85 % de la ventana de 5 h, no se abre otra: mostrá el gasto con `node scripts/rastro.mjs --ultimas 1` y preguntá.
- Si se corta, se retoma con `resumeFromRunId` y los mismos `args` (están en `plan.json`): lo terminado no se vuelve a pagar.

## Sin la herramienta Workflow
Los mismos encargos y los mismos agentes con la herramienta de subagentes, hasta 4 a la vez, cada constructor en su worktree. En otro host, de a uno.

## Límites
Esto es una instrucción, no un candado: los topes cuentan agentes, no tokens, y `ia-constructor` tiene consola. Por eso se verifica antes de integrar.
