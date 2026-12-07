# Instalar IA Stack

Necesitás Claude Code (o Codex), Git, Node (el CI de este repo prueba con Node 24) y bash (Git Bash en Windows).
El instalador corre con bash o PowerShell; los hooks, incluido el del gate 1, necesitan bash.

## Instalación en un proyecto

`<dirección-del-repo>` es la dirección del repositorio de IA Stack: si lo ves en GitHub, copiala del
botón verde «Code» (termina en `.git`) y pegala en lugar de `<dirección-del-repo>`, sin los `< >`.
El clon va fuera de tu proyecto: antes de clonar, andá a tu carpeta personal con `cd ~`.

```bash
cd ~
git clone <dirección-del-repo>
cd ia-stack
./scripts/install.sh --project /ruta/a/mi-proyecto
```

Windows PowerShell (sólo el instalador: los hooks igual necesitan bash, así que Git Bash tiene que
estar instalado):

```powershell
cd ~
git clone <dirección-del-repo>
cd ia-stack
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -ProjectDir C:\ruta\a\mi-proyecto
```

El instalador escribe tres cosas:

1. La skill, un `SKILL.md` puntero (no una copia del protocolo) en `~/.claude/skills/ia-stack/` (salvo con `--project-only`), y
   el mismo puntero en `<proyecto>/.claude/skills/ia-stack/` y `<proyecto>/.agents/skills/ia-stack/` (Codex).
2. Un runtime global en `~/.claude/ia-stack-runtime/` (salvo con `--project-only`).
3. Un runtime autocontenido en `<proyecto>/.ia-stack/runtime/`, con `SKILL.md`, `AGENTS.md`, `SECURITY.md`, `phases/`,
   `skills/`, `contracts/`, `scripts/`, `templates/`, `tests/` y `.agents/`.

También crea `AGENTS.md` en el proyecto si no existe, o lo actualiza si es el de un instalador anterior sin editar; si lo editaste, no lo toca.

Además, si no existe, crea `.ia-stack/` (con `sessions/`, `receipts/` y `handoffs/`) y copia ahí los archivos de
`templates/estado/`: `APROBACIONES.md`, `ESTADO.md`, `LECCIONES.md` y `REGLAS.md` (`HANDOFF.md` no se copia: es la plantilla de `handoffs/ULTIMO.md` y queda en el runtime), y agrega `.ia-stack/runtime/`, `.ia-stack/archivo/`, `.claude-archive/` y
`.claude/settings.local.json` al `.gitignore` del proyecto. El resto de `.ia-stack/` se versiona.

## Después

1. Reiniciá Claude Code.
2. Abrí el proyecto: en la app de escritorio de Claude, pestaña Code, elegí la carpeta del proyecto.
   Antes de escribirle nada, prendé Remote Control o «mantener la PC activa» (ver más abajo) para
   que la sesión no se corte si la PC se duerme.
3. En una sesión de Claude abierta en tu proyecto, copiá sólo la línea que empieza con `"UserPromptSubmit"` del bloque JSON de la sección «§ Hooks a mano» (está en INSTALL.md del clon de ia-stack; el bloque es sólo el lugar donde está esa línea), pegásela
   y pedile que lo sume, sólo el de aprobaciones: el del gate 1 va al entrar a la fase 7 (ver el aviso del Gate 1 en «§ Hooks a mano», que vale para proyecto nuevo y existente); además, con `--sin-ventana`, ese mensaje empieza con `/ia-stack`. Ese mensaje ya es tu primer mensaje (vale cualquier mensaje): al abrir, el hook carga el estado; con tu primer mensaje Claude corre la fase 0, porque el hook de inicio le ordena leer `SKILL.md` (salvo con `--sin-ventana`: ver paso 4). Sin el hook de aprobaciones, Claude registra cada una con `aprobar.mjs registrar`; sin el hook, el gate 1 queda sólo en `verify-red.mjs check`.
4. Reiniciá la sesión: Claude Code carga los hooks al arrancar. Recién ahí empezá con tu pedido; `/ia-stack` es opcional, salvo con `--sin-ventana`: ahí escribilo en el primer mensaje de cada sesión nueva (también tras los reinicios de las fases 7 y 9 y en tu segundo pedido), porque no hay hook de inicio en ninguna. Cuando Claude sume el hook del gate 1, en la fase 7, reiniciá de nuevo, y lo mismo cuando lo saque, en la fase 9 (cierre).

Si el proyecto tiene un `CLAUDE.md` que no importa `@AGENTS.md`, el instalador avisa: con la
configuración predeterminada, Claude Code no lee `AGENTS.md` cuando hay un `CLAUDE.md`. No lo
reescribe, porque es tuyo.

