// F4 · Ronda 1 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. La primera versión del verificador aceptaba respaldos que no respaldaban
// nada: una ruta `./tests/x.test.mjs` caía en la búsqueda laxa, el título de un `test('...')` valía
// como aserción, el ancla «12» aparecía dentro de «120», un archivo-catálogo cualquiera podía copiar
// las frases del README, y el parser de markdown dejaba pasar títulos con cifras, citas, enlaces y
// marcas escritas adentro de backticks. Cada prueba de acá fija uno de esos huecos (M2..M5, m7..m13).
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const {
  bloques, normalizar, lineasEjecutables, anclaEnRespaldo, checkReadme, main,
  esRutaDeTest, argumentosDeAssert, contieneToken, MAX_SIN_RESPALDO,
} = await import(pathToFileURL(script).href);

const TEST_OK = "test('ruteo', () => { assert.equal(esfuerzo, 'medium'); assert.equal(n, 120); });\n";
const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos, over = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
  ...over,
});
const motivos = (md, archivos = {}, over = {}) => checkReadme(md, opts(archivos, over)).violaciones.map((v) => v.motivo);

function proyecto(archivos) {
  const dir = mkdtempSync(join(tmpdir(), 'egm-f4r1-'));
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true });
    writeFileSync(join(dir, ruta), contenido);
  }
  return dir;
}
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: 'ignore' });

// --- M2: rutas canónicas y clasificación de test ------------------------------------------------

test('M2: ruta con ./, con \\ o con // no es canónica → REJECTED', () => {
  const archivos = { 'tests/r.test.mjs': TEST_OK };
  for (const ruta of ['./tests/r.test.mjs', 'tests\\r.test.mjs', 'tests//r.test.mjs', 'tests/./r.test.mjs']) {
    const m = motivos(`Usa medium. <!-- respaldo: ${ruta} "medium" -->`, archivos);
    assert.equal(m.length, 1, ruta);
    assert.match(m[0], /no es canónica/u, ruta);
  }
});

test('M2: esRutaDeTest es tests/**/*.test.{mjs,js} sobre la ruta canónica', () => {
  for (const r of ['tests/r.test.mjs', 'tests/sub/r.test.js', 'tests/a/b/c.test.mjs']) assert.equal(esRutaDeTest(r), true, r);
  // La ruta de scripts va partida: referencias-vivas la tomaría por un archivo real que no existe.
  for (const r of ['tests/r.mjs', `scripts${'/'}r.test.mjs`, 'tests/r.test.ts', 'tests/r.test.mjs.bak', 'xtests/r.test.mjs']) assert.equal(esRutaDeTest(r), false, r);
});

test('M2: un test en subcarpeta usa la búsqueda estricta, no la laxa', () => {
  const m = motivos('Usa medium. <!-- respaldo: tests/sub/r.test.mjs "medium" -->', { 'tests/sub/r.test.mjs': "const e = 'medium';\n" });
  assert.match(m[0], /no aparece en tests\/sub\/r\.test\.mjs/u);
});

// --- M3: el ancla tiene que estar adentro de los argumentos de un assert ---------------------

test('M3: el título de test( ya no cuenta como aserción', () => {
  assert.equal(anclaEnRespaldo("test('usa medium', () => { assert.ok(x); });", 'medium', true), false);
});

