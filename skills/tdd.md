# TDD: rojo, verde, limpio

Sin test rojo visible no hay código. Lo que no cambia conducta (renombrar, ordenar, documentar) no tiene rojo posible: las pruebas que ya
existen, en verde antes y después, y el área cubierta antes de tocar. Con el hook puesto, renombrar algo que la prueba usa sí tiene rojo (la prueba ya usa el
nombre nuevo, importado como dice el paso 1); si la tarea es sólo un nombre interno, ordenar o documentar dentro del código, frená y preguntale a la persona (si sos subagente: `ESTADO: bloqueado` y la pregunta en SIGUE): el hook no lo distingue y no se inventa un rojo.

Rutas: en un proyecto instalado, `scripts/...` es `.ia-stack/runtime/scripts/...`, `skills/...`, `.ia-stack/runtime/skills/...` y `SKILL.md`, `.ia-stack/runtime/SKILL.md`; en un worktree, esa carpeta del checkout principal.

## El orden
1. **Rojo.** Escribí la prueba de un criterio de aceptación, con sus bordes (vacío, repetido, límite, error). Corrala. Tiene que fallar porque
   falta la implementación, no por un error de sintaxis ni de configuración. Mostralo con `verify-red` y, si el hook está puesto,
   registralo con `emit` (los dos, abajo): sin ese registro el hook no deja escribir código.
   Si el archivo o la función que la prueba importa todavía no existe, un `import` arriba falla al cargar y el gate no lo acepta como rojo: afirmá primero, dentro del caso, que la función está. En Node y Vitest (importando `existsSync` de `node:fs`, `resolve` de `node:path` y `pathToFileURL` de `node:url`), con la ruta desde la carpeta donde corre la suite:
   `const ruta = resolve('suma.js'); const m = existsSync(ruta) ? await import(pathToFileURL(ruta).href) : {}; assert.equal(typeof m.suma, 'function');`
   En pytest (con `from pathlib import Path`): `assert Path('app/suma.py').exists()`, con la ruta desde la raíz del proyecto, y después `import app.suma as m` y `assert hasattr(m, 'suma')`, cada uno en su línea.
2. **Verde.** Escribí el código mínimo que la pasa. Nada de más.
3. **Bordes.** Si aparece un caso que faltaba, agregalo. Si falla, es un rojo nuevo. Si nace verde, rompé a propósito esa conducta, miralo
   fallar y restaurá; con el hook puesto no vas a poder (la prueba cambió y no hay rojo que registrar): sacá ese caso de la prueba (no el hook), dejándola igual a la del recibo,
   volvé a agregar el caso después del Limpio y anotalo en el reporte.
4. **Limpio.** Simplificá sin cambiar la conducta. Las pruebas siguen en verde. Con el hook puesto, sólo mientras el recibo valga: si venció, salteá el limpio y anotalo en el reporte.
5. **Alcance y commit local** de la tarea; si sos subagente en el checkout principal no commitees: reportá, y el orquestador hace las dos cosas (el control de § Reglas va antes del commit), con el recibo de `emit` y un mensaje en español (`feat(...)`, `fix(...)`).

Al menos una prueba por criterio, con el id del criterio en el nombre. Un cambio de comportamiento
siempre empieza por una prueba nueva o modificada.

## La escalera (antes de escribir código)
Pará en el primer escalón que alcance: ¿hace falta? · ¿ya existe en este código? · ¿lo trae el lenguaje o la plataforma? · ¿una
dependencia ya instalada? · ¿una línea? · recién ahí, lo mínimo que funciona.
- Primero entendé el problema: un arreglo chico en el lugar equivocado es un segundo error. Antes de cambiar una función, mirá a todos los
  que la llaman (`node scripts/mapa.mjs simbolo <nombre>`) y arreglá la causa una vez, no cada síntoma.
- Nada de capas, opciones ni dependencias «por si acaso». Borrar es mejor que agregar.
- **Nunca se recorta:** validar lo que viene de afuera, manejo de errores que evita perder datos, seguridad, accesibilidad ni lo que la persona pidió.
- Un atajo a propósito lleva su comentario: `atajo: <límite>, <cuándo mejorarlo>`. `node scripts/atajos.mjs` los lista; `--check` frena si uno no dice cuándo.

