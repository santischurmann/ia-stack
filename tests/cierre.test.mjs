import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test, { after } from 'node:test';
import { candidatos, parseWorktrees, protegido } from '../scripts/cierre.mjs';

const script = join(dirname(dirname(fileURLToPath(import.meta.url))), 'scripts', 'cierre.mjs');
// Carpeta personal de mentira: declara una extensión propia, y el test no depende de la de quien lo corre.
const CASA = mkdtempSync(join(tmpdir(), 'cierre-casa-'));
const lista = (base, x) => { mkdirSync(join(base, '.claude'), { recursive: true }); writeFileSync(join(base, '.claude', 'irreplaceable-sources.local.json'), typeof x === 'string' ? x : JSON.stringify({ del_proyecto: x.map((extension) => ({ extension, why: 'fuente de prueba que no está en git' })) })); };
lista(CASA, ['.fuente', '.compilado']);
process.env.HOME = CASA;
process.env.USERPROFILE = CASA;
after(() => rmSync(CASA, { recursive: true, force: true }));
const HOY = Date.parse('2026-12-04T12:00:00Z');
const DIA = 86400000;

test('parseWorktrees lee la salida porcelain de git', () => {
  const salida = 'worktree /r\nHEAD a\nbranch refs/heads/main\n\nworktree /r/wt/x\nHEAD b\nbranch refs/heads/feat-x\n\n';
  assert.deepEqual(parseWorktrees(salida), [
    { ruta: '/r', rama: 'main' },
    { ruta: '/r/wt/x', rama: 'feat-x' },
  ]);
});

test('candidatos: ramas mergeadas y ramas sin commits hace >7 días; nunca main ni la actual', () => {
  const ramas = [
    { nombre: 'main', mergeada: true, ultimo: HOY },
    { nombre: 'actual', mergeada: true, ultimo: HOY, actual: true },
    { nombre: 'vieja-mergeada', mergeada: true, ultimo: HOY - DIA },
    { nombre: 'abandonada', mergeada: false, ultimo: HOY - 10 * DIA },
    { nombre: 'viva', mergeada: false, ultimo: HOY - 2 * DIA },
  ];
  const worktrees = [{ ruta: '/r', rama: 'main' }, { ruta: '/r/wt/a', rama: 'vieja-mergeada' }];
  const r = candidatos({ ramas, worktrees, hoy: HOY });
  assert.deepEqual(r.ramasBorrables, ['vieja-mergeada']);
  assert.deepEqual(r.ramasRevisar, ['abandonada']);
  assert.deepEqual(r.worktreesBorrables.map((w) => w.ruta), ['/r/wt/a']);
});


test('CLI en un repo real sin basura: dry-run y sale 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-'));
  try {
    const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    writeFileSync(join(dir, 'a.txt'), 'a');
    git('add', '.');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'a');
    git('branch', 'mergeada');
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /dry-run/);
    assert.match(r.stdout, /mergeada/);
    assert.equal(git('branch', '--list', 'mergeada').stdout.trim().length > 0, true, 'dry-run no borra');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('parseWorktrees: HEAD separado no tiene rama', () => {
  assert.deepEqual(parseWorktrees('worktree /r\nHEAD a\ndetached\n'), [{ ruta: '/r', rama: null }]);
});


function repoConWorktree(fuente) {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-ap-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  writeFileSync(join(dir, '.gitignore'), '*.fuente\n');
  git('add', '.');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'a');
  git('worktree', 'add', '-q', '-b', 'hecha', join(dir, 'wt'));
  if (fuente) writeFileSync(join(dir, 'wt', 'EA.fuente'), '//');
  return { dir, git };
}

