// Ramas que faltaban para llevar limpiar-temporales a 100 %. Todo en modo listado (sin --borrar):
// ninguna prueba de este archivo borra nada.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { EMPTY, USAGE, candidatas, leerIntocables, main } from '../scripts/limpiar-temporales.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const INTOCABLES = /\.fuente$/iu;
const PREFIJOS = ['ia-stack-task-shape-'];

function tmp(t) {
  const d = mkdtempSync(join(tmpdir(), 'ia-cob-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

test('limpiar · un contrato que falla con algo que no es un Error se informa igual', () => {
  assert.throws(() => leerIntocables('.', () => { throw 'roto'; }), /no se pudo leer .*: roto\. Sin esa lista/u);
});

test('limpiar · el overlay local se suma; uno ilegible se ignora', () => {
  const contrato = (ruta) => readFileSync(ruta, 'utf8');
  const overlay = JSON.stringify({ del_proyecto: [{ extension: '.fuente', why: 'fuente que el repositorio no versiona' }] });
  const conOverlay = leerIntocables('/proyecto', (ruta) => (String(ruta).includes('local') ? overlay : contrato(ruta)));
  assert.equal(conOverlay.test('a/b.fuente'), true);
  const sinOverlay = leerIntocables('/proyecto', (ruta) => {
    if (String(ruta).includes('local')) throw new Error('ENOENT');
    return contrato(ruta);
  });
  assert.equal(sinOverlay.test('a/b.fuente'), false);
  assert.equal(sinOverlay.test('a/.env'), true);
});

test('limpiar · una entrada que no es carpeta se saltea', () => {
  assert.deepEqual(candidatas('/temp', PREFIJOS, {
    listar: () => [{ name: 'ia-stack-task-shape-aaaaaa', isDirectory: () => false }],
    stat: () => ({ mtimeMs: 0 }),
  }, INTOCABLES), []);
});

test('limpiar · una entrada objeto sin isDirectory se trata como carpeta', () => {
  const c = candidatas('/temp', PREFIJOS, {
    listar: (ruta) => (String(ruta) === '/temp' ? [{ name: 'ia-stack-task-shape-aaaaaa' }] : []),
    stat: () => ({ mtimeMs: 0 }),
    ahora: Date.now(),
  }, INTOCABLES);
  assert.deepEqual(c.map((x) => x.nombre), ['ia-stack-task-shape-aaaaaa']);
});

test('limpiar · sin --tests usa la raíz del protocolo', (t) => {
  const salida = [];
  assert.equal(main(['listar', '--temp', tmp(t)], { write: (l) => salida.push(l), writeError: (l) => salida.push(l), intocables: INTOCABLES }), 0);
  assert.match(salida.join('\n'), new RegExp(`^${EMPTY}:`, 'u'));
});

test('limpiar · sin --temp toma TMPDIR, después TEMP y por último /tmp', (t) => {
  const antes = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP };
  t.after(() => {
    for (const [k, v] of Object.entries(antes)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const vacio = tmp(t);
  const correr = () => {
    const salida = [];
    assert.equal(main(['listar', '--tests', repoRoot], { write: (l) => salida.push(l), writeError: (l) => salida.push(l), intocables: INTOCABLES }), 0);
    return salida.join('\n');
  };
  process.env.TMPDIR = vacio;
  assert.match(correr(), new RegExp(`en ${vacio.replaceAll('\\', '\\\\')} `, 'u'));
  delete process.env.TMPDIR;
  process.env.TEMP = vacio;
  assert.match(correr(), new RegExp(`en ${vacio.replaceAll('\\', '\\\\')} `, 'u'));
  delete process.env.TEMP;
  assert.match(correr(), /en \/tmp /u);
});

test('limpiar · el CLI sin argumentos sale 2 con el uso', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'limpiar-temporales.mjs')], { encoding: 'utf8', env });
  assert.equal(r.status, 2);
  assert.match(r.stderr, new RegExp(USAGE.replace(/[[\]|]/gu, '\\$&'), 'u'));
});