Los comandos se ejecutan desde el proyecto, en bash (en PowerShell, `--sesiones` va igual entre comillas simples y necesita PowerShell 7.3 o posterior; si no, usá bash):

```bash
node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote --sesiones '[{"id":"<id>","tarea":"<tarea>"}]'
```

`--sesiones` es opcional: es la lista de sesiones de la app (plantilla); sin ella no se detectan huérfanas.

El valor de `--sesion-activa` sale de la configuración de la app de Claude (Code): `remote` si Remote
Control está prendido, `keep-awake` si está «mantener la PC activa». Las dos se prenden en la
configuración de la app, pestaña Code de la app de escritorio, y sirven para que la sesión no se corte
si la PC se duerme: «mantener la PC activa» la deja despierta; Remote Control además deja seguir la
sesión desde otro dispositivo.
Sin `--sesion-activa` o con `ninguna` el script se frena y avisa: prendé una de las dos y volvé a correrlo.

## Ventana de 300K y hooks de contexto

Topes, sobre mensajes salvo la ventana (`contracts/model-routing.json` § contexto):
aviso al 70 % (84K orquestador / 42K subsesión); a 120K/60K, orden de cerrar; 180K, handoff de respaldo; 300K, compactación.

Toda sesión abierta en un proyecto instalado trabaja con una ventana de 300.000 tokens como máximo y compacta apenas se llena
(`contracts/model-routing.json` § contexto). Una sesión anidada también, pero sólo si la app le
pasa esa variable. Al instalar, el instalador corre `ventana.mjs aplicar`:
`node "<proyecto>/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "<proyecto>"` y deja en
`.claude/settings.local.json` (el local, no el compartido); cada hook se registra sólo si su archivo está en el runtime:
- `"env": { "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "300000" }`: Claude Code compacta ahí. Un valor
  válido más chico (desde 100000) se respeta.
- Un hook `UserPromptSubmit` con `context-guard.mjs`: da el aviso, la orden de cerrar y la de
  handoff de respaldo con los topes de arriba; el handoff va a
  `.ia-stack/handoffs/ULTIMO.md`
  (plantilla `templates/estado/HANDOFF.md`, hasta 40 líneas). Una subsesión fija `IA_STACK_ROL=subsesion`.
- Un hook `SessionStart` con matcher `compact` y `handoff.mjs mostrar`: después de compactar, el
  handoff vuelve al contexto.
- Un hook `SessionStart` con matcher `startup|clear` y `inicio.mjs`: en cada sesión nueva ordena leer
  `SKILL.md` e inyecta `ESTADO.md` y la fase en curso (hasta 9.500 caracteres).
- `"effortLevel": "medium"` (`contracts/model-routing.json` § esfuerzo): es un setting, no la variable
  `CLAUDE_CODE_EFFORT_LEVEL`, así que `/effort` sigue mandando en la sesión. Un `effortLevel` distinto
  se reemplaza; si esa variable está puesta y difiere, `ventana.mjs` avisa.

Qué ve la persona, hook por hook: `context-guard.mjs` salta con cada mensaje tuyo y sólo muestra
un aviso cuando el contexto se llena; `handoff.mjs` salta después de compactar y te devuelve la nota
de relevo; `inicio.mjs` salta al abrir o limpiar una sesión y le carga a Claude dónde quedó el
trabajo (vos no ves nada); el de aprobaciones salta con cada mensaje y anota tus `apruebo ...`; el
del Gate 1 salta antes de que Claude escriba código y lo frena si no hubo un test rojo.

`--sin-ventana` (bash) o `-SinVentana` (PowerShell) saltea las cinco cosas, esfuerzo incluido; sin el hook de inicio, con `--sin-ventana`, escribí `/ia-stack` en el primer mensaje de cada sesión nueva. Si el archivo no es JSON
estricto, el instalador avisa `ventana no aplicada` y sigue. Si avisa `ventana no aplicada`, seguí como con `--sin-ventana`: escribí `/ia-stack` en el primer mensaje de cada sesión nueva, y al sumar el hook de aprobaciones pedile a Claude que deje el archivo como JSON válido. Con el JSON válido, volvé a correr el instalador y reiniciá, así se aplica todo. `ventana.mjs check` dice qué falta.

