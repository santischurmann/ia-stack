# IA Stack

Un método de trabajo para construir software con un agente de IA gastando lo mínimo. Versión **3.4.7**. <!-- respaldo: SKILL.md "3.4.7"; SKILL.md "gastando lo mínimo" -->

## Para quién es

Es para quien construye software con un agente de IA, sola o en equipo, aunque no sepa programar.
Las palabras técnicas están explicadas en el Glosario, más abajo en esta página. <!-- sin-respaldo: describe al público y remite a una sección de esta misma página -->

No hace falta saber programar para usarlo: el método te hace una tanda de preguntas por fase, con
opciones y la recomendada primero, y vos aprobás escribiendo una frase en el chat. <!-- respaldo: SKILL.md "con opciones y la recomendada primero" -->

Saber leer código sólo sirve para una cosa: revisar el código antes de publicar cuando no hay otra
sesión de IA que lo revise. En ese caso la revisión pasa a la persona sólo si sabe leer código; si
no, se publica sin revisión y queda anotado. <!-- respaldo: contracts/model-routing.json "sólo si sabe leer código" -->

## Qué es

Un método en 10 fases. Primero pregunta qué querés crear, diagnostica qué conviene programar,
investiga, define marca y spec, y muestra un preview navegable; recién con tu aprobación construye
con tests. <!-- respaldo: SKILL.md "Un método en 10 fases"; SKILL.md "recién con tu aprobación construye con tests" -->

### Seis principios

1. **Menos IA.** Primero un script; si no alcanza, el modelo más barato que resuelva. <!-- respaldo: SKILL.md "el modelo más barato que resuelva" -->
2. **Preguntar antes que suponer.** Una tanda de preguntas por fase, con opciones. <!-- respaldo: SKILL.md "Preguntar antes que suponer" -->
3. **Tu cupo manda.** Se lee al arrancar y el trabajo se acomoda a lo que queda. <!-- respaldo: SKILL.md "el trabajo se acomoda a lo que queda" -->
4. **El contexto no se pierde.** Una sesión nueva retoma leyendo `.ia-stack/ESTADO.md`. <!-- respaldo: SKILL.md "Una sesión nueva retoma leyendo" -->
5. **Nada visible se construye sin preview o boceto aprobado. Sin test rojo no hay código.** <!-- respaldo: SKILL.md "Nada visible se construye sin preview o boceto aprobado"; SKILL.md "Sin test rojo no hay código" -->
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

## Instalación

Necesitás Claude Code (o Codex), Git, Node 20 o más y bash (Git Bash en Windows). Git se baja de
https://git-scm.com/downloads (en Windows trae Git Bash) y Node, de https://nodejs.org. <!-- respaldo: INSTALL.md "Node 20 o más"; INSTALL.md "Git Bash en Windows" -->

0. Abrí una terminal (en Windows, Git Bash; en Mac, la app Terminal) y creá una carpeta vacía para
   tu proyecto, por ejemplo `mkdir -p ~/proyectos/mi-tienda`. Claude Code requiere un plan pago de
   Claude o créditos de la API de Anthropic. <!-- sin-respaldo: son pasos y requisitos de herramientas de terceros, no comportamientos del método -->
1. Cloná el repositorio y entrá: `git clone <url-del-repo>/ia-stack.git` y `cd ia-stack`.
   `<url-del-repo>` es la dirección de GitHub donde está publicado IA Stack (la que te pasaron,
   o la de tu fork): no es tu usuario si no hiciste un fork. <!-- respaldo: INSTALL.md "ia-stack.git" -->
2. Instalalo en tu proyecto: `./scripts/install.sh --project /ruta/a/mi-proyecto`, con la ruta de
   tu carpeta, como `~/proyectos/mi-tienda` (en Windows, en PowerShell:
   `.\scripts\install.ps1 -ProjectDir C:\ruta\a\mi-proyecto`). <!-- respaldo: INSTALL.md "./scripts/install.sh --project /ruta/a/mi-proyecto"; INSTALL.md ".\scripts\install.ps1 -ProjectDir C:\ruta\a\mi-proyecto" -->
3. Reiniciá Claude Code y abrí el proyecto. <!-- respaldo: INSTALL.md "Reiniciá Claude Code" -->
4. Sumá los dos hooks sin editar JSON: en una sesión de Claude abierta en tu proyecto, pegale el
   bloque de la sección «Hooks a mano» de `INSTALL.md` y pedile que lo sume. <!-- respaldo: INSTALL.md "pedile que lo sume"; INSTALL.md "Hooks a mano" -->

