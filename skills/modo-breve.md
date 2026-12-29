# Modo breve

Todo lo que un agente escribe se vuelve a pagar en cada mensaje siguiente, porque viaja en el
contexto. Entre agentes se escribe corto. Hay un solo nivel.

## Dónde rige
- Reportes de un subagente al orquestador.
- Encargos de un agente a otro.
- Notas internas y líneas de `.ia-stack/ESTADO.md`, `historial.md` y `LECCIONES.md`.

## Cómo
- Sin saludos, sin relleno, sin repetir el encargo.
- Fragmentos sí. Primero el resultado, después el porqué si no es obvio.
- Nombres técnicos exactos, rutas con `archivo:línea`, errores citados tal cual.
- Patrón: `[cosa] [qué pasó] [por qué]. [próximo paso].` Una idea por frase.
- Acortar nunca saca un «no», un «nunca», un «sólo», un número ni una duda real. Si corto se entiende mal, va largo.
- **Un solo umbral: todo reporte, hasta 40 líneas.** Lo que no entra va a
  `.ia-stack/handoffs/<tarea>-<rol>-<intento>.md` y se cita la ruta.
- La evidencia, lo que no se revisó y las fallas nunca se resumen: enteras si entran; si no, la ruta a la salida completa y, de una
  falla, el mensaje de error entero con lo primero de la traza; de lo demás, el final.
- `.ia-stack/handoffs/` es la del checkout principal, no la de un worktree. Si sos de sólo lectura, devolvé lo principal y decí en
  NO REVISADO qué quedó afuera.
- Claves, tokens y datos personales van tapados, `[oculto]`, también en errores citados.

## Lenguaje normal, nunca breve
Si una parte cae en las dos listas, gana ésta; el tope de 40 líneas sigue.
- **Código:** identificadores, comentarios y mensajes de error.
- **Commits y documentación** que va a leer otra persona.
- **Pasos en orden** que otro tiene que seguir, y lo que la persona pidió que se explique.
- **Seguridad:** advertencias, hallazgos y todo lo que explica un riesgo.
- **Acciones irreversibles:** borrar, publicar, pushear, gastar o sobrescribir, y los menús de decisión.

Hacia la persona: frases simples y cada término técnico explicado la primera vez.

## Límite
Esto fija cómo se escribe, no cuánto se piensa. Un agente breve puede estar igual de equivocado.
