// EGM ronda 10 sobre F2: comentarios multilínea en ESTADO.md, límite del hook del gate 1 (sólo
// `node --test`), relleno de fase de migrar, glosario, riesgo unificado y la línea que avanza `## Fase`.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseEstado } from '../scripts/estado.mjs';
import { armarEstado } from '../scripts/migrar.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const lineas = (t) => t.split(/\r?\n/u);
const seccion = (t, titulo) => t.split(`## ${titulo}`)[1].split(/\n## /u)[0];
const HOOK = 'el hook sólo admite `node --test`; con pytest o Vitest no instales el hook de pretooluse-red y usá sólo `verify-red.mjs check`';
const AVANZA = 'la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente'; // ronda 12: la línea del número, no la del slug
const RELLENO = '0 · Arranque (sin fase registrada: completala a mano)'; // ronda 12: con número de fase

test('MAJOR: la plantilla real, con slug y fase llenos, no deja líneas inválidas', () => {
  const lleno = leer('templates/estado/ESTADO.md')
    .replace(/^\*\*Feature slug:\*\*.*$/mu, '**Feature slug:** login-google')
    .replace('0 · Arranque', '3 · Research');
  const e = parseEstado(lleno);
  assert.deepEqual(e.invalidas, []);
  assert.equal(e.fase, '3 · Research');
  assert.deepEqual(e.cola, []);
});

test('MAJOR: un comentario multilínea en la cola de cualquier ESTADO se ignora', () => {
  const texto = [
    '## Fase', '', '7 · Construir', '', '## Cola', '',
    '<!-- notas', '     - [rota] esto no es tarea', '     fin -->',
    '- [pendiente] escribir el test — qa',
    '<!-- una sola línea -->',
    '  <!-- otra', '  -->',
    '- [hecha] armar el contrato',
    '', '## Cómo retomar', '', 'correr la suite',
  ].join('\n');
  const e = parseEstado(texto);
  assert.deepEqual(e.invalidas, []);
  assert.deepEqual(e.cola.map((t) => t.tarea), ['escribir el test', 'armar el contrato']);
  assert.equal(e.retomar, 'correr la suite');
  assert.deepEqual(parseEstado('## Cola\n\nbasura\n').invalidas, ['basura']);
});

test('minor: migrar decide el relleno de fase sólo con ultimaFase', () => {
  const soloSlug = armarEstado('**Feature slug:** x\n\n- [ ] a\n').estado;
  assert.ok(seccion(soloSlug, 'Fase').includes(RELLENO), soloSlug);
  assert.ok(seccion(soloSlug, 'Fase').includes('**Feature slug:** x'));
  assert.equal(parseEstado(soloSlug).fase, RELLENO);
  const conFase = armarEstado('**Feature slug:** x\nFase: 6 — Build\n').estado;
  assert.ok(!conFase.includes(RELLENO));
  assert.ok(armarEstado('').estado.includes(RELLENO));
});

test('MAJOR: el hook del gate 1 sólo admite node --test y la aclaración está en tres lugares', () => {
  assert.match(leer('scripts/pretooluse-red.mjs'), /proof\?\.command !== 'node --test'/u);
  const install = leer('INSTALL.md');
  assert.ok(seccion(install, 'Hooks a mano').includes(HOOK), 'Hooks a mano');
  const problemas = seccion(install, 'Problemas comunes');
  assert.ok(problemas.includes(HOOK), 'Problemas comunes');
  assert.doesNotMatch(problemas, /acepta runners|adaptador probado/u);
  assert.ok(leer('phases/07-build.md').includes(HOOK), 'fase 7');
});

test('minor: revisión técnica (fase 0, SKILL, fase 1 paso 6, PowerShell 7.3)', () => {
  const f0 = leer('phases/00-arranque.md');
  const topes = lineas(f0).find((l) => l.includes('mide los mensajes'));
  assert.ok(topes && !topes.includes('contracts/sesiones.json'), topes);
  const skill = leer('SKILL.md');
  assert.match(skill, /\*\*Huérfana:\*\* su tarea está hecha o ya no está en la cola\./u);
  const paso6 = lineas(leer('phases/01-pedido.md')).find((l) => l.startsWith('6. '));
  for (const p of ['Feature slug', '## Pruebas', '## Cómo retomar', '`SKILL.md` § Recorrido']) assert.ok(paso6.includes(p), p);
  assert.match(leer('INSTALL.md'), /PowerShell 7\.3 o posterior/u);
});

test('minor: comprensión de la fase 0 (pasos con «Claude», glosario)', () => {
  const l = lineas(leer('phases/00-arranque.md'));
  for (const n of ['2', '3', '4']) {
    const paso = l.find((x) => x.startsWith(`${n}. `));
    assert.ok(paso.startsWith(`${n}. Claude`), paso);
  }
  const glosario = l.slice(6, 8).join('\n');
  for (const p of ['protegido = ', 'contracts/gates.json', 'subsesión = sesión anidada', 'handoff = nota de relevo']) assert.ok(glosario.includes(p), p);
});

test('minor: cada fase de la 00 a la 08 avanza `## Fase` y ninguna pasa de 60 líneas', () => {
  for (const f of ['00-arranque', '01-pedido', '02-caio', '03-research', '04-marca', '05-spec', '06-preview', '07-build', '08-publicar']) {
    const t = leer(`phases/${f}.md`);
    assert.ok(t.includes(AVANZA), f);
    assert.ok(lineas(t.trimEnd()).length <= 60, `${f}: ${lineas(t.trimEnd()).length}`);
  }
});

test('minor: lista de riesgo unificada con trading y --riesgo igual al código', () => {
  const riesgos = JSON.parse(leer('contracts/tamano.json')).reglas.riesgos;
  const f1 = leer('phases/01-pedido.md');
  assert.ok(f1.includes(`--riesgo ${riesgos.join('|')}`));
  const l = lineas(f1);
  assert.match(l.find((x) => x.startsWith('1. ')) + l[l.findIndex((x) => x.startsWith('1. ')) + 1] + l[l.findIndex((x) => x.startsWith('1. ')) + 2], /migra datos o trading/u);
  assert.match(l.find((x) => x.startsWith('- ¿Toca plata')), /migra datos o trading/u);
  assert.match(JSON.parse(leer('contracts/sesiones.json')).glosario, /plata, seguridad, autenticación, migraciones o trading/u);
});

test('minor: tamaños, modelo y plantilla (fases 3, 4, 6; SKILL; Preview)', () => {
  const medio = lineas(leer('SKILL.md')).find((x) => x.startsWith('| medio |'));
  assert.match(medio, /la 4 si no tiene tokens de diseño/u);
  assert.match(leer('phases/03-research.md'), /En chico no corre\./u);
  assert.match(leer('phases/04-marca.md'), /En chico no corre\./u);
  assert.match(seccion(leer('phases/06-preview.md'), 'Modelo'), /medio, salvo el área diseño, que va en fuerte/u);
  assert.match(seccion(leer('templates/estado/ESTADO.md'), 'Preview'), /pantallas recorridas/u);
});

test('minor: fases 8 y 9, INSTALL con --sin-ventana', () => {
  const f8 = leer('phases/08-publicar.md');
  assert.match(f8, /Claude abre una nueva de nivel fuerte en la app \(sesión nueva, con la spec\); si no puede, te pide que la abras vos; la persona revisa sólo si sabe leer código/u);
  assert.match(lineas(f8).find((x) => x.includes('subir otro arreglo')), /segundo push de corrección/u);
  assert.match(leer('phases/09-cierre.md'), /anotá sólo lo que no se anotó en su fase/u);
  assert.match(leer('INSTALL.md'), /con `--sin-ventana`, escribí `\/ia-stack` en el primer mensaje/u);
});