Ojo: el hook sólo admite `node --test`. Si tu proyecto prueba con pytest o Vitest, no sumes el
hook del test rojo: Claude lo controla con un comando aparte. <!-- respaldo: INSTALL.md "el hook sólo admite" -->

Sin el hook de aprobaciones, Claude registra cada una a mano con un comando. <!-- respaldo: INSTALL.md "Sin el hook de aprobaciones, Claude registra cada una" -->

Antes del primer mensaje, prendé Remote Control o «mantener la PC activa» en la configuración de
la app de escritorio, pestaña Code: sin una de las dos, la fase 0 se frena y te avisa. <!-- respaldo: INSTALL.md "mantener la PC activa"; INSTALL.md "pestaña Code" -->

Después, con tu primer mensaje Claude corre la fase 0 (escribir `/ia-stack` es opcional). <!-- respaldo: INSTALL.md "con tu primer mensaje Claude corre la fase 0" -->

El instalador también escribe fuera de tu proyecto, salvo con `--project-only`: la skill en
`~/.claude/skills/ia-stack/` y un runtime global en `~/.claude/ia-stack-runtime/`. <!-- respaldo: INSTALL.md "~/.claude/ia-stack-runtime/"; INSTALL.md "--project-only" -->

En tu proyecto, los comandos que esta página escribe como `node scripts/...` se corren como
`node .ia-stack/runtime/scripts/...`, desde la raíz del proyecto. <!-- respaldo: SKILL.md "node .ia-stack/runtime/scripts/" -->

Las opciones, la reinstalación y los «Problemas comunes» están en [`INSTALL.md`](INSTALL.md). <!-- respaldo: INSTALL.md "Problemas comunes" -->

## El recorrido

`node scripts/tamano.mjs` calcula el tamaño del pedido, y el tamaño decide qué fases se recorren. <!-- respaldo: SKILL.md "calcula el tamaño" -->

- **chico:** hasta 3 archivos, sin pantalla nueva y sin área de riesgo. Fases 0 1 7 8 9. <!-- respaldo: SKILL.md "hasta 3 archivos, sin pantalla nueva"; tests/tamano.test.mjs "0 1 7 8 9" -->
- **medio:** una funcionalidad sobre un proyecto que ya existe. Fases 0 1 3 5 6 7 8 9, y la 4 si el
  proyecto no tiene tokens de diseño. <!-- respaldo: tests/tamano.test.mjs "0 1 3 5 6 7 8 9" "[0, 1, 3, 5, 6, 7, 8, 9]"; SKILL.md "no tiene tokens de diseño" -->
- **grande:** proyecto o módulo nuevo. Fases 0 1 2 3 4 5 6 7 8 9: todas. <!-- respaldo: SKILL.md "proyecto o módulo nuevo"; tests/tamano.test.mjs "0 1 2 3 4 5 6 7 8 9" -->

Plata, seguridad, autenticación, migraciones de datos y trading nunca son «chico». <!-- respaldo: SKILL.md "nunca son «chico»" -->

Si falta información para medir el pedido, se toma el tamaño grande. Ante la duda, el mayor. <!-- respaldo: SKILL.md "Ante la duda, el mayor." -->

Un pedido chico con cambio visible aprueba un boceto en la fase 1. La fase 2 es sólo de tamaño grande. <!-- respaldo: SKILL.md "aprueba un boceto en la fase 1"; SKILL.md "La fase 2 es sólo de tamaño grande" -->

### Las fases

- **0 Arranque:** mira dónde quedó el trabajo y cuánto cupo hay; entrega 5 líneas de estado. <!-- respaldo: SKILL.md "5 líneas de estado" -->
- **1 Pedido:** una tanda de preguntas y el pedido por escrito en `docs/pedido.md`. <!-- respaldo: SKILL.md "docs/pedido.md" -->
- **2 CAIO:** diagnóstico de qué conviene automatizar con código, en `docs/caio.md`. <!-- respaldo: SKILL.md "docs/caio.md" -->
- **3 Research:** competidores, prácticas y versiones del stack, en `docs/research.md`. <!-- respaldo: phases/03-research.md "competidores, prácticas"; SKILL.md "docs/research.md" -->
- **4 Marca:** atributos, paleta y tipografías, convertidos en tokens de diseño, en `docs/marca.md`. <!-- respaldo: phases/04-marca.md "tokens de diseño"; SKILL.md "docs/marca.md" -->
- **5 Spec:** la especificación de lo que se va a construir, en `docs/spec.md`. <!-- respaldo: SKILL.md "docs/spec.md" -->
- **6 Preview:** una maqueta navegable que ves y tocás antes de que exista el producto; como
  máximo 3 rondas de preview. <!-- respaldo: phases/06-preview.md "3 rondas de preview" -->
