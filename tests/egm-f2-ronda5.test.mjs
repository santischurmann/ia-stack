// EGM ronda 5 sobre F2: plan de Claude en ESTADO.md también en planes.json y spec, regla de rutas
// del runtime en el hook de inicio, plan.json roto con respaldo en docs/ y textos de fases e INSTALL.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { leerPlan } from '../scripts/arranque.mjs';
import { TOPE_CARACTERES, contexto } from '../scripts/inicio.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
// docs/spec.md es local (está en .git/info/exclude): en un clon limpio no existe y su chequeo se saltea.
const SIN_SPEC = !existsSync(join(raiz, "docs", "spec.md")) && "docs/spec.md es local, no versionada";

test('MAJOR: planes.json y spec guardan el plan en ESTADO.md § Plan de Claude', () => {
  assert.equal(JSON.parse(leer('contracts/planes.json')).sin_herramienta.guarda_en, 'ESTADO.md § Plan de Claude');
  if (SIN_SPEC) return;
  const spec = leer('docs/spec.md');
  assert.doesNotMatch(spec, /lo guarda en `\.ia-stack\/plan\.json`/u);
  assert.match(spec, /`## Plan de Claude` de `ESTADO\.md`.*`plan\.json` es la lista de tareas/su);
});

test('MAJOR: la primera línea del hook de inicio dice dónde están las rutas de las fases', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ronda5-'));
  try {
    mkdirSync(join(dir, '.ia-stack', 'runtime', 'phases'), { recursive: true });
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), '## Fase\n\n3 research\n');
    writeFileSync(join(dir, '.ia-stack', 'runtime', 'phases', '03-research.md'), 'x'.repeat(20000));
    {
      const c = contexto(dir);
      const primera = c.split('\n').find((l) => l.startsWith('OBLIGATORIO'));
      assert.match(primera, /rutas `scripts\/`, `templates\/`, `contracts\/`, `skills\/` y `phases\/` de las fases están en `\.ia-stack\/runtime\/`/u);
      assert.ok(c.length <= TOPE_CARACTERES, String(c.length));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('MAJOR: fase 0 aclara qué es automático', () => {
  assert.match(leer('phases/00-arranque.md'), /Automático: solo la carga del hook\. Los pasos los corre Claude con tu primer mensaje, sin que se lo pidas\./u);
});

test('fase 0 · minor: paso propio del plan, marcadores, límite de 5 h, aviso por mensaje, bash', () => {
  const t = leer('phases/00-arranque.md');
  assert.match(t, /^\d\. Claude, si no pasaste `--ventana`\/`--semana` \(o la salida dice desconocido\) y la sección `## Plan de Claude`/mu);
  assert.match(t, /marcadores.*fase 1/su);
  assert.match(t, /límite de uso de 5 h/u);
  assert.match(t, /un aviso que corre con cada mensaje tuyo/u);
  assert.match(t, /en bash/u);
  assert.ok(t.split('\n').length <= 61);
});

test('arranque: .ia-stack/plan.json inválido sigue con docs/plan.json; cabecera con el esquema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ronda5-'));
  try {
    mkdirSync(join(dir, '.ia-stack'));
    mkdirSync(join(dir, 'docs'));
    writeFileSync(join(dir, '.ia-stack', 'plan.json'), '{ roto');
    writeFileSync(join(dir, 'docs', 'plan.json'), JSON.stringify({ tasks: [{ status: 'done' }, { status: 'todo' }] }));
    assert.deepEqual(leerPlan(dir), { total: 2, hechas: 1 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const cab = leer('scripts/arranque.mjs');
  assert.ok(cab.includes('{tasks:[{status}]}'));
  assert.match(cab, /opcional; lo escribe quien use una lista de tareas en JSON/u);
});

test('Plan de Claude en estado.mjs y en la tabla de SKILL.md', () => {
  assert.match(leer('scripts/estado.mjs').split('\n').slice(0, 8).join('\n'), /`## Plan de Claude`/u);
  assert.match(leer('SKILL.md'), /^\| `ESTADO\.md`.*Plan de Claude.*\|$/mu);
});

test('INSTALL, plantilla, sesiones y fases 1, 3 y 8', () => {
  const inst = leer('INSTALL.md');
  assert.match(inst, /en bash/u);
  assert.match(inst, /aviso al 70 %.*120K\/60K.*180K, handoff de respaldo.*300K, compactación/u); // ronda 9
  const plantilla = leer('templates/estado/ESTADO.md');
  assert.match(plantilla, /nombre corto de la función, en minúsculas y con guiones; ej\.: login-google/u);
  assert.match(plantilla, /la app de Claude/u);
  assert.doesNotMatch(plantilla, /\bhost\b/u);
  assert.match(plantilla, /dueño = área de contracts\/sesiones\.json u orquestador/u);
  assert.match(JSON.parse(leer('contracts/sesiones.json')).fases_del_orquestador, /El orquestador coordina todas las fases; las áreas solo ejecutan/u);
  assert.match(leer('phases/01-pedido.md'), /\(piso por riesgo = usa un modelo más fuerte como mínimo\)/u);
  assert.match(leer('phases/03-research.md'), /stack = lenguajes y servicios con que se construye/u);
  assert.match(leer('phases/08-publicar.md'), /Si elegís revisar en tu PC/u);
});
