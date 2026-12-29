# Fase 0 · Arranque

## Para qué
Saber dónde estás antes de hacer nada: en qué fase quedó el trabajo, cuánto cupo hay y qué sesiones quedaron colgadas.

Glosario: cupo = uso que queda del plan de Claude; huérfana = sesión cuya tarea terminó o ya no está en la cola; tamaño = del proyecto: chico, medio o grande (fase 1, `tamano.mjs`);
lección = nota en `LECCIONES.md` de una escalada o un retrabajo; regla = `R-NNN` de `.ia-stack/REGLAS.md`; su Texto va en `CLAUDE.md` o `AGENTS.md` del proyecto; doc viva = `CLAUDE.md` o `AGENTS.md` del proyecto; poda = sacar un gate del recorrido; gate = control que corre un script y frena si no pasa; EGM = rondas de lectores sin contexto que revisan una pieza; brainstorming = ronda de ideas y críticas antes de decidir; protegido = gate que ninguna poda saca (`contracts/gates.json`); subsesión = sesión anidada; handoff = nota de relevo; nivel = barato (haiku), medio (sonnet), fuerte (opus).
El protocolo (`SKILL.md`) no crece con las reglas: una regla sale de la doc viva a cambio de otra sólo si la doc viva llegó a un tope que el proyecto declara en `.ia-stack/REGLAS.md` con una línea `Tope de la doc viva: <N> líneas` (<N> reemplazado por un número, antes del primer `## R-`); sin esa línea no hay tope: sin tope no se saca nada. Claude redacta Herida, Texto, Detector y Sabotaje y la persona los aprueba.

## Entra
- `.ia-stack/ESTADO.md`, si el proyecto ya corrió el método.
- Nada más. No leas las otras fases todavía (la excepción es la fase en curso, que ya cargó el hook).

## Pasos
Automático: solo la carga del hook. Los pasos los corre Claude con tu primer mensaje, sin que se lo pidas.
El hook `inicio.mjs` ya ordenó leer `SKILL.md` e inyectó `ESTADO.md` y la fase en curso; vos sólo aprobás lo que te pregunta.
Rutas: `.ia-stack/runtime/...` en tu proyecto; `scripts/...` sólo si trabajás dentro del repo de IA Stack.

### Antes:
Si la PC se duerme, la sesión se corta a mitad del trabajo. Prendé una de estas dos en la configuración de la pestaña Code de la app de escritorio de Claude: «mantener la PC activa» (keep awake) = la PC no se duerme; «Remote Control» = seguir la sesión desde otro dispositivo. Claude también puede intentar prenderlas
con sus herramientas, si la app lo permite; si no, te las pide.

1. Claude, antes de editar `ESTADO.md` en esta sesión (los pasos 2, 3 y 6 lo editan), toma su fecha de modificación (la usa el paso 6): `node -p "fs.existsSync('.ia-stack/ESTADO.md')&&fs.statSync('.ia-stack/ESTADO.md').mtime.toISOString()"` (`false` = no hay cierre que comparar). Después corre (en bash): `node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote --sesiones '[{"id":"<id>","tarea":"<tarea>"}]'`
   (`keep-awake` en vez de `remote` si está esa). Sin una de las dos prendida, el script se frena y avisa, también en proyecto nuevo: Claude puede intentar prenderla con sus herramientas, si la app lo permite; si no, te la pide, y vuelve a correr. `--sesiones` (plantilla: cambiá `<id>` y `<tarea>`) es la lista de sesiones
   de la app que Claude ve con sus herramientas de sesiones; `tarea` = el nombre tal cual figura en la cola de `ESTADO.md`; no pases esta sesión ni sesiones de otros proyectos; con la cola vacía no pases `--sesiones` (sin `--sesiones` no se detecta ninguna huérfana). Opcionales: `--ventana <pct>` = % del límite de 5 h y
   `--semana <pct>` = % del límite semanal: el porcentaje de uso que muestra la app (Claude lo lee con `get_usage`).
