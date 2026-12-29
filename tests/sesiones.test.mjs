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

// F3: tope de intentos por área con reporte de escalada, checklist y herramientas. Idea del tope de
// 3 intentos: agency-agents (MIT); idea de checklist y herramientas por rol: un proyecto privado (sin licencia,
// sólo la idea). El texto es propio.
const NIVELES = Object.keys(ruteo.niveles);
/** Intentos que deja la escalada del contrato desde un nivel: uno por peldaño hasta el tope, más el del tope. */
const intentosDesde = (nivel) => {
  let n = 1;
  for (let x = nivel; x !== ruteo.escalada.tope; x = ruteo.escalada.por_falla[x]) n += 1;
  return n;
};

test('sesiones · tope de intentos alineado con model-routing.json § escalada y reporte de escalada', () => {
  const t = sesiones.intentos;
  assert.equal(t.tope, 3);
  assert.equal(ruteo.escalada.intentos_fallidos, 1, 'si el contrato cambia, revisar el tope por área');
  assert.equal(intentosDesde('barato'), t.tope, 'el tope es el recorrido entero de la escalera');
  assert.deepEqual(t.reporte_de_escalada, ['qué se intentó', 'por qué falló', 'qué se propone']);
  assert.match(t.alineado_con, /model-routing\.json/u);
  for (const [area, s] of Object.entries(sesiones.areas)) {
    assert.ok(NIVELES.includes(s.nivel), area);
    assert.equal(s.max_intentos, intentosDesde(s.nivel), `${area}: max_intentos no sale de la escalada`);
    assert.ok(s.max_intentos <= t.tope, area);
  }
});

test('sesiones · cada área trae checklist de 3 a 5 ítems y herramientas con modo y permiso', () => {
  for (const [area, s] of Object.entries(sesiones.areas)) {
    assert.ok(Array.isArray(s.checklist) && s.checklist.length >= 3 && s.checklist.length <= 5, `${area}: checklist`);
    for (const item of s.checklist) assert.ok(typeof item === 'string' && item.trim().length >= 12, `${area}: ítem vacío o corto`);
    assert.equal(new Set(s.checklist).size, s.checklist.length, `${area}: ítem repetido`);
    assert.ok(['lectura', 'escritura'].includes(s.herramientas?.modo), `${area}: modo`);
    assert.ok(typeof s.herramientas.permiso === 'string' && s.herramientas.permiso.trim().length >= 12, `${area}: permiso`);
  }
  assert.equal(sesiones.areas.seguridad.herramientas.modo, 'lectura', 'seguridad revisa, no arregla');
});

test('sesiones · skills/encargo.md pide el checklist del área y el tope de intentos', () => {
  const t = leer('skills/encargo.md');
  assert.match(t, /^CHECKLIST: /mu);
  assert.match(t, /`checklist`/u);
  assert.match(t, /`max_intentos`/u);
  assert.match(t, /qué se intentó, por qué falló y qué se propone/u);
});

// Decisión de la persona (05-12-2026): una tarea sin área que no es código la hace el orquestador;
// si toca código, se delega por encargo a un subagente de nivel medio (el orquestador no construye código).
test('sesiones · tarea sin área: sin código la hace el orquestador; con código va por encargo y define su CHECKLIST', () => {
  const s = sesiones.sin_area;
  assert.match(s, /no toca código \([^)]*\), la hace el orquestador/u);
  assert.match(s, /Si toca código, el orquestador no la construye: la delega por encargo \(`skills\/encargo\.md`\) a un subagente de nivel medio/u);
  assert.match(s, /CHECKLIST/u);
  assert.match(s, /criterios de aceptación/u);
  assert.match(s, /model-routing.json` § piso_por_riesgo/u);
  const e = leer('skills/encargo.md');
  assert.match(e, /Sin área y sin código: la hace el orquestador/u);
  assert.match(e, /sesiones.json` § sin_area/u);
  assert.match(e, /model-routing.json` § piso_por_riesgo/u);
  assert.match(e, /El orquestador reparte; no construye ni lee código. Sólo hace él mismo las tareas sin área que no son código/u);
  assert.match(JSON.stringify(JSON.parse(leer('contracts/model-routing.json'))), /no construye código; hace él mismo las tareas sin área que no son código/u);
});
