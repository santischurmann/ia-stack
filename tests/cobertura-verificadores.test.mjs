// Ramas que faltaban para llevar a 100 % radar-stack, verify-ci-push, verify-lessons,
// verify-egm-convergencia y verify-platform-scope. Ninguna prueba sale a la red: `fetch` se sustituye.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { compararVersiones, consultar, elegirEstable, fetchJsonReal, versionesNpm, versionesPypi } from '../scripts/radar-stack.mjs';
import { analizarWorkflow } from '../scripts/verify-ci-push.mjs';
import { validateLessons } from '../scripts/verify-lessons.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function run(script, args, { cwd } = {}) {
  const env = { ...process.env };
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

// ── radar-stack ──────────────────────────────────────────────────────────

test('radar-stack · fetchJsonReal: ok devuelve el JSON, no-ok lanza HTTP <status>', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const pedidos = [];
  globalThis.fetch = async (url, opciones) => {
    pedidos.push({ url, accept: opciones.headers.accept, signal: opciones.signal instanceof AbortSignal });
    return url.endsWith('/bien') ? { ok: true, json: async () => ({ a: 1 }) } : { ok: false, status: 404 };
  };
  assert.deepEqual(await fetchJsonReal('https://x.test/bien'), { a: 1 });
  await assert.rejects(fetchJsonReal('https://x.test/mal'), /HTTP 404/u);
  assert.deepEqual(pedidos[0], { url: 'https://x.test/bien', accept: 'application/json', signal: true });
});

test('radar-stack · compararVersiones con largos distintos', () => {
  assert.ok(compararVersiones('1.2', '1.2.1') < 0);
  assert.ok(compararVersiones('1.2.1', '1.2') > 0);
  assert.equal(compararVersiones('1.2', '1.2.0'), 0);
});

test('radar-stack · elegirEstable se queda con la mayor aunque venga primero', () => {
  const ahora = new Date('2026-12-01T00:00:00Z');
  const v = elegirEstable([{ version: '2.0.0', fecha: '2026-01-01' }, { version: '1.0.0', fecha: '2026-01-01' }], { ahora });
  assert.equal(v.version, '2.0.0');
});

test('radar-stack · documentos vacíos o incompletos', () => {
  assert.deepEqual(versionesNpm(undefined), []);
  assert.deepEqual(versionesNpm({ time: { '1.0.0': '2026-01-01' } }), []);
  assert.deepEqual(versionesPypi(undefined), []);
  assert.deepEqual(versionesPypi({ releases: { '1.0': [{ upload_time: '2026-01-01T00:00:00' }] } }), [{ version: '1.0', fecha: '2026-01-01T00:00:00', retirada: false }]);
});

test('radar-stack · un paquete con scope de npm escapa la barra en la URL', async () => {
  const urls = [];
  await consultar(['npm:@scope/pkg', 'npm:plano'], { fetchJson: async (url) => { urls.push(url); return {}; } });
  assert.deepEqual(urls.sort(), ['https://registry.npmjs.org/@scope%2Fpkg', 'https://registry.npmjs.org/plano']);
});

// ── verify-ci-push ───────────────────────────────────────────────────────

test('verify-ci-push · branches vacío en un mapa en línea no dispara problemas', () => {
  assert.deepEqual(analizarWorkflow('on: {push: {branches: }}\n').problemas, []);
});

test('verify-ci-push · una línea del cuerpo de push que no es clave se ignora', () => {
  assert.deepEqual(analizarWorkflow('on:\n  push:\n    algo suelto\n    branches: [main]\n').problemas, []);
});

test('verify-ci-push · on: sin hijos u on: con un hijo que no es clave no se entiende', () => {
  const ilegible = ['no se pudo leer el bloque on: (formato no soportado o ausente)'];
  assert.deepEqual(analizarWorkflow('on:\njobs:\n  a: 1\n').problemas, ilegible);
  assert.deepEqual(analizarWorkflow('on:\n  push suelto\n').problemas, ilegible);
});

test('verify-ci-push · --principal cambia las ramas principales', (t) => {
  const root = tmp(t);
  writeFileSync(join(root, 'ci.yml'), 'on:\n  push:\n    branches: [trunk]\n');
  const ok = run('verify-ci-push.mjs', ['check', '--workflows', root, '--principal', 'trunk, ,otra']);
  assert.equal(ok.status, 0, ok.out);
  const mal = run('verify-ci-push.mjs', ['check', '--workflows', root]);
  assert.equal(mal.status, 1);
  assert.match(mal.out, /ramas que no son la principal: trunk/u);
});

// ── verify-lessons ───────────────────────────────────────────────────────

test('verify-lessons · validateLessons sin opciones no exige fecha tope', () => {
  assert.deepEqual(validateLessons(''), []);
  assert.match(validateLessons('## mal\n')[0], /encabezado mal formado/u);
});

// ── verify-egm-convergencia ──────────────────────────────────────────────

test('verify-egm-convergencia · una opción desconocida es error de uso', () => {
  assert.equal(run('verify-egm-convergencia.mjs', ['check', '--zzz']).status, 2);
});

test('verify-egm-convergencia · sin --proyecto mira el directorio actual', (t) => {
  const r = run('verify-egm-convergencia.mjs', ['check', '--pieza', 'preview', '--tamano', 'chico'], { cwd: tmp(t) });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /OK: preview \(chico\) no corre EGM/u);
});

// ── verify-platform-scope ────────────────────────────────────────────────

test('verify-platform-scope · CLI: sin argumentos sale 2; check en un directorio vacío sale VACÍO', (t) => {
  assert.equal(run('verify-platform-scope.mjs', []).status, 2);
  const root = tmp(t);
  mkdirSync(join(root, 'tests'));
  const r = run('verify-platform-scope.mjs', ['check'], { cwd: root });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^VACÍO:/u);
});
