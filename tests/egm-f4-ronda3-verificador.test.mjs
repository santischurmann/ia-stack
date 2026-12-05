// F4 · Ronda 3 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes pasaba en verde.
//
// EL PROBLEMA QUE RESUELVE. Un respaldo `scripts/**/*.mjs` que no parsea igual respaldaba: el ancla
// estaba en un string de un archivo que node no puede cargar, así que el comportamiento prometido no
// existe. Y un respaldo que es un enlace simbólico apunta a cualquier lado (incluso fuera de la lista
// blanca) mientras git versiona solo el enlace. Además el LIMITE impreso no avisaba de dos falsos
// rojos conocidos ni de que copiar frases del README dentro de código válido sigue pasando.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, main } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos, extra = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
  ...extra,
});
const motivos = (md, archivos, extra) => checkReadme(md, opts(archivos, extra)).violaciones.map((v) => v.motivo);

const SCRIPT_OK = "throw new Error('vale una vez');\n";
const TEST_OK = "import assert from 'node:assert/strict';\nassert.equal(1, 1, 'vale una vez');\n";
const MD_SCRIPT = 'Se usa y vale una vez. <!-- respaldo: scripts/<x>.mjs "vale una vez" -->';

function proyecto(archivos) {
  const dir = mkdtempSync(join(tmpdir(), 'egm-f4r3-'));
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true });
    writeFileSync(join(dir, ruta), contenido);
  }
  return dir;
}
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: 'ignore' });

// --- respaldo scripts/**/*.mjs que no parsea ----------------------------------------------------

test('respaldo .mjs con sintaxisOk falso → REJECTED «respaldo .mjs que no parsea»', () => {
  const m = motivos(MD_SCRIPT, { 'scripts/<x>.mjs': SCRIPT_OK }, { sintaxisOk: () => false });
  assert.equal(m.length, 1);
  assert.match(m[0], /^respaldo \.mjs que no parsea: scripts\/<x>\.mjs/u);
});

test('sintaxisOk solo se consulta para scripts/**/*.mjs, una vez por ruta, con (ruta, root)', () => {
  const llamadas = [];
  const sintaxisOk = (ruta, root) => { llamadas.push([ruta, root]); return true; };
  const md = [MD_SCRIPT, MD_SCRIPT, 'Usa vale una vez. <!-- respaldo: tests/<r>.test.mjs "vale una vez" -->', 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->'].join('\n\n');
  const r = checkReadme(md, opts({ 'scripts/<x>.mjs': SCRIPT_OK, 'tests/<r>.test.mjs': TEST_OK, 'SKILL.md': 'vale una vez\n' }, { sintaxisOk }));
  assert.equal(r.ok, true, JSON.stringify(r.violaciones));
  assert.deepEqual(llamadas, [['scripts/<x>.mjs', '/raiz']]);
});

// --- respaldo symlink ---------------------------------------------------------------------------

test('respaldo que es un enlace simbólico → REJECTED, en cualquier carpeta', () => {
  const symlink = () => true;
  const m = motivos(MD_SCRIPT, { 'scripts/<x>.mjs': SCRIPT_OK }, { symlink });
  assert.equal(m.length, 1);
  assert.match(m[0], /^respaldo symlink: scripts\/<x>\.mjs es un enlace simbólico/u);
  const m2 = motivos('Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->', { 'SKILL.md': 'vale una vez\n' }, { symlink });
  assert.match(m2[0], /^respaldo symlink: SKILL\.md/u);
});

test('symlink recibe la ruta absoluta resuelta contra root', () => {
  const vistos = [];
  const r = checkReadme(MD_SCRIPT, opts({ 'scripts/<x>.mjs': SCRIPT_OK }, { symlink: (abs) => { vistos.push(rel(abs)); return false; } }));
  assert.equal(r.ok, true);
  assert.deepEqual(vistos, ['scripts/<x>.mjs']);
});

// --- defaults reales en main: node --check y lstat ----------------------------------------------

test('main: por defecto corre node --check sobre el respaldo .mjs y lstat sobre cada respaldo', () => {
  const md = 'Se usa y vale una vez. <!-- respaldo: scripts/aprobar.mjs "vale una vez" -->\n';
  const dir = proyecto({ 'README.md': md, 'scripts/aprobar.mjs': "throw new Error('vale una vez'\n" });
  const correr = () => { const err = []; const code = main(['check', join(dir, 'README.md')], { write: () => {}, writeError: (l) => err.push(l) }); return { code, err }; };
  try {
    git(dir, 'init', '-q');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'roto');
    let r = correr();
    assert.equal(r.code, 1);
    assert.match(r.err[0], /respaldo \.mjs que no parsea/u);
    writeFileSync(join(dir, 'scripts', 'aprobar.mjs'), SCRIPT_OK);
    git(dir, 'commit', '-q', '-am', 'arreglado');
    r = correr();
    assert.equal(r.code, 0, r.err.join('\n'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: un respaldo real que es symlink → REJECTED (se saltea si el SO no deja crear enlaces)', (t) => {
  const md = 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n';
  const dir = proyecto({ 'README.md': md, 'otro.txt': 'vale una vez\n' });
  try {
    try { symlinkSync('otro.txt', join(dir, 'SKILL.md')); } catch (error) { t.skip(`sin permiso para symlinks: ${error.code}`); return; }
    git(dir, 'init', '-q');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'x');
    const err = [];
    assert.equal(main(['check', join(dir, 'README.md')], { write: () => {}, writeError: (l) => err.push(l) }), 1);
    assert.match(err[0], /respaldo symlink: SKILL\.md/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// --- LIMITE impreso y comentario de cabecera ----------------------------------------------------

test('LIMITE impreso: copiar frases en código válido sigue pasando y falsos rojos conocidos', () => {
  const out = [];
  const md = 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n';
  const code = main(['check', '/raiz/<R>.md'], { ...opts({ '<R>.md': md, 'SKILL.md': 'vale una vez\n' }), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  const limite = out.find((l) => l.startsWith('LIMITE: comprueba'));
  assert.match(limite, /un test o script que copie frases del README dentro de código válido sigue pasando y lo revisa el EGM/u);
  assert.match(limite, /continuación de párrafo que empieza con «N\. » parte el bloque/u);
  assert.match(limite, /código indentado con 4 espacios no queda exento \(usá cercas\)/u);
});

test('cabecera: la marca va en cualquier lugar del bloque, por convención al final', () => {
  const fuente = readFileSync(script, 'utf8').replace(/\r?\n\/\/ ?/gu, ' ');
  assert.match(fuente, /lleva una marca invisible en cualquier lugar del bloque \(por convención al final\)/u);
  assert.doesNotMatch(fuente, /lleva al final una marca invisible/u);
});