- **7 Build:** por cada tarea, rojo, verde, bordes, limpio, alcance y commit local. <!-- respaldo: phases/07-build.md "rojo, verde, bordes, limpio, alcance y commit local" -->
- **8 Verificar y publicar:** entrega recibo y push, con tu orden de producción. <!-- respaldo: SKILL.md "8 Verificar y publicar"; SKILL.md "recibo y push" -->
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
mensaje que empieza con `apruebo <tipo> <versión o sha>`; con otra cosa antes, no cuenta. <!-- respaldo: scripts/aprobar.mjs "sólo registra un mensaje que" -->

Se escribe sin tildes, tal cual: `apruebo produccion`, no «producción». <!-- respaldo: SKILL.md "apruebo produccion" -->

Claude te pide la frase exacta, con su versión: cada ronda con cambios sube la versión (v1, v2, v3). <!-- respaldo: phases/06-preview.md "cada ronda con cambios sube la versión" -->

- Pedido, en la fase 1: `apruebo pedido v1`. <!-- respaldo: SKILL.md "apruebo pedido v1" -->
- Boceto, en la fase 1, sólo en un pedido chico con cambio visible: `apruebo boceto v1`. <!-- respaldo: SKILL.md "apruebo boceto v1" -->
- Research, en la fase 3: `apruebo research v1`. <!-- respaldo: SKILL.md "apruebo research v1" -->
- Marca, en la fase 4: `apruebo marca v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo marca v1" -->
- Preview, en la fase 6: `apruebo preview v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo preview v1" -->
- Orden de producción, en la fase 8: `apruebo produccion <sha>`, atada a ese commit; vale una vez. <!-- respaldo: SKILL.md "apruebo produccion <sha>"; scripts/aprobar.mjs "vale una vez" -->

Una marca no se aprueba con un sha, y producción no se aprueba con una versión. <!-- respaldo: tests/aprobar.test.mjs "no se aprueba con un sha"; tests/aprobar.test.mjs "producción no se aprueba con una versión" -->

Cada registro lleva un sello encadenado al anterior: editar una línea rompe la cadena y el chequeo
lo rechaza. <!-- respaldo: scripts/aprobar.mjs "editar una línea rompe la cadena" -->

## Los gates

Un gate es un script que frena si algo no se cumple. <!-- respaldo: contracts/gates.json "Un gate es un script que frena si algo no se cumple" -->

Protegido quiere decir que ninguna poda lo saca; lo son los gates 1, 3, 4, 5. <!-- respaldo: contracts/gates.json "ninguna poda lo saca"; tests/gates-contrato.test.mjs "1, 3, 4, 5" -->

- **Gate 1:** test rojo visto antes del código. Fase 7, protegido. <!-- respaldo: contracts/gates.json "test rojo visto antes del código" -->
- **Gate 2:** el diff toca sólo los archivos de la tarea. Fase 7. <!-- respaldo: contracts/gates.json "el diff toca sólo los archivos de la tarea" -->
- **Gate 3:** preview aprobado y EGM convergido. Fase 6, protegido. <!-- respaldo: contracts/gates.json "preview aprobado y EGM convergido" -->
- **Gate 4:** verificación con recibo: suites, seguridad base, repo limpio. Fase 8, protegido. <!-- respaldo: contracts/gates.json "verificación con recibo: suites, seguridad base, repo limpio" -->
- **Gate 5:** producción atada al sha aprobado. Fase 8, protegido. <!-- respaldo: contracts/gates.json "producción atada al sha aprobado" -->
- **Gate 6:** cupo y contexto. Fase 0. <!-- respaldo: contracts/gates.json "cupo y contexto" -->
- **Gate 7:** versiones de stack estables y compatibles. Fase 3. <!-- respaldo: contracts/gates.json "versiones de stack estables y compatibles" -->
- **Gate 8:** CI sólo en el push único o en un push de corrección con recibo nuevo. Fase 8. <!-- respaldo: contracts/gates.json "CI sólo en el push único o en un push de corrección con recibo nuevo" -->

