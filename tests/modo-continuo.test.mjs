// Modo continuo: el protocolo sigue de fase en fase sin pedir «¿sigo?», cierra cada fase con un commit
// local y pregunta sólo con opciones. Existía hasta la 3.4.2 y se perdió en la 3.4.4.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const modulo = async () => import('../scripts/cerrar-fase.mjs');

test('SKILL.md manda el modo continuo, el commit por fase y las preguntas con opciones', () => {
  const s = leer('SKILL.md');
  assert.match(s, /skills\/modo-continuo\.md/u);
  assert.match(s, /AskUserQuestion/u);
  assert.match(s, /sin preguntar «¿sigo\?»/u);
  assert.match(s, /commit local al cerrar cada fase/iu);
});

test('la guía dice cuándo se frena, cómo se pregunta y qué no se decide sin la persona', () => {
  const g = leer('skills/modo-continuo.md');
  for (const h of ['## El loop', '## Cuándo se pregunta', '## Cómo se pregunta', '## Commit de la fase']) assert.ok(g.includes(h), h);
  for (const accion of ['push', 'merge', 'deploy', 'pago', 'instalar', 'credenciales']) assert.match(g, new RegExp(accion, 'iu'), accion);
  assert.match(g, /\*\*A\)\*\*/u, 'falta la forma para hosts sin selector');
  assert.match(g, /sin respuesta[^.]*no (es|hay) aprobación/iu);
});

test('las fases 1 a 7 cierran con su commit y siguen; las aprobaciones se ofrecen como opción', () => {
  for (const f of ['01-pedido', '02-caio', '03-research', '04-marca', '05-spec', '06-preview', '07-build']) {
    assert.match(leer(`phases/${f}.md`), /cerrar-fase\.mjs --fase \d/u, f);
  }
  for (const f of ['01-pedido', '03-research', '04-marca', '06-preview']) {
    assert.match(leer(`phases/${f}.md`), /- ¿[^\n]*\?[^\n]* — apruebo (pedido|research|marca|preview) v1 \(recomendada\) \| /u, f);
  }
});