Límites: la orden de handoff sale cuando la persona manda un mensaje; en un turno autónomo largo o
en un subagente sólo cubre la variable. El instalador corre con bash o PowerShell; los hooks, incluido el del gate 1, necesitan bash, también en Windows: bash expande `$CLAUDE_PROJECT_DIR`, la ruta del proyecto que va en cada comando. Fuera de un
proyecto instalado, la variable se fija a mano en el `settings.json` propio. Los scripts de contexto salen
siempre con 0 y no cierran la sesión solos.
- **Codex:** `model_auto_compact_token_limit = 300000` y `model_reasoning_effort = "medium"` en `config.toml`, a mano.

## Hooks a mano

El instalador no deja estos dos; van en `.claude/settings.local.json`, sumados a los que ya haya en
`"hooks"`: el objeto de aprobaciones entra en el arreglo `UserPromptSubmit` que ya dejó el
instalador, sin repetir la clave (con `--sin-ventana` no lo dejó: creá vos `"hooks"` y el arreglo; si se lo pedís a Claude, pedile que cree la clave `UserPromptSubmit` sólo si no existe y que deje `.claude/settings.local.json` como JSON válido).
- **Aprobaciones:** para que tus frases `apruebo pedido v1`, `apruebo preview v1`, etc. queden
  registradas, un hook `UserPromptSubmit` (evento de mensaje del usuario). Sin él,
  `aprobar.mjs registrar` lo hace a mano y anota como `usuario` a quien aprobó. Límite: el registro manual confía en que lo corra Claude después de que vos escribiste la frase; el hook es lo que lo ata a tu mensaje; por eso conviene tener el hook.
- **Gate 1:** un hook `PreToolUse` con matcher `Write|Edit`, que frena la escritura de código sin
  test rojo visto (rojo = la prueba que falla antes de escribir el código). No lo sumes al instalar:
  frena el código (html, js, ts y otros lenguajes; no css ni md), y la maqueta de la fase 6 (o el boceto de un pedido chico, en la
  fase 1) se arma sin tests. En los dos casos, proyecto nuevo o existente, se suma al entrar a la
  fase 7, con el preview (o el boceto) aprobado, y después se reinicia la sesión; al entrar a la fase 7, si el runner es `node --test`,
  Claude lo suma (aceptá el permiso para editar `.claude/settings.local.json`) y vos reiniciás. En la fase 9 (cierre) Claude lo saca de `.claude/settings.local.json` y vos reiniciás la sesión: si quedara, en el próximo pedido frenaría la maqueta y el boceto; en la fase 7 de ese pedido se vuelve a sumar. Ojo: el hook sólo admite `node --test`; con pytest o Vitest no instales el hook de pretooluse-red y usá sólo `verify-red.mjs check`.

```json
"UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/aprobar.mjs\" hook" } ] } ],
"PreToolUse": [ { "matcher": "Write|Edit", "hooks": [ { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs\"" } ] } ]
```

## Opciones

```bash
./scripts/install.sh --target-dir /ruta/a/skills --runtime-dir /ruta/a/runtime-global --project /ruta/a/proyecto
./scripts/install.sh --project-only --project /ruta/a/proyecto   # no escribe fuera del proyecto
```

Por defecto la skill va a `~/.claude/skills/` y el runtime global a `~/.claude/ia-stack-runtime/`.
En PowerShell: `-TargetDir`, `-RuntimeDir`, `-ProjectDir` y `-ProjectOnly`. `--project-only`
exige `--project` y rechaza combinarse con `--target-dir` o `--runtime-dir`. En ese modo la skill
global no se instala: `/ia-stack` anda sólo en ese proyecto.

## Actualizar a una versión nueva

Cuando sale una versión nueva de IA Stack, en Git Bash (o la Terminal en Mac):

1. Entrá a la carpeta del clon: `cd ~/ia-stack` (si el clon tiene otro nombre u otra ruta, usá esa).
2. Bajá los cambios: `git pull`.
3. Volvé a instalar en tu proyecto: `./scripts/install.sh --project <ruta de tu proyecto>` (por ejemplo `~/proyectos/mi-tienda`; lo que hace, en «Reinstalar»); sumá las mismas opciones que usaste al instalar (`--sin-ventana`, `--project-only`).
4. Al terminar, reiniciá la sesión de Claude Code en tu proyecto (cerrala y abrí una nueva).

Si actualizaste con un pedido a medias: volvé a aprobar lo que te pida Claude y repetí las rondas EGM, porque las de antes no tienen slug y sin slug no cuentan; y no cambies el slug a mitad de un pedido, porque lo aprobado con el slug anterior deja de contar. Con dos o más líneas `**Feature slug:**` en `ESTADO.md`, un slug mal escrito (con mayúsculas, `_` o espacios) o si la línea de slug tiene otro formato (mayúsculas, sangría, viñeta), los gates y el hook de aprobaciones frenan con error: pedile a Claude «dejá una sola línea `**Feature slug:**`, en minúsculas con guiones». Si falta la línea o es la plantilla, siguen sin slug, como antes.

