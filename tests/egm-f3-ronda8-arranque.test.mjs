// EGM ronda 8 sobre arranque: la lista de tareas que crea y usa el protocolo es `docs/tasks.json`
// (templates/tasks.json, fases 1 y 7, encargo, verify-scope-diff). `leerPlan` la lee primero y deja
// `.ia-stack/plan.json` y `docs/plan.json` como respaldo; JSON inválido sigue con el siguiente.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que el código y el texto digan lo mismo.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { leerPlan } from '../scripts/arranque.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (rel) => leer(rel).replace(/\s+/gu, ' ');

function conProyecto(archivos, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'r8-arranque-'));
  try {
    for (const [rel, txt] of Object.entries(archivos)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), txt);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const tareas = (...st) => JSON.stringify({ tasks: st.map((status) => ({ status })) });

test('R8-A1: leerPlan lee docs/tasks.json', () => {
  conProyecto({ 'docs/tasks.json': tareas('done', 'todo', 'done') }, (dir) => {
    assert.deepEqual(leerPlan(dir), { total: 3, hechas: 2 });
  });
});

test('R8-A2: docs/tasks.json gana sobre los plan.json de respaldo', () => {
  conProyecto({
    'docs/tasks.json': tareas('done'),
    '.ia-stack/plan.json': tareas('todo', 'todo'),
    'docs/plan.json': tareas('todo', 'todo', 'todo'),
  }, (dir) => assert.deepEqual(leerPlan(dir), { total: 1, hechas: 1 }));
});

test('R8-A3: docs/tasks.json inválido o sin tasks sigue con los respaldos', () => {
  conProyecto({ 'docs/tasks.json': '{ roto', '.ia-stack/plan.json': tareas('done', 'todo') }, (dir) => {
    assert.deepEqual(leerPlan(dir), { total: 2, hechas: 1 });
  });
  conProyecto({ 'docs/tasks.json': '{"otra":1}', 'docs/plan.json': tareas('todo') }, (dir) => {
    assert.deepEqual(leerPlan(dir), { total: 1, hechas: 0 });
  });
  conProyecto({ 'docs/tasks.json': '{ roto' }, (dir) => assert.equal(leerPlan(dir), null));
});

test('R8-A4: cabecera, SKILL.md y fase 0 nombran docs/tasks.json como la lista de tareas', () => {
  const cab = leer('scripts/arranque.mjs').split('\n').slice(0, 21).join('\n');
  assert.match(cab, /`docs\/tasks\.json`/u);
  assert.match(plano('SKILL.md'), /\(`docs\/tasks\.json` es la lista de tareas\)/u);
  assert.doesNotMatch(plano('SKILL.md'), /\(`plan\.json` es la lista de tareas\)/u);
  assert.match(plano('phases/00-arranque.md'), /Ojo: `docs\/tasks\.json` es otra cosa: la lista de tareas, de la que `arranque\.mjs` sólo da el avance/u);
  assert.doesNotMatch(plano('phases/00-arranque.md'), /`plan\.json` \(opcional/u);
  assert.ok(leer('phases/00-arranque.md').trimEnd().split('\n').length <= 60);
  assert.ok(leer('SKILL.md').trimEnd().split('\n').length <= 120);
});
