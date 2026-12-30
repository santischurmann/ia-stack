// Esfuerzo único del contrato (`medium`), presupuesto de tokens y detector de complejidad.
//
// POR QUE EXISTE. El esfuerzo vive en una sola fuente (campo `esfuerzo` de contracts/model-routing.json);
// el presupuesto (14 %/día, 20 %/hora, freno al 85 %) mide el gasto real de la ventana de 5 h.
//
// LO QUE NO CUBRE: que la sesión pase `effort` o lea el cupo; eso pasa en la conversación.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { clasificarTarea, esfuerzoPermitido, ritmoPresupuesto } from '../scripts/clasificar-tarea.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const contrato = () => JSON.parse(readFileSync(join(repoRoot, 'contracts/model-routing.json'), 'utf8'));
const script = join(repoRoot, 'scripts/clasificar-tarea.mjs');

test('el contrato fija el esfuerzo medium en el campo raíz y en todos los niveles y roles', () => {
  assert.equal(contrato().esfuerzo, 'medium');
  for (const [id, nivel] of Object.entries(contrato().niveles)) assert.equal(nivel.esfuerzo, 'medium', id);
  for (const [id, rol] of Object.entries(contrato().roles)) assert.equal(rol.esfuerzo, 'medium', id);
});

test('el contrato fija el presupuesto diario, horario y el freno', () => {
  const p = contrato().presupuesto;
  assert.equal(p.por_dia, 0.14);
  assert.equal(p.por_hora_ventana_5h, 0.2);
  assert.equal(p.freno_ventana_5h, 0.85);
  assert.match(p.medir_con, /get_usage/u);
});

test('el contrato declara el encargo: modo breve, brief, reporte y handoff', () => {
  const a = contrato().encargo;
  assert.equal(a.modo_breve_entre_agentes, 'full');
  assert.equal(a.brief_max_tokens, 4000);
  assert.equal(a.brief_max_archivos, 3);
  assert.equal(a.reporte_max_lineas, 40);
  assert.equal(a.handoff_desde, contrato().contexto.aviso_desde);
});

test('esfuerzoPermitido: sólo el esfuerzo del contrato', () => {
  assert.equal(esfuerzoPermitido({ modelo: 'haiku', esfuerzo: 'medium' }), true);
  for (const otro of ['low', 'high', 'xhigh', 'max']) assert.equal(esfuerzoPermitido({ modelo: 'opus', esfuerzo: otro }), false, otro);
  assert.doesNotMatch(readFileSync(script, 'utf8'), /=== '(low|medium)'/u, 'compara contra el contrato, no contra un literal');
});

test('clasificarTarea: piso por riesgo manda a opus aunque el texto parezca mecánico', () => {
  for (const t of ['renombrar variable en el webhook de pagos', 'migración de la tabla users',
    'tocar la auth del login', 'revisar RLS y seguridad', 'cobrar la factura al cliente', 'guardar el secret en el vault']) {
    const r = clasificarTarea(t);
    assert.equal(r.clase, 'alto_requisito', t);
    assert.equal(r.nivel, 'fuerte', t);
    assert.equal(r.modelo, 'opus', t);
    assert.equal(r.esfuerzo, 'medium', t);
    assert.equal(r.por_riesgo, true, t);
  }
});

test('clasificarTarea: alto requisito sin riesgo (revisión adversarial, diseño) va a opus', () => {
  const r = clasificarTarea('revisión adversarial del diff');
  assert.deepEqual([r.clase, r.modelo, r.por_riesgo], ['alto_requisito', 'opus', false]);
});

test('clasificarTarea: mecánico va a haiku y patrón conocido a sonnet', () => {
  assert.equal(clasificarTarea('leer logs y resumir git status').modelo, 'haiku');
  assert.equal(clasificarTarea('buscar dónde se define foo').nivel, 'barato');
  assert.equal(clasificarTarea('escribir tests de la pantalla de perfil').modelo, 'sonnet');
  assert.equal(clasificarTarea('algo sin señales claras').nivel, 'medio', 'sin señal: patrón conocido');
});

