# Tier 3: medir si una skill mejora el resultado

Tier 3 responde «¿la skill mejora el resultado?». Exige ejecutar un agente con y sin la skill, así que no es
parte de la revisión previa, que es de sólo lectura. Es otro programa, `scripts/medir-skill.mjs`, opcional.

**Estado:** escrito y probado sólo con dobles. Nunca se corrió contra un contenedor real, el servicio del
modelo ni una skill ajena. La primera vez hay que usar una skill propia e inofensiva y revisar el aislamiento.

## Permisos
Son tres, y un «sí» a uno no vale para los otros. Sin ellos el programa muestra el plan y no ejecuta nada.

| Permiso | Cómo se da |
|---|---|
| Instalar | El programa nunca instala ni descarga. La imagen de contenedor tiene que estar en el equipo |
| Usar una credencial con costo | `--usar-credencial`, con la clave en `IA_STACK_TIER3_KEY`. No usa otras claves que encuentre |
| Ejecutar el candidato | `--ejecutar <huella>`: vale para esa versión exacta. Si cambia un byte, se pide de nuevo |

Antes de todo repite la revisión previa. Si da «no instalar sin revisar a fondo», se niega.

## Aislamiento
El agente corre afuera y sólo sus comandos entran al contenedor. Así el contenedor no necesita red ni clave, y
no hace falta el intermediario que proponía el primer diseño.

| Riesgo | Medida |
|---|---|
| Lee archivos de la persona | Contenedor descartable, sin carpetas del equipo; la skill entra copiada y el agente no puede modificarla |
| Roba la credencial | La clave queda en el programa: no pasa al contenedor ni al comando que lo maneja |
| Manda datos afuera | El contenedor no tiene red |
| Gasta de más | Tope en dólares calculado antes de cada pedido, 20 turnos, 8.000 tokens por respuesta y 10 minutos por corrida |
| Escapa del contenedor | Usuario sin privilegios ni capacidades, disco de sólo lectura, límites de memoria, procesador y procesos |
| Engaña al control | El resultado se compara afuera, como texto; nada de lo que sale se ejecuta |
| Deja restos | El contenedor se borra al terminar, y solo si el programa se corta |

## Casos de prueba
Un archivo JSON que la persona aprueba antes de correr. `comprobar` admite `igual`, `contiene` o `patron`, sobre
un archivo de `/trabajo` o, si no se nombra ninguno, sobre la respuesta. Usar siempre datos inventados.

```json
{ "casos": [{ "id": "ordena", "pedido": "Ordená datos.csv por fecha en salida.csv",
  "archivos": { "datos.csv": "fecha,valor\n2,b\n1,a\n" },
  "comprobar": [{ "archivo": "salida.csv", "igual": "fecha,valor\n1,a\n2,b" }] }] }
```

## Resultado
Cada caso se repite en los dos grupos, alternando cuál va primero. La conclusión compara casos, no repeticiones:
con menos de 6 casos, con resultados mezclados o si se cortó por gasto, es «no concluyente».

## Límites
- Mide esos casos, con ese modelo, ese día. Un rechazo del modelo cuenta como error y se informa.
- Al servicio del modelo le llegan la skill, los pedidos, los archivos de los casos y la salida de los comandos.
- El tope de gasto es una estimación prudente del programa. La clave tiene que llevar además su propio tope.
- Sin red, una skill que necesita internet o paquetes que no están en la imagen va a fallar.
- Un contenedor comparte núcleo con el equipo: para código sospechoso corresponde una máquina virtual
  descartable, o no ejecutarlo.
- La imagen necesita `sh`, `timeout`, `head`, `mkdir` y `cat`, más lo que use la skill.

La alternativa es SkillEvaluator de NVIDIA, sobre Harbor y Docker: pide Python y sus dependencias, y habría que
comprobar cómo entrega la credencial al agente antes de usarlo con código ajeno.
