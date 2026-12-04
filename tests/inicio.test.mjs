// inicio — hook SessionStart: imprime el contexto de arranque (orden de protocolo, ESTADO.md y la fase en curso)
// con tope de 9.500 caracteres (Claude Code corta en 10.000) y el aviso de recorte en la primera línea. Sin `.ia-stack/` no imprime nada. Siempre sale 0.
//
// LO QUE NO CUBRE: que el host inyecte el stdout en la sesión (eso lo garantiza Claude Code, no este script).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { TOPE_CARACTERES, contexto, faseArchivo, main } from '../scripts/inicio.mjs';

const script = join(dirname(dirname(fileURLToPath(import.meta.url))), 'scripts', 'inicio.mjs');
const ESTADO = '# Estado\n\n## Fase\n\n**Feature slug:** demo\n7 — build\n\n## Tamaño\n\nchico\n\n## Cola\n\n- [en curso] hacer algo — ana\n';

function conProyecto(cb, { estado = ESTADO, fase = '# Fase 7 — build\nconstruí con test rojo\n', ia = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ia-inicio-'));
  try {
    if (ia) {
      const phases = join(dir, '.ia-stack', 'runtime', 'phases');
      mkdirSync(phases, { recursive: true });
      if (estado !== null) writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), estado);
      if (fase !== null) writeFileSync(join(phases, '07-build.md'), fase);
      writeFileSync(join(phases, '00-arranque.md'), '# arranque\n');
    }
    cb(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function run(args, env = {}) {
  const e = { ...process.env, ...env };
  delete e.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: e });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test('contexto · incluye la orden de protocolo, ESTADO y la fase, y entra en 9.500 caracteres', () => {
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.match(c, /protocolo IA Stack/u);
    assert.ok(c.includes('.ia-stack/runtime/SKILL.md'));
    assert.ok(c.includes('- [en curso] hacer algo — ana'));
    assert.ok(c.includes('construí con test rojo'));
    assert.ok(c.length <= TOPE_CARACTERES);
    assert.equal(TOPE_CARACTERES, 9500);
  });
});

test('contexto · sin .ia-stack devuelve vacío', () => {
  conProyecto((dir) => assert.equal(contexto(dir), ''), { ia: false });
});

test('contexto · fase enorme se recorta, avisa y el total queda ≤9.500 caracteres', () => {
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    assert.match(c, /fase recortada/u);
    assert.ok(c.includes('- [en curso] hacer algo'));
  }, { fase: 'ñ'.repeat(40000) });
});

test('contexto · ESTADO enorme: la fase queda vacía y el total igual se recorta al tope', () => {
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    assert.match(c, /falta parte de ESTADO.md/u);
  }, { estado: `${ESTADO}${'x'.repeat(40000)}\n` });
});

test('contexto · sin ESTADO o sin fase deducible lo dice y no falla', () => {
  conProyecto((dir) => assert.match(contexto(dir), /sin ESTADO\.md/u), { estado: null });
  conProyecto((dir) => assert.match(contexto(dir), /Fase en curso: no se pudo deducir/u), { estado: '## Fase\n\nsin número\n' });
  conProyecto((dir) => assert.match(contexto(dir), /Fase en curso: no se pudo deducir/u), { estado: '## Fase\n\n5 — spec\n' });
  conProyecto((dir) => assert.match(contexto(dir), /Fase en curso: no se pudo deducir/u), { estado: '# vacío\n' });
});

test('faseArchivo · busca NN-*.md por número; sin carpeta devuelve null', () => {
  conProyecto((dir) => {
    assert.match(faseArchivo(dir, 'Fase 7 · build'), /07-build\.md$/u);
    assert.match(faseArchivo(dir, '0 — arranque'), /00-arranque\.md$/u);
    assert.equal(faseArchivo(dir, 'nada'), null);
    assert.equal(faseArchivo(dir, null), null);
  });
  conProyecto((dir) => assert.equal(faseArchivo(dir, '7'), null), { ia: false });
});

test('main · --proyecto, CLAUDE_PROJECT_DIR o cwd; siempre 0, aun con argumentos raros', () => {
  conProyecto((dir) => {
    const logs = [];
    assert.equal(main(['--proyecto', dir], { env: {}, escribir: (s) => logs.push(s) }), 0);
    assert.ok(logs.join('').includes('construí con test rojo'));
    const env = [];
    assert.equal(main([], { env: { CLAUDE_PROJECT_DIR: dir }, escribir: (s) => env.push(s) }), 0);
    assert.ok(env.join('').includes('hacer algo'));
    const cwd = [];
    assert.equal(main([], { env: {}, cwd: dir, escribir: (s) => cwd.push(s) }), 0);
    assert.ok(cwd.join('').includes('hacer algo'));
    assert.equal(main(['--proyecto'], { env: {}, cwd: dir, escribir: () => {} }), 0);
    assert.equal(main([], { env: {}, cwd: dir, escribir: () => { throw new Error('boom'); } }), 0, 'una falla no tumba la sesión');
  });
  conProyecto((dir) => {
    const out = [];
    assert.equal(main(['--proyecto', dir], { env: {}, escribir: (s) => out.push(s) }), 0);
    assert.deepEqual(out, [], 'sin .ia-stack no escribe nada');
  }, { ia: false });
});

test('CLI · imprime el contexto y sale 0; sin .ia-stack sale 0 en silencio', () => {
  conProyecto((dir) => {
    const r = run(['--proyecto', dir]);
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.includes('construí con test rojo'));
    assert.ok(r.out.length <= TOPE_CARACTERES);
  });
  conProyecto((dir) => {
    const r = run([], { CLAUDE_PROJECT_DIR: dir });
    assert.equal(r.status, 0);
    assert.equal(r.out, '');
  }, { ia: false });
});

test('EGM F2 r1 · tope en caracteres ≤9.500 (el host corta en 10.000) y aviso al principio', async () => {
  
  assert.equal(TOPE_CARACTERES, 9500);
  assert.match(readFileSync(script, 'utf8').split('\n').slice(0, 20).join('\n'), /10\.000 caracteres/u);
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    assert.match(c.split('\n')[0], /^\[inicio: .*recortad/u);
  }, { fase: 'ñ'.repeat(40000) });
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    assert.match(c.split('\n')[0], /^\[inicio: .*recortad/u);
    assert.match(c, /no se pudo deducir/u);
  }, { estado: `## Fase\n\nsin número\n${'x'.repeat(40000)}\n` });
  conProyecto((dir) => assert.doesNotMatch(contexto(dir), /^\[inicio/u));
});

test('contexto · ESTADO enorme con fase: el aviso dice que falta parte de ESTADO.md', () => {
  conProyecto((dir) => {
    const c = contexto(dir);
    assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    assert.match(c.split('\n')[0], /falta parte de ESTADO\.md/u);
    assert.doesNotMatch(c, /fase recortada/u);
  }, { estado: `${ESTADO}${'x'.repeat(40000)}\n` });
});