test('M3: ancla dentro de assert(, assert.x( y multilínea; fuera de los argumentos no vale', () => {
  assert.equal(anclaEnRespaldo("assert.equal(e, 'medium');", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert('medium' === e);", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert.deepEqual(\n  x,\n  ['medium'],\n);", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert.ok(x); const y = 'medium';", 'medium', true), false);
  assert.equal(anclaEnRespaldo("const s = 'assert(medium)';", 'medium', true), false);
  assert.equal(anclaEnRespaldo("myassert('medium'); foo.assert('medium'); $assert('medium');", 'medium', true), false);
  assert.equal(anclaEnRespaldo("assert.match(x, /\\(/u, 'medium');", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert.equal(x, 'a)b', 'medium');", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert.equal(x /* medium */, y);", 'medium', true), false);
});

test('M3: argumentosDeAssert devuelve los argumentos; sin cierre llega hasta el final', () => {
  assert.deepEqual(argumentosDeAssert("assert.equal(a, f(b)); assert(c);"), ['a, f(b)', 'c']);
  assert.deepEqual(argumentosDeAssert("assert.equal(x, 'medium'"), ["x, 'medium'"]);
  assert.deepEqual(argumentosDeAssert('const a = 1;'), []);
});

// --- M4: números como token, mínimo 2 caracteres ---------------------------------------------

test('M4: ancla con dígito de 1 carácter → demasiado corta', () => {
  const m = motivos('Son 8 gates. <!-- respaldo: contracts/autolimpieza.json "8" -->', { 'contracts/autolimpieza.json': '{"gates": 8}' });
  assert.match(m[0], /ancla demasiado corta/u);
});

test('M4: contieneToken no acepta el número pegado a letras, dígitos o a otra parte del número', () => {
  assert.equal(contieneToken('son 120 gates', '12'), false);
  assert.equal(contieneToken('son 12 gates', '12'), true);
  assert.equal(contieneToken('v12a', '12'), false);
  assert.equal(contieneToken('1.300.000', '300.000'), false);
  assert.equal(contieneToken('300.000,5', '300.000'), false);
  assert.equal(contieneToken('tope de 300.000.', '300.000'), true);
  assert.equal(contieneToken('12 y luego 120', '120'), true);
  assert.equal(contieneToken('', '12'), false);
});

test('M4: ancla numérica buscada como token en la afirmación y en el respaldo', () => {
  const archivos = { 'tests/r.test.mjs': TEST_OK };
  assert.match(motivos('Son 120 gates. <!-- respaldo: tests/r.test.mjs "12" -->', archivos)[0], /no aparece en la afirmación/u);
  assert.match(motivos('Son 12 gates. <!-- respaldo: tests/r.test.mjs "12" -->', archivos)[0], /no aparece en tests\/r\.test\.mjs/u);
  assert.deepEqual(motivos('Son 120 gates. <!-- respaldo: tests/r.test.mjs "120" -->', archivos), []);
  const json = { 'contracts/autolimpieza.json': '{"total": 1200}' };
  assert.match(motivos('Son 120 gates. <!-- respaldo: contracts/autolimpieza.json "120" -->', json)[0], /no aparece en contracts/u);
});

// --- M5: lista blanca de respaldos y circularidad --------------------------------------------

test('M5: respaldo fuera de la lista blanca → REJECTED', () => {
  for (const ruta of ['docs/c.md', 'AGENTS.md', 'examples/x.json', 'README.md']) {
    const m = motivos(`Usa medium. <!-- respaldo: ${ruta} "medium" -->`, { [ruta]: 'medium' });
    assert.match(m[0], /lista blanca/u, ruta);
  }
});

test('M5: cada entrada de la lista blanca se acepta', () => {
  const archivos = {};
  const md = [];
  for (const ruta of ['SKILL.md', 'INSTALL.md', 'SECURITY.md', 'LICENSE', 'CHANGELOG.md', 'contracts/autolimpieza.json', 'phases/00-arranque.md', 'skills/encargo.md', 'templates/caio.md', 'scripts/aprobar.mjs', 'tests/a.test.mjs']) {
    archivos[ruta] = "assert.equal(x, 'medium');";
    md.push(`Usa medium. <!-- respaldo: ${ruta} "medium" -->`);
  }
  assert.deepEqual(motivos(md.join('\n\n'), archivos), []);
});

test('M5: fuera de tests/ y scripts/ cualquier mención de readme es circular; adentro, solo el literal README.md', () => {
  assert.match(motivos('Usa medium. <!-- respaldo: contracts/autolimpieza.json "medium" -->', { 'contracts/autolimpieza.json': 'medium, ver el Readme' })[0], /circular/u);
  assert.match(motivos('Usa medium. <!-- respaldo: CHANGELOG.md "medium" -->', { 'CHANGELOG.md': 'medium readme' })[0], /circular/u);
  assert.deepEqual(motivos('Usa medium. <!-- respaldo: tests/r.test.mjs "medium" -->', { 'tests/r.test.mjs': "// sobre el readme\nassert.equal(e, 'medium');" }), []);
  assert.match(motivos('Usa medium. <!-- respaldo: scripts/aprobar.mjs "medium" -->', { 'scripts/aprobar.mjs': "medium README.md" })[0], /circular/u);
});

// --- m7: títulos con cifras -------------------------------------------------------------------

test('m7: un título ATX con un dígito es afirmación y lleva la marca en el mismo título', () => {
  const b = bloques('# Instalación\n\n## Son 8 gates\n\n### 10 fases <!-- respaldo: phases/00-arranque.md "10 fases" --> ##');
  assert.deepEqual(b.map((x) => [x.linea, x.tipo, x.texto]), [[3, 'titulo', 'Son 8 gates'], [5, 'titulo', '10 fases']]);
  assert.equal(b[1].marcas.length, 1);
  assert.match(motivos('## Son 8 gates\n\nUsa medium. <!-- respaldo: tests/r.test.mjs "medium" -->', { 'tests/r.test.mjs': TEST_OK })[0], /sin marca/u);
});

test('m7/m8: títulos setext: con dígito son afirmación, sin dígito exentos', () => {
  assert.deepEqual(bloques('Son 10 fases\n===\n\nInstalación\n---\n\ntexto').map((x) => [x.linea, x.tipo, x.texto]), [[1, 'titulo', 'Son 10 fases'], [7, 'parrafo', 'texto']]);
});

// --- m8: parseo de markdown -------------------------------------------------------------------

test('m8: ---, ***, ___ y - - - son separadores, no afirmaciones', () => {
  assert.deepEqual(bloques('---\n\n***\n\n___\n\n- - -\n\n * * *\n\ntexto').map((x) => x.texto), ['texto']);
  assert.deepEqual(bloques('- ítem\n---\notro').map((x) => [x.tipo, x.texto]), [['item', '- ítem'], ['parrafo', 'otro']]);
});

test('m8: la cerca cierra solo con el mismo carácter, largo mayor o igual y sin info string', () => {
  assert.deepEqual(bloques('````\n```\nno cuenta\n````\ndespués').map((x) => x.texto), ['después']);
  assert.deepEqual(bloques('```\n```js\nno cuenta\n```\ndespués').map((x) => x.texto), ['después']);
  assert.deepEqual(bloques('~~~~\n~~~\nno cuenta\n~~~~~\ndespués').map((x) => x.texto), ['después']);
});

test('m8: un bloque HTML que empieza con < queda exento hasta la línea en blanco', () => {
  assert.deepEqual(bloques('<div align="center">\n<img src="x.png">\n</div>\n\nTexto.').map((x) => [x.linea, x.texto]), [[5, 'Texto.']]);
});

test('m8: un comentario multilínea con línea en blanco no deja <!-- como afirmación', () => {
  const b = bloques('<!--\nnota\n\nmás nota\n-->\n\nTexto.\n\nOtro <!-- abre\n\ncierra --> fin.');
  assert.deepEqual(b.map((x) => [x.linea, x.texto]), [[7, 'Texto.'], [9, 'Otro fin.']]);
});

test('m8: las citas pierden el prefijo > y se tratan como bloques normales', () => {
  assert.deepEqual(bloques('> Cita con 8 cosas.\n> sigue\n>\n> > anidada').map((x) => [x.linea, x.tipo, x.texto]), [[1, 'parrafo', 'Cita con 8 cosas. sigue'], [4, 'parrafo', 'anidada']]);
});

// --- m9: marcas adentro de code spans ---------------------------------------------------------

test('m9: una marca adentro de backticks no cuenta', () => {
  const [a, b] = bloques('Usa medium. `<!-- respaldo: tests/r.test.mjs "medium" -->`\n\nOtro ``x <!-- sin-respaldo: no vale como marca acá --> y``.');
  assert.deepEqual(a.marcas, []);
  assert.deepEqual(b.marcas, []);
  assert.equal(a.texto, 'Usa medium. <!-- respaldo: tests/r.test.mjs "medium" -->');
  assert.equal(normalizar('un ` suelto'), 'un ` suelto');
});

// --- m10: enlaces, énfasis y escapes ----------------------------------------------------------

test('m10: normalizar deja el texto del enlace, quita énfasis y escapes, conserva _ entre palabras', () => {
  assert.equal(normalizar('Ver [la guía](https://x.io/medium) y ![logo](a.png).'), 'Ver la guía y logo.');
  assert.equal(normalizar('Ver [ref][uno] ya.'), 'Ver ref ya.');
  assert.equal(normalizar('*a* _b_ **c** __d__ \\*e\\* MAX_SIN_RESPALDO'), 'a b c d *e* MAX_SIN_RESPALDO');
  assert.equal(normalizar('Ver [x](a(b)c) fin'), 'Ver x fin');
});

test('m10: un ancla que coincide solo con la URL del enlace no está en la afirmación', () => {
  const m = motivos('Ver [la guía](tests/medium). <!-- respaldo: tests/r.test.mjs "medium" -->', { 'tests/r.test.mjs': TEST_OK });
  assert.match(m[0], /no aparece en la afirmación/u);
});

// --- m11: regex literales en lineasEjecutables ------------------------------------------------

test('m11: un regex literal no abre modo string ni comentario', () => {
  assert.deepEqual(lineasEjecutables("const r = /\"/u; assert.ok(x); // nota"), ['const r = /"/u; assert.ok(x); ']);
  assert.deepEqual(lineasEjecutables("f(/\\/\\/no/, 'a'); // c"), ["f(/\\/\\/no/, 'a'); "]);
  assert.deepEqual(lineasEjecutables("x = [/[/']/]; // c"), ["x = [/[/']/]; "]);
  assert.deepEqual(lineasEjecutables('y = a / b / c; // c'), ['y = a / b / c; ']);
  assert.deepEqual(lineasEjecutables("/'abc/.test(s); // c"), ["/'abc/.test(s); "]);
  assert.deepEqual(lineasEjecutables("z = (/abc\nw = 'x'; // c"), ['z = (/abc', "w = 'x'; "]);
});

// --- m12: respaldo sin cambios sin commitear --------------------------------------------------

test('m12: respaldo versionado con cambios sin commitear → REJECTED', () => {
  const m = motivos('Usa medium. <!-- respaldo: tests/r.test.mjs "medium" -->', { 'tests/r.test.mjs': TEST_OK }, { limpio: () => false });
  assert.match(m[0], /cambios sin commitear/u);
});

test('m12: por defecto usa git ls-files exacto y git diff --quiet HEAD', () => {
  const md = 'Usa medium. <!-- respaldo: tests/r.test.mjs "medium" -->\n';
  const dir = proyecto({ 'README.md': md, 'tests/r.test.mjs': TEST_OK });
  const correr = () => { const err = []; const code = main(['check', join(dir, 'README.md')], { write: () => {}, writeError: (l) => err.push(l) }); return { code, err }; };
  try {
    git(dir, 'init', '-q');
    git(dir, 'add', 'tests/r.test.mjs');
    let r = correr();
    assert.equal(r.code, 1);
    assert.match(r.err[0], /cambios sin commitear/u);
    git(dir, 'commit', '-q', '-m', 'x');
    assert.equal(correr().code, 0);
    writeFileSync(join(dir, 'tests', 'r.test.mjs'), `${TEST_OK}// cambio\n`);
    r = correr();
    assert.equal(r.code, 1);
    assert.match(r.err[0], /cambios sin commitear/u);
    git(dir, 'commit', '-q', '-am', 'y');
    writeFileSync(join(dir, 'README.md'), 'Usa medium. <!-- respaldo: tests/R.test.mjs "medium" -->\n');
    r = correr();
    assert.equal(r.code, 1);
    assert.match(r.err[0], /no existe|no está versionad/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- m13: tope por bloque y VACÍO solo en el runtime instalado --------------------------------

test('m13: el tope de sin-respaldo cuenta bloques, no marcas', () => {
  const md = Array.from({ length: MAX_SIN_RESPALDO }, (_, i) => `P${i}. <!-- sin-respaldo: descripción del público ${i} --> <!-- sin-respaldo: segunda marca del bloque ${i} -->`).join('\n\n');
  const r = checkReadme(md, opts({}));
  assert.equal(r.ok, true, JSON.stringify(r.violaciones));
  assert.equal(r.sinRespaldo.length, MAX_SIN_RESPALDO);
});

test('m13: sin README en el repo fuente → REJECTED; en un runtime instalado → VACÍO', () => {
  const fuente = proyecto({});
  const instalado = proyecto({ 'INSTALADO.json': '{}' });
  const porForma = proyecto({});
  const runtime = join(porForma, '.ia-stack', 'runtime');
  mkdirSync(runtime, { recursive: true });
  const correr = (root) => { const out = []; const err = []; const code = main(['check'], { root, write: (l) => out.push(l), writeError: (l) => err.push(l) }); return { code, out, err }; };
  try {
    const a = correr(fuente);
    assert.equal(a.code, 1);
    assert.match(a.err[0], /^REJECTED: no hay README en .*no es un runtime instalado/u);
    const b = correr(instalado);
    assert.equal(b.code, 0);
    assert.match(b.out[0], /^VACÍO: /u);
    assert.equal(correr(runtime).code, 0);
  } finally {
    for (const d of [fuente, instalado, porForma]) rmSync(d, { recursive: true, force: true });
  }
});
