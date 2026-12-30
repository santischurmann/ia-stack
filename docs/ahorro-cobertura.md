# Cobertura del ahorro de tokens

Qué función de cada proyecto quedó dentro de IA Stack, revisada el 29-12-2026 leyendo su código. IA
Stack no descarga ni ejecuta esos proyectos: los programas están en `scripts/` y las reglas en `skills/`. El texto y el código son propios.

## Créditos
- **Token Architect**, obra original de Enrique Rocha (@soyenriquerocha), licencia MIT: https://github.com/soyenriquerocha/token-architect (versión `359c0df`)
- **Caveman**, de Julius Brussee, Apache-2.0 (MIT antes de la 3.0): https://github.com/juliusbrussee/caveman (versión `95227c7`)
- **Ponytail**, de Dietrich Gebert, MIT: https://github.com/dietrichgebert/ponytail (versión `c018488`)

IA Stack no está afiliado a ellos ni lo respaldan. Las fases y los handoffs (notas de traspaso entre sesiones) están en `SKILL.md`; una ola es un
lanzamiento de hasta 4 agentes, más 1 de control al revisar (`skills/ultracode.md`).

## Token Architect

| Función | En IA Stack | Estado |
|---|---|---|
| empezar | la fase 0 y `mapa.mjs`, sin entrevista aparte | completa por otro camino |
| crear-buscadores (donde, texto, simbolo) | `scripts/mapa.mjs` | completa |
| mapa-del-proyecto y lista NO ABRIR | `mapa.mjs zonas` | completa; se calcula en el momento, no se guarda |
| indice-al-dia | no hace falta: se lee git en vivo, no hay índice que envejezca | reemplazada |
| carpeta-de-documentos | `mapa.mjs esquema` y `mapa.mjs leer` | parcial: Word, Excel, PowerPoint, CSV y JSON; de un PDF, sólo sus datos generales |
| regla-del-mapa | principio 1 de `SKILL.md` y `skills/ahorro.md` | completa como instrucción |
| guardia que bloquea lecturas | no se incluye | es un control que corre en cada lectura; se eligió la instrucción |
| salida-corta | `scripts/salida-corta.mjs` | completa; además tapa claves |
| arranque-ligero | `scripts/medir-contexto.mjs` y `scripts/comprimir.mjs` | completa |
| radiografia | `mapa.mjs zonas` y los avisos de `medir-contexto.mjs` | parcial: no busca datos personales |
| rastro-de-lecturas | `scripts/rastro.mjs sesiones` | completa para Claude Code, menos imágenes, que no tienen texto para medir |
| antes-y-despues | `scripts/rastro.mjs comparar` | completa; pesa cada modelo por su precio relativo; las corridas las hace la persona |
| evolucionar | `rastro.mjs` y `leccion.mjs` | completa por otro camino |
| cerrar-sesion | `.ia-stack/ESTADO.md` y los handoffs | ya estaba |
| exportar | el instalador deja todo dentro del proyecto | ya estaba |
| revisar-lsp | una regla en `skills/ahorro.md` | parcial: no detecta ni instala servidores |
| explorador, cartografo, podador y revisor | `ia-lector` e `ia-revisor`; el mapa lo hace `mapa.mjs` y la poda la comprueba `comprimir.mjs` | completa por otro camino |

## Caveman

| Función | En IA Stack | Estado |
|---|---|---|
| caveman, niveles de escritura breve | `skills/modo-breve.md`, un solo nivel | parcial: sin niveles para elegir, y sólo entre agentes; a la persona se le habla normal |
| ultracave y megacave (chino clásico) | no se incluyen | recortan tanto que se pierde claridad |
| caveman-compress | `scripts/comprimir.mjs` | completa; comprueba reglas perdidas y no manda el texto a otro servicio |
| caveman-commit | la regla de commits del protocolo | sin mensaje comprimido, a propósito |
| caveman-review | `skills/tdd.md` § Revisar un diff | completa |
| caveman-stats | `scripts/rastro.mjs` | completa para Claude Code |
| caveman-learn | `rastro.mjs`, `leccion.mjs` | completa; cada cambio lo aprueba la persona |
| caveman-explore, cavecrew | `contracts/agentes.json` y `scripts/agentes.mjs` | completa |
| investigate-first, surgical-patch, verify-and-stop | `skills/ahorro.md` § Al trabajar | completa como instrucción |
| lean-build, safe-refactor | `skills/tdd.md` § La escalera, y la suite antes y después | completa como instrucción |
| migration | la fase 7 y el rol de datos, con vuelta atrás probada | ya estaba |
| esfuerzo automático | no se incluye | el esfuerzo de IA Stack es fijo, `medium` |
| proxy que comprime cada pedido, motor propio | no se incluye | pide instalar un programa por el que pasa toda la conversación |
| discover, setup, manage, optimize, evidence-review | no se incluyen | son de su servicio en la nube y piden una cuenta |

## Ponytail

| Función | En IA Stack | Estado |
|---|---|---|
| ponytail, el cambio mínimo que resuelve | `skills/tdd.md` § La escalera | completa |
| ponytail-review | `skills/tdd.md` § Revisar un diff y `enjambre.mjs revisar` | completa |
| ponytail-audit | `enjambre.mjs revisar --base todo` | completa, en tandas de 4 lotes |
| ponytail-debt | `scripts/atajos.mjs` | completa; también lee sus comentarios |
| ponytail-gain | `scripts/rastro.mjs comparar` | mide lo tuyo en vez de mostrar cifras ajenas |
| ponytail-task-to-pr | las fases 7 y 8 | parcial: revisa hasta una ronda limpia, pero no abre el pull request |
| paneles y barra de estado | no se incluyen | muestran información, no cambian lo que se gasta |

## Ultracode

| Qué | Dónde |
|---|---|
| Elegir sin IA qué va en paralelo, con qué modelo y qué no conviene | `scripts/enjambre.mjs` |
| Un flujo fijo: hasta 4 agentes por ola, más 1 de control al revisar, un intento cada uno | `scripts/enjambre-flujo.js` |
| Agentes que arrancan con pocas herramientas | `contracts/agentes.json` |
| Qué manda cuando el programa pide gastar sin límite | `skills/ultracode.md` |

## Límites
- Las instrucciones dependen de que el agente las siga, y los scripts de que los corra; una vez corridos, su resultado no depende de él.
- Los topes cuentan agentes, no tokens.
- `rastro.mjs` sólo lee los registros de Claude Code.
- Cuánto se ahorra depende del proyecto: se mide con `rastro.mjs comparar`, no se promete.
