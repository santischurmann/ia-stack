# Fuentes de F3

F3 es la etapa del plan de mejoras de IA Stack: seguridad base, dependencias, lección → regla y roles por área.

Ideas que IA Stack tomó de repositorios públicos, con su licencia y el archivo donde quedaron. De
cada fuente se tomó la idea; el texto y el código son propios. Un repositorio sin licencia sólo
aporta la idea. Excepción: las reglas de `contracts/auditoria/` están copiadas y convertidas, con sus
avisos en `contracts/auditoria/licencias/` y el detalle en `contracts/auditoria/LEEME.md`.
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
| Lección repetida → regla `R-NNN` con Herida, Texto, Detector y Sabotaje | proyecto privado | solo idea (sin licencia) | `scripts/leccion.mjs`, `scripts/verify-lessons.mjs`, `contracts/lecciones.schema.json`, `templates/estado/REGLAS.md` |
| Catálogo de roles por área (una sesión «senior experta en …» por especialidad) | https://github.com/msitarzewski/agency-agents | MIT | `contracts/sesiones.json` |
| Tope de intentos por área con reporte de escalada | https://github.com/msitarzewski/agency-agents | MIT | `contracts/sesiones.json`, `skills/encargo.md` |
| Checklist y herramientas (modo y permiso) por área | proyecto privado | solo idea (sin licencia) | `contracts/sesiones.json`, `skills/encargo.md` |
| Revisión de sólo lectura con hallazgo, refutación y límites; apertura segura; consulta a OSV | https://github.com/cloudflare/security-audit-skill | MIT | `skills/auditoria-skills.md`, `scripts/auditoria/candidato.mjs`, `scripts/auditoria/dependencias.mjs` |
| Reglas de firma y YARA, tuberías de shell, flujo de datos y contenedores | https://github.com/cisco-ai-defense/skill-scanner | Apache-2.0 | `contracts/auditoria/core.json`, `contracts/auditoria/promptguard.json`, `contracts/auditoria/yara.json`, `scripts/auditoria/reglas.mjs`, `scripts/auditoria/flujo.mjs`, `scripts/auditoria/contenedores.mjs` |
| Reglas de manipulación de agentes (ATR 3.5.6) | https://github.com/Agent-Threat-Rule/agent-threat-rules | MIT | `contracts/auditoria/atr.json` |
| Datos personales, licencias, compatibilidad por programa, texto oculto, MCP y calidad | https://github.com/NVIDIA/SkillEvaluator | Apache-2.0 | `contracts/auditoria/nvidia.json`, `scripts/auditoria/manifiesto.mjs`, `scripts/auditoria/datos.mjs`, `scripts/auditoria/calidad.mjs`, `scripts/auditoria/unicode.mjs` |
| Buscar con un script antes de leer, salida corta, rastro de lecturas y medir antes y después (Token Architect, obra original de Enrique Rocha, @soyenriquerocha) | https://github.com/soyenriquerocha/token-architect | MIT | `scripts/mapa.mjs`, `scripts/salida-corta.mjs`, `scripts/rastro.mjs`, `scripts/medir-contexto.mjs`, `skills/ahorro.md` |
| Acortar instrucciones sin perder reglas, agentes livianos, investigar primero y parar al verificar (Caveman, de Julius Brussee) | https://github.com/juliusbrussee/caveman | Apache-2.0 | `scripts/comprimir.mjs`, `contracts/agentes.json`, `skills/modo-breve.md`, `skills/ahorro.md` |
| El cambio mínimo que resuelve y los atajos anotados (Ponytail, de Dietrich Gebert) | https://github.com/dietrichgebert/ponytail | MIT | `skills/tdd.md`, `scripts/atajos.mjs` |
