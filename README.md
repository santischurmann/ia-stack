# IA Stack

Un método de trabajo para construir software con un agente de IA gastando lo mínimo del cupo de tu plan. Versión **3.7.0**. <!-- respaldo: SKILL.md "3.7.0"; SKILL.md "gastando lo mínimo" -->

## Para quién es

Es para quien construye software con un agente de IA, sola o en equipo, aunque no sepa programar.
Las palabras técnicas están explicadas en el Glosario, más abajo en esta página. <!-- sin-respaldo: describe al público y remite a una sección de esta misma página -->

No hace falta saber programar para usarlo: el método te hace una tanda de preguntas por fase, con
opciones y la recomendada primero, y vos aprobás escribiendo una frase en el chat. <!-- respaldo: skills/modo-continuo.md "la recomendada primero" -->

Saber leer código sirve para una sola cosa: revisar antes de publicar. Normalmente otra sesión de IA
revisa el código; si no hay otra disponible, Claude abre una sesión nueva de nivel fuerte (el
modelo más capaz, ver Modelos) o te pide que la abras vos. Si no se puede (por ejemplo, el host no lo deja;
el host es la app donde corre el agente), la revisión pasa a la
persona sólo si sabe leer código; si no, se publica sin revisión y queda anotado. <!-- respaldo: contracts/model-routing.json "sólo si sabe leer código"; SKILL.md "sesión nueva de nivel fuerte" -->

## Qué es

Un método en 10 fases. Primero pregunta qué querés crear, diagnostica qué conviene programar,
investiga, define marca y spec, y muestra un preview navegable; recién con tu aprobación construye
con tests. <!-- respaldo: SKILL.md "Un método en 10 fases"; SKILL.md "recién con tu aprobación construye con tests" -->

### Seis principios

1. **Menos IA.** Primero un script; si no alcanza, el modelo más barato que resuelva. <!-- respaldo: SKILL.md "el modelo más barato que resuelva" -->
2. **Preguntar antes que suponer.** Una tanda de preguntas por fase, con opciones. <!-- respaldo: SKILL.md "Preguntar antes que suponer" -->
3. **Tu cupo manda.** La fase 0 lee plan y cupo al arrancar, y el trabajo se acomoda a lo que queda. <!-- respaldo: SKILL.md "el trabajo se acomoda a lo que queda"; SKILL.md "La fase 0 lee plan y cupo" -->
4. **El contexto no se pierde.** Una sesión nueva retoma leyendo `.ia-stack/ESTADO.md`. <!-- respaldo: SKILL.md "Una sesión nueva retoma leyendo" -->
5. **Nada visible se construye sin preview o boceto aprobado. Sin test rojo no hay código.** (Un
   test rojo es una prueba que falla antes de escribir el código.) <!-- respaldo: SKILL.md "Nada visible se construye sin preview o boceto aprobado"; SKILL.md "Sin test rojo no hay código" -->
6. **Sin residuos.** Al cerrar no quedan temporales ni sesiones abiertas. <!-- respaldo: SKILL.md "no quedan temporales ni sesiones abiertas" -->

## El método en un dibujo

El dibujo muestra las 10 fases en orden. `[A]` marca dónde aprobás vos; en la fase 8 lo que das es
la orden de producción. No todo pedido pasa por todas: el tamaño decide cuáles (ver El recorrido). <!-- respaldo: SKILL.md "10 fases"; scripts/aprobar.mjs "orden de producción" -->

```text
+----------+   +----------+   +----------+   +----------+   +----------+
|0 Arranque|-->| 1 Pedido |-->|  2 CAIO  |-->|3 Research|-->| 4 Marca  |
+----------+   +----------+   +----------+   +----------+   +----------+
                   [A]                           [A]            [A]  |
                                                                     v
+----------+   +----------+   +----------+   +----------+   +----------+
| 9 Cierre |<--|8 Publicar|<--| 7 Build  |<--|6 Preview |<--|  5 Spec  |
+----------+   +----------+   +----------+   +----------+   +----------+
                   [A]                           [A]
```

En el dibujo faltan dos aprobaciones: un pedido chico con cambio visible aprueba un boceto en la
fase 1, y el CAIO (fase 2) se aprueba en la 3, junto con el research. <!-- respaldo: SKILL.md "aprueba un boceto en la fase 1"; SKILL.md "se aprueba en la 3" -->

## Instalación

