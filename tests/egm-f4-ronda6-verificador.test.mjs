// F4 · Ronda 6 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. Una tabla GFM sin `|` inicial (`a | b` / `---|---`) se leía como un
// párrafo, así que una sola ancla respaldaba todas las filas. Y el LIMITE impreso no repetía dos
// límites de la cabecera: el parseo aproxima CommonMark (un `<!--` sin cerrar absorbe el resto del
// archivo) y un heredoc engaña la limpieza de comentarios en .sh.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, bloques, main } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos, extra = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
  ...extra,
});
const tipos = (md) => bloques(md).map((b) => [b.tipo, b.linea]);

// --- M7. tablas GFM sin pipe inicial ---------------------------------------------------------------

test('M7: una tabla sin | inicial parte cada fila del cuerpo en su propio bloque', () => {
  const md = 'Fase | Qué hace\n---|---\n1 | <algo>\n2 | <otra cosa>\n';
  assert.deepEqual(tipos(md), [['fila', 3], ['fila', 4]]);
});

test('M7: separador con alineación y espacios, y cuerpo con pipe inicial o sin él', () => {
  const md = 'a | b | c\n :--- | :---: | ---: \n| 1 | 2 | 3 |\n4 | 5 | 6\n';
  assert.deepEqual(tipos(md), [['fila', 3], ['fila', 4]]);
});

test('M7: una tabla con | inicial también acepta filas del cuerpo sin pipe inicial', () => {
  const md = '| a | b |\n|---|---|\n1 | 2\n';
  assert.deepEqual(tipos(md), [['fila', 3]]);
});

test('M7: una sola ancla ya no respalda todas las filas de una tabla sin | inicial', () => {
  const md = 'Fase | Qué hace\n---|---\n1 | vale una vez <!-- respaldo: SKILL.md "vale una vez" -->\n2 | <otra promesa>\n';
  const r = checkReadme(md, opts({ 'SKILL.md': 'vale una vez\n' }));
  assert.equal(r.violaciones.length, 1);
  assert.equal(r.violaciones[0].linea, 4);
});

test('M7: la tabla termina en una línea en blanco, un ítem o una línea sin |', () => {
  const md = 'a | b\n---|---\n1 | 2\n- <ítem> | con pipe\n3 | 4\n\n<párrafo> | suelto\n';
  assert.deepEqual(tipos(md), [['fila', 3], ['item', 4], ['parrafo', 7]]);
  const md2 = 'a | b\n---|---\n1 | 2\nSin pipe\nSigue | párrafo\n';
  assert.deepEqual(tipos(md2), [['fila', 3], ['parrafo', 4]]);
});

test('M7: párrafos e ítems con | sueltos no se leen como tabla', () => {
  assert.deepEqual(tipos('Usá a | b para <x>.\nSigue | el párrafo.\n'), [['parrafo', 1]]);
  assert.deepEqual(tipos('- <a> | b\n---|---\n'), [['item', 1]]);
  assert.deepEqual(tipos('Título | x\n---\n'), []);
  assert.deepEqual(tipos('Sin pipe\n---|---\n'), [['parrafo', 1]]);
});

// --- M8. el LIMITE impreso repite los límites de parseo de la cabecera ---------------------------

test('M8: el LIMITE impreso declara la aproximación de CommonMark, el <!-- sin cerrar y el heredoc', () => {
  const out = [];
  const archivos = { '<R>.md': 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n', 'SKILL.md': 'vale una vez\n' };
  const code = main(['check', '/raiz/<R>.md'], { ...opts(archivos), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  const limite = out.find((l) => l.startsWith('LIMITE: comprueba'));
  assert.match(limite, /aproximación de CommonMark/u);
  assert.match(limite, /<!-- sin cerrar absorbe el resto del archivo/u);
  assert.match(limite, /heredoc/u);
});
