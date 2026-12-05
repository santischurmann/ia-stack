// EGM ronda 7 sobre F3 (fases 0 y 9): la doc viva entra al cierre si git diff muestra sólo el Texto de una R-NNN
// (aunque la sesión que la promovió se haya cortado), el «ya cerrado» usa el mtime de ESTADO.md tomado antes de
// editarlo, el cierre cortado entre los pasos 8 y 9 retoma el commit, y subir el tope lo hace Claude con el número de la persona.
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

test('R7-1: la doc viva entra al commit si git diff muestra sólo el Texto de R-NNN de REGLAS.md, sin depender de la sesión', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`(?:, y los archivos del instalador [^]*?)?[;.] [Cc]ualquier otro cambio: frená y decide la persona/u);
  assert.doesNotMatch(t, /que la fase 0 promovió en esta sesión/u);
});

test('R7-2: el mtime de ESTADO.md se toma antes de editarlo en esta sesión y se usa la ruta completa de metricas.jsonl', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /antes de editar `ESTADO\.md` en esta sesión/u);
  assert.match(t, /node -p "fs\.existsSync\('\.ia-stack\/ESTADO\.md'\)&&fs\.statSync\('\.ia-stack\/ESTADO\.md'\)\.mtime\.toISOString\(\)"/u);
  assert.match(t, /`\.ia-stack\/metricas\.jsonl` ya tiene una línea `cierre` con `ts` posterior a esa fecha/u);
  assert.doesNotMatch(t, / y metricas\.jsonl ya tiene/u);
});

test('R7-3: si el cierre se cortó entre los pasos 8 y 9, se hace el commit local de la fase 9', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /no repitas el cierre: reemplazá esa línea por `1 · Pedido` y hacé el commit local de la fase 9 \(su paso 10\) si quedó sin hacer/u);
  assert.match(plano(leer('phases/09-cierre.md')), /^.*10\. Commit local/u);
});

test('R7-4: subir el tope lo hace Claude con el OK de la persona, que dice el número', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /ninguna: subo el tope de la doc viva \(Claude cambia el número de `Tope de la doc viva: <N> líneas` en REGLAS\.md con el OK de la persona, que dice el número\)/u);
});

test('R7-T: topes de tamaño', () => {
  assert.ok(leer('phases/00-arranque.md').trimEnd().split('\n').length <= 60);
  assert.ok(leer('phases/09-cierre.md').trimEnd().split('\n').length <= 60);
});
