// EGM F3 ronda 4 · verify-receipt resuelve contracts/red-adapters.json desde la RAIZ DEL RUNTIME,
// no desde el cwd del proyecto. Instalado, el contrato vive en `.ia-stack/runtime/contracts/` y el
// proyecto no tiene `contracts/` propio: leerlo desde el cwd rechazaba todo criterio que invocara
// un adaptador de test rojo con «no se pudo leer contracts/red-adapters.json». verify-red.mjs ya lo
// resolvia bien (RUNTIME_ROOT); este test fija que verify-receipt haga lo mismo.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const { validateAcceptanceCriterion } = await import(pathToFileURL(join(repoRoot, 'scripts', 'verify-receipt.mjs')).href);

const HASH = 'b'.repeat(64);
const criterio = {
  ac_id: 'AC1',
  scenario: 'GIVEN un proyecto instalado, WHEN el gate comprueba el recibo, THEN resuelve la garantia.',
  verdict: 'COMPLIANT',
  test_file: 'tests/test_a.py',
  test_hash_sha256: HASH,
  command: 'node .ia-stack/runtime/scripts/verify-red.mjs check --test tests/test_a.py --command "pytest"',
  result: 'verde',
  red_adapter: 'verify-red-pytest.mjs',
};
// Sin readRedAdapters: se ejercita la lectura real del contrato.
const deps = { readFile: () => 'contenido', resolveFile: (p) => p, hashOf: () => HASH };

function proyectoSinContracts(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ia-stack-ronda4-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('proyecto instalado: cwd SIN contracts/, el contrato se lee de la raiz del runtime', (t) => {
  const cwd = proyectoSinContracts(t);
  const r = validateAcceptanceCriterion(criterio, cwd, deps);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.guarantee, 'menor');
});

test('la raiz del runtime es inyectable y manda sobre el cwd', (t) => {
  const cwd = proyectoSinContracts(t);
  const runtime = proyectoSinContracts(t);
  mkdirSync(join(runtime, 'contracts'));
  writeFileSync(join(runtime, 'contracts', 'red-adapters.json'), JSON.stringify({
    adapters: [{ command: 'pytest', script: 'verify-red-pytest.mjs', guarantee: 'fuerte-de-prueba' }],
  }));
  const r = validateAcceptanceCriterion(criterio, cwd, { ...deps, runtimeRoot: runtime });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.guarantee, 'fuerte-de-prueba');
});

test('si el runtime no trae el contrato, rechaza en vez de dejar pasar', (t) => {
  const cwd = proyectoSinContracts(t);
  const runtime = proyectoSinContracts(t);
  const r = validateAcceptanceCriterion(criterio, cwd, { ...deps, runtimeRoot: runtime });
  assert.equal(r.ok, false);
  assert.match(r.reason, /no se pudo leer contracts\/red-adapters\.json/u);
});
