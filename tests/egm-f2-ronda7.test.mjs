// EGM ronda 7 sobre F2: aviso de cola inválida en el arranque, plantilla que arranca en la fase 0,
// spec al día con el ruteo y textos de fases, INSTALL y cierre.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { parseEstado } from '../scripts/estado.mjs';
import { resumenArranque } from '../scripts/arranque.mjs';
import { contexto } from '../scripts/inicio.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
// docs/spec.md es local (está en .git/info/exclude): en un clon limpio no existe y su chequeo se saltea.
const SIN_SPEC = !existsSync(join(raiz, "docs", "spec.md")) && "docs/spec.md es local, no versionada";

test('MAJOR: el arranque avisa las líneas de la cola con estado desconocido', () => {
  const e = parseEstado('## Fase\n\n1\n\n## Cola\n\n- [ ] a\n- [rara] b\n- [hecha] c\n');
  const out = resumenArranque({ estado: e, ventana: 1, semana: 1, repetidas: [], huerfanas: [] }).join('\n');
  assert.match(out, /AVISO: .*2 líneas de la cola con estado desconocido/u);
  const limpio = resumenArranque({ estado: parseEstado('## Cola\n\n- [hecha] c\n'), ventana: 1, semana: 1, repetidas: [], huerfanas: [] }).join('\n');
  assert.doesNotMatch(limpio, /estado desconocido/u);
});

test('MAJOR: docs/spec.md coincide con el ruteo, las rondas de EGM y la versión', { skip: SIN_SPEC }, () => {
  const spec = leer('docs/spec.md');
  const version = /\*\*Versión:\*\* (\d+\.\d+\.\d+)/u.exec(leer('SKILL.md'))[1];
  assert.equal(JSON.parse(leer('contracts/model-routing.json')).esfuerzo, 'medium');
  assert.match(spec, new RegExp(`^# Spec — IA Stack ${version.replaceAll('.', '\\.')}$`, 'mu'));
  assert.doesNotMatch(spec, /\blow\b/u);
  assert.doesNotMatch(spec, /Máximo 2 rondas/u);
  assert.match(spec, /Esfuerzo `medium` siempre/u);
  assert.match(spec, /5 rondas o más, hasta una limpia/u);
});

test('minor: la plantilla arranca en la fase 0 y el hook de inicio la carga', () => {
  const t = leer('templates/estado/ESTADO.md');
  assert.equal(t.split('\n')[7], '0 · Arranque');
  const dir = mkdtempSync(join(tmpdir(), 'ronda7-'));
  try {
    mkdirSync(join(dir, '.ia-stack', 'runtime', 'phases'), { recursive: true });
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), t);
    writeFileSync(join(dir, '.ia-stack', 'runtime', 'phases', '00-arranque.md'), 'FASE CERO\n');
    assert.match(contexto(dir), /## Fase en curso\n\nFASE CERO/u);
    const r = spawnSync(process.execPath, [join(raiz, 'scripts', 'arranque.mjs'), '--proyecto', dir, '--sesion-activa', 'keep-awake'], { encoding: 'utf8' });
    assert.match(r.stdout, /proyecto nuevo/u, r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('minor: textos de fases, INSTALL y cierre', () => {
  assert.match(leer('phases/05-spec.md'), /Cada ronda usa 2 lectores de nivel fuerte en tamaño medio o 4 en tamaño grande/u);
  const build = leer('phases/07-build.md');
  assert.match(build, /^\s*Glosario: `alto_requisito` = .+; `description` = .+$/mu);
  assert.doesNotMatch(build, /\(`alto_requisito` = /u);
  assert.match(build, /verify-red\.mjs check --test <[^>]+> --command "<[^>]+>"/u);
  assert.match(build, /verify-scope-diff\.mjs check --tasks <[^>]+> --task <[^>]+> --base <[^>]+>/u);
  for (const f of ['phases/02-caio.md', 'phases/04-marca.md']) assert.doesNotMatch(leer(f), /Opus/u, f);
  assert.match(leer('phases/02-caio.md'), /## Modelo\nNivel medio; la ronda de brainstormings, en nivel fuerte\./u);
  const cero = leer('phases/00-arranque.md');
  assert.match(cero, /a 120K\/60K, orden de cerrar; 180K, handoff de respaldo; 300K, compactación/u); // ronda 9
  assert.match(cero, /frena Claude, no un script/u);
  const install = leer('INSTALL.md');
  assert.doesNotMatch(install, /gate rojo/u);
  assert.match(install, /APROBACIONES\.md se conserva sin cambios/u);
  assert.match(leer('phases/09-cierre.md'), /limpiar-temporales\.mjs listar --borrar --tests <raíz del proyecto>/u);
  for (const f of ['phases/00-arranque.md', 'phases/08-publicar.md', 'phases/07-build.md', 'phases/02-caio.md']) {
    assert.ok(leer(f).split('\n').length - 1 <= 60, f);
  }
});
