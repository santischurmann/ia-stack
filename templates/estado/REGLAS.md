# Reglas

Una regla por lección que se repitió, escrita con `scripts/leccion.mjs promover`. Nunca se borra ni
se renumera una regla: si deja de valer, sale de la doc viva (CLAUDE.md o AGENTS.md) y acá queda como historia. Formato validado por `scripts/verify-lessons.mjs check-reglas`: un encabezado
por regla con su ID (R-001, R-002…) y la fecha, y cuatro campos: Herida (qué pasó), Texto (la regla
que va a la doc viva), Detector (el script, test o grep que la hace cumplir, o «manual»; un grep nombra un archivo con extensión, p. ej. `grep -n x src/app.ts`) y Sabotaje
(el cambio que la rompería y que el detector tiene que atrapar). Claude redacta los cuatro campos y la persona los aprueba.
El tope de la doc viva es opcional: si el proyecto lo quiere, lo declara acá, antes del primer `## R-`, con una línea `Tope de la doc viva: <N> líneas` (con <N> reemplazado por un número); sin esa línea no hay tope. La Herida empieza con la Causa de la lección, tal cual la mostró `repetidas`.
