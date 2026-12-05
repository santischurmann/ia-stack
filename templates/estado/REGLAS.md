# Reglas

Una regla por lección que se repitió, escrita con `scripts/leccion.mjs promover`. Nunca se borra ni
se renumera una regla: si deja de valer, sale de la doc viva (CLAUDE.md o AGENTS.md) y acá queda como historia. Formato validado por `scripts/verify-lessons.mjs check-reglas`: un encabezado
por regla con su ID (R-001, R-002…) y la fecha, y cuatro campos: Herida (qué pasó), Texto (la regla
que va a la doc viva), Detector (el script, test o grep que la hace cumplir, o «manual») y Sabotaje
(el cambio que la rompería y que el detector tiene que atrapar). Claude redacta los cuatro campos y la persona los aprueba.
