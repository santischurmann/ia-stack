// EGM ronda 9 sobre la fase 0, el encargo y SKILL.md: el texto dice lo que el código hace.
//   - `huerfanas()` compara `tarea` (trim, minúsculas) con el nombre de la cola de ESTADO.md: un id
//     de docs/tasks.json deja todo huérfano y el paso 4 archivaría esta sesión.
//   - docs/tasks.json sólo da el avance (hechas/total); en curso y pendientes salen de la cola.
//   - `emit` lee el «Feature slug» del ESTADO.md de la carpeta actual: el orquestador lo commitea
//     antes de crear los worktrees; ruta instalada de emit desde el worktree; recibo del checkout
//     principal entra en el `git add` de la fase 8 paso 5.
//   - Herida con la Causa literal, check-reglas con su archivo, repetidas «se deciden sólo acá».
//   - Cierre cortado entre los pasos 9 y 10 de la fase 9.
//   - El revisor de SKILL.md remite a la fase 8 paso 4.
//
// LO QUE NO CUBRE: que la redacción se entienda ni un worktree real; sólo que el texto diga lo que
// la ronda pidió y que el código que lo respalda siga así.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { huerfanas } from '../scripts/arranque.mjs';
import { main as verifyLessons } from '../scripts/verify-lessons.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (rel) => leer(rel).replace(/\s+/gu, ' ');

test('R9-1: `tarea` de --sesiones es el nombre de la cola de ESTADO.md', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /`tarea` = el nombre tal cual figura en la cola de `ESTADO\.md`; no pases esta sesión ni sesiones de otros proyectos; con la cola vacía no pases `--sesiones`/u);
  assert.match(t, /`docs\/tasks\.json` es otra cosa: la lista de tareas, de la que `arranque\.mjs` sólo da el avance \(hechas\/total\); las tareas en curso y pendientes salen de la cola de `ESTADO\.md`/u);
  assert.doesNotMatch(t, /la lista de tareas que lee `arranque\.mjs`/u);
  const cola = [{ tarea: 'Login con mail', estado: 'en curso' }];
  assert.deepEqual(huerfanas(cola, [{ id: 's1', tarea: '  login CON mail ' }]), []);
  assert.equal(huerfanas(cola, [{ id: 's1', tarea: 't1' }]).length, 1); // un id de tasks.json queda huérfano
});

test('R9-2: el orquestador commitea ESTADO.md con el slug antes de los worktrees y emit corre con su ruta instalada', () => {
  const t = plano('skills/encargo.md');
  assert.match(t, /antes de crear los worktrees, el orquestador commitea `\.ia-stack\/ESTADO\.md` \(con el Feature slug\) en la rama de trabajo/u);
  assert.match(t, /`node "<raíz>\/\.ia-stack\/runtime\/scripts\/pretooluse-red\.mjs" emit --feature <slug> --task <id> --tests <a,b> --files <a,b> --command "<cmd>"`/u);
  assert.match(t, /`emit` corre con el worktree como carpeta actual/u);
  const red = leer('scripts/pretooluse-red.mjs');
  assert.match(red, /usage: pretooluse-red\.mjs emit --feature <slug> --task <id> --tests <a,b> --files <src\/a\.js,src\/b\.js> --command/u);
  assert.match(red, /active \.ia-stack\/ESTADO\.md feature does not match receipt feature/u);
});

test('R9-3: recibo escrito en el checkout principal entra en el git add de la fase 8 paso 5', () => {
  assert.match(plano('skills/encargo.md'), /si el host lo corre en el checkout principal, el recibo queda ahí: no se commitea en la rama y entra en el `git add` de la fase 8 paso 5/u);
  assert.match(plano('phases/08-publicar.md'), /van con `git add`: .*recibos del gate 1/u);
});

test('R9-4/5/6: Herida con la Causa literal, check-reglas con su archivo y repetidas que se deciden sólo acá', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /al redactar, la Herida empieza con la Causa literal que mostró `repetidas`/u);
  assert.match(t, /validá con `node \.ia-stack\/runtime\/scripts\/verify-lessons\.mjs check-reglas \.ia-stack\/REGLAS\.md`/u);
  assert.match(t, /\(se deciden sólo acá\)/u);
  assert.doesNotMatch(t, /único lugar donde se muestran/u);
  assert.equal(verifyLessons(['check-reglas'], { write: () => {}, writeError: () => {} }), 2); // sin archivo sale 2
  assert.match(leer('scripts/arranque.mjs'), /lecciones repetidas: /u); // arranque también las muestra
});

test('R9-7: cierre cortado entre los pasos 9 y 10 de la fase 9 se detecta', () => {
  assert.match(plano('phases/00-arranque.md'), /Si `git status --porcelain \.ia-stack` no está vacío y el último `cierre` de `\.ia-stack\/metricas\.jsonl` es posterior al último commit \(`git log -1 --format=%ct` contra `Date\.parse\(ts\)\/1000`[^)]*\), hacé el paso 10 de la fase 9/u); // ronda 10: %cI sale en huso local
});

test('R9-8: el revisor de SKILL.md remite a la fase 8 paso 4', () => {
  const t = plano('SKILL.md');
  assert.doesNotMatch(t, /si no hay, revisa la persona/u);
  assert.match(t, /si no hay, fase 8 paso 4: sesión nueva de nivel fuerte; la persona sólo si sabe leer código; si no, se publica sin revisión anotado en `limits`/u);
});
