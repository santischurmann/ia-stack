// EGM ronda 9 sobre F3 (docs de seguridad y publicación): los documentos de `docs/` que escriben las
// fases 1 a 7 entran al commit del recibo (fase 8) y al de cierre (fase 9); proyecto sin remoto (se
// frena, la persona crea el repo y se agrega `origin`), a qué rama va el push y quién mergea; el push
// de corrección repite el `git add` del paso 5; el control de convergencia de EGM antes del paso 6;
// y lo no auditado de pnpm, yarn o bun en `limits` según `git ls-files`.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que
// verify-receipt rechace el árbol sucio lo cubren sus propios tests.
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
const fase8 = () => plano(leer('phases/08-publicar.md'));
const fase9 = () => plano(leer('phases/09-cierre.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const pasoDe = (texto, n) => {
  const t = texto.split('## Pasos')[1].split('## Entrega')[0];
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};
const paso = (n) => pasoDe(fase8(), n);
const DOCS = /lo nuevo o cambiado en `docs\/` \(los documentos que escribieron las fases 1 a 7/u;

test('hallazgo 1: los docs de las fases 1 a 7 entran al commit del recibo y al de cierre', () => {
  assert.match(fase8(), /Árbol de trabajo limpio, salvo lo que el paso 5 suma al commit del recibo \(`\.ia-stack\/`, lo nuevo o cambiado en `docs\/` y la doc viva\)/u);
  const gitAdd = paso(5).split('En cualquier tamaño, antes del paso 6, van con `git add`: ')[1];
  assert.match(gitAdd, DOCS);
  assert.match(pasoDe(fase9(), 10), DOCS);
  assert.match(pasoDe(fase9(), 10), /`git add \.ia-stack` y, de `docs\/`, sólo los de las fases/u);
});

test('hallazgo 2: sin remoto se frena y la persona crea el repo; push de la rama de trabajo y merge de la persona', () => {
  const sinRemoto = /sin `git remote` \(proyecto sin remoto\), frená: la persona crea el repo remoto VACÍO \(sin README, licencia ni `\.gitignore`\) y te da la URL; `git remote add origin <url>`/u;
  assert.match(paso(2), sinRemoto);
  assert.match(paso(7), /Un solo push, de la rama de trabajo \(la del checkout principal\): `git push -u origin <rama de trabajo>`; si no es la principal, el merge a la principal \(y el PR, si lo hay\) lo decide y lo hace la persona/u);
  assert.match(skill(), /sin `git remote`, fase 8 paso 2/u);
});

test('hallazgo 2: SECURITY.md también dice qué hacer sin remoto', SOLO_FUENTE, () => {
  assert.match(seguridad(), /[Ss]in `git remote` \(proyecto sin remoto\), frená: la persona crea el repo remoto VACÍO \(sin README, licencia ni `\.gitignore`\) y te da la URL; `git remote add origin <url>`/u);
});

test('hallazgo 3: el push de corrección repite también el git add del paso 5', () => {
  assert.match(paso(8), /repetí los pasos 1 a 3, el `git add` del 5, 6 y 7 y hacé un único push de corrección/u);
});

test('hallazgo 4: antes del paso 6 se corre el control de convergencia de EGM con su mínimo real', () => {
  const p = paso(5);
  assert.match(p, /`node scripts\/verify-egm-convergencia\.mjs check --pieza publicar --tamano <chico\|medio\|grande>` sale 0/u);
  assert.match(p, /rondas contiguas desde la 1, cada una con 2 lectores o más \(4 en grande\), y la última limpia/u);
  assert.ok(p.indexOf('verify-egm-convergencia') < p.indexOf('En cualquier tamaño, antes del paso 6'), 'la convergencia va antes del git add');
});

test('hallazgo 5: lo de pnpm, yarn o bun va en limits según git ls-files, no según un AVISO', () => {
  assert.doesNotMatch(skill(), /el AVISO de pnpm, yarn o bun va en `limits`/u);
  assert.match(skill(), /lo que lista `git ls-files '\*pnpm-lock\.yaml' '\*yarn\.lock' '\*bun\.lock\*'` no se audita y va en `limits`/u);
});
