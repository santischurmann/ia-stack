// EGM ronda 1 sobre F3: dónde vive una «regla», cómo se prueba cada afirmación de las fases 00 y 09,
// el límite honesto de check-reglas, el uso de `--detector` y el crédito a las ideas ajenas en sesiones.json.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PLANTILLA_REGLAS } from '../scripts/leccion.mjs';
import { LIMITS_REGLAS_TEXT } from '../scripts/verify-lessons.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const lineas = (t) => t.replace(/\r?\n$/u, '').split(/\r?\n/u).length;

test('H1: regla = R-NNN de REGLAS.md y su Texto va a CLAUDE.md o AGENTS.md; el canje depende de un tope declarado', () => {
  const f0 = plano(leer('phases/00-arranque.md'));
  assert.doesNotMatch(f0, /instrucción fija del protocolo/u);
  assert.match(f0, /regla = `R-NNN` de `\.ia-stack\/REGLAS\.md`; su Texto va en `CLAUDE\.md` o `AGENTS\.md` del proyecto/u);
  assert.match(f0, /sólo si la doc viva llegó a un tope que el proyecto declara/u);
  assert.match(f0, /sin tope no se saca nada/u);
  assert.match(f0, /Claude redacta Herida, Texto, Detector y Sabotaje y la persona los aprueba/u);
  const skill = plano(leer('SKILL.md'));
  assert.doesNotMatch(skill, /Para sumar una regla hay que sacar otra/u);
  assert.match(skill, /El protocolo no crece: un test falla si este archivo pasa de 120 líneas o una fase de 60/u);
  assert.match(skill, /tope que el proyecto declara/u);
  assert.ok(lineas(leer('SKILL.md')) <= 120);
  for (const t of [leer('templates/estado/REGLAS.md'), PLANTILLA_REGLAS]) assert.match(plano(t), /Claude redacta/u);
});

// La pregunta sólo se hace si la doc viva llegó a su tope (paso 5), así que siempre hay reglas: la
// recomendada va primero (tests/fases-preguntas) y «ninguna» queda como subir el tope.
test('H2: la pregunta del canje ofrece «ninguna» y la recomendada va primero', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /¿Qué regla sale de la doc viva a cambio\? \(sólo si el proyecto declara un tope de esa doc y se llegó[^|]*— la más vieja, R-NNN más bajo \(recomendada\) \| otra que elijas \| ninguna: subo el tope/u);
});

test('H3: todo `leccion.mjs promover` de la fase 0 lleva la ruta del runtime', () => {
  const t = leer('phases/00-arranque.md');
  const todos = [...t.matchAll(/leccion\.mjs promover/gu)];
  assert.ok(todos.length >= 1);
  for (const m of todos) assert.equal(t.slice(m.index - 'node .ia-stack/runtime/scripts/'.length, m.index), 'node .ia-stack/runtime/scripts/', 'promover sin ruta');
});

test('H4: LIMITS_REGLAS_TEXT dice que el Detector sólo avisa', () => {
  assert.match(LIMITS_REGLAS_TEXT, /avisa \(no bloquea\) si/u);
  assert.doesNotMatch(LIMITS_REGLAS_TEXT, /y que el archivo del Detector exista/u);
});

test('H5: el uso de --detector aclara que un comando debe nombrar el archivo', () => {
  const src = leer('scripts/leccion.mjs');
  const n = [...src.matchAll(/un comando debe nombrar el archivo del test o script que corre/gu)].length;
  assert.ok(n >= 2, `cabecera y usage() deben aclararlo (hay ${n})`);
});

test('H6: sesiones.json acredita la idea ajena sin nombrar un proyecto privado', () => {
  const why = JSON.parse(leer('contracts/sesiones.json')).why;
  assert.match(why, /idea de un proyecto privado/u);
  assert.match(why, /solo idea, sin licencia/u);
  assert.match(why, /checklist/u);
});

test('H7: la fase 9 dice cómo comprobar lo anotado y qué cuentan --retrabajos y --escaladas', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /buscá en `\.ia-stack\/LECCIONES\.md` la causa y el archivo antes de anotar/u);
  assert.match(t, /--retrabajos <n>` = bloques `· retrabajo`/u);
  assert.match(t, /--escaladas <n>` = bloques `· escalada`/u);
  assert.match(t, /fecha posterior al último `cierre` de `\.ia-stack\/metricas\.jsonl`/u);
  assert.match(t, /`ts` es ISO 8601 en UTC/u);
});

test('H8: la fase 9 tiene paso de commit local de .ia-stack y define «sin respaldo»', () => {
  const t = leer('phases/09-cierre.md');
  const pasos = t.split('## Pasos')[1].split('## Entrega')[0];
  assert.match(plano(pasos), /\d+\. Commit local de `\.ia-stack\/`[^]*sin push/u);
  assert.match(pasos, /git add \.ia-stack/u);
  const rest = plano(t.split('## Gate')[1]);
  assert.match(rest, /Sin respaldo = archivos no versionados o ignorados que el bundle del paso 1 no cubre/u);
  assert.ok(lineas(t) <= 60);
});

test('H9: --modelo dice qué valor y el freno por keep-awake/Remote Control se resuelve y se reintenta', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /--modelo <modelo>` \(texto libre: el modelo de esta sesión, p\. ej\. `sonnet`\)/u);
  // ronda 7 de F4: Claude puede intentar prenderla, si la app lo permite (no hay código que lo respalde).
  assert.match(t, /el script se frena y avisa[^.]*Claude puede intentar prenderla con sus herramientas, si la app lo permite; si no, te la pide, y vuelve a correr/u);
  assert.ok(lineas(leer('phases/00-arranque.md')) <= 60);
});
