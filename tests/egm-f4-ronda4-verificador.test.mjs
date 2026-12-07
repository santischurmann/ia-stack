// F4 · Ronda 4 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. Fuera de scripts/**/*.mjs el ancla se buscaba en todo el archivo, así
// que un comentario `#` de un .sh/.ps1, un `<!-- -->` de un .md o un comentario de un .mjs no-test
// de tests/ respaldaban frases que el comportamiento no tiene. Un ancla sin dígitos se buscaba como
// subcadena («medio» aparecía en «intermedio»). Un párrafo que empezaba con `<` quedaba exento
// aunque fuera un autolink o un placeholder. Y el LIMITE no avisaba que un archivo de prosa de la
// lista blanca editado en el mismo commit respalda cualquier cosa.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, bloques, sinComentarios, anclaEnRespaldo, main } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos, extra = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
  ...extra,
});
const motivos = (md, archivos) => checkReadme(md, opts(archivos)).violaciones.map((v) => v.motivo);
const marca = (ruta, ancla = 'vale una vez') => `Se usa y ${ancla} acá. <!-- respaldo: ${ruta} "${ancla}" -->`;

// --- 1. comentarios fuera de scripts/**/*.mjs ---------------------------------------------------

test('1: en .sh un ancla que solo está en un comentario # no respalda; en código o string sí', () => {
  const m = motivos(marca('scripts/<x>.sh'), { 'scripts/<x>.sh': '#!/bin/sh\n# vale una vez\necho hola # vale una vez\n' });
  assert.equal(m.length, 1);
  assert.match(m[0], /no aparece en scripts\/<x>\.sh/u);
  assert.deepEqual(motivos(marca('scripts/<x>.sh'), { 'scripts/<x>.sh': 'echo "vale una vez # no corta"\n' }), []);
  assert.deepEqual(motivos(marca('scripts/<x>.sh'), { 'scripts/<x>.sh': "echo 'vale una vez' # otro\n" }), []);
});

test('1: sinComentarios en .sh respeta strings, escapes y # pegado a una palabra', () => {
  assert.equal(sinComentarios("a # c\nb '#x' \"#y\" \\# z#w ${#v}\n# fin", 'scripts/<x>.sh'), "a \nb '#x' \"#y\" \\# z#w ${#v}\n");
  assert.equal(sinComentarios('echo "a \\" # b" # c\n', 'scripts/<x>.sh'), 'echo "a \\" # b" \n');
});

test('1: en .ps1 se quitan # de línea y <# #> de bloque; el escape es el backtick', () => {
  const fuente = 'Write-Host "vale" # vale una vez\n<# vale una vez\notra #>\n$a = "x`"#y" # z\n';
  assert.equal(sinComentarios(fuente, 'scripts/<x>.ps1'), 'Write-Host "vale" \n\n$a = "x`"#y" \n');
  assert.match(motivos(marca('scripts/<x>.ps1'), { 'scripts/<x>.ps1': fuente })[0], /no aparece en scripts\/<x>\.ps1/u);
  assert.equal(sinComentarios('<# abierto vale una vez', 'scripts/<x>.ps1'), '');
});

test('1: en .md se quitan los <!-- --> (multilínea y sin cerrar); en .json nada', () => {
  assert.match(motivos(marca('SKILL.md'), { 'SKILL.md': 'Texto.\n<!-- vale\nuna vez -->\n<!-- vale una vez -->\n' })[0], /no aparece en SKILL\.md/u);
  assert.deepEqual(motivos(marca('SKILL.md'), { 'SKILL.md': '<!-- nota -->vale una vez\n' }), []);
  assert.equal(sinComentarios('a <!-- b\nc --> d <!-- abierto', 'phases/<x>.md'), 'a  d ');
  const json = '{ "// nota": "vale una vez" }\n';
  assert.equal(sinComentarios(json, 'contracts/<x>.json'), json);
  assert.deepEqual(motivos(marca('contracts/<x>.json'), { 'contracts/<x>.json': json }), []);
});

test('1: un .mjs de tests/ que no es test usa lineasEjecutables, igual que cualquier .mjs', () => {
  const fuente = "// vale una vez\nexport const x = 'otro';\n";
  assert.match(motivos(marca('tests/_<entorno>.mjs'), { 'tests/_<entorno>.mjs': fuente })[0], /no aparece en tests\/_<entorno>\.mjs/u);
  assert.deepEqual(motivos(marca('tests/_<entorno>.mjs'), { 'tests/_<entorno>.mjs': "export const x = 'vale una vez';\n" }), []);
  assert.match(motivos(marca('templates/<x>.mjs'), { 'templates/<x>.mjs': fuente })[0], /no aparece en templates\/<x>\.mjs/u);
  assert.equal(sinComentarios('/* a */b // c\n', 'skills/<x>.js'), 'b \n');
});

