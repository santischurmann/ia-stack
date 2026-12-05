// EGM ronda 12 sobre F2 (limpia): los Minor que dejó. Línea del número de fase (no la del slug), aviso de
// migrar sin slug, relleno de fase con número, piso de la variable de ventana igual al del contrato, qué
// hace el hook de inicio de verdad, lectores de ESTADO.md y textos de fases e INSTALL.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseEstado } from '../scripts/estado.mjs';
import { armarEstado, migrar } from '../scripts/migrar.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const lineas = (t) => t.split(/\r?\n/u);
const seccion = (t, titulo) => t.split(`## ${titulo}`)[1].split(/\n## /u)[0];
const pasos = (t) => seccion(t, 'Pasos');
const LINEA_FASE = 'la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente';
const NO_PASASTE = 'si no pasaste `--ventana`/`--semana` (o la salida dice desconocido)';
const RELLENO = '0 · Arranque (sin fase registrada: completala a mano)';

test('A1: el último paso de las fases 00 a 08 nombra la línea del número de fase, no la del slug', () => {
  for (const f of ['01-pedido', '02-caio', '03-research', '04-marca', '05-spec', '06-preview', '07-build', '08-publicar']) {
    const t = leer(`phases/${f}.md`);
    const numerados = lineas(pasos(t)).filter((l) => /^\d+\. /u.test(l));
    assert.ok(numerados.at(-1).includes(`reemplazá ${LINEA_FASE}`), f);
    assert.ok(lineas(t.trimEnd()).length <= 60, f);
  }
  const cero = leer('phases/00-arranque.md');
  assert.ok(cero.includes(`Claude reemplaza ${LINEA_FASE} (\`1 · Pedido\`)`));
  assert.ok(lineas(cero.trimEnd()).length <= 60);
});

test('A2 y B: fase 0 dice «si no pasaste --ventana/--semana» y «Claude le pregunta»', () => {
  const t = leer('phases/00-arranque.md');
  assert.ok(pasos(t).includes(`3. Claude, ${NO_PASASTE} y la sección`), pasos(t));
  assert.ok(seccion(t, 'Preguntas').includes(`(sólo ${NO_PASASTE} y \`## Plan de Claude\` está vacía)`));
  assert.doesNotMatch(t, /cupo es «desconocido»/u);
  assert.ok(pasos(t).replace(/\s+/gu, ' ').includes('Si hay, Claude le pregunta a la persona cuál pasa a regla'));
  assert.doesNotMatch(t, /preguntale a la persona/u);
});

test('A3: migrar avisa en la salida si SESSION.md no tenía slug, y INSTALL lo dice', () => {
  const correr = (session) => {
    const dir = mkdtempSync(join(tmpdir(), 'ia-r12-mig-'));
    try {
      mkdirSync(join(dir, '.vibe'));
      writeFileSync(join(dir, '.vibe', 'SESSION.md'), session);
      return migrar(dir, new Date(2026, 11, 4, 10, 0));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const sin = correr('# Session\n\n- [ ] a\n');
  assert.equal(sin.codigo, 0);
  assert.match(sin.salida, /SESSION\.md no tenía `\*\*Feature slug:\*\*`: agregalo a mano en \.ia-stack\/ESTADO\.md § Fase/u);
  const con = correr('**Feature slug:** x\n- [ ] a\n');
  assert.doesNotMatch(con.salida, /no tenía/u);
  assert.ok(seccion(leer('INSTALL.md'), 'Migrar un proyecto de una versión anterior')
    .includes('Si SESSION.md no tenía `**Feature slug:**`, la salida de migrar lo avisa: agregalo a mano en `ESTADO.md` § Fase.'));
});

test('A4: el relleno sin fase lleva número de fase y parseEstado lo toma', () => {
  const e = armarEstado('- [ ] a\n').estado;
  assert.ok(seccion(e, 'Fase').includes(RELLENO), e);
  assert.equal(parseEstado(e).fase, RELLENO);
  assert.ok(!armarEstado('Fase: 6 — Build\n').estado.includes(RELLENO));
});

test('A5: el hook de inicio ordena leer SKILL.md e inyecta ESTADO.md y la fase; no «carga el protocolo»', () => {
  const ORDENA = /ordena leer `SKILL\.md` e inyecta `ESTADO\.md` y la fase en curso/u;
  assert.match(leer('phases/00-arranque.md'), /El hook `inicio\.mjs` ya ordenó leer `SKILL\.md` e inyectó `ESTADO\.md` y la fase en curso/u);
  assert.match(leer('INSTALL.md').replace(/\s+/gu, ' '), ORDENA);
  assert.match(leer('scripts/ventana.mjs').replace(/\s*\n\/\/\s*/gu, ' '), ORDENA);
  assert.match(lineas(leer('scripts/inicio.mjs'))[1], ORDENA);
  for (const f of ['phases/00-arranque.md', 'INSTALL.md', 'scripts/ventana.mjs', 'scripts/inicio.mjs']) {
    assert.doesNotMatch(leer(f), /carga(?:r)? el\s+protocolo|cargó el protocolo/u, f);
  }
});

test('A6, A7 y B: fases 7 y 9', () => {
  assert.ok(leer('phases/07-build.md').includes('--command "<runner>"'));
  const nueve = leer('phases/09-cierre.md');
  assert.ok(pasos(nueve).includes('Si sale REJECTED «no se pudo derivar un solo prefijo», no hay nada que limpiar: seguí con el paso 3.'));
  assert.ok(seccion(nueve, 'Modelo').includes('lo que hace devops (cerrar procesos y sesiones, archivar) va en nivel medio (`contracts/sesiones.json`)'));
  assert.equal(JSON.parse(leer('contracts/sesiones.json')).areas.devops.nivel, 'medio');
});

test('A8, A9 y B: INSTALL § Después nombra § Hooks a mano y qué pasa sin cada hook', () => {
  const d = seccion(leer('INSTALL.md'), 'Después').replace(/\s+/gu, ' ');
  assert.ok(d.includes('pegale el bloque JSON de la sección «§ Hooks a mano» (está en INSTALL.md del clon de ia-stack)'), d);
  assert.ok(d.includes('Sin el hook de aprobaciones, Claude registra cada una con `aprobar.mjs registrar`'), d);
  assert.ok(d.includes('sin el hook, el gate 1 queda sólo en `verify-red.mjs check`'), d);
  assert.doesNotMatch(d, /no tiene reemplazo/u);
});

test('A10: la variable de ventana tiene el mismo piso que el contrato (≥ tope_orquestador)', async () => {
  const { leerPiso, planDeProyecto, planear, VARIABLE } = await import('../scripts/ventana.mjs');
  const contrato = JSON.parse(leer('contracts/model-routing.json')).contexto;
  assert.equal(leerPiso(), Math.max(100000, contrato.tope_orquestador, contrato.tope_subsesion));
  const con = (v) => JSON.stringify({ env: { [VARIABLE]: v } });
  assert.ok(planear(con('110000'), 300000, false, null, 120000).faltan.includes('ventana'));
  assert.deepEqual(planear(con('120000'), 300000, false, null, 120000).faltan, []);
  assert.deepEqual(planear(con('110000'), 300000, false).faltan, [], 'sin piso, el del host');
  const dir = mkdtempSync(join(tmpdir(), 'ia-r12-ven-'));
  try {
    mkdirSync(join(dir, '.claude'));
    writeFileSync(join(dir, '.claude', 'settings.local.json'), JSON.stringify({ env: { [VARIABLE]: String(leerPiso() - 1) }, effortLevel: 'medium' }));
    assert.ok(planDeProyecto(dir).faltan.includes('ventana'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const bad = join(mkdtempSync(join(tmpdir(), 'ia-r12-piso-')), 'x.json');
  writeFileSync(bad, 'no es json');
  assert.equal(leerPiso(bad), 100000);
  rmSync(dirname(bad), { recursive: true, force: true });
});

test('A11: plantilla y estado.mjs nombran a todos los que leen ESTADO.md y las secciones nuevas', () => {
  const lectores = ['arranque', 'inicio', 'pretooluse-red', 'tamano'];
  const l3 = lineas(leer('templates/estado/ESTADO.md'))[2];
  const cab = lineas(leer('scripts/estado.mjs')).slice(0, 6).join(' ');
  for (const t of [l3, cab]) {
    for (const s of lectores) assert.ok(t.includes(`${s}.mjs`) || t.includes(`${s},`) || t.includes(` ${s} `) || t.includes(`${s})`), `${s}: ${t}`);
    for (const s of ['Recorrido', 'Pruebas', 'Preview']) assert.ok(t.includes(s), `${s}: ${t}`);
  }
});

test('B: fases 1, 3, 4, 5 y 8', () => {
  assert.ok(seccion(leer('phases/01-pedido.md'), 'Preguntas').includes('sí, al menos una, o dudás (recomendada)'));
  assert.ok(leer('phases/03-research.md').includes('(pasos 3 a 8)'));
  const cuatro = lineas(pasos(leer('phases/04-marca.md'))).filter((l) => /^\d+\. /u.test(l));
  assert.match(cuatro[1], /^2\. En tamaño grande, ronda de brainstormings sobre la identidad/u);
  assert.match(cuatro.at(-2), /^\d+\. Pedí la aprobación 3: que la persona escriba \*\*«apruebo marca v1»\*\*/u);
  const cinco = leer('phases/05-spec.md');
  assert.ok(cinco.includes('2 lectores de nivel fuerte en tamaño medio o 4 en tamaño grande'));
  assert.ok(seccion(cinco, 'Entra').includes('En tamaño chico esta fase no se recorre.'));
  assert.ok(!seccion(cinco, 'Modelo').includes('no se recorre'));
  const ocho = leer('phases/08-publicar.md');
  assert.ok(ocho.includes('Si no hay otra sesión disponible, Claude abre una nueva de nivel fuerte en la app (sesión nueva, con la spec)'));
  assert.ok(lineas(ocho.trimEnd()).length <= 60);
});
