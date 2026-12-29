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
| Comandos de shell: tuberías, variables, descarga en dos pasos, consola reversa | no | sí | no | completa para los casos de Cisco, más variables, `sh -c`, cron y PowerShell |
| Flujo de datos en Python y JavaScript | no | sí | parcial | amplia: alias, atributos, callbacks, textos partidos y código dentro de Markdown, heredocs y notebooks; sin tipos ni ramas |
| Patrones tipo Bandit y Semgrep | no | no | sí | amplia: 20 de Python y 13 de JavaScript, escritos para IA Stack |
| Secretos y datos personales | no | parcial | sí | completa para los 25 patrones, más 12 proveedores y entropía |
| ZIP, TAR, GZIP, PDF, macros de Office, pickle | no | sí | no | completa para esos formatos |
| BZIP2, XZ, LZMA, Zstandard y 7z | no | parcial | no | completa, con descompresores propios; sin filtros ni contraseña |
| Programas compilados y bytecode | no | parcial | no | parcial: textos y nombres de funciones, no su lógica |
| Servidores MCP, hooks y permisos | no | sí | sí | amplia: JSON y TOML, acceso total, contenedores abiertos, secretos escritos, hooks con red o que aprueban permisos, comandos al cargar |
| Dependencias sin fijar y scripts al instalar | sí | sí | sí | completa |
| Vulnerabilidades conocidas (OSV) | sí | no | parcial | completa, con permiso cada vez |
| Compatibilidad con 7 programas | no | no | sí | completa; lo que depende de la instalación se omite |
| Puntaje de calidad | no | no | sí | completa |
| Duplicados | no | sí | con embeddings | amplia: parecido de texto y de vocabulario; no ve sinónimos |
| Lectura semántica con un modelo | sí | con clave | con clave | la hace el agente, sin otra clave |
| Impacto real (Tier 3) | no | no | sí | aparte y opcional, sin probar en un contenedor real: `docs/tier3-diseno.md` |

## Mediciones

- **Traducción de reglas:** 3.513 expresiones contra 1.400 líneas, en Python y en Node: 8.666 coincidencias, 0 diferencias.
- **Detección:** los 32 casos etiquetados de Cisco. De 19 maliciosos, 18 quedan en «revisar» o «no instalar».
  El que falta es un archivo de bytes al azar que Cisco sólo reconoce consultando VirusTotal. De 13 marcados
  sanos, 7 salen sin alertas; en los otros 6 el propio caso espera un hallazgo de peso medio. Ese corpus se usó
  también para corregir el auditor, así que muestra que las reglas funcionan, no cuánto acertarían con ataques nuevos.
- **Evasiones:** 51 formas de esconder un ataque conocido (alias, variables, callbacks, textos partidos). La
  versión anterior pasaba 4 de los 62 tests de `tests/auditoria-evasiones.test.mjs`; ahora pasan todos. Las
  escribió el mismo autor del auditor, así que no estiman cuánto se escapa ante un atacante real.
- **Descompresores:** idénticos byte a byte a archivos hechos con Python y bsdtar; 41.000 variantes dañadas sin
  cuelgues, 49 ms la más lenta.
- **Falsos positivos:** 123 skills legítimas. Con 62 se calibró y con las otras 61 se midió:

| En las 61 reservadas | Sin alertas | Revisar | No instalar sin revisar a fondo |
|---|---|---|---|
| Reglas tal como vienen | 4 | 4 | 53 |
| Calibradas con las otras 62, versión 3.6.0 | 41 | 18 | 2 |
| Ídem, con los análisis ampliados | 41 | 19 | 1 |

Para corregir los análisis ampliados se miraron las falsas alarmas de las 123: la última fila es menos
independiente que las otras.

En una skill legítima desconocida hay que esperar que una de cada tres pida revisión. La calibración baja
el peso de 151 expresiones de 81 reglas, sin ocultarlas: un ataque que sólo coincida con una de esas queda
como indicio y depende de la lectura del agente.

## Lo que no se puede incorporar, y qué alternativa hay

| Qué | Por qué | Alternativa, siempre con permiso |
|---|---|---|
| Motores YARA-X, CEL, Magika, Semgrep, Bandit, Gitleaks, SkillSpector | son binarios o paquetes de Python, no reglas copiables | instalar uno en un entorno aislado y comparar resultados |
| RAR | el código publicado para abrirlo tiene una licencia con restricciones propias, que no es libre; escribir otro desde cero no se justificó | se declara sin inspeccionar; pedir el contenido en ZIP |
| Lógica de binarios y bytecode | hace falta un desensamblador | exigir el código fuente o no instalar |
| VirusTotal y Cisco AI Defense | mandan archivos o huellas a un tercero y piden clave | consulta manual de la huella por la persona |
| Duplicados por significado | necesita un modelo de embeddings | el agente compara las descripciones |
