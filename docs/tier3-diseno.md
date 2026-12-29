# Tier 3 real: diseño, sin implementar

Tier 3 responde «¿la skill mejora el resultado?». Exige ejecutar un agente con y sin la skill, así que no
puede ser parte de la revisión previa, que es de sólo lectura. Este documento propone una fase aparte.
**Nada de esto está instalado, configurado ni probado.**

## Cuándo correría
Sólo si la revisión previa terminó, la persona pide medir y acepta por separado tres cosas: instalar lo que
falte, usar una credencial y ejecutar el candidato. Un «sí» a una no vale para las otras.

## Cómo se mide
1. Casos de prueba escritos y aprobados antes de correr, con un criterio comprobable por un programa.
2. Cada caso se corre varias veces en dos grupos idénticos: con la skill y sin ella.
3. Se informa la diferencia de aciertos, su dispersión, el costo y los casos que empeoran. Con pocos casos o
   resultados mezclados, la conclusión es «no concluyente».

## Aislamiento
| Riesgo | Medida |
|---|---|
| Lee archivos de la persona | Contenedor descartable, sin carpetas del equipo montadas; la skill entra como copia de sólo lectura |
| Roba la credencial | La clave nunca entra al contenedor: la agrega un intermediario afuera, que sólo acepta el servicio del modelo |
| Manda datos afuera | Red del contenedor cerrada, con salida única por ese intermediario |
| Gasta de más | Clave exclusiva con tope de gasto, y topes de tiempo, pedidos y tokens |
| Escapa del contenedor | Usuario sin privilegios, sin socket de Docker, sin capacidades, disco de sólo lectura y límites de memoria y procesos |
| Deja restos | El contenedor se borra; sólo salen los resultados, tratados como dato |

El intermediario protege la clave, no el contenido: lo que haya en el contenedor puede llegar al modelo. Por
eso los casos usan datos inventados.

## Qué haría falta
- Un sistema de contenedores con su servicio activo. NVIDIA usa Docker por defecto.
- Un agente instalado en la imagen y una credencial de API exclusiva. Tiene costo.
- El intermediario de red, que habría que escribir y probar.
- Casos de prueba por skill: es el mayor trabajo y no se puede automatizar del todo.

## Caminos posibles
- **A. Propio y mínimo:** un script de IA Stack con el aislamiento de arriba. Más control; hay que escribirlo.
- **B. SkillEvaluator de NVIDIA:** ya mide y compara, sobre Harbor y Docker. Pide Python y sus dependencias, y
  habría que comprobar cómo entrega la credencial al agente antes de usarlo con código ajeno.
- **C. Prueba manual:** la persona usa la skill en un proyecto de prueba. No es una medición Tier 3.

Recomendación: A, cuando haya una skill concreta que justifique el costo.

## Límites aun bien hecho
Mide esos casos, con ese modelo, ese día. Un contenedor comparte núcleo con el equipo y no es una barrera
absoluta: para código que se sospecha malicioso corresponde una máquina virtual descartable, o no ejecutarlo.
