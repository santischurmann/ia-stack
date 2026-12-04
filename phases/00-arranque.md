# Fase 0 · Arranque

## Para qué
Saber dónde estás antes de hacer nada: en qué fase quedó el trabajo, cuánto cupo hay y qué
sesiones quedaron colgadas.

Glosario: cupo = uso que queda del plan; huérfana = sesión cuya tarea terminó o ya no está en la cola; tamaño = chico, medio o grande;
lección = nota en `LECCIONES.md` de una escalada o un retrabajo; regla = instrucción fija del protocolo (`SKILL.md`).
No hay un número tope de reglas: el protocolo tiene tope de líneas, así que para sumar una regla hay que sacar otra.

## Entra
- `.ia-stack/ESTADO.md`, si el proyecto ya corrió el método.
- Nada más. No leas las otras fases todavía.

## Pasos
Los pasos los corre Claude; vos sólo aprobás lo que te pregunta. Al abrir la sesión, el hook
`inicio.mjs` ya cargó el protocolo, `ESTADO.md` y la fase en curso. Rutas: `.ia-stack/runtime/...`
en tu proyecto; `scripts/...` sólo si trabajás dentro del repo de IA Stack.

### Antes:
Si la PC se duerme, la sesión se corta a mitad del trabajo. Para evitarlo, prendé «mantener la PC
activa» (keep awake) o «Remote Control» en la configuración de la app de Claude (Code), pestaña Code
de la app de escritorio. Claude también puede prenderlas con sus herramientas si la persona lo aprueba.

1. Claude corre: `node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote --sesiones '[{id,tarea}]'`
   (`keep-awake` en vez de `remote` si está esa). Sin una de las dos prendida,
   el script se frena y avisa, también en proyecto nuevo. `--sesiones` es la lista de sesiones de la app que Claude
   arma; sin `--sesiones` no se detecta ninguna huérfana. Opcionales: `--ventana <pct>` y
   `--semana <pct>`, el porcentaje de uso que muestra la app (Claude lo lee con `get_usage`).
2. Si no hay `.ia-stack/ESTADO.md`, o está la plantilla sin llenar (cuenta como proyecto nuevo),
   copiá `.ia-stack/runtime/templates/estado/` a `.ia-stack/`. Si además el cupo es «desconocido» y
   no hay `.ia-stack/plan.json`, preguntá el plan una vez (`.ia-stack/runtime/contracts/planes.json`
   lista las opciones) y guardalo. El cupo no se estima nunca.
3. Si el script avisa huérfanas, archivalas desde la lista de sesiones de la app; si no hay
   forma, cerrá esa sesión. Las «en pausa» no se tocan.
4. Claude corre: `node .ia-stack/runtime/scripts/leccion.mjs repetidas --dias 30`. Si hay,
   preguntale a la persona cuál pasa a regla y qué regla sale a cambio. Es el único lugar donde se muestran.
5. Claude corre: `node .ia-stack/runtime/scripts/metricas.mjs bloque --fase 0 --modelo <modelo>` y le dice
   a la persona en una línea dónde quedó el trabajo y cuál es el paso siguiente.

## Entrega
El script imprime hasta 5 líneas: fase y tamaño, tareas en curso y pendientes, cupo, avisos y
huérfanas (en proyecto nuevo, una sola: «proyecto nuevo: empezá por la fase 1»).
Al final, el paso siguiente lo agrega Claude. No se escribe ningún documento.

## Gate
El control obligatorio n.º 6, cupo y contexto (lista de controles: `SKILL.md` § Gates):
el hook UserPromptSubmit que deja `ventana.mjs` corre `context-guard.mjs` con cada mensaje y
avisa al 70 % del tope de mensajes (orquestador 120K, sesión anidada 60K). Al 85 % de la ventana de 5 h
se frena todo lo que no sea la tarea en curso.

## Modelo
Script. Si hay que leer algo a mano, nivel barato.

## Preguntas
- ¿Cuál es tu plan de Claude? (sólo si el cupo es «desconocido» y no hay `plan.json`) — el que figura en la app (recomendada) | otro de `planes.json`
- ¿Qué lección repetida pasa a regla? — la de más repeticiones (recomendada) | otra de la lista | ninguna por ahora
- ¿Qué regla sale a cambio? — la menos usada (recomendada) | otra que elijas
