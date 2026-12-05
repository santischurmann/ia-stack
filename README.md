# IA Stack

Un método de trabajo para construir software con un agente de IA gastando lo mínimo. Versión **3.4.7**. <!-- respaldo: SKILL.md "3.4.7"; SKILL.md "gastando lo mínimo" -->

## Para quién es

Es para quien construye software con un agente de IA, sola o en equipo, aunque no sepa programar.
Las palabras técnicas están explicadas en el Glosario, al final de esta página. <!-- sin-respaldo: describe al público y remite a una sección de esta misma página -->

No hace falta saber programar para usarlo: el método te hace una tanda de preguntas por fase, con
opciones y la recomendada primero, y vos aprobás escribiendo una frase en el chat. <!-- respaldo: SKILL.md "con opciones y la recomendada primero" -->

Sí hace falta para revisar código. Si no hay otra sesión de IA que revise, la revisión pasa a la
persona sólo si sabe leer código; si no, se publica sin revisión y queda anotado. <!-- respaldo: contracts/model-routing.json "sólo si sabe leer código" -->

Para instalarlo necesitás Claude Code (o Codex), Git, Node 20 o más y bash (Git Bash en Windows). <!-- respaldo: INSTALL.md "Node 20 o más" -->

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
la orden de producción. No todo pedido pasa por todas: el tamaño decide cuáles (ver El recorrido). <!-- respaldo: SKILL.md "10 fases"; tests/aprobar.test.mjs "orden de producción" -->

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

## Instalación en 3 pasos

1. Cloná el repositorio y entrá: `git clone https://github.com/<tu-usuario>/ia-stack.git` y `cd ia-stack`. <!-- respaldo: INSTALL.md "git clone https://github.com/<tu-usuario>/ia-stack.git" -->
2. Instalalo en tu proyecto: `./scripts/install.sh --project /ruta/a/mi-proyecto`
   (en Windows: `.\scripts\install.ps1 -ProjectDir C:\ruta\a\mi-proyecto`). <!-- respaldo: INSTALL.md "./scripts/install.sh --project /ruta/a/mi-proyecto"; INSTALL.md ".\scripts\install.ps1 -ProjectDir C:\ruta\a\mi-proyecto" -->
3. Reiniciá Claude Code, abrí el proyecto y sumá los dos hooks de la sección «Hooks a mano» de
   `INSTALL.md` (aprobaciones y gate 1). <!-- respaldo: INSTALL.md "Reiniciá Claude Code"; INSTALL.md "Hooks a mano" -->

Después, con tu primer mensaje Claude corre la fase 0 (escribir `/ia-stack` es opcional). <!-- respaldo: INSTALL.md "con tu primer mensaje Claude corre la fase 0" -->

Sin el hook de aprobaciones, cada frase se registra con `aprobar.mjs registrar`; sin el del gate 1,
el gate 1 queda sólo en `verify-red.mjs check`. <!-- respaldo: INSTALL.md "aprobar.mjs registrar"; INSTALL.md "el gate 1 queda sólo en" -->

Las opciones, la reinstalación y los «Problemas comunes» están en [`INSTALL.md`](INSTALL.md). <!-- respaldo: INSTALL.md "Problemas comunes" -->

## El recorrido

`node scripts/tamano.mjs` calcula el tamaño del pedido, y el tamaño decide qué fases se recorren. <!-- respaldo: SKILL.md "calcula el tamaño" -->

- **chico:** hasta 3 archivos, sin pantalla nueva y sin área de riesgo. Fases 0 1 7 8 9. <!-- respaldo: SKILL.md "hasta 3 archivos, sin pantalla nueva"; tests/tamano.test.mjs "0 1 7 8 9" -->
- **medio:** una funcionalidad sobre un proyecto que ya existe. Fases 0 1 3 5 6 7 8 9, y la 4 si el
  proyecto no tiene tokens de diseño. <!-- respaldo: tests/tamano.test.mjs "0 1 3 5 6 7 8 9" "[0, 1, 3, 5, 6, 7, 8, 9]"; SKILL.md "no tiene tokens de diseño" -->
- **grande:** proyecto o módulo nuevo. Fases 0 1 2 3 4 5 6 7 8 9: todas. <!-- respaldo: SKILL.md "proyecto o módulo nuevo"; tests/tamano.test.mjs "0 1 2 3 4 5 6 7 8 9" -->

Un pedido con riesgo (plata, seguridad, autenticación o migraciones de datos) nunca es chico, y un
dato faltante da el mayor. <!-- respaldo: tests/tamano.test.mjs "nunca es chico"; tests/tamano.test.mjs "dato faltante" -->

