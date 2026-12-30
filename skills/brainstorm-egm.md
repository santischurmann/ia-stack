# Brainstorming y EGM

Rondas nativas, sin plugins, con los encargos de abajo: `ia-revisor` lee y ataca, `ia-lector` propone; los dos en nivel fuerte explícito. En un proyecto instalado, `scripts/...` es `.ia-stack/runtime/scripts/...`.

## Brainstorming simple: abrir antes de elegir

Lo hace la sesión principal, sin subagentes, cuando hay al menos dos opciones razonables: fase 1
(enfoques del pedido), fase 2 (qué automatizar), fase 5 (alternativas de tecnología). Si la decisión
es obvia, se dice en una línea y se sigue.
1. Tres alternativas que difieran de verdad: **mínima**, **equilibrada** y **ambiciosa**.
2. Cada una con costo (tiempo y cupo), riesgo y qué deja afuera.
3. Se marca la recomendada y por qué, en una línea. La persona elige; va a `docs/pedido.md` o a la spec.

## Ronda de brainstormings: 5 pasos fijos

Regla fija. Siempre nivel fuerte (Opus, `medium`), excepción al modelo más barato (el contrato es `contracts/model-routing.json`, § rondas).

**Cuándo:** sola, en las fases de `rondas.fases` del contrato (2, 4 y 5; 7 por cada tarea de alto
requisito o en área de riesgo, según `scripts/clasificar-tarea.mjs`; la 6 corre sólo EGM, de `preview`, y sólo en grande; la 8 corre sólo EGM; la 2 y la 4 corren sólo brainstormings, con `caio` y `marca` como `<pieza>`), al cambiar el propio protocolo y cuando la
persona la pide. Chico no la corre, salvo la de una tarea de alto requisito, la del protocolo y la que pida la persona (un área de riesgo nunca es chico).

**Cómo:** un subagente por paso, en este orden y sin saltear. Cada paso recibe la salida del
anterior; la sesión principal guarda cada salida en `.ia-stack/handoffs/<pieza>-paso-<n>.md`. Los pasos 2 y 4 atacan y no elogian. Se aplica lo hallado; no se resume. Al terminar el 5, la sesión principal pasa esa propuesta al documento, antes del EGM.

```
paso: 1 brainstorming
paso: 2 adversarial
paso: 3 brainstorming
paso: 4 adversarial
paso: 5 brainstorming final
```

**Encargo de cada paso** (se copia y se completa):

```
paso: <n y nombre, de la lista de arriba>
entrada: <ruta del documento, o de la salida del paso anterior en `.ia-stack/handoffs/`; en 3 y 5, dos rutas: la última propuesta y las fallas; nunca pegada>
entrega: <brainstorming: propuesta completa y corregida | adversarial: fallas, una por línea,
         con severidad, lugar y arreglo concreto; sin elogios>
```

## EGM: que lo lea alguien que no sabe nada

Elephant Goldfish Model. El autor (elefante) recuerda todo el contexto y no ve lo que falta en el
papel. Los lectores (goldfish) reciben **sólo el documento**, ya corregido por la ronda anterior.

**Lectores por ronda (`ia-revisor`):** medio 2 (comprensión y alcance; implementación y diseño); grande 4 (uno por
rol); chico (alto requisito, `protocolo` o a pedido; `publicar` no llega a chico), 2. Siempre nuevos en cada ronda.
- **Comprensión:** términos sin explicar, pasos donde no sabría qué hacer, cifras que no cierran.
- **Alcance:** qué sobra, qué se puede fusionar, qué promete de más.
- **Implementación:** decisiones sin definir, criterios que no se pueden medir, dependencias dudosas.
- **Diseño:** contradicciones, huecos donde algo falla sin salida, riesgos de lo que se saca.

**Encargo a cada lector** (se copia tal cual, cambiando rol y rutas; en `publicar`, el diff exportado y
la spec). Si la pieza pasa de 3 rutas, como `protocolo`, va en grupos de hasta 3: un lector por grupo
y rol, todos contados en `--lectores`; la ronda es limpia sólo si lo son todos:

> Leé sólo `<rutas>` (hasta 3). No leas otros archivos. Sos el lector de `<rol>`. Reportá en 25 líneas o
> menos, una por hallazgo: severidad (alta: impide seguir o da un resultado equivocado; media: obliga a adivinar; baja: error menor comprobable), sección, problema y arreglo concreto.
> Sólo fallas reales que harían actuar mal a alguien; sin elogios, gustos de estilo ni mejoras opcionales. Si no hay nada que corregir, decí «LIMPIA».

**Qué hace el autor:** resuelve cada hallazgo. Lo aplica; sólo descarta uno falso, con la comprobación en una línea.

**Cuándo termina**, según la pieza (`rondas.egm` del contrato):

| Pieza | Lectores | Rondas | Converge |
|---|---|---|---|
| `spec`, `plan-<id>`, `publicar`, `protocolo`, `pedido-<id>` (otro documento que la persona pide revisar, p. ej. `pedido-contrato`) | nivel fuerte | mínimo 5 | una ronda limpia: 0 altos, 0 medios y 0 bajos |
| piezas simples (`preview`, sólo en grande) | nivel fuerte | 1 o más | igual: una ronda limpia |

Sin máximo: mientras una ronda traiga algún hallazgo verdadero, se resuelve todo y va otra con lectores nuevos. Nadie acepta una ronda sucia.
El cupo (`SKILL.md` § Cupo) sólo la pausa: al renovarse, se sigue con la ronda que tocaba.

**Registro:** por ronda, `node scripts/metricas.mjs egm --pieza <nombre> --lectores <n> --ronda <n>
--altos <n> --medios <n> --bajos <n>`, contando todos los hallazgos salvo los que se comprobó que son falsos.
Cada cambio nuevo, y una pieza rehecha (cambió su alcance; aplicar hallazgos no la rehace), empieza en `--ronda 1`. Una línea repetida o mal cargada se corrige en `.ia-stack/metricas.jsonl` (borrá la repetida o poné el dato real, nunca menos hallazgos verdaderos).

**Comprobación:** `node scripts/verify-egm-convergencia.mjs check --pieza <nombre> --tamano
<chico|medio|grande>` (el del cambio, también en `protocolo`) lee ese registro; no sabe si el
lector leyó el documento, qué modelo era ni si hubo uno por grupo y rol.
