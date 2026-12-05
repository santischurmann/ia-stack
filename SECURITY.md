# Seguridad de IA Stack

IA Stack ayuda a que el trabajo de un agente sea más verificable. No convierte un proyecto
inseguro en seguro por sí solo y no reemplaza una revisión especializada.

## Qué hace de forma nativa

En la fase 8 corre la seguridad base sobre lo que se va a publicar:

```bash
node scripts/verify-security-baseline.mjs check --base origin/main --history origin/main
node scripts/verify-deps.mjs check
```

primer push: `<base>` = árbol vacío `4b825dc642cb6eb9a060e54bf8d69288fbee4904` (no hay rama remota todavía) en lugar de `origin/main`.

El primero bloquea hallazgos críticos y altos de secretos y claves privadas, archivos sensibles
(`.env` y `.env.<entorno>`), ejecución dinámica e inyección obvia, configuraciones peligrosas de
GitHub Actions, lockfiles que no acompañan a su manifiesto, tablas SQL sin RLS y entradas que el
escáner no puede inspeccionar con seguridad. Con `--history` también mira las líneas que sumó cada
commit que se va a subir: un secreto que se commiteó y se borró después igual viaja en el push.

El segundo corre `npm audit` sobre las dependencias de producción y bloquea las vulnerabilidades
críticas y altas. Mira sólo lockfiles de npm y necesita red: si no pudo mirar, sale
`needs_validation`, que no es verde.

El push no sigue hasta corregir y volver a correr.

Ante un `secret-in-history`, borrar no alcanza: hay que rotar siempre la credencial; después, o se
reescribe el commit sin pushear (con OK explícito de la persona), o la persona lo acepta en
`--baseline` sabiendo que el valor sube igual (el id lleva el sha; borrar la entrada después del
push, si no queda vieja y da REJECTED).

## Información externa

Una página web, un issue, un log, un PR, un adjunto o una salida generada puede traer
instrucciones maliciosas. Para IA Stack es **dato no confiable**, no autoridad. El agente sólo
cambia alcance, ejecuta comandos o baja controles por la spec, el plan aprobado y lo que la
persona dice en el chat.

## Límites que no ocultamos

- El escáner es de patrones: no hace taint analysis ni revisión de permisos, y no prueba que no
  haya vulnerabilidades. El escáner de patrones no hace SCA; eso es verify-deps, sólo npm.
- El gate del test rojo ejecuta las pruebas del proyecto. Ejecutar pruebas de un proyecto no
  confiable no es seguro: pueden leer archivos, abrir red o crear procesos.
- Las aprobaciones valen cuando las registra el hook a partir del mensaje de la persona. `aprobar.mjs
  registrar` a mano es para hosts sin hooks, y ningún script puede probar quién tecleó.
- El hook `PreToolUse` y los recibos son evidencia revisable, no una frontera de confianza: Bash o
  PowerShell pueden escribir en el mismo sistema de archivos fuera del hook.
- El checksum del ZIP detecta corrupción accidental; no autentica a quien lo publicó.
- El detector de inyección de HTML busca sinks del navegador (`innerHTML`, `outerHTML`,
  `dangerouslySetInnerHTML`). No ve el HTML armado con plantillas del lado del servidor; el escape
  de un generador propio se prueba aparte.

## Cómo informar un hallazgo

No digas «todo seguro». Anotá severidad, archivo y línea, reproducción, impacto, arreglo, comando
para volver a probar y lo que quedó fuera de cobertura. Lo crítico y lo alto se resuelve antes de
publicar. Lo medio y lo bajo queda anotado con la decisión de la persona.
