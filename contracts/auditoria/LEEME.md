# Reglas de la revisión previa de skills

Datos que usa `scripts/auditar-skill.mjs`. Están copiados y convertidos acá: en uso no se llama a
ningún repositorio ni se instala nada.

| Archivo | Origen | Licencia |
|---|---|---|
| `core.json`, `yara.json` | https://github.com/cisco-ai-defense/skill-scanner, commit `8ca4e5a8`, paquete `core` | Apache-2.0, `licencias/cisco-skill-scanner-Apache-2.0.txt` |
| `promptguard.json` | mismo repositorio, paquete `promptguard`, aporte de Abhijoy Sarkar (PR 89) | Apache-2.0, mismo archivo |
| `atr.json` | Agent Threat Rules 3.5.6 (https://github.com/Agent-Threat-Rule/agent-threat-rules), tomado del paquete `atr` del mismo repositorio | MIT, según la documentación y el `pack.yaml` del paquete |
| `nvidia.json` | https://github.com/NVIDIA/SkillEvaluator, commit `257b4723` | Apache-2.0, `licencias/Apache-2.0.txt` y `licencias/nvidia-skillevaluator-NOTICE.txt` |
| método de lectura segura y de dependencias | https://github.com/cloudflare/security-audit-skill, commit `ff8913ca` | MIT, `licencias/cloudflare-security-audit-skill-MIT.txt` |
| `calibracion.json` | propio | la de IA Stack |

Cambios respecto de los originales: las expresiones de Python y de YARA se tradujeron a JavaScript, el
YAML pasó a JSON y los programas se reescribieron para Node. Se conservan los identificadores, las
categorías y las descripciones. La severidad se ajusta en `calibracion.json`, y ATR nunca pasa de HIGH.
De dos descripciones de ATR se quitó una dirección de correo; ninguna expresión cambió por eso.

El paquete de ATR que trae Cisco no incluye el texto de su licencia ni una línea de copyright. Acá se
deja la referencia al proyecto y a la licencia que declara. La licencia MIT pide conservar ese aviso:
si el proyecto publica uno, va en `licencias/`.