2. Claude, si no hay `.ia-stack/ESTADO.md` o está la plantilla sin llenar (cuenta como proyecto nuevo),
   copia sólo los archivos que falten de `.ia-stack/runtime/templates/estado/`; APROBACIONES.md y LECCIONES.md existentes no se tocan; HANDOFF.md no se copia: es la plantilla de `handoffs/ULTIMO.md`. Los marcadores `<...>` los llena la fase 1.
   En proyecto nuevo, si `git rev-parse --git-dir` falla, `git init -b main`; después de copiar las plantillas, commit local de lo que escribió el instalador. Antes, si `git rev-parse --verify -q HEAD` sale vacío (recién creado: `git diff HEAD` falla con 128) y `git status --porcelain` muestra archivos fuera de las rutas del `git add`, no son del instalador: es código previo, frená y decide la persona qué se commitea.
   Con HEAD, `git diff HEAD -- .gitignore AGENTS.md`; sin HEAD o sin seguimiento, el archivo entero. Del instalador son, en `.gitignore`, `.claude-archive/`, `.ia-stack/archivo/`, `.ia-stack/runtime/` y `.claude/settings.local.json`, cada una con su comentario `# IA Stack...`, y `AGENTS.md` igual a `.ia-stack/runtime/AGENTS.md`; si hay líneas que no son del instalador, frená y decide la persona.
   `git check-ignore -- .gitignore AGENTS.md .agents/skills/ia-stack/SKILL.md .claude/skills/ia-stack/SKILL.md .claude/agents/ia-*.md .ia-stack/ESTADO.md` (sin salida = ninguna ignorada): si nombra alguna, el add fallaría; decide la persona, `-f` o sacarla de las rutas del add y del commit. Después `git add .gitignore AGENTS.md .agents/skills/ia-stack/SKILL.md .claude/skills/ia-stack/SKILL.md .claude/agents/ia-*.md .ia-stack` y `git commit -m "chore: instala IA Stack" -- .gitignore AGENTS.md .agents/skills/ia-stack/SKILL.md .claude/skills/ia-stack/SKILL.md .claude/agents/ia-*.md .ia-stack` (con rutas: lo que la persona ya tenía staged no entra). «nothing to commit» (exit 1) = ya hecho en otra sesión: seguí. Si git pide identidad, se la pedís a la persona (`git config user.name` / `user.email` del repo); no la inventes. (`.ia-stack/runtime/` y `.ia-stack/archivo/` quedan afuera por `.gitignore`; `.claude/settings.local.json` es de esta PC: antes del `git add`, va a `.gitignore`, no al commit). Sin ese commit, la fase 8 frena por árbol sucio.
3. Claude, si no pasaste `--ventana`/`--semana` (o la salida dice desconocido) y la sección `## Plan de Claude` de `.ia-stack/ESTADO.md` está vacía (proyecto nuevo o no),
   pregunta el plan una vez (`.ia-stack/runtime/contracts/planes.json` lista las opciones) y lo anota ahí; el cupo no se estima. Ojo: `docs/tasks.json` es otra cosa: la lista de tareas, de la que `arranque.mjs` sólo da el avance (hechas/total); las tareas en curso y pendientes salen de la cola de `ESTADO.md`.
4. Claude, si el script avisa huérfanas, las archiva desde la lista de sesiones de la app; si no hay
   forma, cierra esa sesión. Las «en pausa» no se tocan.
