// EGM ronda 5 sobre F3 (docs de seguridad y publicación): la categoría de los archivos de más de
// 1 MiB (`unscanned-large-source`) nombrada y aceptable en el baseline; la nota de rutas de la skill
// arriba de todo; `user_decision_ref` resuelto contra `docs/phase-decisions.json`; el paso 7 de la
// fase 8 repite también el paso 3; la doc viva entra en el `git add`; qué se repite antes del push
// de corrección; el merge-base contra `<base>`; el glosario antes de los pasos; y el comando que
// registra las rondas de `publicar`.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que los
// scripts hagan lo que el texto describe lo cubren verify-security-baseline.test.mjs y los tests de
// verify-receipt.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const fase8 = () => leer('phases/08-publicar.md');
const paso = (n) => {
  const t = plano(fase8().split('## Pasos')[1].split('## Entrega')[0]);
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};
const ANCESTRO = '`git merge-base --is-ancestor <sha-del-secreto> <base>` sale 0';

const archivoGrande = (t, donde) => {
  assert.match(t, /más de 1 MiB \(`unscanned-large-source`\)/u, donde);
  assert.match(t, /`unscanned-large-source` sí se acepta en `--baseline` si la persona lo decide \(p\. ej\. un lockfile o un asset legítimo grande\)/u, donde);
};

test('hallazgo 1: la skill nombra unscanned-large-source y que se acepta en el baseline', () => {
  archivoGrande(skill(), 'skill');
});

test('hallazgo 1: SECURITY.md nombra unscanned-large-source y que se acepta en el baseline', SOLO_FUENTE, () => {
  archivoGrande(seguridad(), 'SECURITY.md');
});

test('hallazgo 2: la nota de rutas de la skill va antes de todas las secciones', () => {
  const t = leer('skills/recibo-y-seguridad.md');
  const nota = t.indexOf('Rutas: `scripts/...` en este repo');
  assert.ok(nota > 0, 'falta la nota de rutas');
  assert.ok(nota < t.indexOf('## Seguridad base'), 'la nota de rutas tiene que ir arriba de «## Seguridad base»');
  assert.match(plano(t.slice(nota)), /^Rutas: `scripts\/\.\.\.` en este repo; en un proyecto instalado: `\.ia-stack\/runtime\/scripts\/\.\.\.`; vale para todos los comandos de este archivo/u);
});

test('hallazgo 3: user_decision_ref es el current_hash de una decisión decided en docs/phase-decisions.json', () => {
  assert.match(skill(), /`user_decision_ref`: el `current_hash` de una decisión con `status: "decided"` en `docs\/phase-decisions\.json` de la raíz del proyecto/u);
});

test('hallazgo 4: el paso 7 de la fase 8 repite también el paso 3', () => {
  assert.match(paso(7), /repetí los dos comandos del paso 2 \(con `--history` y `\[--baseline \.ia-stack\/security-baseline\.json\]`\) y el del paso 3/u, paso(7));
});

test('hallazgo 5: el git add del paso 5 incluye la doc viva si la fase 0 la cambió', () => {
  // EGM ronda 7 (hallazgo 1): el criterio es el `git diff` con sólo el Texto de R-NNN, sin depender de la sesión.
  assert.match(paso(5), /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN/u, paso(5));
});

test('hallazgo 6: el push de corrección dice qué pasos repetir antes', () => {
  assert.match(paso(8), /repetí los pasos 1 a 3, el `git add` del 5, 6 y 7 y hacé un único push de corrección/u, paso(8));
});

const contraBase = (t, donde) => {
  assert.ok(t.includes(ANCESTRO), `${donde}: el merge-base va contra <base>`);
  assert.doesNotMatch(t, /<sha-del-secreto> origin\/main/u, donde);
};

test('hallazgo 7: el merge-base del secret-in-history usa <base> en la fase 8 y en la skill', () => {
  contraBase(plano(fase8()), 'fase 8');
  contraBase(skill(), 'skill');
});

test('hallazgo 7: el merge-base del secret-in-history usa <base> en SECURITY.md', SOLO_FUENTE, () => {
  contraBase(seguridad(), 'SECURITY.md');
});

test('hallazgo 8: el glosario de la fase 8 va antes de los pasos', () => {
  const t = fase8();
  const glosario = t.indexOf('Glosario: host');
  assert.ok(glosario > 0, 'falta el glosario');
  assert.ok(glosario < t.indexOf('## Pasos'), 'el glosario tiene que ir antes de «## Pasos»');
});

test('hallazgo 9: el paso 5 nombra el comando que registra las rondas de publicar', () => {
  assert.match(paso(5), /`node scripts\/metricas\.mjs egm --pieza publicar --lectores <n> --ronda <n>/u, paso(5));
  assert.match(leer('phases/08-publicar.md').split(/\r?\n/u).find((l) => l.startsWith('Rutas: ')), /de los pasos 2, 3, 5, 6 /u);
});
