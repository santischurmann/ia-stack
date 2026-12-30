// EGM ronda 5 sobre F3 (encargo, sesiones y fuentes): comando completo de verify-scope-diff, nota de rutas,
// el rechazo del revisor sube de nivel, CHECKLIST sólo con código, modelo_minimo como piso, git_head del
// recibo precisado y «F3» definido en docs/fuentes.md.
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
const sesiones = () => JSON.parse(leer('contracts/sesiones.json'));

test('R5-1: encargo trae el comando completo de verify-scope-diff', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /node "<raíz>\/scripts\/verify-scope-diff\.mjs" check --tasks "<raíz>\/docs\/tasks\.json" --task <id> --base \$\(git merge-base HEAD <rama de trabajo>\)/u);
  assert.match(t, /`tasks\.json` es el plan de tareas \(`docs\/tasks\.json`\)/u);
  assert.match(t, /`<id>` es el `id` de la tarea en ese plan/u);
});

test('R5-2: encargo tiene la línea «Rutas:» de los scripts', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /Rutas: `scripts\/\.\.\.` \(en un proyecto instalado: `\.ia-stack\/runtime\/scripts\/\.\.\.`\)/u);
});

test('R5-3: un rechazo del revisor sube de nivel como una falla', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /el rechazo del revisor cuenta como falla: el intento siguiente sube un nivel según `escalada\.por_falla`/u);
});

test('R5-4: sin_area limita el CHECKLIST al caso con código', () => {
  const t = plano(sesiones().sin_area);
  assert.doesNotMatch(t, /En los dos casos/u);
  assert.match(t, /Si toca código, .*el CHECKLIST son los criterios de aceptación de la tarea/u);
  assert.match(t, /La tarea sin código no lleva encargo ni CHECKLIST/u);
});

test('R5-5: modelo_minimo es piso y el ajuste por presupuesto no baja de él', () => {
  const t = plano(sesiones().why);
  assert.doesNotMatch(t, /sólo sube con el piso por riesgo o la escalada/u);
  assert.match(t, /`modelo_minimo` del área es un piso: el ajuste por presupuesto \(`model-routing\.json` § presupuesto\) no baja de él/u);
});

test('R5-6: el recibo precisa qué commit cubre su git_head', () => {
  const devops = sesiones().areas.devops.checklist.join(' ');
  assert.doesNotMatch(devops, /commit exacto/u);
  assert.match(devops, /el `git_head` del recibo es el commit anterior al que lo agrega y su huella cubre el árbol que se publica/u);
});

test('R5-7: fuentes define F3', () => {
  const t = plano(leer('docs/fuentes.md'));
  assert.match(t, /F3 es la etapa del plan de mejoras de IA Stack: seguridad base, dependencias, lección → regla y roles por área/u);
});
