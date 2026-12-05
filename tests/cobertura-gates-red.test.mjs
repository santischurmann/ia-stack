// Ramas que faltaban para llevar a 100 % verify-red-pytest, verify-red-vitest, verify-repo-clean y
// verify-stack-matrix: los valores por omisión de `options` (cwd, lector, git) que las pruebas
// existentes siempre inyectaban.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { main as pytest } from '../scripts/verify-red-pytest.mjs';
import { main as vitest } from '../scripts/verify-red-vitest.mjs';
import { main as repoClean } from '../scripts/verify-repo-clean.mjs';
import { main as stackMatrix } from '../scripts/verify-stack-matrix.mjs';

function capturar() {
  const out = [];
  const err = [];
  return { out, err, io: { write: (l) => out.push(l), writeError: (l) => err.push(l) } };
}

test('verify-red-pytest · sin cwd usa «.» para contener la ruta', () => {
  const c = capturar();
  let vistoCwd;
  const r = pytest(['check', '--test', 'tests/t.py', '--command', 'pytest'], { ...c.io, contenida: (_ruta, cwd) => { vistoCwd = cwd; return false; } });
  assert.equal(r, 1);
  assert.equal(vistoCwd, '.');
  assert.match(c.err.join('\n'), /tiene que ser relativa al proyecto/u);
});

test('verify-red-vitest · sin cwd usa «.»; un archivo de prueba inexistente se rechaza', () => {
  const c = capturar();
  const vistos = [];
  const r = vitest(['check', '--test', 'tests/t.test.ts', '--command', 'vitest'], { ...c.io, contenida: () => true, existe: (ruta) => { vistos.push(ruta); return false; } });
  assert.equal(r, 1);
  assert.deepEqual(vistos, [join('.', 'tests/t.test.ts')]);
  assert.match(c.err.join('\n'), /^REJECTED: el archivo de prueba no existe: tests[\\/]t\.test\.ts$/u);
});

test('verify-repo-clean · con los lectores por omisión: sin contrato y sin git, sale VACÍO', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'ia-cob-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  // Una raíz que no existe: el contrato da ENOENT (= sin excepciones) y `git -C` falla (= nada rastreado).
  const raiz = join(base, 'no-existe');
  const c = capturar();
  assert.equal(repoClean(['check'], { ...c.io, root: raiz, homedir: () => join(base, 'usuario-de-prueba') }), 0, c.err.join('\n'));
  assert.match(c.out.join('\n'), /^VACÍO: git no rastrea ningún archivo/u);
});

test('verify-stack-matrix · con el lector y la raíz por omisión, una matriz ausente sale VACÍO', () => {
  const c = capturar();
  assert.equal(stackMatrix(['check', 'no-existe-matriz-de-prueba.json'], c.io), 0, c.err.join('\n'));
  assert.match(c.out.join('\n'), /^VACÍO: no hay matriz en no-existe-matriz-de-prueba\.json/u);
});
