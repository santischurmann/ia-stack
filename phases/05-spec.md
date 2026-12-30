# Fase 5 · Spec

## Para qué
Escribir en una página lo que se va a construir, para que alguien que no vio la conversación
pueda implementarlo.

## Entra
- `docs/pedido.md`, `docs/caio.md` y `docs/research.md` (los que existan).
- `docs/marca.md`, si hay pantallas.
- En tamaño chico esta fase no se recorre.

## Pasos
1. Si la tecnología admite al menos dos caminos razonables, brainstorming
   (`skills/brainstorm-egm.md`): tres alternativas, la persona elige.
2. Escribí `docs/spec.md` con `templates/spec.md`, en una página:
   - qué se construye;
   - qué no se construye;
   - tecnología con versiones fijadas (las del radar, en `docs/research.md`);
   - criterios de aceptación numerados y medibles, los del pedido más los técnicos.
3. Marcala como borrador. No se congela hasta que la persona apruebe el preview (fase 6).
4. Ronda de brainstormings sobre la spec: los 5 pasos de `skills/brainstorm-egm.md`, en nivel fuerte. Al terminar el último de esos 5 (brainstorming final), volcá esa propuesta final en `docs/spec.md`, antes del paso 5 de esta fase.
   EGM = revisión por lectores que no conocen el proyecto.
5. Rondas de EGM. Cada ronda usa 2 lectores de nivel fuerte en tamaño medio o 4 en tamaño grande; cada uno recibe sólo la
   spec. Mínimo 5 rondas; si la quinta trae algo, se sigue hasta una limpia.
6. Resolvé cada hallazgo: aplicalo; sólo se descarta uno falso, con la comprobación en una línea.
7. Registrá cada ronda (en un proyecto instalado: `.ia-stack/runtime/scripts/...`): `node scripts/metricas.mjs egm --pieza spec --lectores <n> --ronda <n>
   --altos <n> --medios <n> --bajos <n>` (todos los hallazgos, salvo los que comprobaste que son falsos).
8. No hay máximo de rondas: si la última trajo algún hallazgo verdadero, resolvelo y corré otra, hasta una con 0 altos, 0 medios y 0 bajos.
9. Actualizá `.ia-stack/ESTADO.md`.
10. Corré el Gate; si pasa, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido. Después, commit de la fase (`node scripts/cerrar-fase.mjs --fase 5`; instalado, con la ruta del paso 7) y seguí con esa fase sin preguntar (`skills/modo-continuo.md`).

## Entrega
`docs/spec.md` en borrador, con la última ronda de EGM limpia.

## Gate
`node scripts/verify-egm-convergencia.mjs check --pieza spec --tamano <medio|grande>` (instalado, con la ruta del paso 7): pasa con 5
rondas o más y la última limpia.

## Modelo
Nivel fuerte para escribirla, para la ronda de brainstormings y para los lectores EGM.

## Preguntas
- ¿Qué hacemos? Las rondas de revisión de la spec siguen encontrando problemas y no alcanza el cupo (las cuenta la IA en `.ia-stack/metricas.jsonl`, con `metricas.mjs egm`; sin respuesta, se sigue al renovarse) — seguir cuando se renueve (recomendada) | achicar el alcance y empezar la revisión de nuevo