Necesitás Claude Code, Git, Node y bash. Claude Code es la app de escritorio de Claude
(https://claude.ai/download), pestaña Code, y requiere un plan pago de Claude o créditos de la API
de Anthropic. Para publicar (fase 8) vas a necesitar además un repositorio remoto vacío, por ejemplo en
una cuenta de GitHub (en un script personal podés decidir no tener remoto; si no sabés crearlo o conectarlo, pedile a Claude que te guíe al llegar a la fase 8). Git se baja de https://git-scm.com/downloads (en Windows trae Git Bash) y Node, de
https://nodejs.org: bajá la versión LTS (24 o más nueva); el CI de este repo prueba con Node 24.
Abrí una terminal: en Windows, buscá «Git Bash» en el menú Inicio; en Mac, abrí la app Terminal.
Creá una carpeta vacía para tu proyecto (si ya tenés un proyecto, usá su carpeta), por ejemplo con
`mkdir -p ~/proyectos/mi-tienda`; en Git Bash, `~/proyectos/mi-tienda` es
`C:\Users\<tu-usuario-de-Windows>\proyectos\mi-tienda`, y `cd ~` te lleva a tu carpeta personal.
En Git Bash, una ruta de Windows va con `/` y la unidad en minúscula: `C:\Users\<tu-usuario-de-Windows>\mi tienda`
es `/c/Users/<tu-usuario-de-Windows>/mi tienda`; si tiene espacios, va entre comillas, y también podés
arrastrar la carpeta a la ventana de Git Bash para que escriba la ruta. Mejor usá nombres sin espacios
(`mi-tienda`): entre comillas, `~` no se convierte en tu carpeta personal (`"~/mi tienda"` falla); si ya tiene espacios, escribí `~/"mi tienda"`. En Mac, si al usar `git` aparece
un aviso para instalar las herramientas de desarrollador (xcode-select), aceptalo: traen Git.
La dirección del repositorio de IA Stack sale del botón verde «Code» de GitHub (termina en `.git`):
en el paso 1, pegala en lugar de `<dirección-copiada>`, sin los `< >`. `git clone` crea la carpeta
con el final de esa dirección, sin `.git`: si no se llama `ia-stack`, usá ese nombre en el `cd`. En Claude Code, un proyecto
se abre eligiendo su carpeta en la pestaña Code, y una sesión se reinicia cerrándola y abriendo una
nueva desde la pestaña Code (o cerrando y reabriendo la app). El modelo de una sesión se elige en el
selector de modelo de la pestaña Code: para una sesión de nivel fuerte, Opus. Sobre todo en la fase 7,
Claude Code te pide permiso para correr comandos: aceptá los de pruebas e instalación del proyecto, y
dudá (preguntale a Claude para qué es) si quiere borrar algo fuera del proyecto o tocar plata o claves. <!-- sin-respaldo: pasos de herramientas de terceros (git, Claude Code, GitHub): no los prueba este repo -->

En Windows, todos los comandos de abajo van en Git Bash: los hooks (comandos que Claude Code corre
solo en ciertos momentos, como al mandar un mensaje) necesitan bash igual. <!-- respaldo: INSTALL.md "necesitan bash" -->

Esta guía paso a paso es para Claude Code. Para Codex (otro agente de programación), ver [`INSTALL.md`](INSTALL.md): el
instalador deja `AGENTS.md` y la skill en `.agents/skills/ia-stack/`, y al crear `AGENTS.md` avisa
«Codex ya ve el protocolo»; la ventana y el esfuerzo se fijan a mano en `config.toml`. <!-- respaldo: INSTALL.md ".agents/skills/ia-stack/"; scripts/install.sh "Codex ya ve el protocolo"; INSTALL.md "config.toml" -->

1. Cloná IA Stack fuera de tu proyecto y entrá al clon: `cd ~`, después `git clone <dirección-copiada>`
   y `cd ia-stack`. <!-- respaldo: INSTALL.md "fuera de tu proyecto" -->
2. Desde la carpeta `ia-stack`, instalalo en tu proyecto:
   `./scripts/install.sh --project ~/proyectos/mi-tienda` (con la ruta de tu carpeta). Terminó bien
   si la salida trae una línea `OK: project runtime`, cierra con `Next: restart Claude Code, open the project, then invoke /ia-stack.`
   y en tu proyecto apareció la carpeta `.ia-stack/`. Si no ves `OK: project runtime`, mirá «Problemas comunes»
   en INSTALL.md. Si la salida trae `aviso: ventana no aplicada`, la instalación terminó, pero no
   hay hook de inicio hasta que reinstales con el JSON válido: seguí los pasos como con `--sin-ventana` (lo que dicen para ese caso los
   pasos 4 y 6: en el 4, el pedido de la clave; desde el 6, `/ia-stack` en cada sesión nueva).
   Después de que Claude deje el JSON válido (paso 4), volvé a correr el instalador del paso 2 y
   reiniciá, así se aplica todo. <!-- respaldo: scripts/install.sh "ventana no aplicada"; INSTALL.md "Problemas comunes"; INSTALL.md "./scripts/install.sh --project"; scripts/install.sh "OK: project runtime"; scripts/install.sh "restart Claude Code"; scripts/install.sh ".ia-stack" -->
3. Reiniciá Claude Code, abrí tu proyecto y, antes de escribirle nada, prendé Remote Control o
   «mantener la PC activa» (keep awake, si la app está en inglés) en la configuración de la pestaña
   Code de la app de escritorio, para que la sesión no se corte si la PC se duerme. Sin una de las
   dos, la fase 0 se frena y avisa, y eso se resuelve primero: el aviso pide prender una antes de seguir,
   y recién después Claude sigue con lo que le pediste (en el paso 4, sumar el hook). Si no las encontrás, escribile igual: cuando la fase 0 se frena,
   Claude puede intentar prenderla con sus herramientas, si la app lo permite; si no, te la pide. De la línea `Next:` del
   instalador, `/ia-stack` es opcional: el hook de inicio ya carga el método (salvo con
   `--sin-ventana`: ver paso 6). <!-- respaldo: scripts/arranque.mjs "antes de seguir"; phases/00-arranque.md "mantener la PC activa"; phases/00-arranque.md "keep awake"; phases/00-arranque.md "se frena y avisa"; phases/00-arranque.md "puede intentar prenderla"; INSTALL.md "es opcional" -->

Ojo antes del paso 4. Lo que tenés que hacer: en el paso 4 sumás sólo el hook de aprobaciones, no el
del gate 1 (un gate es un script que frena si algo no se cumple; el 1 frena a Claude si escribe
código sin un test rojo antes), que se suma recién al entrar a la fase 7 (el porqué, después del paso 6). <!-- respaldo: phases/07-build.md "al entrar a la fase 7" -->

- **Proyecto nuevo:** en el paso 4 pedí sólo el de aprobaciones, todavía no el `PreToolUse` (el del
  gate 1). El runner (el programa que corre las pruebas; acá, el adaptador de test rojo, como `node --test`) se elige en la fase 3, junto con
  el stack con versiones fijadas; al entrar a la fase 7, si es `node --test` y el hook no está,
  Claude lo suma (aceptá el permiso para editar `.claude/settings.local.json`); después reiniciá vos la sesión. <!-- respaldo: phases/03-research.md "stack con versiones fijadas"; skills/stack.md "adaptador de test rojo"; phases/07-build.md "al entrar a la fase 7"; phases/07-build.md "permiso para editar" -->
- **Proyecto existente:** en el mismo mensaje del paso 4, sumá la pregunta «¿con qué se prueba este
  proyecto?» (es para que Claude lo anote; vos no hacés nada con la respuesta): si contesta pytest o Vitest, en la fase 7 Claude no suma el hook del gate 1 (no se suma
  nunca); si es `node --test`, se suma al entrar a la fase 7, como en un proyecto nuevo. <!-- respaldo: INSTALL.md "pytest o Vitest"; phases/07-build.md "al entrar a la fase 7" -->

4. Sumá el hook de aprobaciones con tu primer mensaje, sin editar JSON: en la sesión de Claude
   abierta en tu proyecto, abrí INSTALL.md (en GitHub o en la carpeta `ia-stack`), y de su sección
   [«Hooks a mano»](INSTALL.md#hooks-a-mano) copiá sólo la línea que empieza con `"UserPromptSubmit"` (no la del `PreToolUse`);
   pegale esa línea y pedile que lo sume en `UserPromptSubmit` (la lista de hooks que corren con cada mensaje) con esta
   frase: «sumá sólo el de aprobaciones al `UserPromptSubmit` existente, sin duplicar la clave; todavía no
   el `PreToolUse`». Si instalaste con `--sin-ventana` (opciones del instalador, ver INSTALL.md) o te salió
   `aviso: ventana no aplicada`, puede no haber `UserPromptSubmit`: pedile que cree la clave `UserPromptSubmit` sólo si no existe y que deje `.claude/settings.local.json` como JSON válido; además, con `--sin-ventana`, ese mensaje empieza con `/ia-stack`. Ese mensaje ya cuenta como tu primer mensaje y arranca la fase 0 (salvo con `--sin-ventana`: ver paso 6):
   el hook de inicio le ordena a Claude leer `.ia-stack/runtime/SKILL.md`. Si Claude Code te pide permiso para editar `.claude/settings.local.json`: aceptalo, es
   donde van los hooks (lo mismo cuando lo edite en las fases 7 y 9). Vas a ver que Claude suma el
   hook y te muestra hasta 5 líneas de estado: no sigas con tu pedido, pasá al paso 5. Si la fase 0
   te hace preguntas, contestalas: sólo el pedido espera al paso 6. Si te pregunta qué querés crear,
   respondé que lo contás después de reiniciar. Sin el hook de aprobaciones, Claude registra cada
   una a mano con un comando. Claude Code carga los hooks al arrancar: por eso el paso 5. <!-- respaldo: INSTALL.md "pedile que lo sume"; INSTALL.md "Hooks a mano"; INSTALL.md "UserPromptSubmit"; INSTALL.md "pedile que cree la clave"; INSTALL.md "sólo si no existe"; INSTALL.md "como JSON válido"; scripts/inicio.mjs ".ia-stack/runtime/SKILL.md"; INSTALL.md "tu primer mensaje"; phases/00-arranque.md "hasta 5 líneas"; INSTALL.md "Sin el hook de aprobaciones, Claude registra cada una" --> <!-- sin-respaldo: pasos de herramientas de terceros (el permiso para editar settings y cuándo Claude Code carga los hooks): no los prueba este repo -->
5. Después de sumar el hook de aprobaciones, reiniciá la sesión (cerrala y abrí una nueva desde la
   pestaña Code). Cuando Claude sume el del gate 1, en la fase 7, reiniciá de nuevo y, en la sesión
   nueva, escribí «seguí»; lo mismo cuando lo saque, en la fase 9 (ahí, en la sesión nueva, contás el
   pedido siguiente; con `--sin-ventana`, ver paso 6). <!-- respaldo: INSTALL.md "reiniciá de nuevo"; INSTALL.md "cuando lo saque, en la fase 9" -->
6. Recién ahí empezá con tu pedido, contando qué querés crear, por ejemplo «Quiero una tienda online
   para mi emprendimiento». Si instalaste con `--sin-ventana` (o te salió `aviso: ventana no aplicada`, hasta que reinstales con el JSON válido), no
   hay hook de inicio en ninguna sesión: escribí `/ia-stack` en el primer mensaje de cada sesión nueva (también tras los reinicios de las fases 7 y 9 y en tu segundo pedido),
   antes de lo que le vayas a decir. <!-- respaldo: INSTALL.md "en el primer mensaje de cada sesión nueva"; INSTALL.md "no hay hook de inicio en ninguna" -->

Por qué: el hook del gate 1 frena el código (html, js, ts y otros lenguajes; no css ni md), y la
maqueta navegable de la fase 6 (o el boceto de un pedido chico, en la fase 1) se arma sin lógica real
ni tests. Por eso se suma al entrar a la fase 7, con el preview aprobado (o el boceto, en un pedido
chico): Claude lo suma (aceptá el permiso para editar `.claude/settings.local.json`); después reiniciá vos la sesión
para que cargue y escribí «seguí» (con `--sin-ventana`, empezá ese mensaje con `/ia-stack`, como en cada sesión nueva); la sesión nueva retoma leyendo `.ia-stack/ESTADO.md` y la fase en curso, que carga el hook de inicio. Y se saca en la fase 9 (cierre): Claude lo saca y vos reiniciás, así no frena la
maqueta ni el boceto del pedido siguiente, y en la fase 7 de ese pedido se vuelve a sumar. Además,
el hook sólo admite `node --test`: con pytest o Vitest no se suma, y Claude controla el test rojo con un comando aparte. <!-- respaldo: phases/06-preview.md "maqueta navegable"; INSTALL.md "no css ni md"; scripts/pretooluse-red.mjs "html"; INSTALL.md "cada sesión nueva"; SKILL.md "retoma leyendo"; scripts/inicio.mjs "fase en curso"; phases/07-build.md "permiso para editar"; phases/09-cierre.md "en la fase 7 de ese pedido se vuelve a sumar"; INSTALL.md "el hook sólo admite" -->

**Tu segundo pedido.** No hace falta reinstalar ni repetir el paso 4: abrí una sesión nueva en el
proyecto y contá el pedido (con `--sin-ventana`, empezá con `/ia-stack`); la fase 9 del anterior dejó la fase en `1 · Pedido`, y la próxima tarea
arranca ahí. La fase 1 le pone al pedido un nombre corto nuevo (el slug, uno nuevo por pedido): así
lo que aprobaste en el anterior no cuenta para este (ver Cómo aprobás). <!-- respaldo: phases/09-cierre.md "la próxima tarea arranca ahí"; phases/01-pedido.md "uno nuevo por pedido"; INSTALL.md "segundo pedido" -->

Si abandonaste el pedido anterior antes de la fase 9, primero pedile a Claude que cierre
el pedido anterior (la fase 9 sirve también para trabajo abandonado; si no sabés en qué fase quedó, preguntale a Claude): se fija si el hook del gate 1 sigue en `.claude/settings.local.json` y, si está, lo saca, y deja la fase en `1 · Pedido`; después
reiniciá la sesión y contá el pedido nuevo. Si no, la sesión nueva retomaría la fase en curso del pedido viejo y la mezclaría con el
nuevo pedido, y el hook frenaría la maqueta y el boceto. <!-- respaldo: phases/09-cierre.md "trabajo abandonado"; scripts/inicio.mjs "fase en curso"; phases/09-cierre.md "frenaría la maqueta" -->

El instalador también escribe fuera de tu proyecto, salvo con `--project-only` (opciones del
instalador, ver INSTALL.md): la skill en `~/.claude/skills/ia-stack/` y un runtime global en
`~/.claude/ia-stack-runtime/`. <!-- respaldo: INSTALL.md "~/.claude/ia-stack-runtime/"; INSTALL.md "--project-only" -->

En tu proyecto, los comandos que esta página escribe como `node scripts/...` se corren como
`node .ia-stack/runtime/scripts/...`, desde la raíz del proyecto, salvo donde se indique correr
desde el clon. <!-- respaldo: SKILL.md "node .ia-stack/runtime/scripts/" -->

Las opciones, la reinstalación y los «Problemas comunes» están en [`INSTALL.md`](INSTALL.md); cómo actualizar a una versión nueva, más abajo. <!-- respaldo: INSTALL.md "Problemas comunes" -->

## El recorrido

`node scripts/tamano.mjs` calcula el tamaño del pedido, y el tamaño decide qué fases se recorren. <!-- respaldo: SKILL.md "calcula el tamaño" -->

- **chico:** hasta 3 archivos, sin pantalla nueva y sin área de riesgo. Fases 0 1 7 8 9. <!-- respaldo: SKILL.md "hasta 3 archivos, sin pantalla nueva"; tests/tamano.test.mjs "0 1 7 8 9" -->
- **medio:** una funcionalidad sobre un proyecto que ya existe. Fases 0 1 3 5 6 7 8 9, y la 4 si el
  proyecto no tiene tokens de diseño. <!-- respaldo: tests/tamano.test.mjs "0 1 3 5 6 7 8 9" "[0, 1, 3, 5, 6, 7, 8, 9]"; SKILL.md "no tiene tokens de diseño" -->
- **grande:** proyecto o módulo nuevo. Fases 0 1 2 3 4 5 6 7 8 9: todas. <!-- respaldo: SKILL.md "proyecto o módulo nuevo"; tests/tamano.test.mjs "0 1 2 3 4 5 6 7 8 9" -->

Plata, seguridad, autenticación, migraciones de datos y trading nunca son «chico». <!-- respaldo: SKILL.md "nunca son «chico»" -->

Si falta información para medir el pedido, se toma el tamaño grande (`dato_faltante` en
`contracts/tamano.json`). Ante la duda, el mayor. <!-- respaldo: SKILL.md "Ante la duda, el mayor."; contracts/tamano.json "dato_faltante" -->

Un pedido chico con cambio visible aprueba un boceto en la fase 1. La fase 2 es sólo de tamaño grande. <!-- respaldo: SKILL.md "aprueba un boceto en la fase 1"; SKILL.md "La fase 2 es sólo de tamaño grande" -->

### Las fases

- **0 Arranque:** mira dónde quedó el trabajo y cuánto cupo hay; entrega hasta 5 líneas de estado. <!-- respaldo: SKILL.md "5 líneas de estado" -->
- **1 Pedido:** una tanda de preguntas y el pedido por escrito en `docs/pedido.md`. <!-- respaldo: SKILL.md "docs/pedido.md" -->
- **2 CAIO:** diagnóstico de qué conviene automatizar con código, en `docs/caio.md`. <!-- respaldo: SKILL.md "docs/caio.md" -->
- **3 Research:** competidores, prácticas y versiones del stack, en `docs/research.md`. <!-- respaldo: phases/03-research.md "competidores, prácticas"; SKILL.md "docs/research.md" -->
- **4 Marca:** atributos, paleta y tipografías, convertidos en tokens de diseño, en `docs/marca.md`. <!-- respaldo: phases/04-marca.md "tokens de diseño"; SKILL.md "docs/marca.md" -->
- **5 Spec:** la especificación de lo que se va a construir, en `docs/spec.md`. <!-- respaldo: SKILL.md "docs/spec.md" -->
- **6 Preview:** una maqueta navegable que ves y tocás antes de que exista el producto; como
  máximo 3 rondas de preview. <!-- respaldo: phases/06-preview.md "3 rondas de preview" -->
- **7 Build:** por cada tarea, rojo, verde, bordes, limpio, alcance y commit local: la prueba que
  falla, el código mínimo que la pasa, los casos de borde (vacío, repetido, límite, error), ordenar
  sin cambiar conducta, comprobar que el diff toca sólo los archivos de la tarea y guardar la versión. <!-- respaldo: phases/07-build.md "rojo, verde, bordes, limpio, alcance y commit local"; skills/tdd.md "vacío, repetido, límite, error"; phases/07-build.md "ordenar sin cambiar conducta"; contracts/gates.json "el diff toca sólo los archivos de la tarea" -->
- **8 Publicar:** verifica y publica: entrega recibo y push, con tu orden de producción. <!-- respaldo: SKILL.md "recibo y push" -->
- **9 Cierre:** deja el proyecto sin residuos y anota lo que costó más de lo esperado. <!-- respaldo: phases/09-cierre.md "lo que costó más de lo esperado" -->

## Cómo aprobás

Aprobás escribiendo en el chat una frase exacta. Un hook la registra en `.ia-stack/APROBACIONES.md`
y un gate lee ese archivo antes de dejar seguir. El dibujo muestra ese camino. <!-- respaldo: SKILL.md "APROBACIONES.md"; contracts/gates.json "APROBACIONES.md" -->

```text
+--------------+    +--------------+    +-----------------+    +------+
| vos escribis |--->| hook de      |--->| .ia-stack/      |--->| gate |
| apruebo ...  |    | aprobaciones |    | APROBACIONES.md |    | lee  |
+--------------+    +--------------+    +-----------------+    +------+
```

La frase va al principio del mensaje (lo más seguro es mandarla sola): el hook sólo registra un
mensaje que empieza con `apruebo <tipo> <versión o sha>`; con otra cosa antes, no cuenta: `hola apruebo produccion abcdef1` no se registra. <!-- respaldo: tests/aprobar.test.mjs "hola apruebo produccion abcdef1" -->

La frase se escribe sin tildes, tal cual: `apruebo produccion`, no «producción»; lo que sigue después de la frase, libre. <!-- respaldo: SKILL.md "apruebo produccion"; tests/aprobar.test.mjs "sin tildes" -->

Nada va pegado a la versión: sin punto ni coma después de la versión, ni otro signo;
`apruebo preview v1.` no se registra. Después de un
espacio podés seguir escribiendo: `apruebo boceto v3 dale, así está bien` sí cuenta. <!-- respaldo: tests/aprobar.test.mjs "apruebo boceto v3 dale, así está bien"; tests/aprobar.test.mjs "sin punto ni coma después de la versión" -->

Claude te pide la frase exacta, con su versión: cada ronda con cambios sube la versión (v1, v2, v3). <!-- respaldo: phases/06-preview.md "cada ronda con cambios sube la versión" -->

- Pedido, en la fase 1: `apruebo pedido v1`. <!-- respaldo: SKILL.md "apruebo pedido v1" -->
- Boceto, en la fase 1, sólo en un pedido chico con cambio visible: `apruebo boceto v1`. <!-- respaldo: SKILL.md "apruebo boceto v1" -->
- Research, en la fase 3: `apruebo research v1`. <!-- respaldo: SKILL.md "apruebo research v1" -->
- Marca, en la fase 4: `apruebo marca v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo marca v1" -->
- Preview, en la fase 6: `apruebo preview v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo preview v1" -->
- Spec: `apruebo spec v1` también se registra, pero no hace falta: aprobar el preview congela spec y preview. <!-- respaldo: SKILL.md "congela spec y preview"; scripts/verify-aprobacion-humana.mjs "spec" -->
- Orden de producción, en la fase 8: `apruebo produccion <sha>`, atada a ese commit y usada una vez. <!-- respaldo: SKILL.md "apruebo produccion <sha>"; SKILL.md "usada una vez" -->

Una marca no se aprueba con un sha, y producción no se aprueba con una versión. <!-- respaldo: tests/aprobar.test.mjs "no se aprueba con un sha"; tests/aprobar.test.mjs "producción no se aprueba con una versión" -->

Cada pedido tiene un nombre corto, el `**Feature slug:**` de `.ia-stack/ESTADO.md`, que anota la
fase 1 (uno nuevo por pedido): las aprobaciones y las rondas EGM se atan a él. <!-- respaldo: phases/01-pedido.md "Feature slug"; phases/01-pedido.md "uno nuevo por pedido"; phases/01-pedido.md "las aprobaciones y las rondas EGM se atan a él" -->

Por ejemplo, con el slug `login-google`, el hook anota `apruebo preview v1` como `login-google-preview`.
Un pedido nuevo, con otro slug, no hereda ese preview: si no aprobó el suyo, el gate frena con «no hay preview registrado». <!-- respaldo: tests/aprobacion-por-pedido.test.mjs "login-google-preview"; scripts/verify-aprobacion-humana.mjs "no hay preview registrado" -->

La orden de producción no lleva slug: `apruebo produccion <sha>` sigue atada a su commit. <!-- respaldo: scripts/aprobar.mjs "produccion" -->

Límites: sin slug funciona como antes, y un pedido nuevo puede heredar lo aprobado en el anterior;
con el mismo slug repetido, también. Lo aprobado antes de esta versión no tiene slug y no cuenta: si
actualizaste con un pedido a medias, volvé a aprobar lo que te pida Claude. <!-- respaldo: INSTALL.md "puede heredar"; INSTALL.md "no tiene slug" -->

Falta el slug si `ESTADO.md` vino de migrar o quedó sin la línea `**Feature slug:**`: pedile a Claude
«anotá el slug del pedido». <!-- respaldo: INSTALL.md "anotá el slug del pedido" -->

Un gate rechaza las piezas de otro pedido nombradas `<slug>-<tipo>`, `preview` o `boceto`; un nombre
libre (por ejemplo `home`) no se ata al pedido. Si `ESTADO.md` tiene dos o más líneas `**Feature slug:**`,
el slug está mal escrito (con mayúsculas, `_` o espacios) o la línea de slug tiene otro formato (mayúsculas,
sangría, viñeta), los gates y el hook frenan con error en vez de seguir sin slug: pedile a Claude
«dejá una sola línea `**Feature slug:**`, en minúsculas con guiones». Siguen sin slug, como antes,
sólo si falta la línea o es la plantilla. <!-- respaldo: INSTALL.md "mal escrito"; INSTALL.md "frenan con error"; INSTALL.md "otro formato"; INSTALL.md "dejá una sola línea"; scripts/estado.mjs "otro formato"; tests/aprobacion-slug-prefijo.test.mjs "otro pedido" -->

Si no tenés el hook de aprobaciones, Claude registra tu frase con `node scripts/aprobar.mjs registrar`,
que anota como `usuario` a quien aprobó. Límite: el registro manual confía en que lo corra Claude después de que vos escribiste la frase; el hook es lo que lo ata a tu mensaje; por eso conviene tener el hook. <!-- respaldo: scripts/aprobar.mjs "usuario"; INSTALL.md "el registro manual confía" -->

Cada registro lleva un sello encadenado al anterior: editar una línea rompe la cadena y lo detecta
`node scripts/aprobar.mjs check`; los gates no revisan la cadena. <!-- respaldo: scripts/aprobar.mjs "rompe la cadena" -->

Límite: el sello no detecta borrar las últimas filas ni reescribir todo el archivo. <!-- sin-respaldo: el límite está escrito en un comentario de aprobar.mjs y el verificador no acepta comentarios como respaldo -->

Si Claude te muestra las opciones para tocar, elegir la primera también aprueba: la registra con la frase
exacta. La orden de producción no: ésa siempre se escribe en el chat. <!-- respaldo: skills/modo-continuo.md "se escribe en el chat" -->

## Sigue solo hasta terminar

Con `/ia-stack` y tu pedido alcanza: el trabajo avanza de fase en fase sin preguntar «¿sigo?». Frena
por una decisión tuya, por el cupo o para pasar a una sesión nueva. <!-- respaldo: SKILL.md "sin preguntar «¿sigo?»"; skills/modo-continuo.md "de fase en fase" -->

Al cerrar cada fase hace un commit local con los archivos de esa fase; publicar sigue siendo una sola vez, al final. <!-- respaldo: SKILL.md "commit local" -->

Las preguntas vienen siempre con opciones y la recomendada primero. Cerrar el selector sin elegir no es aprobación. <!-- respaldo: skills/modo-continuo.md "la recomendada primero"; skills/modo-continuo.md "no es aprobación" -->

## Antes de instalar una skill ajena

Si pedís instalar una skill de otra persona, IA Stack primero la revisa, en sólo lectura y sin ejecutar nada: te muestra
los hallazgos y los límites, y vos decidís. No hace falta otro comando ni otra skill. <!-- respaldo: SKILL.md "sólo lectura"; skills/auditoria-skills.md "otra skill" -->

Las reglas vienen de proyectos abiertos de Cloudflare, Cisco y NVIDIA, copiadas adentro con sus licencias. <!-- respaldo: contracts/auditoria/LEEME.md "NVIDIA"; contracts/auditoria/LEEME.md "licencias" -->

Nunca dice «es segura»: dice qué encontró y qué no pudo ver. No mide si la skill mejora el resultado, porque para eso
habría que ejecutarla. <!-- respaldo: tests/auditar-skill.test.mjs "es segura" -->

Consultar vulnerabilidades conocidas manda nombres y versiones de paquetes a OSV, un servicio público: te lo pregunta cada vez. <!-- respaldo: skills/auditoria-skills.md "nombres y versiones" -->

## Los gates

Un gate es un script que frena si algo no se cumple. <!-- respaldo: contracts/gates.json "Un gate es un script que frena si algo no se cumple" -->

Protegido quiere decir que ninguna poda lo saca; lo son los gates 1, 3, 4, 5. <!-- respaldo: contracts/gates.json "ninguna poda lo saca"; tests/gates-contrato.test.mjs "1, 3, 4, 5" -->

- **Gate 1:** test rojo visto antes del código. Fase 7, protegido. <!-- respaldo: contracts/gates.json "test rojo visto antes del código" -->
- **Gate 2:** el diff toca sólo los archivos de la tarea. Fase 7. <!-- respaldo: contracts/gates.json "el diff toca sólo los archivos de la tarea" -->
- **Gate 3:** preview aprobado y EGM convergido (ronda o simple, según la pieza); la pieza es lo que se revisa, y acá es el preview: una pieza simple, así que su EGM es el simple y corre sólo en grande. Fase 6, protegido. <!-- respaldo: contracts/gates.json "preview aprobado y EGM convergido (ronda o simple, según la pieza)"; skills/brainstorm-egm.md "sólo en grande" -->
- **Gate 4:** verificación con recibo: suites, seguridad base, repo limpio. Fase 8, protegido. <!-- respaldo: contracts/gates.json "verificación con recibo: suites, seguridad base, repo limpio" -->
- **Gate 5:** producción atada al sha aprobado. Fase 8, protegido. <!-- respaldo: contracts/gates.json "producción atada al sha aprobado" -->
- **Gate 6:** cupo y contexto. Fase 0. <!-- respaldo: contracts/gates.json "cupo y contexto" -->
- **Gate 7:** versiones de stack estables y compatibles. Fase 3. <!-- respaldo: contracts/gates.json "versiones de stack estables y compatibles" -->
- **Gate 8:** CI sólo en el push único o en un push de corrección con recibo nuevo. Fase 8. <!-- respaldo: contracts/gates.json "CI sólo en el push único o en un push de corrección con recibo nuevo" -->

## Rondas de brainstorming y EGM

- **Ronda de brainstormings:** 5 pasos fijos, en este orden: brainstorming, adversarial,
  brainstorming, adversarial y brainstorming final. <!-- respaldo: skills/brainstorm-egm.md "5 pasos fijos"; contracts/model-routing.json "brainstorming final" -->
- **EGM:** lectores que reciben sólo el documento, sin el contexto del autor. Son
  5 rondas o más, sin máximo, hasta una limpia: 0 altos, 0 medios y 0 bajos. <!-- respaldo: skills/brainstorm-egm.md "sólo el documento"; contracts/model-routing.json "sin máximo"; skills/brainstorm-egm.md "0 altos, 0 medios y 0 bajos" -->
- **Fases 2 y 4:** ronda de brainstormings, sólo en tamaño grande; un pedido medio que pasa por la
  fase 4 (porque no tiene tokens de diseño) la hace sin ronda. <!-- respaldo: contracts/model-routing.json "tamaño grande" -->
- **Fase 5:** ronda de brainstormings y rondas de EGM sobre la spec, en tamaño medio o grande. <!-- respaldo: contracts/model-routing.json "tamaño medio o grande" -->
- **Fase 7:** ronda de brainstormings del diseño y EGM sobre su plan, por cada tarea de alto requisito o en área de riesgo, antes del rojo. <!-- respaldo: skills/brainstorm-egm.md "alto requisito o en área de riesgo"; contracts/model-routing.json "ronda de brainstormings del diseño y EGM sobre su plan" -->
- **Fase 8:** rondas de EGM sobre el diff y la spec antes del push, en tamaño grande o área de riesgo. <!-- respaldo: contracts/model-routing.json "tamaño grande o área de riesgo" -->
- **Pedido chico:** no corre, salvo el plan de una tarea de alto requisito. <!-- respaldo: contracts/model-routing.json "no corre, salvo el plan de una tarea de alto requisito" -->
- **EGM del preview:** el preview es una pieza simple; su EGM corre sólo en grande y también
  sigue hasta una ronda limpia, como excepción al mínimo de 5. No son las hasta 3 rondas de preview de la fase 6,
  que son tus pedidos de cambio sobre la maqueta. <!-- respaldo: skills/brainstorm-egm.md "una ronda limpia"; skills/brainstorm-egm.md "sólo en grande"; phases/06-preview.md "3 rondas de preview" -->
- **Con qué modelo:** siempre el nivel fuerte (ver Modelos), como excepción al modelo más barato. <!-- respaldo: skills/brainstorm-egm.md "excepción al modelo más barato" -->

## Tu cupo

La fase 0 lee tu plan y lo que te queda. Si el host no lo informa, te pregunta el plan una vez y el
cupo queda «desconocido»: nunca se estima. <!-- respaldo: contracts/planes.json "desconocido"; contracts/planes.json "nunca se estima" -->

Si el host informa el cupo, al 85 % del límite de 5 horas frena lo que no sea la tarea en curso y
te avisa la hora de reinicio. <!-- respaldo: SKILL.md "85"; SKILL.md "hora de reinicio" -->

## Gastar menos tokens

Lo que más suele gastar es lo que el agente lee, porque se vuelve a pagar en cada turno. El orden es siempre el mismo: leer menos,
menos turnos, escribir menos código, hablar menos. <!-- respaldo: skills/ahorro.md "se vuelve a pagar en cada turno"; skills/ahorro.md "leer menos, menos turnos, escribir menos código, hablar menos" -->

- **Buscar sin leer de más:** `scripts/mapa.mjs` ubica dónde se define algo, quién lo usa o qué tiene un archivo grande, sin gastar IA. <!-- respaldo: skills/ahorro.md "dónde se define algo"; skills/ahorro.md "qué tiene un archivo grande" -->
- **Salidas cortas:** `scripts/salida-corta.mjs` corre un comando, muestra lo importante, tapa claves y dice dónde quedó la salida completa. <!-- respaldo: skills/ahorro.md "tapa claves y dice dónde quedó la salida completa" -->
- **El modelo justo:** `scripts/clasificar-tarea.mjs` sugiere qué nivel de modelo lleva una tarea. <!-- respaldo: skills/ahorro.md "qué nivel de modelo lleva una tarea" -->
- **Medir, no prometer:** `scripts/rastro.mjs` muestra en qué se fueron los tokens. El ahorro no está medido en proyectos reales: medilo en el tuyo. <!-- respaldo: skills/ahorro.md "Medir, no prometer" -->
- **Con ultracode:** el trabajo en paralelo va en olas de hasta 4 agentes y, al revisar, 1 de control; los topes cuentan agentes, no tokens. <!-- respaldo: skills/ultracode.md "4 agentes y, al revisar, 1 de control"; skills/ultracode.md "los topes cuentan agentes, no tokens" -->

Nunca se ahorra en pruebas, evidencia, seguridad ni en lo que la persona pidió. <!-- respaldo: skills/ahorro.md "evidencia, seguridad ni en lo que la persona pidió" -->

Las ideas vienen de Token Architect, Caveman y Ponytail, sin descargarlos ni ejecutarlos. Qué quedó completo, parcial o afuera está en
[`docs/ahorro-cobertura.md`](docs/ahorro-cobertura.md). <!-- respaldo: skills/ahorro.md "Las ideas vienen de Token Architect, Caveman y Ponytail" -->

## Qué archivos crea en tu proyecto

- `.ia-stack/runtime/`: la copia del protocolo y sus scripts; queda fuera de git. <!-- respaldo: INSTALL.md ".ia-stack/runtime/" -->
- `.ia-stack/ESTADO.md`: fase, tamaño, cola de tareas con dueño y cómo retomar. <!-- respaldo: SKILL.md "cola de tareas con dueño" -->
- `.ia-stack/APROBACIONES.md`: tus aprobaciones, con tu texto literal, fecha, sha y un sello encadenado. <!-- respaldo: SKILL.md "sello encadenado" -->
- `.ia-stack/LECCIONES.md`: cada escalada y cada retrabajo. <!-- respaldo: SKILL.md "cada escalada y cada retrabajo" -->
- `.ia-stack/REGLAS.md`: las lecciones que vos decidiste convertir en regla. <!-- respaldo: SKILL.md "REGLAS.md" -->
- `.ia-stack/metricas.jsonl`: cupo y modelo por bloque. <!-- respaldo: SKILL.md "cupo y modelo por bloque" -->
- `.ia-stack/handoffs/ULTIMO.md`: el handoff que la sesión escribe antes de compactar. <!-- respaldo: INSTALL.md ".ia-stack/handoffs/ULTIMO.md" -->
- `.claude/settings.local.json`: ventana, esfuerzo y hooks de contexto (salvo con `--sin-ventana`);
  los hooks de aprobaciones y del gate 1 los suma Claude cuando se lo pedís. <!-- respaldo: INSTALL.md "--sin-ventana" -->
- `.claude/skills/ia-stack/` y `.agents/skills/ia-stack/`: punteros a la skill, para Claude Code y Codex. <!-- respaldo: INSTALL.md ".agents/skills/ia-stack/" -->
- `AGENTS.md`: las instrucciones para el agente. Se crea si no existe y se actualiza si es el de un
  instalador anterior sin editar; si lo editaste, no lo toca. <!-- respaldo: INSTALL.md "si lo editaste, no lo toca"; INSTALL.md "instalador anterior sin editar" -->
- `docs/`: lo que entrega cada fase, como `docs/pedido.md` o `docs/spec.md`. <!-- respaldo: SKILL.md "docs/pedido.md"; SKILL.md "docs/spec.md" -->

El instalador agrega `.ia-stack/runtime/`, `.ia-stack/archivo/`, `.claude-archive/` y
`.claude/settings.local.json` al `.gitignore`; el resto de `.ia-stack/` se versiona. <!-- respaldo: INSTALL.md ".claude-archive/"; INSTALL.md "se versiona"; scripts/install.sh ".claude/settings.local.json" -->

## Actualizar a una versión nueva

Cuando sale una versión nueva de IA Stack, se baja al clon y se reinstala en tu proyecto (reinstalar actualiza el runtime; el detalle, en «Reinstalar» de INSTALL.md). En Git Bash (o la Terminal en Mac): <!-- respaldo: INSTALL.md "actualiza el runtime" -->

1. Entrá a la carpeta del clon: `cd ~/ia-stack` (si el clon tiene otro nombre u otra ruta, usá esa). <!-- respaldo: INSTALL.md "cd ~/ia-stack" -->
2. Bajá los cambios: `git pull`. <!-- respaldo: INSTALL.md "git pull" -->
3. Volvé a instalar en tu proyecto: `./scripts/install.sh --project <ruta de tu proyecto>` (por ejemplo `~/proyectos/mi-tienda`);
   sumá las mismas opciones que usaste al instalar (`--sin-ventana`, `--project-only`). <!-- respaldo: scripts/install.sh "--project"; INSTALL.md "./scripts/install.sh --project <ruta de tu proyecto>"; scripts/install.sh "--project-only"; scripts/install.sh "--sin-ventana"; INSTALL.md "sumá las mismas opciones" -->
4. Al terminar, reiniciá la sesión de Claude Code en tu proyecto (cerrala y abrí una nueva). <!-- respaldo: INSTALL.md "reiniciá la sesión de Claude Code en tu proyecto" -->

Si actualizaste con un pedido a medias, volvé a aprobar lo que te pida Claude y repetí las rondas EGM:
las de antes no tienen slug y sin slug no cuentan. Y no cambies el slug a mitad de un pedido: lo
aprobado con el slug anterior deja de contar (ver Cómo aprobás). <!-- respaldo: INSTALL.md "sin slug no cuentan"; INSTALL.md "no cambies el slug a mitad de un pedido" -->

## Migrar desde una versión anterior

Esto es sólo para proyectos sin `.ia-stack/` (de una versión anterior que guardaba el estado en otra
carpeta). Si tu proyecto ya tiene `.ia-stack/`, seguí «Actualizar a una versión nueva»: migrar avisa
que `.ia-stack` ya existe y no pisa nada. <!-- respaldo: scripts/migrar.mjs "ya existe"; INSTALL.md "sólo para proyectos sin" -->

Desde la carpeta del clon de ia-stack (no desde tu proyecto), corré: <!-- respaldo: INSTALL.md "Desde la carpeta del clon de ia-stack" -->

```bash
node scripts/migrar.mjs /ruta/a/mi-proyecto
```

Hace una copia de respaldo, pasa el estado anterior a `.ia-stack/`, arma `ESTADO.md` con el formato
nuevo y conserva tus aprobaciones con su sha. Es idempotente: correrlo dos veces no cambia nada. <!-- respaldo: INSTALL.md "Hace una copia de respaldo"; INSTALL.md "Es idempotente" -->

El runtime anterior queda apartado en `.ia-stack/archivo/`; después corré el instalador con
`--project` para escribir el nuevo. <!-- respaldo: INSTALL.md ".ia-stack/archivo/"; INSTALL.md "--project" -->

## Glosario

- **Adversarial:** el paso de la ronda que ataca la propuesta anterior y entrega sus fallas, una por línea. <!-- respaldo: skills/brainstorm-egm.md "fallas, una por línea" -->
- **Alto requisito y área de riesgo:** una tarea de alto requisito es la que exige diseño revisado; un área de riesgo es plata, seguridad, autenticación, migraciones de datos o trading. <!-- respaldo: phases/07-build.md "exige diseño revisado"; SKILL.md "seguridad, autenticación, migraciones de datos" -->
- **CAIO:** el diagnóstico de la fase 2: qué conviene programar, qué conviene resolver con IA puntual y qué conviene dejar manual. <!-- respaldo: phases/02-caio.md "qué conviene resolver con IA puntual" -->
- **CI:** las pruebas que corren solas en el servidor del repositorio cuando subís cambios; acá, sólo en el push único, o en uno de corrección si falla el CI. <!-- respaldo: contracts/gates.json "push único"; SKILL.md "uno de corrección si falla el CI" -->
- **Commit y sha:** un commit es una versión guardada en git; el sha es el identificador del commit. <!-- respaldo: SKILL.md "identificador del commit" -->
- **Compactar:** cuando la ventana de contexto se llena, Claude Code compacta: resume la conversación y sigue con el resumen. <!-- respaldo: INSTALL.md "Claude Code compacta" -->
- **Cupo y esfuerzo:** el cupo es lo que te queda de uso de tu plan; si no se puede leer, queda «desconocido». El esfuerzo es cuánto razona el modelo antes de responder; acá siempre `medium`. <!-- respaldo: contracts/planes.json "desconocido"; tests/ruteo.test.mjs "medium" -->
- **Diff:** las líneas que cambian entre dos versiones del código; el gate 2 frena si el diff toca archivos que no son de la tarea. <!-- respaldo: contracts/gates.json "el diff toca" -->
- **EGM y ronda limpia:** EGM son lectores sin contexto que revisan un documento; una ronda limpia es una ronda sin mejoras ni correcciones, y un EGM convergido es el que llegó a ella. <!-- respaldo: SKILL.md "lectores sin contexto que revisan un documento"; contracts/model-routing.json "sin mejoras ni correcciones" -->
- **Escalada:** subir una tarea al nivel de modelo siguiente cuando su prueba sigue fallando tras un intento. <!-- respaldo: SKILL.md "sigue fallando tras un intento" -->
- **Fase y gate:** una fase es cada uno de los pasos del método (son 10 fases, de la 0 a la 9); un gate, un script que frena si algo no se cumple. <!-- respaldo: SKILL.md "10 fases"; contracts/gates.json "script que frena si algo no se cumple" -->
- **Handoff y hook:** el handoff es la nota de relevo que deja una sesión para que otra siga; un hook, un comando que Claude Code corre solo (el de aprobaciones, por ejemplo, salta con cada mensaje). <!-- respaldo: INSTALL.md "nota de relevo"; INSTALL.md "salta con cada mensaje" -->
- **Host:** la aplicación donde corre el agente, como Claude Code de escritorio o Codex (otro agente de programación, que el método también admite); de ella se lee el cupo. <!-- respaldo: contracts/planes.json "Claude Code de escritorio"; INSTALL.md "Codex" -->
- **Límite de 5 horas:** el tope de uso de tu plan que se renueva cada 5 horas; no es la ventana de contexto. <!-- respaldo: scripts/arranque.mjs "no es la ventana de contexto" -->
- **Orquestador y subsesión:** el orquestador es sólo la sesión que reparte trabajo; una subsesión nace con un grupo de tareas y reporta. <!-- respaldo: SKILL.md "sólo la sesión que reparte trabajo"; SKILL.md "nace con un grupo de tareas" -->
- **Poda:** sacar un paso que un pedido no necesita; a un gate protegido ninguna poda lo saca. <!-- respaldo: contracts/gates.json "ninguna poda lo saca" -->
- **Producción:** la versión que usan las personas de verdad; se publica sólo con orden explícita tuya. <!-- respaldo: SKILL.md "sólo con orden explícita" -->
- **Push:** subir los commits al repositorio remoto, que es publicarlos; el método hace uno solo, al terminar, con todo verde, o uno de corrección si falla el CI. <!-- respaldo: SKILL.md "al terminar, con todo verde"; SKILL.md "uno de corrección si falla el CI" -->
- **Recibo y seguridad base:** el recibo es la evidencia de comandos reales de una tarea; la seguridad base, el escaneo de seguridad que corre antes de publicar: un piso por patrones, no un análisis completo. <!-- respaldo: SKILL.md "evidencia de comandos reales de una tarea"; skills/recibo-y-seguridad.md "piso por patrones" -->
- **Runtime, skill y stack:** el runtime es la copia del protocolo que queda en tu proyecto, en `.ia-stack/runtime/`; una skill, un paquete de instrucciones que el agente carga (la de IA Stack es un `SKILL.md` puntero al protocolo); el stack, las tecnologías con que se construye el proyecto, elegidas en la fase 3 como stack con versiones fijadas. <!-- respaldo: INSTALL.md ".ia-stack/runtime/"; INSTALL.md "`SKILL.md` puntero"; phases/03-research.md "stack con versiones fijadas" -->
- **Spec y preview:** la spec es la especificación escrita de lo que se va a construir, en `docs/spec.md`; el preview, una maqueta navegable del producto, para verlo antes de que exista. Un pedido chico con cambio visible no tiene preview: aprueba un boceto, un adelanto más simple que hace sus veces. <!-- respaldo: SKILL.md "docs/spec.md"; SKILL.md "navegable"; SKILL.md "aprueba un boceto" -->
- **Test, test rojo y suite:** un test es una prueba automática del código; el test rojo, la prueba que falla antes de escribir el código; la suite, el conjunto de todos los tests del proyecto. <!-- respaldo: INSTALL.md "la prueba que falla antes de escribir el código" -->
- **Token:** la unidad en que se mide el texto que lee y escribe el modelo; un encargo a un subagente, por ejemplo, va de hasta 4.000 tokens. <!-- respaldo: SKILL.md "hasta 4.000 tokens" -->
- **Tokens de diseño:** otra cosa: valores fijos de colores, tipografías y espaciados de la marca. <!-- respaldo: phases/04-marca.md "valores fijos de colores" -->
- **Ventana de contexto:** todo lo que la sesión tiene a la vista (mensajes y todo el contexto restante), con 300.000 tokens como máximo; al llenarse, compacta. <!-- respaldo: INSTALL.md "300.000 tokens como máximo" -->

## Contexto y handoff

Esta sección y la siguiente cuentan cómo funciona por dentro; no hace falta leerlas para usarlo.
El dibujo muestra los topes de una sesión, sobre mensajes salvo la ventana: los topes cuentan
tokens de mensajes y la ventana cuenta todo el contexto. <!-- respaldo: INSTALL.md "sobre mensajes salvo la ventana" -->

```text
topes sobre mensajes del orquestador;
la ventana (300.000) cuenta todo el contexto
0          84.000    120.000         180.000              300.000
|------------|----------|---------------|--------------------|
             relevo     orden de        handoff de           ventana
             (70 %)     cerrar          respaldo             llena:
                        |<------------->|                    compacta
                        solo si no se cerro
```

- **Relevo:** al 70 % del tope de contexto (84.000 tokens en el orquestador) conviene guardar el
  estado y seguir en una sesión nueva; al tope llega la orden de cerrar, y pasado el tope no se sigue. <!-- respaldo: SKILL.md "70 % del tope de contexto"; tests/context-guard.test.mjs "84.000" "84000"; SKILL.md "pasado el tope no se sigue" -->
- **El tope** es de 120.000 tokens de mensajes en el orquestador y 60.000 en una subsesión. <!-- respaldo: tests/ruteo.test.mjs "120.000" "120000"; tests/ruteo.test.mjs "60.000" "60000" -->
- **Handoff de respaldo,** si la sesión siguió igual: a los 180.000 tokens un hook ordena escribir
  `.ia-stack/handoffs/ULTIMO.md`, de hasta 40 líneas. <!-- respaldo: SKILL.md "si la sesión siguió igual"; tests/context-guard.test.mjs "180.000" "180000"; INSTALL.md "hasta 40 líneas" -->
- **Después de compactar,** el handoff vuelve al contexto. <!-- respaldo: INSTALL.md "el handoff vuelve al contexto" -->
- **Ventana de 300.000 tokens** como máximo, sobre todo el contexto: el instalador la fija en
  `.claude/settings.local.json`, salvo con `--sin-ventana`; un valor válido más chico (desde 100000)
  se respeta. Cuando se llena, Claude Code compacta. <!-- respaldo: tests/ventana-contexto.test.mjs "300.000" "300000"; INSTALL.md ".claude/settings.local.json"; INSTALL.md "más chico (desde 100000) se respeta" -->

La orden de handoff sale cuando mandás un mensaje: en un turno autónomo largo sólo cubre la
ventana. <!-- respaldo: INSTALL.md "en un turno autónomo largo" -->

## Modelos

Siempre con esfuerzo `medium`. Modelo y esfuerzo nunca se le preguntan a la persona. <!-- respaldo: tests/ruteo.test.mjs "medium"; SKILL.md "nunca se le preguntan a la persona" -->

Haiku, Sonnet, Opus y Fable son modelos de Anthropic (Claude); luna, terra, sol y astra son sus
equivalentes en Codex. <!-- respaldo: SKILL.md "Fable"; contracts/model-routing.json "astra" -->

- **script:** sin IA: contar, medir, validar forma, limpiar, consultar versiones. <!-- respaldo: SKILL.md "contar, medir, validar forma, limpiar, consultar versiones" -->
- **barato** (Haiku; en Codex, luna): leer, buscar, logs, git, documentación. Es el nivel por defecto. <!-- respaldo: tests/ruteo.test.mjs "barato"; tests/ruteo.test.mjs "luna" -->
- **medio** (Sonnet; en Codex, terra): tests, pantallas, funcionalidades con patrón conocido. <!-- respaldo: SKILL.md "funcionalidades con patrón conocido"; tests/ruteo.test.mjs "terra" -->
- **fuerte** (Opus; en Codex, sol): marca, spec, áreas de riesgo, revisión antes de publicar. <!-- respaldo: contracts/model-routing.json "marca, spec, áreas de riesgo, revisión antes de publicar"; SKILL.md "Opus"; tests/ruteo.test.mjs "fuerte" -->
- **orquestador** (Fable; en Codex, astra): sólo la sesión que reparte trabajo; no construye. <!-- respaldo: SKILL.md "sólo la sesión que reparte trabajo"; tests/ruteo.test.mjs "astra" -->

Si una prueba sigue fallando tras un intento, la tarea sube un nivel con el comando, la salida y lo
ya probado; si falla el fuerte, se frena y se pregunta a la persona. <!-- respaldo: SKILL.md "si falla el fuerte, se frena y se pregunta a la persona" -->

Revisa otra sesión de nivel fuerte, distinta de la que construyó (puede ser el mismo modelo). <!-- respaldo: contracts/model-routing.json "distinta de la que construyó (puede ser el mismo modelo)" -->

## Cómo sabés que esto es cierto

Cada párrafo e ítem de esta página lleva al final una marca, invisible en GitHub, que nombra el
archivo versionado que lo respalda o declara por qué no tiene respaldo, y
`node scripts/verificar-readme.mjs check`, corrido desde el clon de ia-stack, comprueba que la misma frase clave esté en la oración y
en ese archivo. No comprueba que ese test pase (eso lo hacen las suites) ni que la prueba citada demuestre lo que dice la oración. <!-- sin-respaldo: el verificador contiene el nombre de esta página y la regla de circularidad impide citarlo -->

## Qué garantiza, y qué no

Un test comprueba que cada gate nombre scripts reales: falla si un script no existe o si ningún
test menciona ese script. <!-- respaldo: tests/gates-contrato.test.mjs "no existe"; tests/gates-contrato.test.mjs "ningún test menciona" -->

No garantiza que el producto sea correcto: un gate verde dice que se cumplió lo que ese script
mira, no más. <!-- sin-respaldo: es un límite del método, no un comportamiento que un test pueda comprobar -->

El escáner de seguridad es un piso por patrones, no un análisis completo: no reemplaza una revisión
especializada (ver [`SECURITY.md`](SECURITY.md)). <!-- respaldo: skills/recibo-y-seguridad.md "piso por patrones, no un análisis completo" -->

## Estructura del repositorio

```text
SKILL.md      el núcleo: se lee siempre
phases/       las fases, una por archivo
skills/       apoyos: ahorro, auditoria-skills, brainstorm-egm,
              encargo, modo-breve, modo-continuo,
              recibo-y-seguridad, stack, tdd, ultracode
contracts/    ruteo de modelos, gates, planes, matriz de stack,
              entre otros
templates/    pedido, caio, research, marca, spec, plan y estado,
              entre otros
scripts/      gates (verify-*.mjs), arranque, tamaño, métricas,
              ventana, handoff, instaladores
tests/        la suite de node:test
```

El protocolo no crece: un test falla si `SKILL.md` pasa de 120 líneas o una fase de 60. <!-- respaldo: tests/tamano-protocolo.test.mjs "120"; tests/tamano-protocolo.test.mjs "60" -->

## Más

Licencia: MIT License, ver [`LICENSE`](LICENSE). El historial de cambios está en [`CHANGELOG.md`](CHANGELOG.md). <!-- respaldo: LICENSE "MIT License" -->
