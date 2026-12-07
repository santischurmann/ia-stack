// EGM ronda 4 sobre F2: plan de suscripción separado de plan.json (lista de tareas), ejemplo de
// --sesiones en JSON válido, ruta de ventana.mjs desde el proyecto y textos de fases 0/2/5/6.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { comandoAplicar } from '../scripts/ventana.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');

test('MAJOR: el plan de Claude vive en ESTADO.md; plan.json es sólo la lista de tareas', () => {
  const f0 = leer('phases/00-arranque.md');
  const skill = leer('SKILL.md');
  assert.match(leer('templates/estado/ESTADO.md'), /^## Plan de Claude$/mu);
  assert.match(f0, /`## Plan de Claude` de `\.ia-stack\/ESTADO\.md`/u);
  assert.match(f0, /`docs\/tasks\.json` es otra cosa: la lista de tareas/su);
  assert.doesNotMatch(f0, /no hay `?\.?i?a?-?s?t?a?c?k?\/?plan\.json`?/u);
  assert.doesNotMatch(skill, /pregunta el plan una vez\s*\(`\.ia-stack\/plan\.json`\)/u);
  assert.match(skill, /`## Plan de Claude` de `ESTADO\.md`/u);
});

test('fase 0 · minor: --sesiones JSON, menú único, excepción del hook, unidades y glosario', () => {
  const t = leer('phases/00-arranque.md');
  assert.ok(t.includes(`--sesiones '[{"id":"<id>","tarea":"<tarea>"}]'`));
  assert.match(t, /plantilla/u);
  assert.match(t, /herramientas de sesiones/u);
  assert.match(t, /la PC no se duerme/u);
  assert.match(t, /seguir la sesión desde otro dispositivo/u);
  // ronda 7 de F4: ya no promete que las herramientas de la app lo hagan; si no puede, te las pide.
  assert.match(t, /si la app lo permite; si no, te las pide/u);
  assert.match(t, /excepción/u);
  assert.match(t, /mide los mensajes.*\n.*a 120K\/60K, orden de cerrar/u); // ronda 9
  assert.doesNotMatch(t, /contracts\/sesiones\.json/u); // ronda 10: los topes viven en model-routing
  assert.match(t, /tamaño = del proyecto/u);
});

test('arranque: cabecera con prioridad de los errores de uso', () => {
  assert.match(leer('scripts/arranque.mjs'), /errores de uso \(exit 2\) tienen prioridad/u);
});

test('ventana: comandoAplicar arma la ruta desde el proyecto y la cabecera aclara el contrato', () => {
  assert.equal(comandoAplicar('/x y/p'), 'node "/x y/p/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "/x y/p"');
  assert.match(leer('scripts/ventana.mjs'), /copia del contrato que tiene el runtime/u);
});

test('INSTALL: ruta con <proyecto>/ y --sesiones opcional en el ejemplo', () => {
  const t = leer('INSTALL.md');
  assert.ok(t.includes('node "<proyecto>/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "<proyecto>"'));
  assert.match(t, /arranque\.mjs --sesion-activa remote --sesiones/u);
  assert.match(t, /`--sesiones` es opcional/u);
});

test('sesiones.json, fases 2, 5 y 6', () => {
  const s = JSON.parse(leer('contracts/sesiones.json'));
  assert.match(s.fases_del_orquestador, /00.*03/u);
  assert.match(s.why, /`nivel`.*`modelo_minimo`/su);
  assert.doesNotMatch(JSON.stringify(s), /\bauth\b/u);
  assert.match(leer('phases/02-caio.md'), /\(una pregunta por proceso\)/u);
  assert.match(leer('phases/05-spec.md'), /metricas\.jsonl/u); // ronda 6: el preview no se cuenta en metricas.jsonl
});
