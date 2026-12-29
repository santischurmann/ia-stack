# Fase 3 · Research

## Para qué
Saber qué hay hecho, qué se considera buena práctica y qué versiones de tecnología se pueden
usar hoy sin romper nada.

## Entra
- `docs/pedido.md` y, en tamaño grande, `docs/caio.md`.
- En chico no corre. En tamaño medio corre sólo el radar de versiones (pasos 3 a 8), y `docs/research.md` lleva sólo
  la sección «stack y versiones». En un proyecto existente se mantiene el stack; el radar sólo mira las dependencias nuevas o a subir
  (en el paso 4 no se elige tipo ni stack de cero). Acá proyecto nuevo = sin código previo (no el «proyecto nuevo» de la fase 0, que es sin `ESTADO.md` y puede tener código).

## Pasos
Rutas: `scripts/...` en el repo (en un proyecto instalado: `.ia-stack/runtime/scripts/...`), y lo mismo `skills/`, `templates/` y `contracts/`. Donde va la ruta instalada, en el repo se saca `.ia-stack/runtime/`: el check de la matriz en el repo es `node scripts/verify-stack-matrix.mjs check contracts/stack-matrix.json`.
1. Sólo grande: buscá de 3 a 5 competidores o productos parecidos. Por cada uno: qué hace bien, qué
   le falta y la fuente con su fecha.
2. Sólo grande: buscá las mejores prácticas del tipo de producto. Cada afirmación lleva su fuente.
   Sin fuente, se marca como hipótesis.
3. Corré siempre `node .ia-stack/runtime/scripts/verify-stack-matrix.mjs check .ia-stack/runtime/contracts/stack-matrix.json`, antes de recomendar (lee también `contracts/free-tier-limits.json` del runtime y frena si la captura de algún plan gratuito pasó el `max_age_days` del contrato).
   `VACÍO` (exit 0) no es verde: revisá la ruta. Captura vencida: exit 1 con `REJECTED: <servicio>: la captura tiene N dias y el período declarado es 90`.
   Los datos de precios y límites viven en el repo de IA Stack, no en el proyecto. Salida: (a) actualizar la captura en el repo de IA Stack y reinstalar el runtime: la hace la persona en el repo de IA Stack;
   después, desde ese repo, `./scripts/install.sh --project <proyecto>` (PowerShell: `.\scripts\install.ps1 -ProjectDir <proyecto>`, ver INSTALL.md),
   o (b) la persona decide seguir con el dato vencido, anotado en `docs/research.md` con la fecha de captura. El agente no edita `free-tier-limits.json` del runtime instalado. El «actualizá captured_at» del mensaje es para la persona, en el repo de IA Stack (salida a).
4. Elegí el tipo de producto en `.ia-stack/runtime/skills/stack.md` (datos en `contracts/stack-matrix.json`).
   Presentá el recomendado y las alternativas con su «cuándo». En existente, anotá el stack actual en `docs/research.md`. Si el tipo es «H» (Otro) o no tiene fila, la fila nueva va en
   `contracts/stack-matrix.json` del repo de IA Stack, no en el proyecto; mientras tanto, fuente y fecha en `docs/research.md`.
5. Consultá las versiones: `node scripts/radar-stack.mjs npm:<paquete> pypi:<paquete> ...`. Devuelve
   la última versión estable (sin prerelease, retirada ni de menos de 14 días); la compatibilidad con el resto del conjunto la decide el agente de la fase 3 y la anota en `docs/research.md`; el script no la verifica. Si el radar no responde, anotá «no verificado»: no
   escribas una versión de memoria. La compatibilidad entre piezas la verifica el research (fase 3) leyendo la documentación oficial y queda anotada en `docs/research.md`; no es un gate.
6. Escribí `docs/research.md` con `templates/research.md`.
7. Pedí la aprobación 2: que la persona escriba **«apruebo research v1»**. En grande cubre
   diagnóstico, research y stack; en medio, «stack y versiones». Sin hook:
   `node scripts/aprobar.mjs registrar --tipo research --pieza <slug>-research --ref v1 --texto "<lo que escribió>"`.
8. Al terminar, reemplazá la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente del recorrido. Después, commit de la fase (`node scripts/cerrar-fase.mjs --fase 3`) y seguí con esa fase sin preguntar (`skills/modo-continuo.md`).

## Entrega
`docs/research.md`: competidores, prácticas, stack con versiones fijadas y fecha del radar
(en medio, sólo el stack y las versiones).

## Gate
Gate 7 (versiones estables y compatibles): `node .ia-stack/runtime/scripts/verify-stack-matrix.mjs check .ia-stack/runtime/contracts/stack-matrix.json` (`VACÍO` (exit 0) no es verde: revisá la ruta). El script sólo comprueba que cada dato esté escrito y fechado; pese al nombre, la compatibilidad la decide el agente de la fase 3 y la anota en `docs/research.md`: el script no la verifica.
Si la persona eligió la salida (b) del paso 3, anotada en `docs/research.md`, el exit 1 por captura vencida no frena (el gate 7 no es protegido). Más la aprobación 2.

## Modelo
Script para el radar. Nivel barato para leer y resumir fuentes.

## Preguntas
- ¿Qué tipo de producto y stack usamos? (sólo en proyecto nuevo, sin código previo; stack = lenguajes y servicios con que se construye) — el recomendado de `skills/stack.md` (recomendada) | una de las alternativas
- ¿Aprobás el research? — apruebo research v1 (recomendada) | cambios puntuales que te digo
