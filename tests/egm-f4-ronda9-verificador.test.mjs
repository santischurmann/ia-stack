// F4 · Ronda 9 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes fallaba.
//
// EL PROBLEMA QUE RESUELVE. La cabecera ya decía que la búsqueda de `assert(` distingue un regex
// literal de una división por el carácter anterior (`return /x/` se lee como división), pero el
// LIMITE que imprime el verificador no lo decía: quien lee sólo la salida no se enteraba.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { main } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
});

const limiteImpreso = () => {
  const out = [];
  const archivos = { '<R>.md': 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n', 'SKILL.md': 'vale una vez\n' };
  const code = main(['check', '/raiz/<R>.md'], { ...opts(archivos), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  return out.find((l) => l.startsWith('LIMITE: comprueba'));
};

test('f: el LIMITE dice que la búsqueda de assert( distingue un regex por el carácter anterior', () => {
  assert.match(limiteImpreso(), /La búsqueda de `assert\(` distingue un regex literal por el carácter anterior: `return \/x\/` se lee como división\./u);
});