test('clasificarTarea: construir nunca es mecánico, aunque nombre algo mecánico', () => {
  for (const t of ['implementar formato de fecha', 'arreglar el estado del carrito', 'que el carrito muestre el estado del envío',
    'agregar logs al worker', 'crear pantalla para buscar clientes', 'leer el csv y guardar cada fila', 'buscar y corregir el error del carrito',
    'integrar git en la app', 'el buscador no encuentra acentos']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['Listar los archivos sin uso', 'renombrar foo a bar', 'corregir un typo del README', 'contar líneas por carpeta',
    'resumir los logs de ayer', 'encontrar quién llama a total()', 'git status', 'mostrar el diff', 'actualizar el changelog']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('clasificarTarea: lo que destruye, publica o resuelve nunca va al nivel barato', () => {
  for (const t of ['git push --force a main', 'git reset --hard', 'correr el script que borra los clientes', 'buscar y borrar los usuarios inactivos', 'encontrar y solucionar la condición de carrera',
    'leer el módulo y reescribirlo', 'ver y mover las carpetas', 'listar y desplegar los servicios']) assert.notEqual(clasificarTarea(t).nivel, 'barato', t);
  for (const t of ['listá los archivos', 'leé el log', 'correr los tests', 'git log de ayer']) assert.equal(clasificarTarea(t).nivel, 'barato', t);
});

test('clasificarTarea: «spec» es una palabra, no un pedazo de otra', () => {
  for (const t of ['cambiar el aspecto del botón', 'leer el archivo específico', 'inspeccionar el menú']) assert.notEqual(clasificarTarea(t).nivel, 'fuerte', t);
  assert.equal(clasificarTarea('escribir la spec del módulo').nivel, 'fuerte');
  assert.equal(clasificarTarea('corregir el test de login visual').antes, null);
});

test('clasificarTarea: dice qué script probar antes de gastar IA', () => {
  assert.match(clasificarTarea('buscar dónde se define foo').antes, /mapa\.mjs simbolo/u);
  assert.match(clasificarTarea('correr los tests').antes, /salida-corta\.mjs/u);
  assert.match(clasificarTarea('por qué gastamos tantos tokens').antes, /rastro\.mjs/u);
  assert.equal(clasificarTarea('escribir la pantalla de perfil').antes, null);
});

test('ritmoPresupuesto: dentro, encima del ritmo y freno', () => {
  assert.equal(ritmoPresupuesto({ semanal: 0.10, dias: 1, ventana: 0.1, horas: 1 }).estado, 'ok');
  assert.equal(ritmoPresupuesto({ semanal: 0.30, dias: 1, ventana: 0.1, horas: 1 }).estado, 'encima');
  assert.equal(ritmoPresupuesto({ semanal: 0.10, dias: 1, ventana: 0.5, horas: 1 }).estado, 'encima');
  assert.equal(ritmoPresupuesto({ semanal: 0.10, dias: 1, ventana: 0.86, horas: 5 }).estado, 'freno');
  assert.equal(ritmoPresupuesto({ semanal: 1, dias: 7, ventana: 0.1, horas: 5 }).estado, 'freno');
  assert.throws(() => ritmoPresupuesto({ semanal: 0.1, dias: 1, horas: 1 }), /ventana/u, 'un dato que falta no es «ok»');
});

test('CLI: clasifica el texto y sale 0; sin texto sale 2', () => {
  const out = JSON.parse(execFileSync(process.execPath, [script, 'migración de pagos'], { encoding: 'utf8' }));
  assert.equal(out.modelo, 'opus');
  assert.throws(() => execFileSync(process.execPath, [script], { stdio: 'pipe' }), (e) => e.status === 2);
});

test('clasificarTarea: las áreas de riesgo salen de contracts/tamano.json y son genéricas', () => {
  const tam = JSON.parse(readFileSync(join(repoRoot, 'contracts/tamano.json'), 'utf8'));
  assert.deepEqual(Object.keys(tam.reglas.palabras_riesgo).sort(), [...tam.reglas.riesgos].sort());
  const fuente = readFileSync(script, 'utf8');
  assert.doesNotMatch(fuente, /RIESGO = \//u, 'las palabras de riesgo no se escriben en el script');
  // Caso neutro: una tarea sin palabras de riesgo no sube el piso.
  assert.equal(clasificarTarea('mejorar el algoritmo de búsqueda').por_riesgo, false);
});

test('siguienteNivel: una falla sube un nivel según escalada.por_falla del contrato', async () => {
  const { siguienteNivel } = await import('../scripts/clasificar-tarea.mjs');
  assert.equal(siguienteNivel('barato'), 'medio');
  assert.equal(siguienteNivel('medio'), 'fuerte');
});

test('siguienteNivel: sin siguiente devuelve null (frenar y preguntarle a la persona)', async () => {
  const { siguienteNivel } = await import('../scripts/clasificar-tarea.mjs');
  for (const n of ['fuerte', 'x', undefined, '__proto__', 'constructor']) assert.equal(siguienteNivel(n), null);
});

test('siguienteNivel: un contrato sin escalada.por_falla lanza', async () => {
  const { siguienteNivel } = await import('../scripts/clasificar-tarea.mjs');
  assert.throws(() => siguienteNivel('barato', { escalada: {} }), /contrato sin escalada\.por_falla/u);
  assert.throws(() => siguienteNivel('barato', {}), /contrato sin escalada\.por_falla/u);
});

test('skills/encargo.md trae la plantilla de falla para subir de nivel', () => {
  const texto = readFileSync(new URL('../skills/encargo.md', import.meta.url), 'utf8');
  for (const campo of ['comando:', 'salida:', 'archivo:línea:', 'ya probado:']) assert.ok(texto.includes(campo), `falta ${campo}`);
});

test('lo destructivo, lo que construye y el diagnóstico no salen como mecánica aunque empiecen leyendo', () => {
  for (const t of ['git fetch y git reset --hard origin/main', 'git add . y git push --force', 'Buscá los registros viejos y quitalos', 'Listar las tablas y vaciarlas', 'Buscar el archivo y movelo',
    'Leer el informe y actualizar el cálculo de horas', 'Leer el README y añadir una sección', 'Leer la guía y armar la pantalla', 'Ver por qué falla el cálculo']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['Lee el README', 'Busca los usos de medir', 'actualizar el changelog', 'Correr los tests']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('el script sugerido no se confunde con palabras parecidas', () => {
  assert.equal(clasificarTarea('Recorrer los mails y contestar').antes, null);
  assert.equal(clasificarTarea('Crear una página donde el usuario vea sus pedidos').antes, null);
  assert.match(clasificarTarea('Buscá la función medir').antes, /mapa/u);
  assert.match(clasificarTarea('Dónde se usa medir').antes, /mapa/u);
});

test('el ritmo pide fracciones', () => {
  assert.throws(() => ritmoPresupuesto({ semanal: 45, dias: 3, ventana: 30, horas: 2 }), /de 0 a 1/u);
  assert.throws(() => ritmoPresupuesto({ semanal: 0.1, dias: -1, ventana: 0.1, horas: 2 }), /dias/u);
});

test('un segundo verbo que no sea de lectura saca a la tarea de mecánica, sin depender de una lista', () => {
  for (const t of ['Leé el módulo de reportes y mejorá el rendimiento', 'leé docs/tarea.md y hacelo', 'buscá los console.log y sacalos', 'leé el script y ejecutalo', 'Leer el informe, traducir los títulos', 'Leé el build y subilo',
    'renombrar la columna email de la tabla usuarios']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['Leer el README y resumirlo', 'Buscar los usos y listarlos', 'Contar los archivos y mostrarlos', 'Leer el contrato y el plan']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('mecánica es sólo leer: después de un enlace vale otra lectura o lo leído, y nada más', () => {
  for (const t of ['leé los requisitos y armame la pantalla de inicio', 'leé la lista y borrame los archivos viejos', 'leé ESTADO.md y continuá con la fase 3', 'leé el issue 42 y haceme el fix', 'leé el plan, levantá el server',
    'git commit --amend', 'git status && git checkout -- .', 'Leer el README; pulir la portada', 'leé el módulo para dejarlo más prolijo', 'leé la guía. Traducila']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['leé src/a.js y src/b.js, y decime qué hacen', 'Buscá los usos, contalos y mostrame la lista', 'leé `a.md` y `b.md`', 'Leer el README para ver los requisitos', 'leé la guía y explicame los pasos']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('una palabra con forma de verbo que no es de lectura, en cualquier lugar, saca a la tarea de mecánica', () => {
  for (const t of ['renombrar las columnas de usuarios', 'renombrar las tablas viejas', 'renombrar el endpoint /v1/clientes', 'leer src/a.ts\nponer el timeout en 30', 'leer config.json y en la línea 3 poner true', 'ver cómo mejorar la velocidad de carga',
    'encontrar una forma de acelerar las consultas', 'correr los tests hasta que pasen', 'correr los tests && ./deploy.sh', 'git status;rm -rf dist', 'git log | xargs rm']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['renombrar la función total a sumaTotal', 'leer src/helper.ts y `server.mjs`', 'ver qué hace el server de ayer', 'leé el README para explicarme cómo está armado', 'git log --oneline']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('encontrar un error es diagnóstico, y «y los…» sólo sigue siendo lectura si la tarea empezó leyendo', () => {
  for (const t of ['encontrar el error en parser.js', 'buscar la falla en utiles/x.mjs', 'actualizar el readme y los componentes del carrito', 'correr el build y el deploy a producción',
    'corregir un typo y la validación del formulario']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['leer el README y los docs', 'correr los tests y decime si fallan']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('describir algo que anda mal es diagnóstico, y el voseo con pronombre también es un verbo', () => {
  for (const t of ['ver qué pasa con el botón que no funciona', 'ver el botón que no anda', 'buscar lo que se rompe al guardar', 'leé el informe y con eso mandale el resumen al cliente', 'leé el plan y con eso ejecutalo']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['leé el README y contame qué dice', 'listar los modelos', 'buscá el modelo y mostramelo']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('buscar un problema o una solución no es leer, ni mostrar algo en una pantalla; leer una spec no pide el nivel fuerte', () => {
  for (const t of ['buscar una solución al problema de memoria', 'buscá una alternativa a Redux', 'buscar fugas de memoria en el servidor', 'buscar cuellos de botella en el listado', 'mostrar el stock disponible en la tarjeta del producto', 'listar los productos en la página de inicio']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['leé la spec', 'resumí el plan de trabajo']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['leé la spec y escribí el código', 'escribir el plan de trabajo']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
});

test('mostrar algo es lectura sólo si es del repo; un retoque de diseño no pide el nivel fuerte; «antes» no confunde una función con una búsqueda', () => {
  for (const t of ['mostrar el stock disponible debajo del título', 'mostrar la fecha en formato argentino', 'ajustar el diseño del botón', 'cambiar el título del plan de entrenamiento']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['mostrar el diff', 'mostrá los últimos commits', 'mostrar src/a.js']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['diseñar el módulo de reportes', 'hacer el diseño técnico del módulo', 'escribir el plan de implementación']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
  assert.equal(clasificarTarea('agregar un campo para buscar clientes').antes, null);
  for (const t of ['buscar totalizar()', 'decime dónde se usa totalizar']) assert.match(clasificarTarea(t).antes, /mapa\.mjs/u, t);
});

test('«ver que pase algo» es lograrlo, no leer', () => {
  for (const t of ['ver que el formulario mande el mail', 'ver de sumar un filtro']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  assert.equal(clasificarTarea('ver qué archivos hay').clase, 'mecanica');
});

test('una segunda orden después de un guion o entre paréntesis no es sólo leer, y «diseña» sin tilde también es diseño', () => {
  for (const t of ['listar los archivos viejos - borra los de más de 30 días', 'listar los archivos viejos (quita los vacíos)']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  assert.equal(clasificarTarea('listar los archivos viejos').clase, 'mecanica');
  for (const t of ['diseña el sistema de avisos', 'diseñame el sistema de avisos']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
});

test('buscar la mejor opción, el motivo de algo o una forma de lograrlo pide criterio, no el nivel barato', () => {
  for (const t of ['buscar la mejor librería de gráficos', 'encontrar la mejor estrategia de precios', 'buscar una forma de que la web cargue más rápido', 'encontrar una manera de que las consultas tarden menos', 'encontrar el motivo de la demora en el listado', 'buscar la razón del salto en el listado', 'encontrar el origen del salto en el listado']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['buscar dónde se usa formatDate', 'listar los archivos de src']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('mostrar algo en el perfil es construir interfaz, y leer un documento de arquitectura no pide el nivel fuerte ni el barato', () => {
  for (const t of ['mostrar el historial de visitas en el perfil', 'mostrar el estado del envío en la cuenta']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['leer docs/arquitectura.md', 'resumir el diseño del sistema']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['definir la arquitectura del proyecto', 'escribir el diseño del sistema']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
});

test('«mostrar» es lectura sólo si lo que sigue es algo del repo y nada más', () => {
  for (const t of ['mostrar el estado del envío al cliente', 'mostrar el historial de visitas del cliente', 'mostrar la versión nueva a cada persona', 'mostrar los archivos adjuntos']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['mostrar el estado de git', 'mostrá el contenido de src/a.js', 'mostrar el historial del archivo', 'mostrar el historial', 'mostrar `a b.md`', 'muestra los archivos de la carpeta docs/.']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('ronda 24 · «ver cómo hacemos», «en pantalla» y «fecha/hora» no son leer', () => {
  for (const t of ['leer los datos de la API y mostrarlos en pantalla', 'ver cómo hacemos para que la app cargue rápido', 'ver cómo mejoramos la home', 'buscar cómo acelero el listado',
    'mostrar fecha/hora', 'mostrar el precio/descuento', 'mostrar el estado de pago/envío']) assert.notEqual(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['ver cómo funciona el menú', 'ver cómo se calcula el total', 'ver cómo está armado el índice', 'leer cómo es el formato', 'mostrar ./docs', 'mostrar docs/', 'mostrar src/lib/total', 'mostrar C:\\datos',
    'mostrar src/a.js', 'mostrar el contenido de docs/plan.md']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
});

test('ronda 26 · `.spec.ts` y `spec/` son archivos de prueba, no una spec que escribir', () => {
  assert.equal(clasificarTarea('arreglar el test checkout.spec.ts').clase, 'patron_conocido');
  for (const t of ['leer total.spec.ts', 'leer spec/total_test.rb', 'leer app\\spec\\total.rb']) assert.equal(clasificarTarea(t).clase, 'mecanica', t);
  for (const t of ['escribir la spec.', 'escribir la spec, con criterios', 'armar las specs del pedido', 'escribir docs/spec.md']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
});

test('ronda 28 · «una pantalla donde se cargan» no es una búsqueda, ni «gastos» es gasto de tokens', () => {
  for (const t of ['crear una pantalla donde se cargan las fotos', 'agregar un campo donde está el total', 'guardar los tokens de la API de gastos']) assert.equal(clasificarTarea(t).antes, null, t);
  for (const t of ['donde se usa medir', '¿donde está medir?', 'ver donde se define medir', 'decime donde se usa medir', 'agregar un log donde corresponda: ¿dónde se usa medir?']) assert.match(clasificarTarea(t).antes ?? '', /mapa/u, t);
  for (const t of ['cuántos tokens gasté', 'medir el gasto de tokens', 'ver los gastos de tokens']) assert.match(clasificarTarea(t).antes ?? '', /rastro/u, t);
});

test('ronda 28 · correr algo «y que pase» es arreglarlo, y diseñar «una» base pide lo mismo que «la» base', () => {
  for (const t of ['correr los tests y que pasen todos', 'correr la suite para que quede en verde']) assert.equal(clasificarTarea(t).clase, 'patron_conocido', t);
  for (const t of ['hacer el diseño de una base de datos', 'diseño de un módulo de reportes']) assert.equal(clasificarTarea(t).clase, 'alto_requisito', t);
  assert.equal(clasificarTarea('correr los tests y decime qué falla').clase, clasificarTarea('correr los tests y decime el resultado y qué falla').clase);
  assert.equal(clasificarTarea('retocar el diseño de una tarjeta').clase, 'patron_conocido');
  assert.equal(clasificarTarea('leer el diff y qué archivos toca').clase, 'mecanica');
});
