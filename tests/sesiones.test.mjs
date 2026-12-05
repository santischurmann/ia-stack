// F2: contracts/sesiones.json mapea área → sesión anidada «senior experta en …» con dueño único.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const sesiones = JSON.parse(leer('contracts/sesiones.json'));
const ruteo = JSON.parse(leer('contracts/model-routing.json'));
const modelos = new Set(Object.values(ruteo.niveles).map((n) => n.modelo));
const AREAS = ['frontend', 'backend', 'datos', 'seguridad', 'qa', 'devops', 'diseno', 'docs', 'quant'];
const PISO_OPUS = ['datos', 'seguridad', 'quant'];
const fases = readdirSync(join(raiz, 'phases')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/u, ''));

test('sesiones · están las 9 áreas con rol senior, modelo, dueño único y fases', () => {
  assert.equal(sesiones.schema, 'ia.sesiones/1');
  assert.deepEqual(Object.keys(sesiones.areas).sort(), [...AREAS].sort());
  for (const [area, s] of Object.entries(sesiones.areas)) {
    assert.match(s.rol, /^senior experta en /u, area);
    assert.ok(modelos.has(s.modelo_minimo), `${area}: modelo ${s.modelo_minimo} no está en model-routing.json`);
    assert.equal(s.max_sesiones, 1, `${area}: dueño único`);
    assert.ok(Array.isArray(s.fases) && s.fases.length > 0, area);
    for (const f of s.fases) assert.ok(fases.includes(f), `${area}: fase ${f} no existe`);
  }
});

test('sesiones · piso Opus en seguridad, datos (migraciones) y quant', () => {
  for (const a of PISO_OPUS) assert.equal(sesiones.areas[a].modelo_minimo, 'opus', a);
});

test('sesiones · cada fase con trabajo paralelo o subagentes tiene al menos un rol', () => {
  // La línea de topes de contexto (ronda 9) nombra la subsesión como tope, no como trabajo paralelo.
  const sinTopes = (t) => t.split('\n').filter((l) => !l.startsWith('aviso al 70 % (') && !l.includes('subsesión = sesión anidada')).join('\n'); // ronda 10: el glosario de la fase 0 la define
  const conParalelo = fases.filter((f) => /paralel|subagente|subsesi/iu.test(sinTopes(leer(`phases/${f}.md`))));
  assert.ok(conParalelo.length > 0);
  for (const f of conParalelo) {
    assert.ok(Object.values(sesiones.areas).some((s) => s.fases.includes(f)), `${f} sin rol asignado`);
  }
});
