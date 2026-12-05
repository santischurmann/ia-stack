# Fase 8 · Verificar y publicar

## Para qué
Comprobar que todo anda con evidencia real, y publicar una sola vez.
Glosario: host = app donde corre el agente (Claude Code, Codex); git bundle = la rama en un solo archivo; push = subir commits al remoto; /ship = comando que commitea, pushea y abre el PR; /steward = comando que vigila el PR; watch = esa vigilancia; /code-review = comando que revisa el diff y lista los errores.

## Entra
- Todas las tareas del plan hechas y con commit local; con una «en pausa», decide la persona.
- Árbol de trabajo limpio, salvo lo que el paso 5 suma al commit del recibo (`.ia-stack/`, lo nuevo o cambiado en `docs/` y la doc viva), y los archivos del instalador (`.gitignore`, `.agents/`, `.claude/skills/`, `AGENTS.md`) si cambiaron (reinstalación).
- El comando de cada suite, declarado en `.ia-stack/ESTADO.md` o en el README del proyecto. Si falta, se frena y se le pregunta a la persona.

## Pasos
Rutas: `scripts/...` de los pasos 2, 3, 5, 6 (verify-receipt, vía la skill del recibo), 7, 8 y 9 (en un proyecto instalado: `.ia-stack/runtime/scripts/...`).
1. Corré las suites completas en local; si van a la vez, cada una con su puerto y su base de prueba (`contracts/model-routing.json` § encargo). Guardá la salida y el código de salida fuera del árbol de trabajo (una carpeta temporal): un archivo sin seguimiento o un cambio sin `git add` hace frenar el paso 6; lo que ya está con `git add` no.
2. Seguridad base: `node scripts/verify-security-baseline.mjs check --base <base> --history <base> [--baseline .ia-stack/security-baseline.json]` (el `--baseline`, si existe; sin `git remote` (proyecto sin remoto), frená: la persona crea el repo remoto VACÍO (sin README, licencia ni `.gitignore`) y te da la URL; `git remote add origin <url>`, `git fetch origin` y `git ls-remote --heads origin`: sin salida, es primer push; con ramas e historia ajena, frená y decide la persona. Sin remoto por decisión de la persona (p. ej. un script personal): se saltean el push, el CI y el gate 8, `--base` es el árbol vacío y va anotado en `limits`; `<base>`: la rama remota, p. ej. `origin/main`, también si tu rama es nueva; primer push: `<base>` = árbol vacío `4b825dc642cb6eb9a060e54bf8d69288fbee4904`, sólo si el remoto no tiene ninguna rama; con el árbol vacío, `--history` mira todos los commits); `VACÍO` (exit 0, no escaneó nada) no es verde: revisá `--base`. Y `node scripts/verify-deps.mjs check`, una vez por carpeta con lockfile (`--dir`), que lista `git ls-files '*package-lock.json' '*npm-shrinkwrap.json'`; `--dir` es la carpeta del lockfile. Lo no auditado (`git ls-files '*pnpm-lock.yaml' '*yarn.lock' '*bun.lock*'`, o un proyecto sin lockfile de npm, p. ej. pip o poetry: verify-deps no lo cubre y el SCA queda a cargo de la persona con la herramienta de su ecosistema) va en `limits`. Qué hacer con cada hallazgo, AVISO incluido, y quién lo corrige: `skills/recibo-y-seguridad.md`; `needs_validation` (exit 3: sin red, npm no corrió o salida ilegible) no es verde. Ante una vulnerabilidad crítica o alta sin parche o `needs_validation`, se frena y decide la persona; si publica con verify-deps en rojo, va anotado en `limits` del recibo.
3. Repo limpio: `node scripts/verify-repo-clean.mjs check`. Lo versionado no lleva rutas personales ni la identidad de quien lo corre; temporales y archivos de más se miran a mano.
4. Revisión: una sesión de nivel fuerte distinta de la que construyó (puede ser el mismo modelo), en
   este u otro host, que abre la rama del constructor sin su conversación, con la spec; a otro host
   la rama llega por `git bundle`, nunca por push. Si el host lo tiene, corre `/code-review medium <rama>`,
   sin `--fix`; otro nivel, sólo si la persona lo pide. Si no hay otra sesión disponible, Claude abre una nueva de nivel fuerte en la app (sesión nueva, con la spec); si no puede, te pide que la abras vos; la persona revisa sólo si sabe leer código; si no, decide publicar sin revisión con eso anotado en `limits`. Las fallas del revisor las corrige el área que construyó y el rechazo cuenta como un intento (`skills/encargo.md`).
5. En tamaño grande o con área de riesgo, rondas de EGM sobre el diff y las secciones de la spec que
   toca (`skills/brainstorm-egm.md`): 5 a 10, nivel fuerte, cada una registrada con `node scripts/metricas.mjs egm --pieza publicar --lectores <n> --ronda <n> --altos <n> --medios <n> --bajos <n>` (si la ronda 10 sigue sucia y decide la persona: `--decide-persona`). Suma
   una lectura sin contexto; no reemplaza al revisor. En cualquier tamaño, si los pasos 4 o 5 cambian
   código, commit local, repetí los pasos 1 a 3 y seguí con la ronda siguiente (si la hay), sin reiniciar la pieza; el paso 4
   se repite una vez sobre el diff final (si vuelve a cambiar código, decide la persona). Con rondas, antes del paso 6, `node scripts/verify-egm-convergencia.mjs check --pieza publicar --tamano <chico|medio|grande>` sale 0: rondas contiguas desde la 1, cada una con 2 lectores o más (4 en grande), y la última limpia; si sale 1, seguí con la ronda siguiente o decide la persona.
   En cualquier tamaño, antes del paso 6, van con `git add`: lo nuevo o cambiado en `.ia-stack/` (métricas, estado, lecciones (`LECCIONES.md`), handoffs, recibos del gate 1 (test rojo)), lo nuevo o cambiado en `docs/` (los documentos que escribieron las fases 1 a 7: pedido, caio, research, marca, spec, plan, `tasks.json` con sus status; `docs/phase-decisions.json` si cambió), la doc viva (`CLAUDE.md` o `AGENTS.md`) si es nueva (sin seguimiento) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `.ia-stack/REGLAS.md`, y los archivos del instalador (`.gitignore`, `.agents/`, `.claude/skills/`, `AGENTS.md`) si cambiaron (reinstalación); `.claude/settings.local.json` no se versiona: si `git status` lo muestra, va a `.gitignore`. Cualquier otro cambio: frená y decide la persona.
