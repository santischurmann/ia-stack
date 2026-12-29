// El flujo de Workflow es un cuerpo de función con `return` suelto: se prueba corriéndolo con un host simulado.
// LÍMITE: la cobertura de Node no mide ese archivo; hay un caso por cada rama.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const fuente = readFileSync(new URL('../scripts/enjambre-flujo.js', import.meta.url), 'utf8');
const contrato = JSON.parse(readFileSync(new URL('../contracts/model-routing.json', import.meta.url), 'utf8'));
const Asincrona = Object.getPrototypeOf(async () => {}).constructor;
const correr = async (args, responder) => {
  const llamadas = [];
  const agent = async (texto, opts) => { llamadas.push({ texto, opts }); return responder(opts.label, texto); };
  const parallel = (l) => Promise.all(l.map((f) => f()));
  const r = await new Asincrona('args', 'agent', 'parallel', fuente.replace('export const meta', 'const meta'))(args, agent, parallel);
  return { r, llamadas };
};
const A = { modo: 'construir', carpeta: 'C:/con espacio/x', items: [{ id: 'T1', modelo: 'sonnet' }, { id: 'T2', modelo: 'opus' }] };
const hallazgo = { severidad: 'alta', donde: 'a.js:1', que: 'roto' };

test('los topes del flujo son los del contrato y no usa lo que rompe la reanudación', () => {
  const { por_ola: porOla, hallazgos } = contrato.enjambre;
  assert.ok(fuente.includes(`TOPE = ${porOla}, HALLAZGOS = ${hallazgos}`));
  assert.doesNotMatch(fuente, /Date\.now|Math\.random|new Date\(\)|import |require\(/u);
  assert.match(fuente, /^export const meta = \{\s*name: '/u);
});

test('construir: un intento por tarea, agente liviano, worktree y modelo explícito; sin control adentro', async () => {
  const { r, llamadas } = await correr(A, (id) => ({ estado: id === 'T1' ? 'hecho' : 'parcial' }));
  assert.deepEqual(r, { no_integrar: ['T2'], items: [{ id: 'T1', modelo: 'sonnet', estado: 'hecho' }, { id: 'T2', modelo: 'opus', estado: 'parcial' }] });
  assert.equal(llamadas.length, 2);
  for (const l of llamadas) { assert.equal(l.opts.agentType, 'ia-constructor'); assert.equal(l.opts.isolation, 'worktree'); assert.equal(l.opts.effort, 'medium'); assert.ok(l.opts.model && l.opts.schema); assert.ok(l.texto.length < 200, 'el encargo va por ruta, no pegado'); }
});

test('null y excepción son «sin respuesta», nunca hecho', async () => {
  const { r } = await correr(JSON.stringify(A), (id) => { if (id === 'T1') return null; throw new Error('agente no instalado'); });
  assert.deepEqual(r.items.map((i) => [i.estado, i.falla]), [['sin_respuesta', undefined], ['sin_respuesta', 'agente no instalado']]);
});

test('revisar: un solo control para todos los hallazgos; lo no juzgado queda sin verificar', async () => {
  const { r, llamadas } = await correr({ ...A, modo: 'revisar' }, (id) => (id === 'control' ? { veredictos: [{ id: 'T1#1', veredicto: 'confirmado', motivo: 'visto' }] } : { estado: 'hecho', no_revisado: '', hallazgos: [hallazgo] }));
  assert.equal(llamadas.length, 3);
  assert.ok(llamadas.every((l) => l.opts.agentType === 'ia-revisor' && !l.opts.isolation));
  assert.deepEqual(r.hallazgos.map((h) => [h.id, h.veredicto]), [['T1#1', 'confirmado'], ['T2#1', 'sin_verificar']]);
  assert.equal(r.items[0].hallazgos, undefined);
  assert.deepEqual(r.sin_revisar, []);
});

test('revisar: sin hallazgos no paga control; si el control muere, se dice', async () => {
  assert.equal((await correr({ ...A, modo: 'revisar' }, () => ({ estado: 'hecho', no_revisado: '', hallazgos: [] }))).llamadas.length, 2);
  const { r } = await correr({ ...A, modo: 'revisar' }, (id) => { if (id === 'control') throw new Error('cupo'); return { estado: 'hecho', hallazgos: [hallazgo] }; });
  assert.equal(r.hallazgos[0].motivo, 'cupo');
  assert.deepEqual((await correr({ ...A, modo: 'revisar' }, () => null)).r.sin_revisar, ['T1', 'T2'], 'revisores muertos no son una revisión limpia');
});

test('args que no salieron del planificador se rechazan sin gastar un agente', async () => {
  for (const malo of [undefined, { ...A, modo: 'x' }, { ...A, carpeta: 'relativa' }, { ...A, carpeta: '/a\nb' }, { ...A, items: [] }, { ...A, items: [A.items[0], A.items[0]] },
    { ...A, items: [1, 2, 3, 4, 5].map((i) => ({ id: `T${i}`, modelo: 'haiku' })) }, { ...A, items: [{ id: 'a b', modelo: 'haiku' }] }, { ...A, items: [{ id: 'T1', modelo: 'otro' }] }, { ...A, items: [null] }]) {
    const { r, llamadas } = await correr(malo, () => ({}));
    assert.match(r.error, /args inválidos/u);
    assert.equal(llamadas.length, 0);
  }
});