## Reinstalar

Reinstalar actualiza el runtime. Un archivo que el protocolo ya no tiene se **mueve** a
`.ia-stack/archivo/<fecha-y-hora>/runtime/` conservando su ruta; no se borra. Esa carpeta queda
fuera de git. El sello `.ia-stack/runtime/INSTALADO.json` dice cuándo y desde qué commit se instaló.

Al actualizar a esta versión: las aprobaciones y las rondas EGM se atan al pedido, por el
`**Feature slug:**` de `.ia-stack/ESTADO.md` (la fase 1 pide uno nuevo por pedido). Lo registrado
antes no tiene slug y no cuenta: si tenías un pedido a medias, volvé a aprobar lo que te pida Claude.
Sin slug funciona como antes, y un pedido nuevo puede heredar lo aprobado en el anterior; con el
mismo slug repetido, también. La orden de producción sigue atada a su sha.
Falta el slug si `ESTADO.md` vino de migrar o quedó sin la línea `**Feature slug:**`: pedile a Claude «anotá el slug del pedido».

## Migrar un proyecto de una versión anterior

Esto es sólo para proyectos sin `.ia-stack/` (los de una versión anterior que guardaba el estado en otra carpeta); si tu proyecto ya tiene `.ia-stack/`, seguí «Actualizar a una versión nueva». Desde la carpeta del clon de ia-stack:

```bash
node scripts/migrar.mjs /ruta/a/mi-proyecto
```

Hace una copia de respaldo, pasa la carpeta de estado anterior a `.ia-stack/`, arma `ESTADO.md` en
el formato nuevo; APROBACIONES.md se conserva sin cambios, con las aprobaciones vigentes y su sha. Es idempotente: si no hay nada
que migrar, lo dice y sale con 0. Si `.ia-stack/` ya existe, no pisa nada.
Si SESSION.md no tenía `**Feature slug:**`, la salida de migrar lo avisa: pedile a Claude «anotá el slug del pedido».

El runtime de la versión anterior no se reusa: se mueve entero a
`.ia-stack/archivo/runtime-anterior-<fecha>/` y `.ia-stack/runtime/` queda libre. Después de migrar
hay que correr el instalador con `--project /ruta/a/mi-proyecto` para escribir el runtime nuevo. Las
referencias a la carpeta anterior en el código, las pruebas y los documentos del proyecto no se
reescriben: se cambian a mano.

## Problemas comunes

- **La skill no aparece:** reiniciá Claude Code y mirá que exista `SKILL.md` dentro de
  `~/.claude/skills/ia-stack/` o, con `--project-only`, dentro de `<proyecto>/.claude/skills/ia-stack/`. Un `.md` suelto en `skills/` no se carga.
- **`node: command not found` (o «node no se reconoce»):** Node no está instalado o la terminal se abrió antes de instalarlo. Instalalo desde https://nodejs.org, cerrá la terminal, abrí una nueva y probá `node --version`.
- **La salida del instalador no trae `OK: project runtime`:** esa línea sale sólo si se instaló el runtime en tu proyecto. Revisá que hayas pasado `--project` con la ruta de una carpeta que existe (en Git Bash, `C:\ruta` se escribe `/c/ruta`, entre comillas si tiene espacios) y leé las líneas `REJECTED` o `aviso` de la salida.
- **«file not found» al correr un comando:** ejecutalo desde el proyecto con
  `.ia-stack/runtime/scripts/...`, no `./scripts/...`.
- **El control del test que falla primero rechaza mi comando:** el hook sólo admite `node --test`; con pytest o Vitest no instales el hook de pretooluse-red y usá sólo `verify-red.mjs check` (ese script tiene adaptadores para Node, Vitest y pytest). `--command` tiene que coincidir exacto con `contracts/red-adapters.json` (`node --test`, `pytest`, `vitest`): `npx vitest run` no vale.

## Desinstalar

Apartá la skill y el runtime global; se mueven, no se borran. Conservá `.ia-stack/` del proyecto:
ahí quedan decisiones y evidencia.

```bash
mkdir -p ~/.claude/ia-stack-archive/desinstalado
mv ~/.claude/skills/ia-stack ~/.claude/ia-stack-runtime ~/.claude/ia-stack-archive/desinstalado/
```

En cada proyecto, mové `.claude/skills/ia-stack/` y `.agents/skills/ia-stack/` a `.claude-archive/`
y sacá de `.claude/settings.local.json` los hooks que llaman a `.ia-stack/runtime/scripts/`.
