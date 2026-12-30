// EGM ronda 7 sobre F3 (encargo, fase 3, skills/stack.md y docs/fuentes.md): el texto dice lo que el código hace.
//   - El recibo del gate 1 (`scripts/pretooluse-red.mjs` emit → `.ia-stack/red-receipts/<feature>/<id>.json`)
//     no está en el .gitignore que arma el instalador, y verify-scope-diff cuenta los archivos sin
//     seguimiento: sin `--ignore` del recibo, la tarea sale REJECTED por un archivo fuera de su alcance.
//     `--ignore` acepta sólo archivos regulares (verify-scope-diff.mjs validateIgnoredPaths).
//   - Quién corre verify-scope-diff: el orquestador (o quien mergea), mirando sólo la salida.
//   - La línea Rutas de la fase 3 y de stack.md cubre `skills/` y da el equivalente en el repo de las
//     formas instaladas de verify-stack-matrix.
//   - `max_age_days` es uno solo, en la raíz de free-tier-limits.json, y el script lo lee del runtime.
//   - docs/fuentes.md atribuye el catálogo de roles por área a agency-agents (contracts/sesiones.json `why`).
//
// LO QUE NO CUBRE: que la redacción se entienda ni que el comando corra en un worktree real; sólo que
// el texto diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (rel) => leer(rel).replace(/\s+/gu, ' ');
const FASE = 'phases/03-research.md';
const STACK = 'skills/stack.md';
// Mismo corte de filas que tests/fuentes.test.mjs, sin importarlo (importarlo corre sus tests acá).
const filas = (texto) => texto.split(/\r?\n/u)
  .filter((l) => l.startsWith('|') && !/^\|\s*-/u.test(l) && !/^\|\s*Idea\s*\|/u.test(l))
  .map((l) => {
    const [idea, fuente, licencia, archivo] = l.split('|').slice(1, -1).map((c) => c.trim());
    return { idea, fuente, licencia, archivos: [...archivo.matchAll(/`([^`]+)`/gu)].map((m) => m[1]) };
  });

test('R7-1: verify-scope-diff ignora el recibo del gate 1 y dice por qué', () => {
  const t = plano('skills/encargo.md');
  assert.match(t, /verify-scope-diff\.mjs"? check --tasks "<raíz>\/docs\/tasks\.json" --task <id> --base \$\(git merge-base HEAD <rama de trabajo>\) --ignore \.ia-stack\/red-receipts\/<feature>\/<id>\.json/u);
  assert.match(t, /el recibo del gate 1/u);
  assert.match(t, /lo commitea en la rama de su tarea/u); // ronda 8: antes «va con el merge»
  // El código que respalda la frase: ruta del recibo y archivos sin seguimiento.
  assert.match(leer('scripts/pretooluse-red.mjs'), /RECEIPT_DIR = '\.ia-stack\/red-receipts'/u);
  assert.match(leer('scripts/verify-scope-diff.mjs'), /'ls-files', '--others', '--exclude-standard'/u);
});

test('R7-2: dice quién corre verify-scope-diff y que correr un gate no es leer código', () => {
  const t = plano('skills/encargo.md');
  assert.match(t, /Lo corre el orquestador \(o quien mergea\) y mira sólo la salida: correr un gate no es leer código/u);
  assert.match(t, /El orquestador reparte; no construye ni lee código/u);
});

test('R7-3: la línea Rutas cubre skills/ y da el equivalente en el repo de las formas instaladas', () => {
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /Rutas: [^\n]*`skills\/`, `templates\/` y `contracts\/`/u, rel);
    assert.match(t, /Donde va la ruta instalada, en el repo se saca `\.ia-stack\/runtime\/`/u, rel);
    assert.match(t, /en el repo es `node scripts\/verify-stack-matrix\.mjs check contracts\/stack-matrix\.json`/u, rel);
  }
  // El paso 3 sigue con la forma instalada (egm-f2-ronda3 la fija); la línea Rutas da la regla inversa.
  assert.match(plano(FASE), /Elegí el tipo de producto en `\.ia-stack\/runtime\/skills\/stack\.md`/u);
});

test('R7-4: max_age_days es uno solo, del contrato, y el script lee free-tier-limits.json del runtime', () => {
  assert.match(plano(FASE), /pasó el `max_age_days` del contrato/u);
  assert.doesNotMatch(plano(FASE), /pasó su `max_age_days`/u);
  assert.match(plano(STACK), /con un solo `max_age_days` en la raíz del contrato/u);
  assert.doesNotMatch(plano(STACK), /con su `max_age_days`/u);
  for (const rel of [FASE, STACK]) assert.match(plano(rel), /lee también `contracts\/free-tier-limits\.json` del runtime/u, rel);
  const c = JSON.parse(leer('contracts/free-tier-limits.json'));
  assert.equal(typeof c.max_age_days, 'number');
});

test('R7-5: docs/fuentes.md tiene la fila del catálogo de roles por área de agency-agents', () => {
  assert.match(JSON.parse(leer('contracts/sesiones.json')).why, /catálogo de roles por especialidad viene de agency-agents \(github\.com\/msitarzewski\/agency-agents/u);
  const fila = filas(leer('docs/fuentes.md')).find((f) => /catálogo de roles por área/iu.test(f.idea));
  assert.ok(fila, 'falta la fila');
  assert.equal(fila.fuente, 'https://github.com/msitarzewski/agency-agents');
  assert.equal(fila.licencia, 'MIT');
  assert.deepEqual(fila.archivos, ['contracts/sesiones.json']);
});