Un chico con cambio visible aprueba un boceto en la fase 1. La fase 2 es sólo de tamaño grande. <!-- respaldo: SKILL.md "aprueba un boceto en la fase 1"; SKILL.md "La fase 2 es sólo de tamaño grande" -->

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
- **8 Publicar:** comprueba todo con evidencia real y publica una sola vez. <!-- respaldo: phases/08-publicar.md "una sola vez" -->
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

El hook registra sólo frases de la forma `apruebo <tipo> <versión o sha>`; el resto lo ignora. <!-- respaldo: tests/aprobar.test.mjs "registra sólo" -->

- Pedido, en la fase 1: `apruebo pedido v1`. <!-- respaldo: SKILL.md "apruebo pedido v1" -->
- Research, en la fase 3: `apruebo research v1`. <!-- respaldo: SKILL.md "apruebo research v1" -->
- Marca, en la fase 4: `apruebo marca v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo marca v1" -->
- Preview, en la fase 6: `apruebo preview v1`; en un chico con cambio visible, `apruebo boceto v1`. <!-- respaldo: tests/aprobar.test.mjs "apruebo preview v1"; tests/aprobar.test.mjs "apruebo boceto v1" -->
- Orden de producción, en la fase 8: `apruebo produccion <sha>`, atada a ese commit; vale una vez. <!-- respaldo: tests/aprobar.test.mjs "apruebo produccion"; tests/aprobar.test.mjs "vale una vez" -->

Una marca aprobada nunca es orden de producción. Y los registros van encadenados: si alguien editó
una línea, el chequeo lo rechaza. <!-- respaldo: tests/aprobar.test.mjs "nunca es orden de producción"; tests/aprobar.test.mjs "alguien editó una línea" -->

## Los 8 gates

Un gate es un script que frena si algo no se cumple. Hay 8 gates numerados de 1 a 8, y los
protegidos son el 1, el 3, el 4 y el 5. Protegido: ninguna poda lo saca. <!-- respaldo: contracts/gates.json "Un gate es un script que frena si algo no se cumple"; tests/gates-contrato.test.mjs "8 gates numerados de 1 a 8"; tests/gates-contrato.test.mjs "protegidos son el 1, el 3, el 4 y el 5"; contracts/gates.json "ninguna poda lo saca" -->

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
- **Cuándo:** en las fases 2, 4 y 5; en la 7 por cada tarea de alto requisito o en área de riesgo;
  en la 8, sólo EGM. <!-- respaldo: skills/brainstorm-egm.md "2, 4 y 5"; skills/brainstorm-egm.md "alto requisito o en área de riesgo"; skills/brainstorm-egm.md "sólo EGM" -->
- **Con qué modelo:** siempre el nivel fuerte, como excepción al modelo más barato. <!-- respaldo: skills/brainstorm-egm.md "excepción al modelo más barato" -->

## Contexto y handoff

El dibujo muestra los topes sobre los tokens de mensajes de una sesión: aviso al 70 %, orden
de cerrar, handoff de respaldo y ventana llena. <!-- respaldo: SKILL.md "70 %"; INSTALL.md "orden de cerrar"; INSTALL.md "handoff de respaldo" -->

```text
tokens de mensajes en el orquestador (subsesion: 42.000 y 60.000)
0          84.000    120.000         180.000              300.000
|------------|----------|---------------|--------------------|
             aviso      orden de        handoff de           ventana
             (70 %)     cerrar          respaldo             llena:
                                                             compacta
