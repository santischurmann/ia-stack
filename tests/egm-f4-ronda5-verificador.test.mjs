// F4 · Ronda 5 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. Un título sin dígitos («## Funciona sin internet») y la fila de cabecera
// de una tabla quedan exentos sin marca, y el LIMITE impreso no lo decía: era un falso verde no
// declarado. Y `sinComentarios` sólo sabe quitar comentarios en .mjs/.js/.sh/.ps1/.md, así que un
// respaldo .cjs/.ts/.yml/.toml/.py de la lista blanca se buscaba con los comentarios adentro y un
// `# frase` respaldaba en verde.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, bloques, main, EXTENSIONES_RESPALDO } = await import(pathToFileURL(script).href);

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

const limiteImpreso = (md, archivos) => {
  const out = [];
  const code = main(['check', '/raiz/<R>.md'], { ...opts({ '<R>.md': md, ...archivos }), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  return out.find((l) => l.startsWith('LIMITE: comprueba'));
};

// --- M6. títulos sin dígitos y cabecera de tabla: exentos, y ahora declarado -------------------

test('M6: la regla no cambia: título sin dígitos y cabecera de tabla siguen exentos', () => {
  const md = '## Funciona sin internet\n\n| Fase | Qué hace |\n|---|---|\n| 1 | algo |\n';
  assert.deepEqual(bloques(md).map((b) => b.tipo), ['fila']);
});

test('M6: el LIMITE impreso declara la exención de títulos sin dígitos y de la cabecera de tabla', () => {
  const md = '## Funciona sin internet\n\nUsa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n';
  const limite = limiteImpreso(md, { 'SKILL.md': 'vale una vez\n' });
  assert.match(limite, /título sin dígitos/u);
  assert.match(limite, /fila de cabecera de una tabla/u);
});

// --- M7. sólo extensiones con tratamiento de comentarios -----------------------------------------

test('M7: un respaldo .cjs/.ts/.yml/.toml/.py se rechaza aunque el ancla esté en código', () => {
  for (const ruta of ['scripts/<x>.cjs', 'tests/<x>.ts', 'contracts/<x>.yml', 'templates/<x>.toml', 'skills/<x>.py', 'phases/<x>.yaml', 'tests/.<x>']) {
    const m = motivos(marca(ruta), { [ruta]: 'vale una vez\n' });
    assert.equal(m.length, 1, ruta);
    assert.match(m[0], /extensión sin tratamiento de comentarios/u, ruta);
  }
  const m = motivos(marca('contracts/<x>.yml'), { 'contracts/<x>.yml': '# vale una vez\n' })[0];
  assert.match(m, /contracts\/<x>\.yml/u);
  assert.match(m, /\.mjs, \.js, \.sh, \.ps1, \.md, \.json/u);
});

test('M7: un archivo sin extensión adentro de una carpeta se rechaza; LICENSE de la raíz sigue valiendo', () => {
  assert.match(motivos(marca('scripts/<hook>'), { 'scripts/<hook>': 'vale una vez\n' })[0], /extensión sin tratamiento de comentarios/u);
  assert.deepEqual(motivos('Licencia MIT License acá. <!-- respaldo: LICENSE "MIT License" -->', { LICENSE: '# MIT License\n' }), []);
});

test('M7: las extensiones con tratamiento siguen aceptadas', () => {
  assert.deepEqual([...EXTENSIONES_RESPALDO], ['.mjs', '.js', '.sh', '.ps1', '.md', '.json']);
  for (const ruta of ['scripts/<x>.sh', 'scripts/<x>.ps1', 'phases/<x>.md', 'contracts/<x>.json', 'templates/<x>.js', 'tests/_<x>.mjs']) {
    assert.deepEqual(motivos(marca(ruta), { [ruta]: 'x = "vale una vez"\n' }), [], ruta);
  }
});

test('M7: el LIMITE impreso y la cabecera dicen qué extensiones valen', () => {
  const limite = limiteImpreso('Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n', { 'SKILL.md': 'vale una vez\n' });
  assert.match(limite, /[Ss]olo valen respaldos \.mjs, \.js, \.sh, \.ps1, \.md, \.json/u);
  const cabecera = readFileSync(script, 'utf8').replace(/\r?\n\/\/ ?/gu, ' ').replace(/ {2,}/gu, ' ');
  assert.doesNotMatch(cabecera, /En \.json y el resto se busca en todo el archivo/u);
  assert.match(cabecera, /solo valen respaldos \.mjs, \.js, \.sh, \.ps1, \.md, \.json/u);
});
