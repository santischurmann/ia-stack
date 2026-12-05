// EGM ronda 8 sobre la fase 0 y el encargo: el texto dice lo que el código hace.
//   - El recibo del gate 1 queda sin seguimiento en el worktree: `git merge` no lo lleva y
//     `git worktree remove` rechaza el worktree. El subagente lo agrega y lo commitea en su rama;
//     verify-scope-diff igual lo saca, porque compareScope filtra `--ignore` también de lo versionado.
//   - `emit` escribe el recibo relativo a la carpeta actual (pretooluse-red.mjs main con cwd '.').
//   - El mtime de ESTADO.md se toma sólo si existe (en proyecto nuevo lo crea el paso 2).
//   - El commit local de la fase 9 es su paso 10 (el 9 deja `1 · Pedido`).
//   - `docs/tasks.json` de la fase 0 es la lista que lee arranque.mjs (`plan.json` queda de respaldo).
//
// LO QUE NO CUBRE: que la redacción se entienda ni un worktree real; sólo que el texto diga lo que
// la ronda pidió y que el código que lo respalda siga así.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { compareScope } from '../scripts/verify-scope-diff.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (rel) => leer(rel).replace(/\s+/gu, ' ');
const RECIBO = '.ia-stack/red-receipts/f/t1.json';

test('R8-1: el recibo del gate 1 se commitea en la rama de la tarea y el gate lo sigue ignorando', () => {
  const t = plano('skills/encargo.md');
  assert.match(t, /`git add -- \.ia-stack\/red-receipts\/<feature>\/<id>\.json`/u);
  assert.match(t, /lo commitea en la rama de su tarea/u);
  assert.doesNotMatch(t, /va con el merge/u);
  // Versionado o no, si está en --ignore no cuenta como extra.
  const r = compareScope(new Set(['src/a.js']), new Set(['src/a.js', RECIBO]), new Set([RECIBO]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.extra, []);
});

test('R8-2: emit corre con el worktree como carpeta actual', () => {
  assert.match(plano('skills/encargo.md'), /`emit` corre con el worktree como carpeta actual/u);
  assert.match(leer('scripts/pretooluse-red.mjs'), /export function main\(args = process\.argv\.slice\(2\), cwd = '\.'\)/u);
});

test('R8-3: el mtime de ESTADO.md se toma sólo si existe', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /node -p "fs\.existsSync\('\.ia-stack\/ESTADO\.md'\)&&fs\.statSync\('\.ia-stack\/ESTADO\.md'\)\.mtime\.toISOString\(\)"/u);
  assert.match(t, /`false` = no hay cierre que comparar/u);
});

test('R8-4: el commit local es el paso 10 de la fase 9', () => {
  assert.match(plano('phases/00-arranque.md'), /reemplazá esa línea por `1 · Pedido` y hacé el commit local de la fase 9 \(su paso 10\) si quedó sin hacer/u);
  assert.match(plano('phases/09-cierre.md'), /10\. Commit local/u);
  assert.match(plano('phases/09-cierre.md'), /9\. Reemplazá la línea del número de fase .* por `1 · Pedido`/u);
});

test('R8-5: docs/tasks.json de la fase 0 es la lista que lee arranque.mjs', () => {
  assert.match(plano('phases/00-arranque.md'), /`docs\/tasks\.json` es otra cosa: la lista de tareas, de la que `arranque\.mjs` sólo da el avance/u);
  assert.match(leer('scripts/arranque.mjs'), /join\(proyecto, 'docs', 'tasks\.json'\), join\(proyecto, '\.ia-stack', 'plan\.json'\), join\(proyecto, 'docs', 'plan\.json'\)/u);
});

test('R8-T: topes de tamaño', () => {
  assert.ok(leer('phases/00-arranque.md').trimEnd().split('\n').length <= 60);
  assert.ok(leer('skills/encargo.md').trimEnd().split('\n').length <= 80);
});
