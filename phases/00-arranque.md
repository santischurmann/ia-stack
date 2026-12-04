# Fase 0 · Arranque

## Para qué
Saber dónde estás antes de hacer nada: en qué fase quedó el trabajo, cuánto cupo hay y qué
sesiones quedaron colgadas.

Glosario: cupo = uso que queda del plan; huérfana = sesión cuya tarea terminó o ya no está en la cola; tamaño = chico, medio o grande.

## Entra
- `.ia-stack/ESTADO.md`, si el proyecto ya corrió el método.
- Nada más. No leas las otras fases todavía.

## Pasos
Al abrir la sesión, el hook `inicio.mjs` ya cargó el protocolo, `ESTADO.md` y la fase en curso.
Claude corre `arranque.mjs`; vos sólo aprobás prender Remote Control o «mantener la PC activa».

1. Corré `node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote` (o `keep-awake` o
   `ninguna`; opcionales `--ventana <pct>` y `--semana <pct>`).
   `scripts/...` sirve sólo desde el clon del paquete. Lee `ESTADO.md`, el cupo y las sesiones huérfanas, y te devuelve 5 líneas.
   Para qué: si la PC se duerme, la sesión se corta a mitad del trabajo. Las dos opciones están en
   la configuración de la app de Claude (Code), en la pestaña Code de la app de escritorio:
   «mantener la PC activa» (keep awake) y «Remote Control». La IA también puede prenderlas sola
   con sus herramientas de la app (pedir mantener activa o activar Remote Control)
   si la persona lo aprueba. `--sesion-activa` dice cuál está prendida. Sin ella o con `ninguna`
   el script se frena y avisa, también en proyecto nuevo: pedí que prendan una y volvé a correrlo.
   `--ventana` y `--semana` son el porcentaje de uso que muestra la app (la IA lo lee con
   `get_usage`); si no lo muestra, se omiten.
2. Si no hay `.ia-stack/ESTADO.md`, es un proyecto nuevo: copiá `templates/estado/` a `.ia-stack/`.
   Si además el cupo es «desconocido» y no hay `.ia-stack/plan.json`, preguntá el plan una vez
   (`contracts/planes.json` lista las opciones) y guardalo. El cupo no se estima nunca.
3. Si el script avisa huérfanas, archivalas desde la lista de sesiones de la app; si no hay
   forma, cerrá esa sesión. Las «en pausa» no se tocan.
4. Mostrá las lecciones repetidas: `node .ia-stack/runtime/scripts/leccion.mjs repetidas --dias 30`. Si hay,
   preguntale a la persona cuál pasa a regla y qué regla sale a cambio. Es el único lugar donde
   se muestran.
5. Anotá el bloque (`node .ia-stack/runtime/scripts/metricas.mjs bloque --fase 0 --modelo <modelo>`) y decile a la
   persona en una línea dónde quedó el trabajo y cuál es el paso siguiente.

## Entrega
5 líneas: fase, tamaño, cupo, huérfanas y paso siguiente. No se escribe ningún documento.

## Gate
El control obligatorio n.º 6 (cupo y contexto): `node scripts/context-guard.mjs` corre como hook del mensaje y avisa al
70 % del contexto. Al 85 % de la ventana de 5 h se frena todo lo que no sea la tarea en curso.

## Modelo
Script. Si hay que leer algo a mano, nivel barato.

## Preguntas
- ¿Cuál es tu plan de Claude? (sólo si el cupo es «desconocido» y no hay `plan.json`) — el que figura en la app (recomendada) | otro de `contracts/planes.json`
- ¿Qué lección repetida pasa a regla? — la de más repeticiones (recomendada) | otra de la lista | ninguna por ahora
- ¿Qué regla sale a cambio? — la menos usada (recomendada) | otra que elijas
