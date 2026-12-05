// EGM ronda 4 sobre F3 (fase 0, encargo y contrato de ruteo): glosario completo, tope de la doc viva sin
// ambigüedad, «Fable» definido, CHECKLIST sin área con comando, revisor alineado con la fase 8 y el aviso
// del 70 % del contrato alineado con las fases.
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
const ruteo = () => JSON.parse(leer('contracts/model-routing.json'));

test('R4-1: el glosario define doc viva y poda', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /doc viva = `CLAUDE\.md` o `AGENTS\.md` del proyecto/u);
  assert.match(t, /poda = sacar un gate del recorrido/u);
});

test('R4-2: el tope se mide contra las líneas actuales de la doc viva', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /Si las líneas actuales de la doc viva ≥ N \(`Tope de la doc viva: <N> líneas` en REGLAS\.md;/u);
  assert.doesNotMatch(t, /Si la doc viva llegó al tope/u);
});

test('R4-3: encargo define Fable con la clave real del contrato', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /Fable = modelo del orquestador \(`contracts\/model-routing\.json` § niveles\.orquestador\)/u);
  assert.equal(ruteo().niveles.orquestador.modelo, 'fable');
});

test('R4-4: el CHECKLIST sin área pide criterios y el comando que verifica cada uno', () => {
  const t = plano(leer('skills/encargo.md'));
  assert.match(t, /sin área, los criterios de aceptación de la tarea, cada uno con el comando que lo verifica/u);
});

test('R4-5: el revisor del contrato coincide con la fase 8', () => {
  const r = ruteo().roles.revisor.para;
  assert.match(r, /la persona sólo si sabe leer código; si no, publica sin revisión anotado en `limits`/u);
  assert.doesNotMatch(r, /si no hay, revisa la persona/u);
});

test('R4-6: el contrato dice que al 70 % sólo avisa y que la orden de cerrar llega a 120K/60K', () => {
  const p = ruteo().contexto.por_que;
  assert.match(p, /Al 70 % del tope el guard sólo avisa/u);
  assert.match(p, /a 120K\/60K ordena cerrar/u);
  assert.doesNotMatch(p, /Al 70 % del tope se guarda el estado y se abre una sesión nueva/u);
});
