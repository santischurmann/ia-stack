# Fuentes de F3

F3 es la etapa del plan de mejoras de IA Stack: seguridad base, dependencias, lección → regla y roles por área.

Ideas que IA Stack tomó de repositorios públicos, con su licencia y el archivo donde quedaron. De
cada fuente se tomó la idea; el texto y el código son propios. Un repositorio sin licencia sólo
aporta la idea.
`tests/fuentes.test.mjs` comprueba que cada archivo exista y que cada licencia sea MIT, Apache-2.0
o «solo idea (sin licencia)».

| Idea | Fuente | Licencia | Archivo de ia-stack |
|---|---|---|---|
| SCA nativo con `npm audit`; sin red no es verde | https://github.com/Hainrixz/cyber-neo | MIT | `scripts/verify-deps.mjs` |
| Escanear el historial del rango que se va a pushear | https://github.com/mukul975/Anthropic-Cybersecurity-Skills | Apache-2.0 | `scripts/verify-security-baseline.mjs` |
| Integridad del lockfile (ausente, ignorado o instalación sin `ci`) | https://github.com/Hainrixz/cyber-neo | MIT | `scripts/verify-security-baseline.mjs` |
| Manifiestos riesgosos (scripts de instalación, dependencias sin versión fija) | https://github.com/cloudflare/security-audit-skill | MIT | `scripts/verify-security-baseline.mjs` |
| Más formatos de secreto de proveedores | https://github.com/Hainrixz/cyber-neo | MIT | `scripts/verify-security-baseline.mjs` |
| Secretos expuestos al cliente por un prefijo público | https://github.com/msitarzewski/agency-agents | MIT | `scripts/verify-security-baseline.mjs` |
| Lección repetida → regla `R-NNN` con Herida, Texto, Detector y Sabotaje | https://github.com/nahuelangeles/laboratorio | solo idea (sin licencia) | `scripts/leccion.mjs`, `scripts/verify-lessons.mjs`, `contracts/lecciones.schema.json`, `templates/estado/REGLAS.md` |
| Catálogo de roles por área (una sesión «senior experta en …» por especialidad) | https://github.com/msitarzewski/agency-agents | MIT | `contracts/sesiones.json` |
| Tope de intentos por área con reporte de escalada | https://github.com/msitarzewski/agency-agents | MIT | `contracts/sesiones.json`, `skills/encargo.md` |
| Checklist y herramientas (modo y permiso) por área | https://github.com/nahuelangeles/laboratorio | solo idea (sin licencia) | `contracts/sesiones.json`, `skills/encargo.md` |