```

- **Relevo:** al 70 % del tope llega el aviso y al tope, la orden de cerrar. El tope es 120.000
  tokens de mensajes en el orquestador y 60.000 en una subsesión. Se guarda el estado y sigue una
  sesión nueva. <!-- respaldo: tests/ruteo.test.mjs "120.000" "120000"; tests/ruteo.test.mjs "60.000" "60000" -->
- **Handoff de respaldo** a los 180.000 tokens: un hook ordena escribir
  `.ia-stack/handoffs/ULTIMO.md`, de hasta 40 líneas. Después de compactar, el handoff vuelve al
  contexto. <!-- respaldo: tests/context-guard.test.mjs "180.000" "180000"; INSTALL.md "hasta 40 líneas"; INSTALL.md "el handoff vuelve al contexto" -->
- **Ventana de 300.000 tokens** como máximo: el instalador la fija en `.claude/settings.local.json`
  y, cuando se llena, Claude Code compacta. <!-- respaldo: tests/ventana-contexto.test.mjs "300.000" "300000"; INSTALL.md ".claude/settings.local.json" -->

La orden de handoff sale cuando mandás un mensaje: en un turno autónomo largo sólo cubre la
ventana. <!-- respaldo: INSTALL.md "en un turno autónomo largo" -->

## Modelos

Siempre con esfuerzo `medium`. Modelo y esfuerzo nunca se le preguntan a la persona. <!-- respaldo: tests/ruteo.test.mjs "medium"; SKILL.md "nunca se le preguntan a la persona" -->

- **script:** sin IA: contar, medir, validar forma, limpiar, consultar versiones. <!-- respaldo: SKILL.md "contar, medir, validar forma, limpiar, consultar versiones" -->
- **barato** (Haiku; en Codex, luna): leer, buscar, logs, git, documentación. Es el nivel por defecto. <!-- respaldo: tests/ruteo.test.mjs "barato"; tests/ruteo.test.mjs "luna" -->
- **medio** (Sonnet; en Codex, terra): tests, pantallas, funcionalidades con patrón conocido. <!-- respaldo: SKILL.md "funcionalidades con patrón conocido"; tests/ruteo.test.mjs "terra" -->
- **fuerte** (Opus; en Codex, sol): marca, spec, áreas de riesgo, revisión antes de publicar. <!-- respaldo: SKILL.md "marca, spec, áreas de riesgo, revisión antes de publicar"; tests/ruteo.test.mjs "fuerte" -->
- **orquestador** (Fable; en Codex, astra): sólo la sesión que reparte trabajo; no construye. <!-- respaldo: SKILL.md "sólo la sesión que reparte trabajo"; tests/ruteo.test.mjs "astra" -->

Si una prueba sigue fallando tras un intento, la tarea sube un nivel con el comando, la salida y lo
ya probado; si falla el fuerte, se frena y se pregunta a la persona. <!-- respaldo: SKILL.md "si falla el fuerte, se frena y se pregunta a la persona" -->

Revisa otra sesión de nivel fuerte, distinta de la que construyó (puede ser el mismo modelo). <!-- respaldo: contracts/model-routing.json "distinta de la que construyó (puede ser el mismo modelo)" -->

## Tu cupo

La fase 0 lee tu plan y lo que te queda. Si el host no lo informa, te pregunta el plan una vez y el
cupo queda «desconocido»: nunca se estima. <!-- respaldo: contracts/planes.json "desconocido"; contracts/planes.json "nunca se estima" -->

Si el host informa el cupo, al 85 % de la ventana de 5 horas frena lo que no sea la tarea en curso y te avisa la hora de reinicio. <!-- respaldo: tests/arranque.test.mjs "85"; SKILL.md "la ventana de 5 horas" -->

## Qué archivos crea en tu proyecto

- `.ia-stack/runtime/`: la copia del protocolo y sus scripts; queda fuera de git. <!-- respaldo: INSTALL.md ".ia-stack/runtime/" -->
- `.ia-stack/ESTADO.md`: fase, tamaño, cola de tareas con dueño y cómo retomar. <!-- respaldo: SKILL.md "cola de tareas con dueño" -->
- `.ia-stack/APROBACIONES.md`: tus aprobaciones, con tu texto literal, fecha, sha y un sello encadenado. <!-- respaldo: SKILL.md "sello encadenado" -->
- `.ia-stack/LECCIONES.md`: cada escalada y cada retrabajo. <!-- respaldo: SKILL.md "cada escalada y cada retrabajo" -->
- `.ia-stack/REGLAS.md`: las lecciones que vos decidiste convertir en regla. <!-- respaldo: SKILL.md "REGLAS.md" -->
- `.ia-stack/metricas.jsonl`: cupo y modelo por bloque. <!-- respaldo: SKILL.md "cupo y modelo por bloque" -->
- `.ia-stack/handoffs/ULTIMO.md`: el handoff que la sesión escribe antes de compactar. <!-- respaldo: INSTALL.md ".ia-stack/handoffs/ULTIMO.md" -->
- `.claude/settings.local.json`: ventana, esfuerzo y hooks de contexto (salvo con `--sin-ventana`);
  los hooks de aprobaciones y del gate 1 van a mano. <!-- respaldo: INSTALL.md "--sin-ventana" -->
- `.claude/skills/ia-stack/` y `.agents/skills/ia-stack/`: punteros a la skill, para Claude Code y Codex. <!-- respaldo: INSTALL.md ".agents/skills/ia-stack/" -->
- `docs/`: lo que entrega cada fase, como `docs/pedido.md` o `docs/spec.md`. <!-- respaldo: SKILL.md "docs/pedido.md"; SKILL.md "docs/spec.md" -->

El instalador agrega `.ia-stack/runtime/` y `.ia-stack/archivo/` al `.gitignore`; el resto de
`.ia-stack/` se versiona. <!-- respaldo: INSTALL.md ".ia-stack/archivo/"; INSTALL.md "se versiona" -->

## Migrar desde una versión anterior

```bash
node scripts/migrar.mjs /ruta/a/mi-proyecto
```

Hace una copia de respaldo, pasa el estado anterior a `.ia-stack/`, arma `ESTADO.md` con el formato
nuevo y conserva tus aprobaciones con su sha. Es idempotente: correrlo dos veces no cambia nada. <!-- respaldo: INSTALL.md "Hace una copia de respaldo"; INSTALL.md "Es idempotente" -->

El runtime anterior queda apartado en `.ia-stack/archivo/`; después corré el instalador con
`--project` para escribir el nuevo. <!-- respaldo: INSTALL.md ".ia-stack/archivo/"; INSTALL.md "--project" -->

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

El protocolo no crece: un test exige 120 líneas o menos en `SKILL.md` y 60 líneas o menos en cada
fase. <!-- respaldo: tests/tamano-protocolo.test.mjs "120 líneas o menos"; tests/tamano-protocolo.test.mjs "60 líneas o menos" -->

## Glosario

- **CAIO:** diagnóstico de procesos para decidir qué automatizar con código. <!-- respaldo: SKILL.md "diagnóstico de procesos para decidir qué automatizar con código" -->
- **Cupo:** lo que te queda de uso de tu plan; si no se puede leer, queda «desconocido». <!-- respaldo: contracts/planes.json "desconocido" -->
- **EGM:** lectores sin contexto que revisan un documento y reportan lo que falla. <!-- respaldo: SKILL.md "lectores sin contexto que revisan un documento" -->
- **Fase:** cada uno de los pasos del método; son 10 fases, de la 0 a la 9. <!-- respaldo: SKILL.md "10 fases" -->
- **Gate:** un script que frena si algo no se cumple. <!-- respaldo: contracts/gates.json "script que frena si algo no se cumple" -->
- **Handoff:** la nota de relevo que deja una sesión para que otra siga. <!-- respaldo: INSTALL.md "nota de relevo" -->
- **Hook:** un comando que Claude Code corre solo; el de aprobaciones, por ejemplo, salta con cada mensaje. <!-- respaldo: INSTALL.md "salta con cada mensaje" -->
- **Preview:** una maqueta navegable del producto, para verlo antes de que exista. <!-- respaldo: SKILL.md "navegable" -->
- **Recibo:** evidencia de comandos reales de una tarea. <!-- respaldo: SKILL.md "evidencia de comandos reales de una tarea" -->
- **Runtime:** la copia del protocolo que queda en tu proyecto, en `.ia-stack/runtime/`. <!-- respaldo: INSTALL.md ".ia-stack/runtime/" -->
- **sha:** identificador del commit, el código que nombra una versión guardada en git. <!-- respaldo: SKILL.md "identificador del commit" -->
- **Test rojo:** la prueba que falla antes de escribir el código. <!-- respaldo: INSTALL.md "la prueba que falla antes de escribir el código" -->

## Cómo sabés que esto es cierto

Cada párrafo e ítem de esta página lleva al final una marca invisible que nombra el archivo
versionado que lo respalda, y `node scripts/verificar-readme.mjs check` comprueba que la misma
frase clave esté en la oración y en ese archivo. No comprueba que ese test pase (eso lo hacen las
suites) ni que la prueba citada demuestre lo que dice la oración. <!-- sin-respaldo: el verificador contiene el nombre de esta página y la regla de circularidad impide citarlo -->

## Qué garantiza, y qué no

Garantiza que cada gate apunte a scripts que existen y tienen test: un gate frena si algo no se
cumple. <!-- respaldo: tests/gates-contrato.test.mjs "existen y tienen test"; contracts/gates.json "frena si algo no se cumple" -->

No garantiza que el producto sea correcto: un gate verde dice que se cumplió lo que ese script
mira, no más. <!-- sin-respaldo: es un límite del método, no un comportamiento que un test pueda comprobar -->

El escáner de seguridad es de patrones y no reemplaza una revisión especializada (ver
[`SECURITY.md`](SECURITY.md)). <!-- respaldo: SECURITY.md "es de patrones"; SECURITY.md "no reemplaza una revisión especializada" -->

## Más

El historial de cambios, con la entrada de la versión 3.4.7, está en [`CHANGELOG.md`](CHANGELOG.md). <!-- respaldo: CHANGELOG.md "3.4.7" -->

Licencia: MIT License, ver [`LICENSE`](LICENSE). <!-- respaldo: LICENSE "MIT License" -->