## Rondas de brainstorming y EGM

- **Ronda de brainstormings:** 5 pasos fijos, en este orden: brainstorming, adversarial,
  brainstorming, adversarial y brainstorming final. <!-- respaldo: skills/brainstorm-egm.md "5 pasos fijos"; contracts/model-routing.json "brainstorming final" -->
- **EGM:** lectores que reciben sólo el documento, sin el contexto del autor. De 5 a 10 rondas,
  hasta una limpia; si la décima no converge, decide la persona. <!-- respaldo: skills/brainstorm-egm.md "sólo el documento"; skills/brainstorm-egm.md "5 a 10"; skills/brainstorm-egm.md "decide la persona" -->
- **Fases 2 y 4:** ronda de brainstormings, sólo en tamaño grande. <!-- respaldo: contracts/model-routing.json "tamaño grande" -->
- **Fase 5:** ronda de brainstormings y rondas de EGM sobre la spec, en tamaño medio o grande. <!-- respaldo: contracts/model-routing.json "tamaño medio o grande" -->
- **Fase 7:** por cada tarea de alto requisito o en área de riesgo, antes del rojo. <!-- respaldo: skills/brainstorm-egm.md "alto requisito o en área de riesgo" -->
- **Fase 8:** rondas de EGM sobre el diff y la spec antes del push, en tamaño grande o área de riesgo. <!-- respaldo: contracts/model-routing.json "tamaño grande o área de riesgo" -->
- **Pedido chico:** no corre, salvo el plan de una tarea de alto requisito. <!-- respaldo: contracts/model-routing.json "no corre, salvo el plan de una tarea de alto requisito" -->
- **Preview:** es una pieza simple, sólo en grande: converge en hasta 2 rondas. <!-- respaldo: skills/brainstorm-egm.md "hasta 2" -->
- **Con qué modelo:** siempre el nivel fuerte, como excepción al modelo más barato. <!-- respaldo: skills/brainstorm-egm.md "excepción al modelo más barato" -->

## Tu cupo

La fase 0 lee tu plan y lo que te queda. Si el host no lo informa, te pregunta el plan una vez y el
cupo queda «desconocido»: nunca se estima. <!-- respaldo: contracts/planes.json "desconocido"; contracts/planes.json "nunca se estima" -->

Si el host informa el cupo, al 85 % del límite de 5 horas frena lo que no sea la tarea en curso y
te avisa la hora de reinicio. <!-- respaldo: SKILL.md "85"; SKILL.md "hora de reinicio" -->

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
- `AGENTS.md`: las instrucciones para el agente. Se crea si no existe; si lo editaste, no lo toca. <!-- respaldo: INSTALL.md "si lo editaste, no lo toca" -->
- `docs/`: lo que entrega cada fase, como `docs/pedido.md` o `docs/spec.md`. <!-- respaldo: SKILL.md "docs/pedido.md"; SKILL.md "docs/spec.md" -->

El instalador agrega `.ia-stack/runtime/`, `.ia-stack/archivo/` y `.claude-archive/` al
`.gitignore`; el resto de `.ia-stack/` se versiona. <!-- respaldo: INSTALL.md ".claude-archive/"; INSTALL.md "se versiona" -->

