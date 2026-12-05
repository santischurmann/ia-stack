// EGM ronda 3 sobre F2: fase 0 sin huecos (huérfanas, Gate 6, rutas del runtime), fases 1/3/5/6,
// arranque y ventana con la ruta del proyecto, INSTALL y contrato de sesiones.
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
const RT = '.ia-stack/runtime/';

test('fase 0 · MAJOR: Gate 6 con el hook y el tope; huérfanas con --sesiones', () => {
  const t = leer('phases/00-arranque.md');
  assert.doesNotMatch(t, /node scripts\/context-guard\.mjs/u);
  assert.match(t, /hook UserPromptSubmit que deja `?ventana\.mjs`?/u);
  assert.match(t, /contracts\/model-routing\.json` § contexto\):\naviso al 70 % \(84K orquestador \/ 42K subsesión\); a 120K\/60K, orden de cerrar/u); // ronda 9: la línea de topes
  assert.ok(t.includes(`--sesiones '[{"id":"<id>","tarea":"<tarea>"}]'`));
  assert.match(t, /sin `--sesiones` no se detecta ninguna/u);
});

test('fase 0 · minor: Claude corre, Antes:, rutas del runtime, entrega real y glosario', () => {
  const t = leer('phases/00-arranque.md');
  assert.match(t, /Los pasos los corre Claude/u);
  assert.match(t, /Claude corre:/u);
  assert.doesNotMatch(t, /sirve sólo desde el clon/u);
  assert.match(t, /si trabajás dentro del repo de IA Stack/u);
  assert.match(t, /^### Antes:/mu);
  assert.doesNotMatch(t, /o `ninguna`;/u);
  assert.ok(t.includes(`${RT}templates/estado/`));
  assert.match(t, /plantilla sin llenar.*proyecto nuevo/u);
  assert.ok(t.includes(`${RT}contracts/planes.json`));
  assert.match(t, /el paso siguiente lo agrega Claude/u);
  assert.match(t, /SKILL\.md.*§ Gates/u);
  assert.match(t, /lección = /u);
  assert.match(t, /regla = /u);
  assert.match(t, /sale de la doc viva a cambio de otra sólo si la doc viva llegó a un tope que el proyecto declara/u);
});

test('fases 1, 3, 5 y 6 · textos de la ronda 3', () => {
  assert.ok(leer('phases/03-research.md').includes(`${RT}skills/stack.md`));
  const f1 = leer('phases/01-pedido.md');
  assert.match(f1, /ante la duda, sí: activa el piso por riesgo/u);
  assert.match(f1, /equilibrado, .+ \(recomendada\) \| mínimo, .+ \| ambicioso, .+ \| mezcla, /u);
  assert.match(leer('phases/05-spec.md'), /Llegamos al tope de 10 rondas de revisión de la spec y siguen apareciendo problemas/u);
  assert.match(leer('phases/06-preview.md'), /\(tope de 3\)/u);
});

test('arranque y ventana · cabecera y mensaje iguales, sugerencia con la ruta pasada', () => {
  const a = leer('scripts/arranque.mjs');
  const frase = 'archivá las tareas hechas en .ia-stack/historial.md y resumí el resto hasta bajar de 60';
  assert.equal(a.split(frase).length - 1, 2, 'cabecera y mensaje');
  assert.equal(comandoAplicar('/x y/p'), 'node "/x y/p/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "/x y/p"');
  assert.doesNotMatch(a, /aplicar --proyecto \.\)/u);
  const v = leer('scripts/ventana.mjs');
  assert.doesNotMatch(v, /aplicar --proyecto \.\)/u);
  assert.match(v, /o sin esfuerzo válido/u);
});

test('INSTALL · ventana como en los instaladores, opciones, paréntesis simple y bash explicado', () => {
  const t = leer('INSTALL.md');
  assert.ok(t.includes('node "<proyecto>/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "<proyecto>"'));
  assert.ok(leer('scripts/install.sh').includes('ventana.mjs" aplicar --proyecto'));
  assert.match(t, /pestaña Code/u);
  assert.match(t, /para que la sesión no se corte/u);
  assert.doesNotMatch(t, /una anidada, sólo si el host/u);
  assert.match(t, /bash expande `\$CLAUDE_PROJECT_DIR`/u);
});

test('sesiones.json · agency-agents enlazado, fases y piso por riesgo en el glosario', () => {
  const s = JSON.parse(leer('contracts/sesiones.json'));
  assert.match(s.why, /agency-agents \(github\.com\/msitarzewski\/agency-agents/u);
  assert.match(s.glosario, /fases = archivos phases\/NN-\*\.md/u);
  assert.match(s.glosario, /el piso por riesgo aplica a cualquier área/u);
});
