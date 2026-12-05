// F4 · Ronda 2 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. La forma doble de un ancla (`"120.000" "120000"`) comparaba solo los
// dígitos, así que `"hasta 3 archivos" "v3"` valía: cualquier frase con un número quedaba respaldada
// por cualquier token con la misma cifra. Y en un respaldo `scripts/*.mjs` el ancla se buscaba en todo
// el archivo, comentarios incluidos: un comentario que copia la frase del README la respaldaba sin que
// el código hiciera nada. Cada prueba de acá fija uno de esos huecos.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, anclaEnRespaldo, esRutaDeScript, anclaNumerica } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
});
const motivos = (md, archivos = {}) => checkReadme(md, opts(archivos)).violaciones.map((v) => v.motivo);

// --- Major: la forma doble es solo para anclas puramente numéricas ------------------------------

const RESPALDO_NUM = 'Ventana de 120000 tokens, hasta v3 y 120.000 tokens.\n';

test('Major: forma doble con letras en el ancla del README → REJECTED', () => {
  const m = motivos('Se aceptan hasta 3 archivos. <!-- respaldo: SKILL.md "hasta 3 archivos" "v3" -->', { 'SKILL.md': RESPALDO_NUM });
  assert.equal(m.length, 1);
  assert.match(m[0], /forma doble es solo para números/u);
  assert.match(m[0], /«hasta 3 archivos» tiene letras/u);
});

test('Major: forma doble con letras en cualquiera de las dos anclas → REJECTED', () => {
  const m = motivos('La ventana es de 120.000 tokens. <!-- respaldo: SKILL.md "120.000 tokens" "120000" -->', { 'SKILL.md': RESPALDO_NUM });
  assert.equal(m.length, 1);
  assert.match(m[0], /«120\.000 tokens» tiene letras/u);
  const m2 = motivos('La ventana es de 120.000 tokens. <!-- respaldo: SKILL.md "120.000" "120000 tokens" -->', { 'SKILL.md': RESPALDO_NUM });
  assert.match(m2[0], /«120000 tokens» tiene letras/u);
});

test('Major: forma doble puramente numérica sigue OK', () => {
  assert.deepEqual(motivos('La ventana es de 120.000 tokens. <!-- respaldo: SKILL.md "120.000" "120000" -->', { 'SKILL.md': RESPALDO_NUM }), []);
});

test('Major: forma doble numérica con dígitos distintos sigue REJECTED', () => {
  const m = motivos('La ventana es de 120.000 tokens. <!-- respaldo: SKILL.md "120.000" "12000" -->', { 'SKILL.md': RESPALDO_NUM });
  assert.match(m[0], /no tienen los mismos dígitos/u);
});

test('anclaNumerica: dígitos, espacios, puntos, comas y corchetes; nada más', () => {
  for (const a of ['120.000', '120000', '1,5', '[1, 2]', '300 000']) assert.equal(anclaNumerica(a), true, a);
  for (const a of ['v3', 'hasta 3 archivos', '120.000 tokens', '5%', '-3', '']) assert.equal(anclaNumerica(a), false, a);
});

// --- Minor: en scripts/*.mjs el ancla se busca solo en código ejecutable ------------------------

test('Minor: esRutaDeScript reconoce scripts/**/*.mjs', () => {
  for (const r of ['scripts/aprobar.mjs', 'scripts/sub/<n>.mjs']) assert.equal(esRutaDeScript(r), true, r);
  for (const r of ['scripts/<n>.sh', 'scripts/<n>.mjs.bak', 'tests/x.mjs', 'xscripts/a.mjs', 'scripts/<n>.json']) assert.equal(esRutaDeScript(r), false, r);
});

test('Minor: un ancla que solo está en un comentario de un script no respalda → REJECTED', () => {
  const fuente = "// vale una vez\n/* editar una línea rompe la cadena */\nconst x = 1;\n";
  const m = motivos('Se usa y vale una vez. <!-- respaldo: scripts/aprobar.mjs "vale una vez" -->', { 'scripts/aprobar.mjs': fuente });
  assert.equal(m.length, 1);
  assert.match(m[0], /no aparece en scripts\/aprobar\.mjs/u);
  const m2 = motivos('Si vas a editar una línea rompe la cadena. <!-- respaldo: scripts/aprobar.mjs "editar una línea rompe la cadena" -->', { 'scripts/aprobar.mjs': fuente });
  assert.match(m2[0], /no aparece en scripts\/aprobar\.mjs/u);
});

test('Minor: en un script el ancla adentro de un string o de código sí cuenta', () => {
  assert.deepEqual(motivos('Se usa y vale una vez. <!-- respaldo: scripts/aprobar.mjs "vale una vez" -->', { 'scripts/aprobar.mjs': "throw new Error('vale una vez');\n" }), []);
  assert.equal(anclaEnRespaldo('const limite = 120000; // otro\n', '120000', false, true), true);
  assert.equal(anclaEnRespaldo('const limite = 1; // 120000\n', '120000', false, true), false);
});

test('Minor: los respaldos .json siguen buscando en todo el archivo (los .md sin <!-- -->: ronda 4)', () => {
  assert.match(motivos('Se usa y vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->', { 'SKILL.md': '<!-- vale una vez -->\n' })[0], /no aparece en SKILL\.md/u);
  assert.deepEqual(motivos('Se usa y vale una vez. <!-- respaldo: contracts/<x>.json "vale una vez" -->', { 'contracts/<x>.json': '{ "// nota": "vale una vez" }\n' }), []);
  assert.equal(anclaEnRespaldo('// vale una vez\n', 'vale una vez', false), true);
});