test('producción no se aprueba con un clic: se escribe la orden', () => {
  assert.match(leer('skills/modo-continuo.md'), /apruebo produccion <sha>[^\n]*se escribe/u);
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'ia-cerrar-fase-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'prueba');
  git('config', 'user.email', 'prueba@example.invalid');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(dir, 'base.txt'), 'x\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  mkdirSync(join(dir, 'docs'));
  return { dir, git, fin: () => rmSync(dir, { recursive: true, force: true }) };
}

test('commitea sólo lo de la fase: lo ajeno y lo que ya estaba en el índice quedan como estaban', async () => {
  const { main } = await modulo();
  const r = repo();
  try {
    writeFileSync(join(r.dir, 'docs/pedido.md'), 'pedido\n');
    writeFileSync(join(r.dir, 'docs/notas-mias.md'), 'de la persona\n');
    writeFileSync(join(r.dir, 'ajeno.txt'), 'staged\n');
    r.git('add', 'ajeno.txt');
    const out = [];
    assert.equal(main(['--fase', '1'], { cwd: r.dir, escribir: (s) => out.push(s) }), 0);
    assert.deepEqual(r.git('show', '--name-only', '--format=', 'HEAD').trim().split('\n'), ['docs/pedido.md']);
    const estado = r.git('status', '--porcelain');
    assert.match(estado, /^A {2}ajeno\.txt$/mu);
    assert.match(estado, /^\?\? docs\/notas-mias\.md$/mu);
    assert.match(r.git('log', '-1', '--format=%s'), /^docs\(fase-1\): /u);
    assert.match(out.join(''), /OK: fase 1/u);
  } finally { r.fin(); }
});

test('sin cambios es VACÍO y no crea un commit; se puede repetir', async () => {
  const { main } = await modulo();
  const r = repo();
  try {
    const antes = r.git('rev-parse', 'HEAD');
    const out = [];
    assert.equal(main(['--fase', '5'], { cwd: r.dir, escribir: (s) => out.push(s) }), 0);
    assert.match(out.join(''), /VACÍO/u);
    assert.equal(r.git('rev-parse', 'HEAD'), antes);
  } finally { r.fin(); }
});

test('suma rutas explícitas y rechaza las que salen del proyecto, las ignoradas y los comodines', async () => {
  const { main } = await modulo();
  const r = repo();
  try {
    writeFileSync(join(r.dir, '.gitignore'), 'secreto.txt\n');
    writeFileSync(join(r.dir, 'secreto.txt'), 's\n');
    writeFileSync(join(r.dir, 'marca.html'), 'm\n');
    const correr = (...a) => { const e = []; return [main(a, { cwd: r.dir, escribir: () => {}, error: (s) => e.push(s) }), e.join('')]; };
    for (const ruta of ['../fuera.txt', 'secreto.txt', '*.txt', '.', 'docs', 'no-existe.md', ':/']) {
      const [codigo, error] = correr('--fase', '4', '--rutas', ruta);
      assert.equal(codigo, 1, ruta);
      assert.match(error, /REJECTED/u, ruta);
    }
    assert.equal(correr('--fase', '4', '--rutas', 'marca.html')[0], 0);
    assert.equal(r.git('show', '--name-only', '--format=', 'HEAD').trim(), 'marca.html');
    for (const uso of [[], ['--fase', '10'], ['--fase', 'x'], ['--nada']]) assert.equal(correr(...uso)[0], 2);
  } finally { r.fin(); }
});

test('las fases 8 y 9 tienen su propio commit: el script lo dice y no lo reemplaza', async () => {
  const { main } = await modulo();
  const e = [];
  assert.equal(main(['--fase', '8'], { cwd: raiz, escribir: () => {}, error: (s) => e.push(s) }), 2);
  assert.match(e.join(''), /recibo/u);
});

test('un borrado de la fase también se commitea y un commit que falla sale 1', async () => {
  const { main } = await modulo();
  const r = repo();
  try {
    writeFileSync(join(r.dir, 'docs/spec.md'), 's\n');
    assert.equal(main(['--fase', '5'], { cwd: r.dir, escribir: () => {} }), 0);
    rmSync(join(r.dir, 'docs/spec.md'));
    assert.equal(main(['--fase', '5'], { cwd: r.dir, escribir: () => {} }), 0);
    assert.equal(existsSync(join(r.dir, 'docs/spec.md')), false);
    assert.equal(r.git('status', '--porcelain').trim(), '');
    writeFileSync(join(r.dir, 'docs/spec.md'), 's2\n');
    writeFileSync(join(r.dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const e = [];
    assert.equal(main(['--fase', '5'], { cwd: r.dir, escribir: () => {}, error: (s) => e.push(s) }), 1);
    assert.match(e.join(''), /REJECTED/u);
  } finally { r.fin(); }
});

test('el CLI corre solo: sin inyectar nada escribe en stdout y stderr, y un mensaje propio se respeta', async () => {
  const { main } = await modulo();
  const r = repo();
  const cli = join(raiz, 'scripts/cerrar-fase.mjs');
  try {
    assert.match(execFileSync(process.execPath, [cli, '--fase', '2'], { cwd: r.dir, encoding: 'utf8' }), /VACÍO/u);
    assert.throws(() => execFileSync(process.execPath, [cli, '--fase', '2', '--rutas', 'nada.md'], { cwd: r.dir, stdio: 'pipe' }), (e) => e.status === 1);
    writeFileSync(join(r.dir, 'docs/caio.md'), 'c\n');
    const [so, se] = [process.stdout.write, process.stderr.write];
    let texto = '';
    process.stdout.write = (s) => { texto += s; return true; };
    process.stderr.write = process.stdout.write;
    let codigos;
    try {
      codigos = [main(['--fase', '2', '--mensaje', 'docs: diagnóstico'], { cwd: r.dir }), main([]), main(['--fase', '2', '--rutas', 'docs/caio.md'], { cwd: r.dir })];
    } finally { [process.stdout.write, process.stderr.write] = [so, se]; }
    assert.deepEqual(codigos, [0, 2, 0]);
    assert.match(texto, /OK: fase 2[^]*uso:[^]*VACÍO/u);
    assert.equal(r.git('log', '-1', '--format=%s').trim(), 'docs: diagnóstico');
    rmSync(join(r.dir, 'docs/caio.md'));
    assert.equal(main(['--fase', '2', '--rutas', 'docs/caio.md'], { cwd: r.dir, escribir: () => {} }), 0);
  } finally { r.fin(); }
});