## Migrar desde una versión anterior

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
- **CAIO:** diagnóstico de procesos para decidir qué automatizar con código. <!-- respaldo: SKILL.md "diagnóstico de procesos para decidir qué automatizar con código" -->
- **CI:** las pruebas que corren solas en el servidor del repositorio cuando subís cambios; acá, sólo en el push único. <!-- respaldo: contracts/gates.json "push único" -->
- **Commit y sha:** un commit es una versión guardada en git; el sha es el identificador del commit. <!-- respaldo: SKILL.md "identificador del commit" -->
- **Compactar:** cuando la ventana de contexto se llena, Claude Code compacta: resume la conversación y sigue con el resumen. <!-- respaldo: INSTALL.md "Claude Code compacta" -->
- **Cupo:** lo que te queda de uso de tu plan; si no se puede leer, queda «desconocido». <!-- respaldo: contracts/planes.json "desconocido" -->
- **EGM y ronda limpia:** EGM son lectores sin contexto que revisan un documento; una ronda limpia es una ronda sin mejoras ni correcciones. <!-- respaldo: SKILL.md "lectores sin contexto que revisan un documento"; contracts/model-routing.json "sin mejoras ni correcciones" -->
- **Fase:** cada uno de los pasos del método; son 10 fases, de la 0 a la 9. <!-- respaldo: SKILL.md "10 fases" -->
- **Gate:** un script que frena si algo no se cumple. <!-- respaldo: contracts/gates.json "script que frena si algo no se cumple" -->
- **Handoff:** la nota de relevo que deja una sesión para que otra siga. <!-- respaldo: INSTALL.md "nota de relevo" -->
- **Hook:** un comando que Claude Code corre solo; el de aprobaciones, por ejemplo, salta con cada mensaje. <!-- respaldo: INSTALL.md "salta con cada mensaje" -->
- **Host:** la aplicación donde corre el agente, como Claude Code de escritorio; de ella se lee el cupo. <!-- respaldo: contracts/planes.json "Claude Code de escritorio" -->
- **Límite de 5 horas:** el tope de uso de tu plan que se renueva cada 5 horas; no es la ventana de contexto. <!-- respaldo: scripts/arranque.mjs "no es la ventana de contexto" -->
- **Orquestador y subsesión:** el orquestador es sólo la sesión que reparte trabajo; una subsesión nace con un grupo de tareas y reporta. <!-- respaldo: SKILL.md "sólo la sesión que reparte trabajo"; SKILL.md "nace con un grupo de tareas" -->
- **Poda:** sacar un paso que un pedido no necesita; a un gate protegido ninguna poda lo saca. <!-- respaldo: contracts/gates.json "ninguna poda lo saca" -->
- **Preview:** una maqueta navegable del producto, para verlo antes de que exista. <!-- respaldo: SKILL.md "navegable" -->
- **Producción:** la versión que usan las personas de verdad; se publica sólo con orden explícita tuya. <!-- respaldo: SKILL.md "sólo con orden explícita" -->
- **Push:** subir los commits al repositorio remoto, que es publicarlos; el método hace uno solo, al terminar, con todo verde. <!-- respaldo: SKILL.md "al terminar, con todo verde" -->
- **Recibo:** evidencia de comandos reales de una tarea. <!-- respaldo: SKILL.md "evidencia de comandos reales de una tarea" -->
- **Runtime:** la copia del protocolo que queda en tu proyecto, en `.ia-stack/runtime/`. <!-- respaldo: INSTALL.md ".ia-stack/runtime/" -->
- **Test rojo:** la prueba que falla antes de escribir el código. <!-- respaldo: INSTALL.md "la prueba que falla antes de escribir el código" -->
- **Token:** la unidad en que se mide el texto que lee y escribe el modelo; los topes de contexto se cuentan sobre mensajes. <!-- respaldo: INSTALL.md "sobre mensajes" -->
- **Tokens de diseño:** otra cosa: valores fijos de colores, tipografías y espaciados de la marca. <!-- respaldo: phases/04-marca.md "valores fijos de colores" -->
- **Ventana de contexto:** todo lo que la sesión tiene a la vista, con 300.000 tokens como máximo; al llenarse, compacta. <!-- respaldo: INSTALL.md "300.000 tokens como máximo" -->

## Contexto y handoff

Esta sección y la siguiente cuentan cómo funciona por dentro; no hace falta leerlas para usarlo.
El dibujo muestra los topes de una sesión, contados sobre mensajes (tokens de mensajes). <!-- respaldo: INSTALL.md "sobre mensajes" -->

```text
tokens de mensajes en el orquestador (subsesion: 42.000 y 60.000)
0          84.000    120.000         180.000              300.000
|------------|----------|---------------|--------------------|
             relevo     orden de        handoff de           ventana
             (70 %)     cerrar          respaldo             llena:
                                                             compacta
```

- **Relevo:** al 70 % del tope de contexto conviene guardar el estado y seguir en una sesión nueva;
  al tope llega la orden de cerrar, y pasado el tope no se sigue. <!-- respaldo: SKILL.md "70 % del tope de contexto"; SKILL.md "pasado el tope no se sigue" -->
- **El tope** es de 120.000 tokens de mensajes en el orquestador y 60.000 en una subsesión. <!-- respaldo: tests/ruteo.test.mjs "120.000" "120000"; tests/ruteo.test.mjs "60.000" "60000" -->
- **Handoff de respaldo,** si la sesión siguió igual: a los 180.000 tokens un hook ordena escribir
  `.ia-stack/handoffs/ULTIMO.md`, de hasta 40 líneas. <!-- respaldo: SKILL.md "si la sesión siguió igual"; tests/context-guard.test.mjs "180.000" "180000"; INSTALL.md "hasta 40 líneas" -->
