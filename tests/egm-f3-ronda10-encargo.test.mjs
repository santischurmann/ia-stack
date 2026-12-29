// EGM ronda 10 sobre las fases 0 y 3, el encargo y la página de stack: el texto dice lo que el código hace.
//   - Proyecto nuevo: `git init -b main` si no hay repo, y commit local de lo que escribió el instalador
//     (scripts/install.sh y install.ps1), sin el runtime que ignora .gitignore; si no, la fase 8 frena
//     por árbol sucio.
//   - El `ts` de metricas.jsonl es UTC (`Z`) y `%cI` sale en el huso local: se compara como número.
//   - El encargo deja fuera por defecto ESTADO.md y docs/tasks.json (los edita el orquestador).
//   - La pregunta de tipo y stack es sólo de proyecto nuevo.
//   - El «actualizá captured_at» del REJECTED es para la persona en el repo de IA Stack.
//
// LO QUE NO CUBRE: que la redacción se entienda ni una instalación real; sólo que el texto diga lo que
// la ronda pidió y que el código que lo respalda siga así.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (rel) => leer(rel).replace(/\s+/gu, ' ');

test('R10-1: proyecto nuevo con git init y commit local de lo que escribe el instalador', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /si `git rev-parse --git-dir` falla, `git init -b main`/u);
  assert.match(t, /`git add \.gitignore AGENTS\.md \.agents\/skills\/ia-stack\/SKILL\.md \.claude\/skills\/ia-stack\/SKILL\.md \.claude\/agents\/ia-\*\.md \.ia-stack`/u);
  assert.match(t, /`\.ia-stack\/runtime\/` y `\.ia-stack\/archivo\/` quedan afuera por `\.gitignore`/u);
  assert.match(t, /`\.claude\/settings\.local\.json` .*va a `\.gitignore`, no al commit/u);
  // Lo que nombra el doc es lo que escriben los dos instaladores.
  for (const inst of ['scripts/install.sh', 'scripts/install.ps1']) {
    const s = leer(inst);
    for (const r of ['.ia-stack/runtime/', '.ia-stack/archivo/', '.gitignore', 'AGENTS.md']) assert.ok(s.includes(r), `${inst}: ${r}`);
    assert.match(s, /\.agents[\\/]+skills[\\/]+ia-stack/u, `${inst}: .agents`);
    assert.match(s, /\.claude[\\/]+skills[\\/]+ia-stack/u, `${inst}: .claude`);
  }
  assert.match(leer('scripts/ventana.mjs'), /settings\.local\.json/u);
});

test('R10-2: el cierre se compara con el commit como número, no como texto', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /`git log -1 --format=%ct`/u);
  assert.match(t, /`Date\.parse\(ts\)\/1000`/u);
  assert.doesNotMatch(t, /%cI/u);
  // Por qué: el mismo instante en UTC y en huso -03:00 ordena al revés como texto.
  const ts = '2026-12-05T02:00:00.000Z';
  const cI = '2026-12-04T23:30:00-03:00'; // 02:30Z, posterior
  assert.ok(ts > cI, 'como texto parece posterior');
  assert.ok(Date.parse(ts) / 1000 < Date.parse(cI) / 1000, 'como fecha es anterior');
});

test('R10-3: el encargo deja fuera ESTADO.md y docs/tasks.json por defecto', () => {
  assert.match(plano('skills/encargo.md'), /NO TOCAR: <rutas o áreas prohibidas; por defecto también `\.ia-stack\/ESTADO\.md` y `docs\/tasks\.json`/u);
});

test('R10-4: la pregunta de tipo y stack es sólo de proyecto nuevo', () => {
  const t = plano('phases/03-research.md');
  assert.match(t, /¿Qué tipo de producto y stack usamos\? \(sólo en proyecto nuevo, sin código previo;/u);
  assert.match(t, /En existente, anotá el stack actual en `docs\/research\.md`/u);
});

test('R10-5: el «actualizá captured_at» del REJECTED es para la persona en el repo de IA Stack', () => {
  assert.match(leer('scripts/verify-stack-matrix.mjs'), /actualizá captured_at/u);
  for (const rel of ['phases/03-research.md', 'skills/stack.md']) {
    assert.match(plano(rel), /El «actualizá captured_at» del mensaje es para la persona, en el repo de IA Stack \(salida a\)/u, rel);
  }
});
