// EGM ronda 3 sobre F3 (archivos de la fase 0, SKILL, plantilla de reglas y contratos): el AVISO de
// `promover` no manda a repetir el comando, la comparación de causas tiene regla, el tope se mide antes del
// Texto, HANDOFF.md no queda suelto, el piso por riesgo incluye trading y la línea del tope va antes del primer `## R-`.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PLANTILLA_REGLAS } from '../scripts/leccion.mjs';
import { avisosReglas } from '../scripts/verify-lessons.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');

test('R3-1: el AVISO de promover dice que la regla ya quedó escrita y no repetir', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /AVISO: la regla ya quedó escrita; no vuelvas a correr promover\. Corregí a mano el Detector del R-NNN que nombra el aviso \(o poné «manual» con OK de la persona\) y validá con `node \.ia-stack\/runtime\/scripts\/verify-lessons\.mjs check-reglas \.ia-stack\/REGLAS\.md`/u); // ronda 9: comando con su archivo
  assert.doesNotMatch(t, /AVISO: Detector sin archivo o inexistente; corregilo o usá/u);
});

test('R3-1b: cada AVISO nombra el R-NNN al que se refiere', () => {
  const src = '## R-001 · 01-12-2026\n\nHerida: h\nTexto: t\nDetector: grep -n x\nSabotaje: s\n\n## R-002 · 02-12-2026\n\nHerida: h\nTexto: t\nDetector: tests/no-existe.test.mjs\nSabotaje: s\n';
  const av = avisosReglas(src, { exists: () => false });
  assert.equal(av.length, 2);
  assert.match(av[0], /^R-001: /u);
  assert.match(av[1], /^R-002: /u);
});

test('R3-2: la Herida empieza con la Causa literal y se descarta comparando ese prefijo', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /al redactar, la Herida empieza con la Causa literal que mostró `repetidas`/u); // ronda 9: como orden
  assert.match(t, /descartá las causas que ya tienen una Herida en REGLAS\.md[^.]*si la Herida de alguna regla empieza con el texto de la Causa/u);
  for (const [n, x] of [['plantilla', leer('templates/estado/REGLAS.md')], ['PLANTILLA_REGLAS', PLANTILLA_REGLAS]]) {
    assert.match(plano(x), /La Herida empieza con la Causa de la lección, tal cual la mostró `repetidas`/u, n);
  }
});

test('R3-3: el tope se mide antes de agregar el Texto y, si hay CLAUDE.md y AGENTS.md, se usa CLAUDE.md', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /el tope se mide antes de agregar el Texto/u);
  assert.match(t, /si existen `CLAUDE\.md` y `AGENTS\.md`, se usa `CLAUDE\.md`/u);
});

test('R3-4: HANDOFF.md no se copia a .ia-stack/: es la plantilla de handoffs/ULTIMO.md', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /HANDOFF\.md no se copia: es la plantilla de `handoffs\/ULTIMO\.md`/u);
});

test('R3-5: trading está en el piso por riesgo del contrato, de SKILL.md y de encargo.md', () => {
  const areas = JSON.parse(leer('contracts/model-routing.json')).piso_por_riesgo.areas;
  assert.ok(areas.includes('trading'));
  assert.match(leer('SKILL.md'), /^Plata, seguridad, autenticación, migraciones de datos y trading nunca son «chico»/mu);
  assert.match(leer('skills/encargo.md'), /^- Fuerte: .*plata, seguridad, autenticación, migraciones, trading,/mu);
});

test('R3-6: la línea del tope va antes del primer `## R-`, con <N> un número; la plantilla no la deja activa', () => {
  for (const [n, x] of [['fase 0', leer('phases/00-arranque.md')], ['SKILL', leer('SKILL.md')], ['plantilla', leer('templates/estado/REGLAS.md')], ['PLANTILLA_REGLAS', PLANTILLA_REGLAS]]) {
    assert.match(plano(x), /antes del primer `## R-`/u, n);
    assert.match(plano(x), /<N> (?:reemplazado|cambiado) por un número/u, n);
  }
  for (const [n, x] of [['plantilla', leer('templates/estado/REGLAS.md')], ['PLANTILLA_REGLAS', PLANTILLA_REGLAS]]) {
    assert.doesNotMatch(x, /^\s*Tope de la doc viva:/mu, n);
    assert.doesNotMatch(x, /Tope de la doc viva: \d/u, n);
  }
});
