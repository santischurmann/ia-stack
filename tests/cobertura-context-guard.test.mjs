// Ramas de context-guard que dependen de un contrato sin contexto.handoff o sin contexto.ventana_max.
//
// `ejecutar` lee el contrato del repositorio por ruta fija, y ese contrato trae los dos bloques. Para
// ver qué pasa cuando faltan, esta prueba sustituye `readFileSync` SOLO para esa ruta y sincroniza los
// exports ESM de `node:fs` (syncBuiltinESMExports). Vive en un archivo aparte: `node --test` corre cada
// archivo en su proceso, así el parche no alcanza a ninguna otra prueba.
import assert from 'node:assert/strict';
import fs, { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { ejecutar } from '../scripts/context-guard.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const CONTRATO = resolve(repoRoot, 'contracts', 'model-routing.json');

function conContrato(t, cambiar) {
  const original = fs.readFileSync;
  const contrato = JSON.parse(original(CONTRATO, 'utf8'));
  cambiar(contrato.contexto);
  const texto = JSON.stringify(contrato);
  fs.readFileSync = (ruta, ...resto) => (typeof ruta === 'string' && resolve(ruta) === CONTRATO ? texto : original(ruta, ...resto));
  syncBuiltinESMExports();
  t.after(() => {
    fs.readFileSync = original;
    syncBuiltinESMExports();
  });
}

function transcript(t) {
  const d = mkdtempSync(join(tmpdir(), 'ia-cg-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const f = join(d, 't.jsonl');
  writeFileSync(f, '');
  return f;
}

test('context-guard · contrato sin contexto.handoff: lo dice y no ordena el handoff', (t) => {
  const f = transcript(t);
  conContrato(t, (c) => { delete c.handoff; });
  const r = ejecutar(['--transcript', f], () => '');
  assert.equal(r.stderr, 'context-guard: contrato sin contexto.handoff: no se ordena el handoff\n');
});

test('context-guard · contrato sin contexto.ventana_max: lo dice', (t) => {
  const f = transcript(t);
  conContrato(t, (c) => { delete c.ventana_max; });
  const r = ejecutar(['--transcript', f], () => '');
  assert.equal(r.stderr, 'context-guard: contrato sin contexto.ventana_max: no se ordena el handoff\n');
});
