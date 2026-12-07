// Ramas que faltaban para llevar a 100 % aprobar, handoff y leccion.
import assert from 'node:assert/strict';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { ENCABEZADO, errorDeTipo, registrarEnTexto, usarEnTexto } from '../scripts/aprobar.mjs';
import { sealLineFor } from '../scripts/verify-audit-chain.mjs';
import { ejecutar as handoff, leerTopes } from '../scripts/handoff.mjs';
import { agregarLeccion, causasRepetidas } from '../scripts/leccion.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function run(script, args, { cwd, env: extra, input, stdio } = {}) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  // El hook prefiere CLAUDE_PROJECT_DIR al cwd del evento: si la suite corre dentro de Claude Code, no escribe en el repo.
  delete env.CLAUDE_PROJECT_DIR;
  Object.assign(env, extra);
  const r = spawnSync(process.execPath, [join(repoRoot, 'scripts', script), ...args], { encoding: 'utf8', env, cwd, input, stdio });
  assert.equal(r.error, undefined);
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function tmp(t) {
  const d = mkdtempSync(join(tmpdir(), 'ia-cob-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

// ── aprobar ──────────────────────────────────────────────────────────────

test('aprobar · errorDeTipo con ref ausente', () => {
  assert.match(errorDeTipo('spec', undefined), /^«» no sirve: --tipo spec/u);
});

test('aprobar · registrarEnTexto sin texto ni quien', () => {
  assert.deepEqual(registrarEnTexto(ENCABEZADO, { tipo: 'spec', ref: 'v1' }), { ok: false, reason: 'falta el texto literal de la aprobación' });
  const r = registrarEnTexto(ENCABEZADO, { tipo: 'spec', ref: 'v1', texto: 'dale' });
  assert.equal(r.ok, true);
  assert.match(r.append, /\| usuario \| aprobado \| chain:/u);
});

test('aprobar · usarEnTexto con una tabla mal formada', () => {
  const r = usarEnTexto(`${ENCABEZADO}| a | b |\n`, 'abcdef1');
  assert.equal(r.ok, false);
  assert.match(r.reason, /columnas/u);
});

test('aprobar · check con la cadena íntegra pero una fila mal formada', (t) => {
  const root = tmp(t);
  const sellada = sealLineFor(ENCABEZADO, '| a | b');
  assert.equal(sellada.ok, true, sellada.reason);
  mkdirSync(join(root, '.ia-stack'));
  writeFileSync(join(root, '.ia-stack', 'APROBACIONES.md'), ENCABEZADO + sellada.append);
  const r = run('aprobar.mjs', ['check', '--proyecto', root]);
  assert.equal(r.status, 1);
  assert.match(r.out, /REJECTED: fila con/u);
});

test('aprobar · registrar con un quien que no es humano sale 1 (no es error de uso)', (t) => {
  const root = tmp(t);
  const r = run('aprobar.mjs', ['registrar', '--tipo', 'spec', '--ref', 'v1', '--texto', 'ok', '--quien', 'claude', '--proyecto', root]);
  assert.equal(r.status, 1);
  assert.match(r.out, /no es un humano/u);
});

test('aprobar · registrar con una pieza con espacios es error de uso', (t) => {
  const r = run('aprobar.mjs', ['registrar', '--tipo', 'spec', '--ref', 'v1', '--texto', 'ok', '--pieza', 'a b', '--proyecto', tmp(t)]);
  assert.equal(r.status, 2);
  assert.match(r.out, /la pieza no puede ser vacía ni llevar espacios/u);
});

test('aprobar · hook sin cwd en el evento usa el directorio actual', (t) => {
  const root = tmp(t);
  const r = run('aprobar.mjs', ['hook'], { cwd: root, input: JSON.stringify({ prompt: 'apruebo spec v1' }), env: { IA_STACK_QUIEN: '' } });
  assert.equal(r.status, 0, r.out);
  assert.match(readFileSync(join(root, '.ia-stack', 'APROBACIONES.md'), 'utf8'), /\| spec \| spec \| v1 \|/u);
});

test('aprobar · hook rechaza si quien no es humano', (t) => {
  const root = tmp(t);
  const r = run('aprobar.mjs', ['hook'], { input: JSON.stringify({ prompt: 'apruebo spec v1', cwd: root }), env: { IA_STACK_QUIEN: 'claude' } });
  assert.equal(r.status, 1);
  assert.match(r.out, /REJECTED: no se registró la aprobación/u);
});

test('aprobar · hook con stdin ilegible no hace nada', (t) => {
  const root = tmp(t);
  // Un descriptor abierto sólo para escritura: leerlo como stdin falla (EBADF).
  const fd = openSync(join(root, 'stdin.txt'), 'w');
  t.after(() => closeSync(fd));
  const r = run('aprobar.mjs', ['hook'], { cwd: root, stdio: [fd, 'pipe', 'pipe'] });
  assert.equal(r.status, 0, r.out);
  assert.equal(r.out, '');
});

// ── handoff ──────────────────────────────────────────────────────────────

test('handoff · leerTopes con un contrato ilegible', (t) => {
  assert.throws(() => leerTopes(join(tmp(t), 'no-existe.json')), /contrato sin contexto\.handoff/u);
});

test('handoff · mostrar con argumentos inválidos no corta el hook', () => {
  const r = handoff(['mostrar', '--otro']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^handoff: argumento desconocido: --otro/u);
});

test('handoff · mostrar avisa cuando el handoff es viejo', (t) => {
  const root = tmp(t);
  const topes = leerTopes();
  const ruta = join(root, topes.archivo);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, '## Objetivo\na\n## Decisiones\nb\n## Archivos clave\nc\n## Pendientes\nd\n## Cómo retomar\ne');
  const antes = new Date(Date.now() - (topes.max_horas + 2) * 3600000);
  utimesSync(ruta, antes, antes);
  const r = handoff(['mostrar', '--proyecto', root]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^handoff viejo \(\d+ h\)/u);
  assert.match(r.stdout, /## Cómo retomar\ne\n$/u);
});

// ── leccion ──────────────────────────────────────────────────────────────

test('leccion · agregarLeccion sobre un texto sin salto final', () => {
  const r = agregarLeccion('# Lecciones', { tipo: 'retrabajo', sintoma: 'el test quedó en rojo', causa: 'faltaba un caso borde', archivo: 'scripts/leccion.mjs' }, '01-12-2026');
  assert.equal(r.ok, true, r.reason);
  assert.match(r.texto, /^# Lecciones\n\n## 01-12-2026 · retrabajo/u);
});

test('leccion · causasRepetidas ignora encabezados sin fecha y bloques sin causa', () => {
  const texto = '# L\n\n## Notas\nCausa: x\n\n## 01-12-2026 · retrabajo\nSíntoma: s\n\n## 02-12-2026 · retrabajo\nCausa: x\n';
  assert.deepEqual(causasRepetidas(texto, { hoy: '03-12-2026' }), []);
});

test('leccion · una opción desconocida es error de uso', () => {
  assert.equal(run('leccion.mjs', ['repetidas', '--zzz']).status, 2);
});

test('leccion · repetidas con --dias inválido es error de uso', (t) => {
  assert.equal(run('leccion.mjs', ['repetidas', '--dias', 'x', '--proyecto', tmp(t)]).status, 2);
});

test('leccion · repetidas sin --proyecto ni --dias ni archivo', (t) => {
  const r = run('leccion.mjs', ['repetidas'], { cwd: tmp(t) });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /sin repetidas/u);
});
