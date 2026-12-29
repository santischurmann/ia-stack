# Modo continuo

Un pedido alcanza: `/ia-stack` y la tarea. Desde ahí el trabajo avanza solo, de fase en fase, hasta terminar.
La persona no tiene que escribir otros comandos ni decir «seguí».

## El loop
1. Leé `.ia-stack/ESTADO.md` y sólo la fase en curso.
2. Hacé sus pasos y corré su gate. Rojo: corregí y repetí (Escalada en `SKILL.md`).
3. Verde: pasá `## Fase` de `ESTADO.md` a la fase siguiente del recorrido y hacé el commit de la fase.
4. Volvé al paso 1 en el mismo turno, sin preguntar «¿sigo?» ni cerrar con un resumen parcial.

Termina cuando la fase 9 cierra. Antes de eso sólo lo frenan una pregunta de la lista de abajo, el cupo (85 %)
o el relevo de contexto (`SKILL.md`); en esos dos casos `ESTADO.md` queda listo y la sesión siguiente retoma el loop.

## Cuándo se pregunta
- Las preguntas de `## Preguntas` de la fase, en una sola tanda, y las aprobaciones 1 a 4.
- Un cambio de alcance, un conflicto entre lo pedido y lo que hay, o dos caminos con resultados distintos.
- Una acción reservada: push, merge, deploy, pago, instalar software o una skill, usar credenciales, tocar la configuración
  global, borrar algo sin respaldo, trading.
- Falló el nivel fuerte: mostrá qué se probó y por qué falló cada vez. No hay otro intento sin una decisión.

No se pregunta lo que se puede leer o medir, ni el modelo, ni el esfuerzo. Mientras una pregunta espera, seguí con lo que
no dependa de la respuesta.

## Cómo se pregunta
Siempre con opciones, nunca una pregunta abierta para una decisión del protocolo:
- **Con selector** (`AskUserQuestion` en Claude Code): 2 a 4 opciones, la recomendada primero y marcada «(recomendada)», cada
  una con su consecuencia en una línea. Hasta 4 preguntas por tanda. El selector suma solo «Otra».
- **Sin selector** (otro host): una lista, no un bloque de código, y se espera la respuesta:
  - **A)** opción — consecuencia — *(recomendada)*
  - **B)** opción — consecuencia

La pregunta se entiende sola: dice qué se encontró y qué cambia según la respuesta. Un cierre del selector sin elegir o
sin respuesta no es aprobación: no se registra y no se avanza por ese camino.

**Aprobaciones 1 a 4.** La primera opción es la frase exacta (`apruebo pedido v1`). El hook sólo ve lo escrito en el chat: si la
persona la eligió en el selector, registrala con `node scripts/aprobar.mjs registrar --tipo <tipo> --pieza <slug>-<tipo> --ref v<N>
--texto "<opción elegida>"`. Si la escribió, ya la registró el hook: no la dupliques.
**Producción.** `apruebo produccion <sha>` se escribe en el chat; no se ofrece como opción para que un clic no publique.

## Commit de la fase
- Fases 1 a 7: `node scripts/cerrar-fase.mjs --fase <N> [--rutas <a,b>]` (instalado: `.ia-stack/runtime/scripts/...`).
  Toma los documentos del método que cambiaron; lo demás de la fase (hoja de marca, preview) va en `--rutas`, archivo por archivo.
- Fase 7: además, un commit por tarea (`skills/tdd.md`). Fases 0, 8 y 9: su propio commit, descripto en la fase.
- Nunca entra un cambio ajeno, nunca se hace push: se publica una vez, al final (fase 8). `VACÍO` es válido.

Límite: ningún script prueba que la persona haya elegido una opción; registrar una elección que nadie hizo es una falta grave.
