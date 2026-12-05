// verify-deps: SCA con `npm audit`, sin red en las pruebas (el runner se inyecta).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verify-deps.mjs');
const { USAGE, defaultRunner, main } = await import(pathToFileURL(script).href);

function capture(args, options = {}) {
  const out = [];
  const err = [];
  const status = main(args, { write: (t) => out.push(t), writeError: (t) => err.push(t), ...options });
  return { status, out: out.join('\n'), err: err.join('\n') };
}

const withLock = (name = 'package-lock.json') => (path) => path.endsWith(name);
const audit = (vulnerabilities, extra = {}) => () => ({ status: 1, stdout: JSON.stringify({ metadata: { vulnerabilities }, ...extra }), stderr: '' });
const zeros = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };

test('sin lockfile npm: aviso y 0, sin correr npm', () => {
  let ran = false;
  const r = capture(['check'], { exists: () => false, runner: () => { ran = true; } });
  assert.equal(r.status, 0);
  assert.match(r.out, /^AVISO: .*sin lockfile de npm/u);
  assert.equal(ran, false);
});

test('corre npm audit --omit=dev --json en la carpeta pedida', () => {
  const calls = [];
  const r = capture(['check', '--dir', 'web'], {
    isDirectory: () => true,
    exists: withLock('npm-shrinkwrap.json'),
    runner: (args, opts) => { calls.push([args, opts.cwd]); return audit(zeros)(); },
  });
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /^OK: npm audit sin vulnerabilidades/u);
  assert.deepEqual(calls[0][0], ['audit', '--omit=dev', '--json']);
  assert.ok(calls[0][1].endsWith('web'));
});

test('crítico o alto: sale 1 y nombra los paquetes', () => {
  const vulns = { a: { severity: 'high' }, b: { severity: 'critical' }, c: { severity: 'low' } };
  const r = capture(['check'], { exists: withLock(), runner: audit({ ...zeros, high: 1, critical: 1, low: 1 }, { vulnerabilities: vulns }) });
  assert.equal(r.status, 1);
  assert.match(r.err, /REJECTED: 1 crítica\(s\) y 1 alta\(s\)/u);
  assert.match(r.err, /a \(high\), b \(critical\)/u);
  const sinLista = capture(['check'], { exists: withLock(), runner: audit({ ...zeros, high: 2 }) });
  assert.equal(sinLista.status, 1);
});

test('moderadas o bajas: aviso y 0', () => {
  const r = capture(['check'], { exists: withLock(), runner: audit({ ...zeros, moderate: 2, low: 1 }) });
  assert.equal(r.status, 0);
  assert.match(r.out, /^AVISO: npm audit encontró 2 moderada\(s\) y 1 baja\(s\)/u);
});

test('sin red o con error de audit: needs_validation y nunca verde', () => {
  const casos = [
    () => ({ error: new Error('spawn npm ENOENT'), status: null, stdout: '', stderr: '' }),
    () => { throw new Error('se cortó'); },
    () => ({ status: 1, stdout: '', stderr: 'npm ERR! network' }),
    () => ({ status: 1, stdout: JSON.stringify({ error: { code: 'ENOTFOUND', summary: 'sin red' } }), stderr: '' }),
    () => ({ status: 0, stdout: JSON.stringify({ auditReportVersion: 2 }), stderr: '' }),
    () => ({ status: 0, stdout: '[]', stderr: '' }),
  ];
  for (const runner of casos) {
    const r = capture(['check'], { exists: withLock(), runner });
    assert.equal(r.status, 3, r.out + r.err);
    assert.match(r.err, /^needs_validation: /u);
  }
  assert.match(capture(['check'], { exists: withLock(), runner: casos[3] }).err, /ENOTFOUND/u);
});

test('uso incorrecto: sale 2', () => {
  for (const args of [[], ['scan'], ['check', '--dir'], ['check', '--dir', ' '], ['check', '--x', 'y'], ['check', '--dir', 'a', '--dir', 'b']]) {
    const r = capture(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.equal(r.err, USAGE);
  }
});

test('el runner por omisión corre npm de verdad (sin red: --version)', () => {
  const real = defaultRunner(['--version'], { cwd: repoRoot });
  assert.equal(real.status, 0, real.stderr);
  assert.match(real.stdout.trim(), /^\d+\.\d+\.\d+/u);
  for (const platform of ['win32', 'linux']) {
    const r = defaultRunner(['--version'], { cwd: repoRoot, platform });
    assert.equal(typeof r, 'object');
  }
});

test('la CLI sin lockfile sale 0, y la cabecera documenta uso, salida, límites y crédito', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ia-deps-'));
  try {
    writeFileSync(join(dir, 'package.json'), '{}');
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, [script, 'check'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /AVISO/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const head = readFileSync(script, 'utf8').split('\n').slice(0, 30).join('\n');
  assert.match(head.split('\n')[1], /^\/\/ Ideas adaptadas de .*cyber-neo \(MIT\)/u);
  for (const part of [/Usage:/u, /Exit/u, /LO QUE NO CUBRE/u]) assert.match(head, part);
});

test('el gate de seguridad de la fase 8 suma verify-deps y --history, y gates.json lo lista', () => {
  const fase = readFileSync(join(repoRoot, 'phases', '08-publicar.md'), 'utf8');
  const paso2 = fase.split('\n').find((line) => line.startsWith('2. Seguridad base'));
  assert.match(paso2, /verify-security-baseline\.mjs check --base <base> --history <base>/u);
  assert.match(paso2, /verify-deps\.mjs check/u);
  assert.match(paso2, /needs_validation/u);
  assert.match(fase, /## Gate\n[^#]*verify-deps\.mjs/u);
  const gates = JSON.parse(readFileSync(join(repoRoot, 'contracts', 'gates.json'), 'utf8'));
  assert.ok(gates.gates.find((g) => g.n === 4).scripts.includes('verify-deps.mjs'));
});

test('con un lockfile de pnpm, yarn o bun, el AVISO nombra el que no audita', () => {
  for (const name of ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']) {
    const r = capture(['check'], { exists: (path) => path.endsWith(name), runner: () => { throw new Error('no debía correr'); } });
    assert.equal(r.status, 0);
    assert.match(r.out, /^AVISO: .*sin lockfile de npm/u);
    assert.ok(r.out.includes(`${name} no se audita`), r.out);
  }
  assert.doesNotMatch(capture(['check'], { exists: () => false }).out, /no se audita/u);
});

test('en Windows npm corre por cmd.exe sin shell: true (sin DEP0190 en Node 24)', () => {
  const code = `import(${JSON.stringify(pathToFileURL(script).href)}).then(({ defaultRunner }) => { defaultRunner(['--version'], { cwd: ${JSON.stringify(repoRoot)}, platform: 'win32' }); });`;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /DEP0190/u);
  assert.match(readFileSync(script, 'utf8'), /'cmd\.exe', \['\/d', '\/s', '\/c', 'npm\.cmd'/u);
});

test('--dir que no existe o no es carpeta: uso incorrecto (2), no «no hay qué auditar»', () => {
  const r = capture(['check', '--dir', 'no-existe'], { isDirectory: () => false, exists: () => false, runner: () => { throw new Error('no debía correr'); } });
  assert.equal(r.status, 2);
  assert.match(r.err, /no-existe.*no es una carpeta/u);
  assert.equal(r.out, '');
  // Sin inyectar: el chequeo real de carpeta.
  const real = capture(['check', '--dir', join(tmpdir(), 'ia-deps-no-existe-' + process.pid)]);
  assert.equal(real.status, 2);
  assert.equal(capture(['check', '--dir', script]).status, 2);
});
