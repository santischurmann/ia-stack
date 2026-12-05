// EGM ronda 6 sobre F3 (encargo y contratos): verify-scope-diff se corre con el runtime y el plan del
// checkout principal desde el worktree, contra el merge-base con la rama de trabajo (definida); las
// rondas de EGM no bajan del mínimo aunque una salga limpia antes y la décima sucia la decide la persona;
// la tabla de SKILL.md § Recorrido manda sobre la `## Modelo` de cada fase.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');

test('R6-1: scope-diff corre el script y el plan del checkout principal con el worktree como carpeta actual', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /node <raíz>\/scripts\/verify-scope-diff\.mjs check --tasks <raíz>\/docs\/tasks\.json --task <id>/u);
  assert.match(t, /con el worktree como carpeta actual/u);
  assert.match(t, /`<raíz>` = la carpeta del checkout principal/u);
  assert.match(t, /en un proyecto instalado, `<raíz>\/\.ia-stack\/runtime\/scripts\/verify-scope-diff\.mjs`/u);
  assert.match(t, /`\.ia-stack\/runtime\/` está en `\.gitignore` y no llega al worktree/u);
  assert.doesNotMatch(t, /--base <rama de trabajo>/u);
});

test('R6-2: la base es el merge-base con la rama de trabajo, que queda definida', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /--base \$\(git merge-base HEAD <rama de trabajo>\)/u);
  assert.match(t, /rama de trabajo = la rama donde se integran las tareas, la del checkout principal/u);
});

test('R6-3: rondas de EGM, mínimo aunque haya una limpia antes y la del máximo sucia la decide la persona', () => {
  const e = JSON.parse(leer('contracts/model-routing.json')).rondas.egm;
  assert.equal(e.minimo, 5);
  assert.equal(e.maximo, 10);
  assert.match(e.hasta, /nunca menos de `minimo` aunque una anterior salga limpia/u);
  assert.match(e.hasta, /si la ronda `maximo` sigue sucia, decide la persona/u);
});

test('R6-4: si difieren, la tabla de SKILL.md § Recorrido manda sobre la `## Modelo` de la fase', () => {
  const s = JSON.parse(leer('contracts/sesiones.json')).fases_del_orquestador;
  assert.match(s, /la `## Modelo` de cada fase la repite y la detalla; si difieren, manda la tabla de `SKILL\.md` y se corrige la fase/u);
});