6. Armá el recibo en `.ia-stack/receipts/` (la evidencia de los comandos reales corridos), en el
   orden de `skills/recibo-y-seguridad.md`: lo verifica con `--require-clean-worktree` y lo commitea
   junto con lo que está con `git add`.
7. Antes del push: repetí los dos comandos del paso 2 (con `--history` y `[--baseline .ia-stack/security-baseline.json]`) y el del paso 3, porque el commit del recibo del paso 6 no pasó por ellos. Si encuentra algo, corregí según `skills/recibo-y-seguridad.md` (un secreto ya commiteado es `secret-in-history`), repetí los pasos 1 a 3 y volvé al paso 6 (si el arreglo cambia código, repetí también el 4). Un hallazgo del escáner que la persona aceptó va en el baseline y ya no frena; si es una vulnerabilidad sin parche o `needs_validation` que la persona aceptó y está en `limits`, se sigue. Después, `node scripts/verify-ci-push.mjs check`; `VACÍO` (sin `.github/workflows`) = proyecto sin CI: los pasos 8 y 9 no esperan CI y el sha del paso 9 es el del push. Un solo push, de la rama de trabajo (la del checkout principal): `git push -u origin <rama de trabajo>`; si no es `main`, el merge a `main` (y el PR, si lo hay) lo decide y lo hace la persona: Claude le avisa y espera su PR (o su merge); el push de esa rama no dispara CI (gate 8); el CI que cuenta es el del PR o el de `main` tras el merge; después, `git fetch origin`. Nunca dispares CI «para probar».
   `/ship` y `/steward` no se usan: pushean sin recibo ni gate 8, su watch empuja arreglos solo y `/ship` se revisa en la misma sesión.
8. Si el CI que cuenta (paso 7) falla, corregí en local (con un recibo nuevo), repetí los pasos 1 a 3, el `git add` del 5, 6 y 7 y hacé un único push de corrección (si el arreglo cambia código, repetí también el 4).
   Es retrabajo: `node scripts/leccion.mjs anotar --tipo retrabajo --sintoma <t> --causa <t> --archivo
   <ruta>`, y `LECCIONES.md`, si cambió, va con el `git add` del paso 5 y entra en el commit de la corrección. Si el CI de corrección también
   falla, se frena y decide la persona.
9. Producción sólo con la orden **«apruebo produccion <sha>»**: Claude te muestra la frase exacta con el sha (el commit donde salió verde el CI que cuenta (el subido, la cabeza del PR o el commit de `main`); sin remoto, el del recibo) para que la copies. Verificala
   con `node scripts/verify-aprobacion-humana.mjs produccion .ia-stack/APROBACIONES.md --sha <sha>`
   y corré `node scripts/aprobar.mjs usar --sha <sha>` justo antes de desplegar: la orden vale una
   vez. Si el despliegue falla, se pide una orden nueva. Lo que `.ia-stack/` cambie después del push
   queda en un commit local y viaja en el push de la próxima tarea; si se aceptó un `secret-in-history`, borrá su entrada del baseline en ese commit local (o en uno posterior) recién cuando `git merge-base --is-ancestor <sha-del-secreto> <base>` sale 0 (`<base>`: `origin/<rama de trabajo>` tras el push (ese push ya subió el secreto), también en el primer push; sin remoto, la entrada queda; `<sha-del-secreto>`: el de `added in commit` en la evidencia, no el de producción; el commit ya está en la base).
10. Al terminar, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido (`9 · Cierre`).

## Entrega
Recibo verificado y un push. La publicación a producción, sólo con orden.

## Gate
Gate 4 (verificación con recibo): `scripts/verify-receipt.mjs`, `verify-security-baseline.mjs`, `verify-deps.mjs` y
`verify-repo-clean.mjs`. Gate 5 (producción atada al sha): `verify-aprobacion-humana.mjs` en modo
`produccion`. Gate 8 (CI sólo en el push único o el de corrección): `verify-ci-push.mjs check`. Los gates 4 y 5 están protegidos.

## Modelo
Scripts para los gates. Nivel fuerte para la revisión, en una sesión distinta de la que construyó.

## Preguntas
- ¿El proyecto no tiene repo remoto: lo creás o seguimos sin repo remoto? — lo creo vacío y te paso la URL (recomendada) | seguir sin remoto (script personal: sin push, CI ni gate 8, anotado en `limits`)
- ¿Hay una tarea «en pausa»: publicamos igual? — no, terminarla antes (recomendada) | sí, publicar sin ella
- ¿Las pruebas automáticas fallaron otra vez después del arreglo: frenamos y revisamos en tu PC o subimos otro arreglo? (Si elegís revisar en tu PC: corrés las pruebas ahí con Claude, se arregla y recién después se sube.) — frenar y revisar en tu PC (recomendada) | subir otro arreglo (es un segundo push de corrección; el gate 8 no cuenta pushes: no hay frase ni comando, lo autorizás eligiendo esta opción), anotando la lección