## Revisar un diff
Errores reales, seguridad, pérdida de datos, pruebas que faltan y llamadores rotos; después, qué sobra: código sin uso, lo que ya existía, una capa
con un solo uso. Una línea por hallazgo: `ruta:línea`, el caso concreto que falla y el arreglo. Sin caso concreto no es un hallazgo.

## Mostrar el rojo
```
node scripts/verify-red.mjs check --test <archivo-de-prueba> --command "<runner>"
```
- El gate no acepta cualquier salida distinta de cero. Rechaza: prueba que pasa, runner roto o
  ausente, errores de sintaxis, «no se encontraron pruebas» y salidas sin evidencia de un fallo real.
- Runners con adaptador: Node (`node --test`), Vitest y pytest. Los dos últimos dan una garantía
  menor que el nativo y así está declarado. Con otro runner, frená y proponé uno de estos o sumar el adaptador; el gate no se saltea.
- El hook `scripts/pretooluse-red.mjs` bloquea escribir código de producción sin un rojo
  registrado para la tarea. Está puesto si figura en `.claude/settings.json` o `settings.local.json`; ante la duda, corré `emit`. Se emite con `node scripts/pretooluse-red.mjs emit --feature <slug>
  --task <id> --tests <a,b> --files <src/a.js> --command "node --test"`; `<slug>` es el Feature slug de `.ia-stack/ESTADO.md`. Un arreglo fuera del plan lo agrega antes el orquestador a `docs/tasks.json`, con id y archivos (si sos subagente, `ESTADO: bloqueado` y pedilo en SIGUE).

## Reglas
- Después del rojo, los casos ya escritos no se tocan. Si hay que cambiarlos o se agregan bordes que fallan (los que nacen verdes, según el paso 3), se vuelve a mostrar el rojo y a correr `emit`
  (el recibo guarda la huella del archivo de prueba y vence a los 30 minutos).
- Nunca aflojes una prueba, una compuerta ni la cobertura para que pase: la cobertura de lo tocado no baja de lo que era.
- Medí la cobertura de lo que el runner mida (líneas, ramas, funciones). Si no mide una, anotá la
  limitación real: no la declares cubierta.
- Antes del commit, comprobá el alcance (después, `HEAD` ya lo contiene y no compara nada; en un worktree no lo corrés vos: commiteá, y lo corre el orquestador antes de mergear, `skills/encargo.md`):
  `node scripts/verify-scope-diff.mjs check --tasks docs/tasks.json --task <id> --base HEAD
  --ignore .ia-stack/red-receipts/<slug>/<id>.json` (el recibo de `emit` no es alcance; ESTADO.md y, si cambió, `docs/tasks.json` los commitea antes, aparte, el orquestador).
- Reproducir antes de diagnosticar: un bug empieza con una prueba roja que lo reproduce.

## Si falla
- Ver Escalada en `SKILL.md`; si sos subagente, devolvé el bloque FALLA de `skills/encargo.md`. El rojo buscado del paso 1 no cuenta como falla; la prueba que sigue roja después de escribir el código y corregirlo una vez, sí: no sigas probando.
- Si la sesión se corta, retomá así: leé `.ia-stack/ESTADO.md`, corré las pruebas de la tarea
  (fallan por la conducta: repetí `verify-red` y `emit`, y seguí con el verde; pasan: mirá qué bordes faltan y después el limpio, salvo con el hook puesto y el recibo vencido: ahí salteá el limpio y anotalo; no cargan porque quedó código a medio escribir: `git stash push -u -m <id> -- <archivo>`, `verify-red`, `emit` y `git stash pop "stash@{n}"`, con el `n` de tu `<id>` en `git stash list`: la pila es una para todas las copias) y revisá las pruebas con `git status --short` y
  `git diff HEAD`: las nuevas sin seguimiento no salen en el diff, se leen enteras.