- **Después de compactar,** el handoff vuelve al contexto. <!-- respaldo: INSTALL.md "el handoff vuelve al contexto" -->
- **Ventana de 300.000 tokens** como máximo: el instalador la fija en `.claude/settings.local.json`
  y, cuando se llena, Claude Code compacta. <!-- respaldo: tests/ventana-contexto.test.mjs "300.000" "300000"; INSTALL.md ".claude/settings.local.json" -->

La orden de handoff sale cuando mandás un mensaje: en un turno autónomo largo sólo cubre la
ventana. <!-- respaldo: INSTALL.md "en un turno autónomo largo" -->

## Modelos

Siempre con esfuerzo `medium`. Modelo y esfuerzo nunca se le preguntan a la persona. <!-- respaldo: tests/ruteo.test.mjs "medium"; SKILL.md "nunca se le preguntan a la persona" -->

Haiku, Sonnet, Opus y Fable son modelos de Anthropic (Claude); luna, terra, sol y astra son sus
equivalentes en Codex. <!-- respaldo: SKILL.md "Fable"; contracts/model-routing.json "astra" -->

- **script:** sin IA: contar, medir, validar forma, limpiar, consultar versiones. <!-- respaldo: SKILL.md "contar, medir, validar forma, limpiar, consultar versiones" -->
- **barato** (Haiku; en Codex, luna): leer, buscar, logs, git, documentación. Es el nivel por defecto. <!-- respaldo: tests/ruteo.test.mjs "barato"; tests/ruteo.test.mjs "luna" -->
- **medio** (Sonnet; en Codex, terra): tests, pantallas, funcionalidades con patrón conocido. <!-- respaldo: SKILL.md "funcionalidades con patrón conocido"; tests/ruteo.test.mjs "terra" -->
- **fuerte** (Opus; en Codex, sol): marca, spec, áreas de riesgo, revisión antes de publicar. <!-- respaldo: SKILL.md "marca, spec, áreas de riesgo, revisión antes de publicar"; tests/ruteo.test.mjs "fuerte" -->
- **orquestador** (Fable; en Codex, astra): sólo la sesión que reparte trabajo; no construye. <!-- respaldo: SKILL.md "sólo la sesión que reparte trabajo"; tests/ruteo.test.mjs "astra" -->

Si una prueba sigue fallando tras un intento, la tarea sube un nivel con el comando, la salida y lo
ya probado; si falla el fuerte, se frena y se pregunta a la persona. <!-- respaldo: SKILL.md "si falla el fuerte, se frena y se pregunta a la persona" -->

Revisa otra sesión de nivel fuerte, distinta de la que construyó (puede ser el mismo modelo). <!-- respaldo: contracts/model-routing.json "distinta de la que construyó (puede ser el mismo modelo)" -->

## Cómo sabés que esto es cierto

Cada párrafo e ítem de esta página lleva al final una marca, invisible en GitHub, que nombra el
archivo versionado que lo respalda, y `node scripts/verificar-readme.mjs check` comprueba que la
misma frase clave esté en la oración y en ese archivo. No comprueba que ese test pase (eso lo hacen
las suites) ni que la prueba citada demuestre lo que dice la oración. <!-- sin-respaldo: el verificador contiene el nombre de esta página y la regla de circularidad impide citarlo -->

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
phases/       10 fases, hasta 60 líneas cada una
skills/       6 apoyos: brainstorm-egm, encargo, modo-breve,
              recibo-y-seguridad, stack, tdd
contracts/    ruteo de modelos, gates, planes, matriz de stack
templates/    pedido, caio, research, marca, spec, plan y estado
scripts/      gates (verify-*.mjs), arranque, tamaño, métricas,
              ventana, handoff, instaladores
tests/        la suite de node:test
```

El protocolo no crece: un test falla si `SKILL.md` pasa de 120 líneas o una fase de 60. <!-- respaldo: SKILL.md "120 líneas"; SKILL.md "una fase de 60" -->

## Más

El historial de cambios está en [`CHANGELOG.md`](CHANGELOG.md). <!-- sin-respaldo: es un enlace; el CHANGELOG nombra esta página y la regla de circularidad impide citarlo -->

Licencia: MIT License, ver [`LICENSE`](LICENSE). <!-- respaldo: LICENSE "MIT License" -->
