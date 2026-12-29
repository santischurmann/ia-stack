# Cobertura de la revisión previa de skills

Qué capacidad de cada proyecto quedó dentro de IA Stack, medida el 29-12-2026. Ningún repositorio se
llama en uso: las reglas están en `contracts/auditoria/` y los programas en `scripts/auditoria/`.

## Comparación por capacidad

| Capacidad | Cloudflare | Cisco | NVIDIA | En IA Stack |
|---|---|---|---|---|
| Lectura sin ejecutar ni seguir enlaces | sí | sí | sí | completa |
| Método de hallazgo, refutación y límites | sí | parcial | no | completa, la hace el agente |
| Reglas de firma (47 propias, 26 de promptguard, 712 de ATR) | no | sí | no | completa: 3.302 expresiones |
| Reglas YARA (27) | no | sí | no | completa, con evaluador propio |
| Texto invisible, letras parecidas, base64 y hexadecimal | no | sí | sí | completa |
| Tuberías de shell y descarga en dos pasos | no | sí | no | completa |
| Flujo de datos en Python y JavaScript | no | sí | parcial | parcial: sin tipos ni ramas, hasta 3 funciones |
| Patrones tipo Bandit y Semgrep | no | no | sí | parcial: los de mayor riesgo |
| Secretos y datos personales | no | parcial | sí | completa para los 25 patrones, más 12 proveedores y entropía |
| ZIP, TAR, GZIP, PDF, macros de Office, pickle | no | sí | no | completa para esos formatos |
| Servidores MCP, hooks y permisos | no | sí | sí | parcial: los riesgos principales |
| Dependencias sin fijar y scripts al instalar | sí | sí | sí | completa |
| Vulnerabilidades conocidas (OSV) | sí | no | parcial | completa, con permiso cada vez |
| Compatibilidad con 7 programas | no | no | sí | completa; lo que depende de la instalación se omite |
| Puntaje de calidad | no | no | sí | completa |
| Duplicados | no | sí | con embeddings | parcial: parecido de palabras |
| Lectura semántica con un modelo | sí | con clave | con clave | la hace el agente, sin otra clave |
| Impacto real (Tier 3) | no | no | sí | no incluida: ver `docs/tier3-diseno.md` |

## Mediciones

- **Traducción de reglas:** 3.513 expresiones contra 1.400 líneas, en Python y en Node: 8.666 coincidencias, 0 diferencias.
- **Detección:** los 32 casos etiquetados de Cisco. De 19 maliciosos, 18 quedan en «revisar» o «no instalar».
  El que falta es un archivo de bytes al azar que Cisco sólo reconoce consultando VirusTotal. De 13 marcados
  sanos, 7 salen sin alertas; en los otros 6 el propio caso espera un hallazgo de peso medio. Ese corpus se usó
  también para corregir el auditor, así que muestra que las reglas funcionan, no cuánto acertarían con ataques nuevos.
- **Falsos positivos:** 123 skills legítimas. Con 62 se calibró y con las otras 61 se midió:

| En las 61 reservadas | Sin alertas | Revisar | No instalar sin revisar a fondo |
|---|---|---|---|
| Reglas tal como vienen | 4 | 4 | 53 |
| Calibradas con las otras 62 | 41 | 18 | 2 |

En una skill legítima desconocida hay que esperar que una de cada tres pida revisión. La calibración baja
el peso de 151 expresiones de 81 reglas, sin ocultarlas: un ataque que sólo coincida con una de esas queda
como indicio y depende de la lectura del agente.

## Lo que no se puede incorporar, y qué alternativa hay

| Qué | Por qué | Alternativa, siempre con permiso |
|---|---|---|
| Motores YARA-X, CEL, Magika, Semgrep, Bandit, Gitleaks, SkillSpector | son binarios o paquetes de Python, no reglas copiables | instalar uno en un entorno aislado y comparar resultados |
| 7z, RAR, XZ, BZIP2, Zstandard | IA Stack no trae descompresor para ellos | se declaran sin inspeccionar; pedir el contenido en ZIP |
| Binarios y bytecode | hace falta un desensamblador | exigir el código fuente o no instalar |
| VirusTotal y Cisco AI Defense | mandan archivos o huellas a un tercero y piden clave | consulta manual de la huella por la persona |
| Duplicados por significado | necesita un modelo de embeddings | el agente compara las descripciones |
