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
trading) y lo de alto requisito (diseño, spec, plan) van de a una, por la fase 7: `enjambre.mjs` ya las deja afuera.

## Construir varias tareas
Una ola es un lanzamiento del flujo. Los merges de acá son locales, a la rama de trabajo; el push sigue siendo uno, al final.
1. Todo commiteado y las tareas en `docs/tasks.json`. Corré `node scripts/enjambre.mjs construir --probar "<suite>"`
   (`--preparar "npm ci"` si cada copia necesita instalar; `--max 1` si las suites comparten puerto, base o archivos).
2. Decile a la persona en una línea cuántos agentes van y qué quedó `afuera`. Si la decisión es `nada`, no se lanza nada.
3. Lanzá `Workflow` con `scriptPath` y `args` **tal cual** los imprimió. Un intento por agente.
4. Integrá de a una tarea con sus `comandos`, en orden. Si uno falla, esa tarea se frena y se sigue con las otras, que no comparten archivos:
   - el merge choca: `git merge --abort`; · la suite da rojo después del merge: `git revert -m 1 --no-edit HEAD`.
   - antes de integrar, el reporte tiene que traer la salida del test en rojo; sin eso es una falla.
5. Corré lo de `al_final`. Se quitan sólo los worktrees de lo integrado: los otros pueden tener trabajo sin commitear.
6. Lo que falló: escribí el bloque FALLA (`skills/encargo.md`) en `.ia-stack/handoffs/<id>.md` y replanificá con
   `--falla <id>:<nivel que falló>:<ese archivo>`; sube un nivel, en rama nueva. Anotá la escalada (`SKILL.md` § Modelos).
   `sin_respuesta` no es una falla: mirá si quedó algo en su worktree, borrá la rama y replanificá igual. Si falló el nivel fuerte, decide la persona.

«Hecho» es lo que dice el agente; lo prueban los comandos del paso 4.

## Revisar un cambio grande
`node scripts/enjambre.mjs revisar --base <ref>` reparte el diff en lotes, tapa las claves y saca lo generado. Se lanza igual. Un solo agente
de control juzga todos los hallazgos juntos. Con `--base todo` revisa el repo entero, sólo si la persona lo pide. Leé el resultado así:
- `confirmado`: se arregla. `rechazado`: se descarta. `dudoso` o `sin_verificar`: se le muestra a la persona, no se da por cierto ni por falso.
- `sin_revisar` lista los lotes que nadie terminó: no están limpios.
- Si trae `siguiente`, quedaron lotes: corré ese comando tal cual (fija el commit que se revisa) o decí cuáles no se miraron.

## Investigar
Hasta 4 preguntas independientes: un `ia-lector` por pregunta sobre el código o un `ia-investigador` si es en la web, todos en un mismo mensaje. Cada
afirmación vuelve con su fuente. Lo que cambie una decisión, comprobalo vos antes de usarlo.

## Topes
- Por ola: 4 agentes y, al revisar, 1 de control. Esfuerzo `medium`. Nada de paneles por hallazgo ni «hasta que no aparezca nada más».
- Antes de cada ola, el ritmo de `SKILL.md` § Cupo: encima del ritmo no se abre; al 85 % de la ventana de 5 h se frena y se avisa la hora de
  reinicio. Con el cupo «desconocido», una ola y se pregunta.
- Tras 3 olas en un mismo pedido: mostrá el gasto con `node scripts/rastro.mjs --ultimas 1` y preguntá.
- Si se corta en la misma sesión, se retoma con `resumeFromRunId` y los `args` de `plan.json` (en la `carpeta` de esos `args`). En una sesión nueva: integrá lo
  que haya quedado en ramas `enjambre/` y replanificá el resto.

## Sin la herramienta Workflow
Los mismos encargos y los mismos agentes con la herramienta de subagentes, hasta 4 a la vez, cada constructor en su worktree. En otro host, de a uno.

## Límites
Esto es una instrucción, no un candado: los topes cuentan agentes, no tokens, y `ia-constructor` tiene consola. Por eso se verifica antes de integrar.
