# Ahorro de tokens

Lo que más suele gastar es lo que el agente lee, porque se vuelve a pagar en cada turno. El orden es
siempre el mismo: **leer menos, menos turnos, escribir menos código, hablar menos**. Nunca se ahorra en pruebas,
evidencia, seguridad ni en lo que la persona pidió.

Rutas: en un proyecto instalado, `scripts/...` es `.ia-stack/runtime/scripts/...`.

## Antes de leer, preguntale a un script

| Necesito | Comando |
|---|---|
| ubicarme en un proyecto | `node scripts/mapa.mjs zonas` |
| dónde se define algo y quién lo usa | `node scripts/mapa.mjs simbolo <nombre>` |
| dónde se habla de un tema | `node scripts/mapa.mjs donde <palabras>` |
| un texto exacto | `node scripts/mapa.mjs texto <literal>` |
| qué tiene un archivo grande, un JSON, un Word, un Excel | `node scripts/mapa.mjs esquema <archivo>` |
| sólo unos párrafos de un Word o PowerPoint | `node scripts/mapa.mjs leer <archivo> 10-20` |
| correr pruebas, build o cualquier comando ruidoso | `node scripts/salida-corta.mjs -- <comando>` |
| saber qué nivel de modelo lleva una tarea | `node scripts/clasificar-tarea.mjs "<tarea>"` |

`salida-corta` conserva el código de salida, tapa claves y dice dónde quedó la salida completa: esa es la evidencia.
`clasificar-tarea` contesta también `antes`: el script que conviene probar sin gastar IA.

## Al leer
- Ubicá primero, abrí después y sólo el rango. Lo que `zonas` lista en «no abrir entero» no se abre entero.
- Un archivo ya leído y que no cambió no se relee mientras siga en el contexto; si la sesión se compactó, sólo el rango que haga falta.
- «Sin resultados» no prueba que algo no exista: probá otro nombre antes de afirmarlo.
- Si el host ofrece servidor de lenguaje (definición, referencias), usalo antes que buscar texto.
- Un PDF largo se pide por páginas.

## Al trabajar
- Entendé antes de tocar: reproducí, ubicá la causa, recién ahí editá. Un arreglo a ciegas se paga dos veces.
- Juntá en un solo mensaje las consultas que no dependen entre sí. Cada turno relee todo el contexto.
- El cambio más chico que resuelve (`skills/tdd.md`, «La escalera»). No reescribas un archivo entero para cambiar tres líneas.
- Verificá lo que cambiaste y pará: no repitas una comprobación que ya pasó si nada cambió.
- No esperes un proceso preguntando a cada rato: que avise al terminar.

## Al delegar
- Un subagente paga su arranque antes de leer. Usá los livianos: `ia-lector`, `ia-investigador`, `ia-constructor`,
  `ia-revisor` (`contracts/agentes.json`); con pocas herramientas arrancan con menos que uno general (medilo con `rastro.mjs`).
- Algo que son dos comandos no se delega. Varias tareas en paralelo: `skills/ultracode.md`.
- Pasá rutas, no contenido pegado. Modelo y esfuerzo, siempre explícitos.

## El arranque y la caché
- `node scripts/medir-contexto.mjs` dice cuánto cuesta abrir una sesión y avisa instrucciones largas, con caracteres
  invisibles o skills repetidas. Apagá los conectores que el proyecto no usa.
- Un `CLAUDE.md` largo se acorta con `node scripts/comprimir.mjs check <original> <corto>`: comprueba que no se perdió ninguna
  regla con forma reconocible. Mostrale el diff a la persona y recién con su sí corré `node scripts/comprimir.mjs aplicar <original> <corto>`, que guarda el original.
- No cambies instrucciones, herramientas ni modelo a mitad de una sesión: se vuelve a pagar todo lo ya leído. Subir o bajar de nivel se
  hace en un subagente o en una sesión nueva.
- Al cambiar de tema, sesión nueva con el estado guardado (`SKILL.md` § Estado y sesiones).

## Medir, no prometer
- `node scripts/rastro.mjs` muestra por sesión el arranque, los tokens por modelo, las relecturas y los comandos ruidosos. Lo que se repite
  en dos sesiones se le propone a la persona como regla (`SKILL.md` § Automejora).
- Para saber si un cambio ahorra: la misma tarea tres veces antes y tres después, con el mismo modelo, y `node scripts/rastro.mjs
  comparar --antes <ids> --despues <ids>`. Si los rangos se pisan, no hay ahorro que contar. Un cambio hecho sólo para
  ahorrar y que no baja el gasto se saca. Medir también cuesta: sólo para lo que se va a reusar, con una tarea chica.
- Nunca digas un porcentaje de ahorro que no salga de ahí.

Las ideas vienen de Token Architect, Caveman y Ponytail, con texto y código propios. El detalle está en `docs/ahorro-cobertura.md`, en el repositorio de IA Stack.
