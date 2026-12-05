// EGM ronda 5 sobre F3 (fases 0 y 9): el cierre deja ESTADO en la fase siguiente, borra sin preguntar
// sólo lo propio, un único criterio para la doc viva, historial.md se crea y el freno del 85 % aclara
// qué mide el script.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { faseArchivo } from '../scripts/inicio.mjs';
import { parseEstado } from '../scripts/estado.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');

test('R5-1: la fase 9 deja ESTADO en «1 · Pedido» antes del commit local', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /\d+\. Reemplazá la línea del número de fase \(no la del slug\) de `## Fase` de ESTADO\.md por `1 · Pedido`/u);
  assert.ok(t.search(/por `1 · Pedido`/u) < t.search(/Commit local de `\.ia-stack\/`/u), 'el cambio va antes del commit');
});

test('R5-1b: el código entiende «1 · Pedido» y apunta a la fase 1', () => {
  const dir = join(raiz, '.tmp-r5');
  assert.equal(parseEstado('## Fase\n\n1 · Pedido\n').fase, '1 · Pedido');
  assert.equal(faseArchivo(dir, '1 · Pedido'), null, 'sin runtime instalado devuelve null, no revienta');
  assert.match(leer('phases/01-pedido.md'), /^# Fase 1 · Pedido/u);
});

test('R5-1c: la fase 0 dice qué hace al encontrar «9 · Cierre» ya cerrado', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /«9 · Cierre» y `\.ia-stack\/metricas\.jsonl` ya tiene (?:la|una) línea `cierre`.*no repitas el cierre: reemplazá esa línea por `1 · Pedido`/u);
});

test('R5-2: lo que creó el agente en esta sesión queda fuera del Gate de «sin respaldo»', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /Sin respaldo = archivos no versionados o ignorados que el bundle del paso 1 no cubre, salvo lo que creaste vos en esta sesión/u);
  assert.match(t, /temporales propios/u);
});

test('R5-3: un único criterio para la doc viva en el commit', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`/u);
  assert.doesNotMatch(t, /sólo los que existan/u);
});

test('R5-4: historial.md se crea si no existe', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /`\.ia-stack\/historial\.md` \(si no existe, crealo\)/u);
});

test('R5-5: el 85 % lo mide el script y lo frena Claude', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /`ritmoPresupuesto` \(`clasificar-tarea\.mjs`\) sólo mide[^.]*Claude frena/u);
  assert.match(t, /frena Claude, no un script/u);
});

test('R5-T: topes de tamaño', () => {
  assert.ok(leer('phases/00-arranque.md').trimEnd().split('\n').length <= 60);
  assert.ok(leer('phases/09-cierre.md').trimEnd().split('\n').length <= 60);
});
