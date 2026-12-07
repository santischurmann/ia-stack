// EGM ronda 8 sobre F2: migrar descarta títulos `#`, spec alineada con los contratos, aviso de proyecto
// nuevo en el hook de inicio y textos de fases, INSTALL, plantilla y sesiones.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseEstado } from '../scripts/estado.mjs';
import { armarEstado } from '../scripts/migrar.mjs';
import { contexto, TOPE_CARACTERES } from '../scripts/inicio.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
// docs/spec.md es local (está en .git/info/exclude): en un clon limpio no existe y su chequeo se saltea.
const SIN_SPEC = !existsSync(join(raiz, "docs", "spec.md")) && "docs/spec.md es local, no versionada";
const TITULOS = ['## Fase', '## Tamaño', '## Recorrido', '## Plan de Claude', '## Cola', '## Pruebas', '## Preview', '## Cómo retomar'];

test('MAJOR: migrar descarta los renglones que empiezan con # en Fase y en Cómo retomar', () => {
  const casos = [
    'Fase: 2 — Caio\n\nnotas\n\n## Fase 3 · Spec\n',
    'Fase: 6 — Build\n\n## Notas\n\n- algo\n',
  ];
  for (const sesion of casos) {
    const { estado } = armarEstado(sesion);
    assert.deepEqual(estado.split('\n').filter((l) => l.startsWith('#')).slice(1), TITULOS, sesion);
    assert.notEqual(parseEstado(estado).fase, null, sesion);
  }
});

test('MAJOR: docs/spec.md coincide con model-routing, planes, SKILL y fases', { skip: SIN_SPEC }, () => {
  const spec = leer('docs/spec.md');
  const ruteo = JSON.parse(leer('contracts/model-routing.json'));
  assert.equal(ruteo.escalada.intentos_fallidos, 1);
  assert.match(spec, /1 intento fallido/u);
  assert.doesNotMatch(spec, /tercer intento/u);
  assert.ok(spec.includes(ruteo.presupuesto.si_va_encima), 'si_va_encima copiado');
  assert.deepEqual(Object.keys(ruteo.rondas.fases).filter((f) => ruteo.rondas.fases[f].que.includes('EGM')).map((f) => Number(f.slice(0, 2))), [5, 7, 8]);
  assert.match(spec, /EGM.*fases 5, 6, 7 y 8/u);
  assert.match(spec, /sesión de nivel fuerte.*sin la conversación del constructor/u);
  assert.doesNotMatch(spec, /revisa Sonnet/u);
  assert.match(spec, /5 pasos.*nivel fuerte/u);
  assert.doesNotMatch(spec, /RAM y disco/u);
  assert.match(spec, /migrar\.mjs.*test/u);
});

test('minor: hook de inicio avisa proyecto nuevo sin ESTADO.md o sin fase deducible', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ronda8-'));
  try {
    mkdirSync(join(dir, '.ia-stack'));
    assert.match(contexto(dir), /proyecto nuevo: seguí phases\/00-arranque\.md/u);
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), '## Fase\n\nsin número\n');
    assert.match(contexto(dir), /proyecto nuevo: seguí phases\/00-arranque\.md/u);
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), `## Fase\n\n${'x'.repeat(20000)}\n`);
    assert.ok(contexto(dir).length <= TOPE_CARACTERES);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('minor: textos de INSTALL, fases, plantilla y sesiones', () => {
  const install = leer('INSTALL.md');
  assert.match(install, /`APROBACIONES.md`, `ESTADO.md`, `LECCIONES.md` y `REGLAS.md`/u);
  assert.match(install, /`HANDOFF.md` no se copia/u);
  assert.match(install, /al abrir, el hook carga el estado; con tu primer mensaje Claude corre la fase 0/u);
  assert.match(leer('phases/03-research.md'), /pasos 3 a 8/u);
  assert.match(leer('scripts/aprobar.mjs'), /boceto/u);
  // Aprobaciones por pedido: el registrar manual nombra la pieza del pedido activo (`<slug>-boceto`).
  assert.match(leer('phases/01-pedido.md'), /aprobar\.mjs registrar --tipo boceto --pieza <slug>-boceto --ref v1 --texto "…"/u);
  assert.match(leer('phases/06-preview.md'), /cada ronda con cambios sube la versión: v1, v2, v3/u);
  assert.match(leer('phases/07-build.md'), /la ronda de brainstormings \(5 pasos de `skills\/brainstorm-egm\.md`\)/iu);
  assert.match(leer('templates/estado/ESTADO.md'), /cupo .*desconocido.* y la sección está vacía/u);
  assert.match(JSON.parse(leer('contracts/sesiones.json')).fases_del_orquestador, /desde la 04, según el área/u);
  for (const f of ['01-pedido', '03-research', '06-preview', '07-build']) assert.ok(leer(`phases/${f}.md`).split('\n').length - 1 <= 60, f);
});