test('CLI --aplicar borra worktree y rama mergeados (base master)', () => {
  const { dir, git } = repoConWorktree(false);
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /modo: aplicar/);
    assert.equal(git('branch', '--list', 'hecha').stdout.trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CLI --aplicar conserva el worktree con .fuente ignorado y su rama', () => {
  const { dir, git } = repoConWorktree(true);
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva/);
    assert.notEqual(git('branch', '--list', 'hecha').stdout.trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CLI sin --repo usa la carpeta actual', () => {
  const { dir } = repoConWorktree(false);
  try {
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    assert.match(r.stdout, /hecha/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CLI: rama mergeada en la base pero no en la rama actual no figura como borrable', () => {
  const { dir, git } = repoConWorktree(false);
  try {
    git('checkout', '-q', '-b', 'otra', 'master');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'b');
    git('checkout', '-q', 'master');
    git('branch', 'solo-en-master', 'master');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'c');
    git('branch', 'solo-en-master', '-f', 'master');
    git('checkout', '-q', 'otra');
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    const linea = r.stdout.split('\n').find((l) => l.startsWith('ramas locales borrables'));
    assert.doesNotMatch(linea, /solo-en-master/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function repoConIgnorado(nombre, contenidoIgnore) {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-ig-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(dir, '.gitignore'), contenidoIgnore);
  git('add', '.');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'a');
  git('worktree', 'add', '-q', '-b', 'hecha', join(dir, 'wt'));
  if (nombre) { mkdirSync(dirname(join(dir, 'wt', nombre)), { recursive: true }); writeFileSync(join(dir, 'wt', nombre), 'x'); }
  return { dir, git };
}

test('P0: cualquier ignorado que no sea junk regenerable protege el worktree (ej. .key)', () => {
  const { dir, git } = repoConIgnorado('config/cliente.key', '*.key\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva.*config\/cliente\.key/s);
    assert.ok(existsSync(join(dir, 'wt', 'config', 'cliente.key')));
    assert.notEqual(git('branch', '--list', 'hecha').stdout.trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('P0: junk regenerable ignorado (node_modules, __pycache__) no protege', () => {
  const { dir } = repoConIgnorado('node_modules/x/i.js', 'node_modules/\n__pycache__/\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout, /worktrees borrables: .*wt/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('P0: si no se puede leer el worktree, se conserva', () => {
  assert.deepEqual(protegido(join(tmpdir(), 'no-existe-' + Date.now())), { motivo: 'no se pudo leer el worktree' });
});

test('P1: si git se niega a borrar, lo informa y sale 2', () => {
  const { dir, git } = repoConIgnorado(null, '');
  try {
    writeFileSync(join(dir, 'wt', 'sucio.txt'), 'x');
    git('-C', join(dir, 'wt'), 'add', 'sucio.txt');
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva|no borrado/);
    assert.notEqual(git('branch', '--list', 'hecha').stdout.trim(), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('P1: --repo que no es un repo git sale 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-nogit-'));
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no es un repo git/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('P1: --repo sin valor sale 1 sin borrar', () => {
  const r = spawnSync(process.execPath, [script, '--repo', '--aplicar'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /falta el valor de --repo/);
});

test('P1: corre aunque la ruta del script venga con la unidad en minúscula', { skip: process.platform !== 'win32' }, () => {
  const ruta = script[0].toLowerCase() + script.slice(1);
  const r = spawnSync(process.execPath, [ruta, '--repo', '--x'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
});

test('P0: carpeta existente que git no puede leer se conserva', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-ng-'));
  try { assert.deepEqual(protegido(dir), { motivo: 'no se pudo leer el worktree' }); }
  finally { rmSync(dir, { recursive: true, force: true }); }
});

test('P1: worktree bloqueado (git worktree lock) → «no borrado» y exit 2', () => {
  const { dir, git } = repoConIgnorado(null, '');
  try {
    git('worktree', 'lock', join(dir, 'wt'));
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stdout, /no borrado — worktree .*wt/);
  } finally { git('worktree', 'unlock', join(dir, 'wt')); rmSync(dir, { recursive: true, force: true }); }
});

test('guarda de main: importado con argv[1] inexistente no ejecuta main', () => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(script).href)}); console.log('ok')`, 'no-existe'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^ok/);
});

test('EGM1: un .fuente o .key ignorado dentro de una carpeta coverage/ o dist/ igual protege', () => {
  const { dir } = repoConIgnorado('datos/coverage/x.fuente', 'datos/coverage/*.fuente\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva .*x\.fuente/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM1: --aplicar no desregistra worktrees ajenos (sin prune)', () => {
  const { dir, git } = repoConIgnorado(null, '');
  try {
    git('worktree', 'add', '-q', '-b', 'viva2', join(dir, 'wt2'));
    git('-C', join(dir, 'wt2'), '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'v');
    rmSync(join(dir, 'wt2'), { recursive: true, force: true }); // disco desmontado
    spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.match(git('worktree', 'list').stdout, /wt2/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM1: opción desconocida sale 1', () => {
  const r = spawnSync(process.execPath, [script, '--aplicr'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /opción desconocida: --aplicr/);
});

test('EGM1: repo sin main ni master sale 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-sinbase-'));
  try {
    spawnSync('git', ['init', '-q', '-b', 'trunk'], { cwd: dir });
    spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'a'], { cwd: dir });
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ni main ni master/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM1: parseWorktrees ignora bloques sin línea worktree', () => {
  assert.deepEqual(parseWorktrees('basura\n\nworktree /r\nHEAD a\n'), [{ ruta: '/r', rama: null }]);
});

test('EGM1: el modo se imprime primero y la rama conservada se explica', () => {
  const { dir } = repoConIgnorado('a.key', '*.key\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout.split('\n')[0], /^modo:/);
    assert.match(r.stdout, /rama hecha también se conserva/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM2: un tag llamado main no cuenta como rama base', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-tag-'));
  try {
    spawnSync('git', ['init', '-q', '-b', 'trunk'], { cwd: dir });
    spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'a'], { cwd: dir });
    spawnSync('git', ['tag', 'main'], { cwd: dir });
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM2: carpetas basura sin distinguir mayúsculas (Dist/)', () => {
  const { dir } = repoConIgnorado('Dist/app.js', 'Dist/\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout, /worktrees borrables: .*wt/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

for (const nombre of ['dist/.envrc', 'node_modules/.env_prod']) {
  test(`EGM3: ${nombre} protege aun dentro de una carpeta basura`, () => {
    const { dir } = repoConIgnorado(nombre, 'dist/\nnode_modules/\n');
    try {
      const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
      assert.match(r.stdout, /se conserva/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('EGM3: argumento suelto sin -- (olvidar --repo) sale 1 sin borrar', () => {
  const r = spawnSync(process.execPath, [script, 'C:/algo', '--aplicar'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /argumento suelto: C:\/algo/);
});

test('EGM4: un .compilado compilado dentro de dist/ protege el worktree', () => {
  const { dir } = repoConIgnorado('dist/EA.compilado', 'dist/\n');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva .*dist\/EA\.compilado/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM4: un repo anidado dentro de node_modules protege (git no muestra su contenido)', () => {
  const { dir } = repoConIgnorado(null, 'node_modules/\n');
  const anidado = join(dir, 'wt', 'node_modules', 'pkg');
  mkdirSync(anidado, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: anidado });
  writeFileSync(join(anidado, 'EA.fuente'), '//');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
    assert.match(r.stdout, /se conserva .*node_modules\/pkg\//);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM4: desde un worktree secundario, la rama del worktree principal no es borrable', () => {
  const { dir, git } = repoConIgnorado(null, 'x\n');
  git('branch', 'x');
  git('checkout', '-q', 'x');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', join(dir, 'wt')], { encoding: 'utf8' });
    assert.match(r.stdout, /mergeadas\): (?!.*\bx\b)/);
    assert.doesNotMatch(r.stdout, /mergeadas\):.*\bx\b/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('EGM4: --repo repetido sale 1', () => {
  const r = spawnSync(process.execPath, [script, '--repo', 'a', '--repo', 'b'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--repo repetido/);
});

test('EGM5: un tag con el mismo nombre que la rama no impide borrarla', () => {
  const { dir, git } = repoConWorktree(false);
  git('tag', 'hecha');
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout);
    assert.doesNotMatch(git('branch', '--list', 'hecha').stdout, /hecha/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('las extensiones propias salen del archivo local del repo o de la carpeta personal', () => {
  for (const [nombre, enRepo, protege] of [['dist/a.fuente', null, true], ['dist/a.propio', ['.propio'], true], ['dist/a.propio', null, false], ['dist/a.p12', null, true]]) {
    const { dir } = repoConIgnorado(nombre, 'dist/\n');
    if (enRepo) lista(dir, enRepo);
    try {
      const r = spawnSync(process.execPath, [script, '--repo', dir], { encoding: 'utf8' });
      assert.equal(/se conserva/.test(r.stdout), protege, `${nombre} ${r.stdout}${r.stderr}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test('con una lista local rota no se borra nada y sale 1', () => {
  for (const rota of ['{', '{}', 'null', '{"del_proyecto":[{"extension":"*"}]}']) {
    const { dir, git } = repoConIgnorado(null, 'x\n');
    lista(dir, rota);
    try {
      const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
      assert.equal(r.status, 1, rota);
      assert.match(git('worktree', 'list').stdout, /wt/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});
