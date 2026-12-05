// EGM ronda 2 sobre F3: el tope de la doc viva tiene dónde y unidad, `promover` dice qué escribe y qué
// no, las salidas REJECTED/AVISO tienen acción, y la fase 9 no deja ambigüedades.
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
const TOPE = /`Tope de la doc viva: <N> líneas`/u;

test('M1: el tope es una línea en REGLAS.md con unidad; sin la línea no hay tope', () => {
  for (const rel of ['phases/00-arranque.md', 'SKILL.md']) {
    const t = plano(leer(rel));
    assert.match(t, TOPE, rel);
    assert.match(t, /sin esa línea no hay tope/u, rel);
    assert.match(t, /en `\.ia-stack\/REGLAS\.md`/u, rel);
  }
  for (const [n, t] of [['plantilla', leer('templates/estado/REGLAS.md')], ['PLANTILLA_REGLAS', PLANTILLA_REGLAS]]) {
    assert.match(plano(t), TOPE, n);
    assert.doesNotMatch(t, /^Tope de la doc viva:/mu, `${n}: no va la línea activa`);
  }
});

test('M2: promover sólo escribe REGLAS.md; Claude agrega el Texto con su R-NNN a la doc viva', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /`promover` sólo escribe REGLAS\.md: Claude agrega el Texto, con su R-NNN, a `CLAUDE\.md`, o a `AGENTS\.md` si ese es el que existe; si no existe ninguno, crea `CLAUDE\.md`/u);
});

test('M3: salidas de promover REJECTED y AVISO con acción', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /REJECTED: no escribió nada; corregí el campo que nombra y volvé a correr/u);
  assert.match(t, /AVISO: la regla ya quedó escrita; no vuelvas a correr promover\. Corregí a mano el Detector del R-NNN que nombra el aviso/u);
});

test('M4: una lección promovida sigue en repetidas hasta 30 días', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /sigue en `repetidas` hasta 30 días/u);
  assert.match(t, /antes de preguntar, descartá las causas que ya tienen una Herida en REGLAS\.md/u);
});

test('M5: la regla que sale es la más vieja (R-NNN más bajo), primera y recomendada', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.doesNotMatch(t, /la menos usada/u);
  assert.match(t, /— la más vieja, R-NNN más bajo \(recomendada\) \| otra que elijas/u);
});

test('M6: el commit de la fase 9 incluye la doc viva si la fase 0 la cambió', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /Commit local de `\.ia-stack\/`[^]*y de la doc viva, sin push/u); // ronda 6: el criterio vive en el git add
  assert.match(t, /git add \.ia-stack docs` y la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>`/u); // ronda 8: doc nueva, lo indexado y el borrado
});

test('M7: AVISO de check-reglas se muestra y no frena; VACÍO = no hay archivo', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /AVISO de `check-reglas`: mostráselo a la persona, no frena/u);
  assert.match(t, /VACÍO: no hay archivo, seguí/u);
});

test('M8: regla fija para los bloques del mismo día del último cierre', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.doesNotMatch(t, /los del mismo día cuentan si los anotaste después/u);
  assert.match(t, /las del mismo día del último cierre no cuentan, salvo que las hayas anotado en esta sesión/u);
});

test('M9: la firma de promover es la misma en fase 0 y en leccion.mjs', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.match(t, /--detector <ruta\|comando\|manual>/u);
  assert.doesNotMatch(t, /--detector <ruta\|manual>/u);
  assert.match(t, /\(un comando nombra el archivo que corre\)/u);
});

test('M10: el grep del Detector nombra un archivo con extensión y el AVISO lo dice', () => {
  for (const [n, t] of [['plantilla', leer('templates/estado/REGLAS.md')], ['PLANTILLA_REGLAS', PLANTILLA_REGLAS], ['schema', leer('contracts/lecciones.schema.json')]]) {
    assert.match(plano(t), /grep -n x src\/app\.ts/u, n);
  }
  const av = avisosReglas('## R-001 · 01-12-2026\n\nHerida: h\nTexto: t\nDetector: grep -n x\nSabotaje: s\n');
  assert.equal(av.length, 1);
  assert.match(av[0], /nombrá el archivo que mira el detector, o poné «manual»/u);
});

test('M11: SKILL.md lista REGLAS.md en la tabla de estado y sigue en 120 líneas', () => {
  const s = leer('SKILL.md');
  const tabla = s.split('## Estado y sesiones')[1].split('\n\n- ')[0];
  assert.match(tabla, /\| `REGLAS\.md` \|/u);
  assert.ok(s.replace(/\r?\n$/u, '').split(/\r?\n/u).length <= 120);
});

test('M12: la fase 9 remite al promover completo de la fase 0', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.doesNotMatch(t, /`node scripts\/leccion\.mjs promover`/u);
  assert.match(t, /`leccion\.mjs promover` \(comando completo y salidas en el paso 5 de la fase 0\)/u);
});
