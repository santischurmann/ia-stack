// Ramas que faltaban para llevar a 100 % protocolo, contraste, tamano y metricas.
// Cada caso nombra la rama que ejercita; el comportamiento ya existía, acá sólo se fija.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { archivosProtocolo } from '../scripts/protocolo.mjs';
import { luminancia } from '../scripts/contraste.mjs';
import { construirRegistro } from '../scripts/metricas.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function run(script, args, { cwd, env: extra } = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(repoRoot, 'scripts', script), ...args], { encoding: 'utf8', env, cwd });
  assert.equal(r.error, undefined);
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function tmp(t) {
  const d = mkdtempSync(join(tmpdir(), 'ia-cob-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

test('protocolo · sin carpeta phases/ devuelve sólo SKILL.md', (t) => {
  const raiz = tmp(t);
  assert.deepEqual(archivosProtocolo(raiz), [join(raiz, 'SKILL.md')]);
});

test('contraste · un color ausente (undefined/null) es inválido', () => {
  assert.throws(() => luminancia(undefined), /no es un color hex/u);
  assert.throws(() => luminancia(null), /no es un color hex/u);
});

function proyectoConDiff(t) {
  const root = tmp(t);
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q');
  mkdirSync(join(root, '.ia-stack'));
  writeFileSync(join(root, '.ia-stack', 'ESTADO.md'), '## Fase\n5\n\n## Tamaño\nmedio\n\n## Cola\n\n## Cómo retomar\nx\n');
  writeFileSync(join(root, 'a.txt'), 'a');
  git('add', '-A');
  git('commit', '-qm', 'uno');
  writeFileSync(join(root, 'a.txt'), 'b');
  return root;
}

test('tamano · --diff sin --proyecto usa el directorio actual', (t) => {
  const root = proyectoConDiff(t);
  const r = run('tamano.mjs', ['--diff', 'HEAD'], { cwd: root });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /OK: 1 archivos/u);
});

test('tamano · --diff sin git en el PATH rechaza sin stderr', (t) => {
  const root = proyectoConDiff(t);
  const r = run('tamano.mjs', ['--diff', 'HEAD', '--proyecto', root], { env: { PATH: '', Path: '' } });
  assert.equal(r.status, 1);
  assert.match(r.out, /REJECTED: git diff HEAD falló: $/mu);
});

test('metricas · cierre con --retrabajos inválido', () => {
  assert.deepEqual(construirRegistro('cierre', { retrabajos: 'x', escaladas: '1' }), { ok: false, reason: 'valor inválido o ausente: --retrabajos' });
});

test('metricas · resumen sin --proyecto, sin bloques y con una sola ronda EGM', (t) => {
  const root = tmp(t);
  mkdirSync(join(root, '.ia-stack'));
  writeFileSync(join(root, '.ia-stack', 'metricas.jsonl'), `${JSON.stringify({ tipo: 'egm', ts: 'x', pieza: 'p', lectores: 1, ronda: 1, altos: 0, medios: 1, bajos: 2 })}\n`);
  const r = run('metricas.mjs', ['resumen'], { cwd: root });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /bloques: 0 \(por fase: ninguno; por modelo: ninguno\)/u);
  assert.match(r.out, /ventana máx: desconocida/u);
  assert.match(r.out, /egm: 1 ronda \(última: 0 altos, 1 medios, 2 bajos\)/u);
});

test('metricas · resumen con archivo vacío: cero rondas EGM', (t) => {
  const root = tmp(t);
  mkdirSync(join(root, '.ia-stack'));
  writeFileSync(join(root, '.ia-stack', 'metricas.jsonl'), '\n');
  const r = run('metricas.mjs', ['resumen', '--proyecto', root]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /egm: 0 rondas\n/u);
});
