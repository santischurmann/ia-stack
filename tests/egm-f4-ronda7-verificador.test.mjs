// F4 · Ronda 7 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. En tests/ y scripts/ solo se rechazaba el literal README.md, así que un
// tests/<x>.md, tests/<x>.json o scripts/<x>.md nuevo podía copiar frases del README (sin el literal) y
// respaldar cualquier cosa. Ahora en tests/ solo valen .mjs/.js y en scripts/ solo .mjs/.js/.sh/.ps1,
// y el LIMITE declara que contracts/ es prosa (un .json respalda con cualquier string). Además, el
// separador de una tabla sin `|` inicial exigía tres guiones y GFM acepta uno (`-|-`, `:-:|:-:`).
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
const conRespaldo = (ruta, contenido) => {
  const md = `Usa <promesa copiada> sin pruebas. <!-- respaldo: ${ruta} "promesa copiada" -->\n`;
  return checkReadme(md, opts({ [ruta]: contenido }));
};

// --- M2. en tests/ y scripts/ solo respaldan las extensiones de código --------------------------

for (const ruta of ['tests/<x>.md', 'tests/<x>.json', 'tests/<x>.sh', 'tests/<x>.ps1', 'scripts/<x>.md', 'scripts/<x>.json']) {
  test(`M2: ${ruta} ya no respalda aunque copie la frase sin el literal del README`, () => {
    const contenido = ruta.endsWith('.json') ? '{ "x": "promesa copiada" }\n' : 'promesa copiada\n';
    const r = conRespaldo(ruta, contenido);
    assert.equal(r.violaciones.length, 1);
    assert.match(r.violaciones[0].motivo, /extensión no permitida/u);
    assert.ok(r.violaciones[0].motivo.includes(ruta));
  });
}

test('M2: el código de tests/ y scripts/ sigue respaldando con la regla de siempre', () => {
  assert.deepEqual(conRespaldo('tests/<x>.test.js', 'assert.equal(f(), "promesa copiada");\n').violaciones, []);
  assert.deepEqual(conRespaldo('tests/_x.mjs', 'export const a = "promesa copiada";\n').violaciones, []);
  assert.deepEqual(conRespaldo('scripts/<x>.sh', 'echo "promesa copiada"\n').violaciones, []);
  assert.deepEqual(conRespaldo('scripts/<x>.ps1', 'Write-Output "promesa copiada"\n').violaciones, []);
  assert.deepEqual(conRespaldo('scripts/<x>.js', 'const a = "promesa copiada";\n').violaciones, []);
});

test('M2: fuera de tests/ y scripts/ un .md o .json sigue valiendo (es prosa y lo revisa el EGM)', () => {
  assert.deepEqual(conRespaldo('contracts/<x>.json', '{ "x": "promesa copiada" }\n').violaciones, []);
  assert.deepEqual(conRespaldo('phases/<x>.md', 'promesa copiada\n').violaciones, []);
});

test('M2: el LIMITE impreso declara contracts/ como prosa y las extensiones de tests/ y scripts/', () => {
  const out = [];
  const archivos = { '<R>.md': 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n', 'SKILL.md': 'vale una vez\n' };
  const code = main(['check', '/raiz/<R>.md'], { ...opts(archivos), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  const limite = out.find((l) => l.startsWith('LIMITE: comprueba'));
  assert.match(limite, /Lo mismo vale para contracts\/, que también es prosa: un \.json ahí respalda con cualquier string/u);
  assert.match(limite, /En tests\/ solo valen \.mjs y \.js/u);
  assert.match(limite, /en scripts\/ solo \.mjs, \.js, \.sh y \.ps1/u);
});

// --- m6. separador GFM de un solo guion ---------------------------------------------------------

test('m6: un separador sin | inicial de un guion por celda parte cada fila en su bloque', () => {
  assert.deepEqual(tipos('a | b\n-|-\n1 | x\n2 | y\n'), [['fila', 3], ['fila', 4]]);
  assert.deepEqual(tipos('a | b\n:-:|:-:\n1 | <x>\n2 | <y>\n'), [['fila', 3], ['fila', 4]]);
  assert.deepEqual(tipos('a | b\n - | -: \n1 | <x>\n'), [['fila', 3]]);
});

test('m6: el separador con | inicial también acepta un guion por celda', () => {
  assert.deepEqual(tipos('| a | b |\n|-|-|\n| 1 | <x> |\n| 2 | <y> |\n'), [['fila', 3], ['fila', 4]]);
});

test('m6: un guion o tres sin | siguen siendo setext, y un ítem no es separador', () => {
  assert.deepEqual(tipos('Título | x\n-\n'), []);
  assert.deepEqual(tipos('Título | x\n---\n'), []);
  assert.deepEqual(tipos('Usa a | b para <x>.\n- <ítem>\n'), [['parrafo', 1], ['item', 2]]);
});
