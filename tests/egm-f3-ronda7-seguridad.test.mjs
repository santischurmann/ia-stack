// EGM ronda 7 sobre F3 (docs de seguridad y publicación): la doc viva entra al git add si git diff
// muestra sólo el Texto de R-NNN (aunque la sesión que la promovió se haya cortado); ese git add vale
// en cualquier tamaño y suma docs/phase-decisions.json; el paso 7 dice qué pasos repetir; la décima
// ronda sucia se registra con --decide-persona; con el árbol vacío --history mira todos los commits;
// quién corrige los hallazgos del escáner; y cómo se llama el archivo del recibo.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que los
// scripts hagan lo que el texto describe lo cubren verify-security-f3.test.mjs (árbol vacío),
// verify-egm-convergencia y los tests de verify-receipt.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const paso = (n) => {
  const t = plano(leer('phases/08-publicar.md').split('## Pasos')[1].split('## Entrega')[0]);
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};

test('hallazgo 1: la doc viva entra si git diff muestra sólo el Texto de R-NNN, sin depender de la sesión', () => {
  assert.match(paso(5), /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`(?:, y los archivos del instalador [^]*?)?[;.] [Cc]ualquier otro cambio: frená y decide la persona/u);
  assert.doesNotMatch(paso(5), /promovió en esta sesión/u);
});

test('hallazgo 2: el git add del paso 5 vale en cualquier tamaño y suma docs/phase-decisions.json', () => {
  const p = paso(5);
  const gitAdd = p.split('En cualquier tamaño, antes del paso 6, van con `git add`: ')[1];
  assert.ok(gitAdd, `el git add no está separado del condicional: ${p}`);
  assert.match(gitAdd, /lo nuevo o cambiado en `\.ia-stack\/` \(métricas, estado, lecciones \(`LECCIONES\.md`\)/u);
  assert.match(gitAdd, /`tasks\.json` \(con sus status\) y `phase-decisions\.json`/u); // ronda 11: lista explícita, como la fase 9
  assert.match(paso(8), /`LECCIONES\.md`, si cambió, va con el `git add` del paso 5/u);
});

test('hallazgo 3: el paso 7 dice qué pasos repetir, con la fórmula del paso 8', () => {
  assert.match(paso(7), /repetí los pasos 1 a 3 y volvé al paso 6 \(si el arreglo cambia código, repetí también el 4\)/u);
  assert.doesNotMatch(paso(7), /repetí lo necesario/u);
});

test('hallazgo 4: las rondas de EGM no tienen máximo ni forma de aceptar una sucia', () => {
  assert.match(paso(5), /5 o más, sin máximo, hasta una limpia/u);
  assert.doesNotMatch(paso(5), /decide-persona/u);
});

const HISTORIA_VACIA = /con el árbol vacío, `--history` mira todos los commits/u;

test('hallazgo 5: con el árbol vacío --history mira todos los commits (fase 8)', () => {
  assert.match(paso(2), HISTORIA_VACIA);
});

test('hallazgo 5: con el árbol vacío --history mira todos los commits (SECURITY.md)', SOLO_FUENTE, () => {
  assert.match(seguridad(), HISTORIA_VACIA);
});

test('hallazgo 6: la skill dice quién corrige los hallazgos del escáner', () => {
  assert.match(skill(), /los hallazgos del escáner los corrige el área que construyó \(seguridad sólo lee: `contracts\/sesiones\.json` herramientas\.modo lectura\)/u);
});

test('hallazgo 7: la skill define <tarea> y el sufijo de un recibo de corrección del mismo día', () => {
  const t = skill();
  assert.match(t, /`<tarea>`: el `task` del recibo, el `id` de la tarea en `docs\/tasks\.json`/u);
  assert.match(t, /un recibo de corrección del mismo día lleva `-2`, `-3`/u);
  assert.match(t, /`verify-receipt\.mjs` no mira el nombre/u);
});