5. Claude corre: `node .ia-stack/runtime/scripts/leccion.mjs repetidas --dias 30`. Si hay, Claude le pregunta a la persona cuál pasa a regla (se deciden sólo acá), pero antes de preguntar, descartá las causas que ya tienen una Herida en REGLAS.md: si la Herida de alguna regla empieza con el texto de la Causa, se descarta (una lección promovida sigue en `repetidas` hasta 30 días). Claude redacta Herida, Texto, Detector y Sabotaje (al redactar, la Herida empieza con la Causa literal que mostró `repetidas`) y con el visto bueno corre `node .ia-stack/runtime/scripts/leccion.mjs promover --herida <t> --texto <t> --detector <ruta|comando|manual> --sabotaje <t>` (un comando nombra el archivo que corre). REJECTED: no escribió nada; corregí el campo que nombra y volvé a correr. AVISO: la regla ya quedó escrita; no vuelvas a correr promover. Corregí a mano el Detector del R-NNN que nombra el aviso (o poné «manual» con OK de la persona) y validá con `node .ia-stack/runtime/scripts/verify-lessons.mjs check-reglas .ia-stack/REGLAS.md`.
   `promover` sólo escribe REGLAS.md: Claude agrega el Texto, con su R-NNN, a `CLAUDE.md`, o a `AGENTS.md` si ese es el que existe; si no existe ninguno, crea `CLAUDE.md`. Si las líneas actuales de la doc viva ≥ N (`Tope de la doc viva: <N> líneas` en REGLAS.md; el tope se mide antes de agregar el Texto, y si existen `CLAUDE.md` y `AGENTS.md`, se usa `CLAUDE.md`), también pregunta qué regla sale (en REGLAS.md queda como historia).
6. Claude corre: `node .ia-stack/runtime/scripts/metricas.mjs bloque --fase 0 --modelo <modelo>` (texto libre: el modelo de esta sesión, p. ej. `sonnet`) y le dice
   a la persona en una línea dónde quedó el trabajo y cuál es el paso siguiente. En proyecto nuevo, Claude reemplaza la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente (`1 · Pedido`). Si encontrás «9 · Cierre» y `.ia-stack/metricas.jsonl` ya tiene una línea `cierre` con `ts` posterior a esa fecha (la del paso 1; el cierre no lleva slug), no repitas el cierre: reemplazá esa línea por `1 · Pedido` y hacé el commit local de la fase 9 (su paso 10) si quedó sin hacer. Si `git status --porcelain .ia-stack` no está vacío y el último `cierre` de `.ia-stack/metricas.jsonl` es posterior al último commit (`git log -1 --format=%ct` contra `Date.parse(ts)/1000`: el `ts` es UTC y como texto no se compara con la hora del commit), hacé el paso 10 de la fase 9 (el corte fue entre sus pasos 9 y 10).

## Entrega
El script imprime hasta 5 líneas: fase y tamaño, tareas en curso y pendientes, cupo, avisos y
huérfanas (en proyecto nuevo, una sola: «proyecto nuevo: empezá por la fase 1»).
Al final, el paso siguiente lo agrega Claude. No se escribe ningún documento.

## Gate
El control obligatorio n.º 6, cupo y contexto (lista de controles: `SKILL.md` § Gates):
un aviso que corre con cada mensaje tuyo (el hook UserPromptSubmit que deja `ventana.mjs`, con `context-guard.mjs`)
mide los mensajes (topes por rol en `contracts/model-routing.json` § contexto):
aviso al 70 % (84K orquestador / 42K subsesión); a 120K/60K, orden de cerrar; 180K, handoff de respaldo; 300K, compactación.
Al 85 % del límite de uso de 5 h (no es la ventana de contexto) frena Claude, no un script (`ritmoPresupuesto` (`clasificar-tarea.mjs`) sólo mide y devuelve `freno`; Claude frena): pasa todo lo demás a «en pausa» en la cola y termina sólo la tarea en curso.

## Modelo
Script. Si hay que leer algo a mano, nivel barato.

## Preguntas
- ¿Cuál es tu plan de Claude? (sólo si no pasaste `--ventana`/`--semana` (o la salida dice desconocido) y `## Plan de Claude` está vacía) — el que figura en la app (recomendada) | otro de `planes.json`
- ¿Qué lección repetida pasa a regla? — la de más repeticiones (recomendada) | otra de la lista | ninguna por ahora
- ¿Qué regla sale de la doc viva a cambio? (sólo si el proyecto declara un tope de esa doc y se llegó; en REGLAS.md queda como historia) — la más vieja, R-NNN más bajo (recomendada) | otra que elijas | ninguna: subo el tope de la doc viva (Claude cambia el número de `Tope de la doc viva: <N> líneas` en REGLAS.md con el OK de la persona, que dice el número)