test('1: anclaEnRespaldo con ruta aplica la limpieza por extensión; sin ruta busca en todo', () => {
  assert.equal(anclaEnRespaldo('# vale una vez\n', 'vale una vez', false, false, 'scripts/<x>.sh'), false);
  assert.equal(anclaEnRespaldo('# vale una vez\n', 'vale una vez', false), true);
});

test('1: el comentario de cabecera ya no dice que en .md no hay comentarios', () => {
  const fuente = readFileSync(script, 'utf8');
  assert.doesNotMatch(fuente, /porque ahí no hay comentarios/u);
  assert.match(fuente.replace(/\r?\n\/\/ ?/gu, ' ').replace(/ {2,}/gu, ' '), /aproximación: `#` empieza comentario al inicio de línea o después de un blanco, fuera de comillas/u);
});

// --- 2. ancla sin dígitos con límite de palabra Unicode -----------------------------------------

test('2: «medio» ya no matchea «intermedio» ni en la afirmación ni en el respaldo', () => {
  const archivos = { 'SKILL.md': 'Paso medio.\n' };
  assert.match(motivos('Paso intermedio. <!-- respaldo: SKILL.md "medio" -->', archivos)[0], /no aparece en la afirmación/u);
  assert.match(motivos('Paso medio. <!-- respaldo: SKILL.md "medio" -->', { 'SKILL.md': 'Paso intermedio.\n' })[0], /no aparece en SKILL\.md/u);
  assert.match(motivos('Paso medios. <!-- respaldo: SKILL.md "medio" -->', archivos)[0], /no aparece en la afirmación/u);
  assert.match(motivos('Paso médio3. <!-- respaldo: SKILL.md "médio" -->', { 'SKILL.md': 'médio\n' })[0], /no aparece en la afirmación/u);
  assert.deepEqual(motivos('Paso (medio). <!-- respaldo: SKILL.md "medio" -->', archivos), []);
  assert.deepEqual(motivos('Paso medio, intermedio. <!-- respaldo: SKILL.md "medio" -->', { 'SKILL.md': 'intermedio y medio\n' }), []);
});

// --- 3. sólo una etiqueta HTML real exime el párrafo --------------------------------------------

test('3: autolinks y placeholders que empiezan con < son afirmaciones', () => {
  assert.deepEqual(bloques('<https://example.com> promete algo.').map((b) => b.texto), ['<https://example.com> promete algo.']);
  assert.deepEqual(bloques('<dirección> va acá.').map((b) => b.texto), ['<dirección> va acá.']);
  assert.deepEqual(bloques('<1> no es etiqueta.').map((b) => b.texto), ['<1> no es etiqueta.']);
});

test('3: etiquetas reales siguen exentas: <tag , <tag>, <tag/, </tag>', () => {
  for (const html of ['<div align="center">', '<br>', '<br/>', '</div>', '<my-el\tx>']) {
    assert.deepEqual(bloques(`${html}\nsigue\n\nTexto.`).map((b) => b.texto), ['Texto.'], html);
  }
});

// --- 4. LIMITE impreso y cabecera: prosa de la lista blanca editada en el mismo commit -----------

// ronda 8: la enumeración suma SECURITY.md, CHANGELOG.md y LICENSE, que también son prosa de la lista blanca.
const AVISO = /[Uu]n archivo de prosa de la lista blanca \(INSTALL\.md, SKILL\.md, SECURITY\.md, CHANGELOG\.md, LICENSE, phases\/, skills\/, templates\/\) editado en el mismo commit respalda cualquier cosa si no dice «readme»; lo revisa el EGM/u;

test('4: el LIMITE impreso avisa de la prosa de la lista blanca editada en el mismo commit', () => {
  const out = [];
  const md = 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n';
  const code = main(['check', '/raiz/<R>.md'], { ...opts({ '<R>.md': md, 'SKILL.md': 'vale una vez\n' }), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  assert.match(out.find((l) => l.startsWith('LIMITE: comprueba')), AVISO);
});

test('4: la cabecera dice lo mismo', () => {
  assert.match(readFileSync(script, 'utf8').replace(/\r?\n\/\/ ?/gu, ' ').replace(/ {2,}/gu, ' '), AVISO);
});
