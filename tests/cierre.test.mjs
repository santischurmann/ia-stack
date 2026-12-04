import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { candidatos, parseWorktrees, tieneIrremplazables } from '../scripts/cierre.mjs';

const script = join(dirname(dirname(fileURLToPath(import.meta.url))), 'scripts', 'cierre.mjs');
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
  assert.deepEqual(r.worktreesBorrables, ['/r/wt/a']);
});

test('tieneIrremplazables detecta .mq5, .mqh y .env aunque estén ignorados por git', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-irr-'));
  try {
    assert.equal(tieneIrremplazables(dir), false);
    mkdirSync(join(dir, 'sub', 'hondo'), { recursive: true });
    writeFileSync(join(dir, 'sub', 'hondo', 'EA.mq5'), '//');
    assert.equal(tieneIrremplazables(dir), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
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

test('tieneIrremplazables: carpeta inexistente es false; salta node_modules; ve .env', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-irr2-'));
  try {
    assert.equal(tieneIrremplazables(join(dir, 'no')), false);
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(join(dir, 'node_modules', 'x.mq5'), '');
    writeFileSync(join(dir, 'a.txt'), '');
    assert.equal(tieneIrremplazables(dir), false);
    writeFileSync(join(dir, '.env.local'), '');
    assert.equal(tieneIrremplazables(dir), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function repoConWorktree(fuente) {
  const dir = mkdtempSync(join(tmpdir(), 'cierre-ap-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  writeFileSync(join(dir, '.gitignore'), '*.mq5\n');
  git('add', '.');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'a');
  git('worktree', 'add', '-q', '-b', 'hecha', join(dir, 'wt'));
  if (fuente) writeFileSync(join(dir, 'wt', 'EA.mq5'), '//');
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

test('CLI --aplicar conserva el worktree con .mq5 ignorado y su rama', () => {
  const { dir, git } = repoConWorktree(true);
  try {
    const r = spawnSync(process.execPath, [script, '--repo', dir, '--aplicar'], { encoding: 'utf8' });
    assert.match(r.stdout, /CONSERVADOS/);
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
    const linea = r.stdout.split('\n').find((l) => l.startsWith('ramas borrables'));
    assert.doesNotMatch(linea, /solo-en-master/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
