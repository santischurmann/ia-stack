// EGM ronda 4 sobre F3 (docs de seguridad): `unsafe-scan-input` y `unsafe-scan-path` no se aceptan
// en el baseline; la entrada de `secret-in-history` dicha sin ambigüedad (el sha está en la
// evidencia, no en el id); la línea de rutas de la fase 8 con el paso 6; la nota de rutas en la
// skill del recibo; lo que verify-receipt exige de verdad; y el CRLF mezclado que se rechaza.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que los
// scripts hagan lo que el texto describe lo cubren verify-security-baseline.test.mjs,
// verify-security-f3.test.mjs y los tests de verify-receipt.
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
const fase8 = () => plano(leer('phases/08-publicar.md'));
// Ronda 5: contra `<base>` (la rama remota del `--base`), no contra `origin/main` fijo.
const ANCESTRO = '`git merge-base --is-ancestor <sha-del-secreto> <base>` sale 0';
const SIN_AMBIGUEDAD = 'si la borrás antes, `--history` vuelve a frenar; si la dejás después, da REJECTED sólo cuando ese archivo vuelve a cambiar';

const noAceptables = (t, donde) => {
  assert.match(t, /`unsafe-scan-input` y `unsafe-scan-path` no se aceptan nunca/u, donde);
  assert.match(t, /se saca el enlace o la ruta del delta y se vuelve a correr/u, donde);
};

const secretoEnHistoria = (t, donde) => {
  assert.ok(t.includes(ANCESTRO), `${donde}: el merge-base usa el sha de la evidencia`);
  assert.ok(t.includes(SIN_AMBIGUEDAD), `${donde}: borrar antes o dejar después, dicho sin ambigüedad`);
  assert.ok(t.includes('added in commit <12 hex>'), `${donde}: el sha está en la evidencia`);
  assert.doesNotMatch(t, /el id lleva el sha/u, donde);
  assert.doesNotMatch(t, /si sobra, sólo si su archivo vuelve a entrar en el delta/u, donde);
};

test('hallazgo 1: la skill dice que unsafe-scan-input y unsafe-scan-path no van al baseline', () => {
  noAceptables(skill(), 'skill');
});

test('hallazgo 1: SECURITY.md dice que unsafe-scan-input y unsafe-scan-path no van al baseline', SOLO_FUENTE, () => {
  noAceptables(seguridad(), 'SECURITY.md');
});

test('hallazgo 2: la skill dice la entrada de secret-in-history sin ambigüedad', () => {
  secretoEnHistoria(skill(), 'skill');
});

test('hallazgo 2: SECURITY.md dice la entrada de secret-in-history sin ambigüedad', SOLO_FUENTE, () => {
  secretoEnHistoria(seguridad(), 'SECURITY.md');
});

test('hallazgo 2: la fase 8 separa el sha del secreto del sha de producción', () => {
  const t = fase8();
  assert.ok(t.includes(ANCESTRO), t);
  assert.doesNotMatch(t, /--is-ancestor <sha> /u);
  assert.match(t, /verify-aprobacion-humana\.mjs produccion \.ia-stack\/APROBACIONES\.md --sha <sha>/u);
});

test('hallazgo 3: la línea de rutas de la fase 8 incluye el paso 6', () => {
  const l = leer('phases/08-publicar.md').split(/\r?\n/u);
  const rutas = l[l.indexOf('## Pasos') + 1];
  assert.match(rutas, /^Rutas: `scripts\/\.\.\.` de los pasos 2, 3, 5, 6 \(verify-receipt, vía la skill del recibo\), 7, 8 y 9 /u, rutas);
});

test('hallazgo 4: la skill dice dónde están los scripts en un proyecto instalado', () => {
  assert.match(skill(), /en un proyecto instalado: `\.ia-stack\/runtime\/scripts\/\.\.\.`/u);
});

test('hallazgo 5: la skill nombra lo que verify-receipt exige de verdad', () => {
  const t = skill();
  assert.match(t, /`test_file` tiene que estar en `scope\.declared_paths`/u);
  assert.match(t, /archivos regulares que existen, no enlaces/u);
  assert.match(t, /`red_adapter` sin un comando de adaptador se rechaza/u);
  assert.match(t, /`red_guarantee` no va nunca/u);
  assert.match(t, /«ninguno» a secas se rechaza: «ninguno — <motivo>»/u);
});

test('hallazgo 6: los finales de línea no cuentan salvo que el archivo mezcle CRLF y LF', () => {
  const t = skill();
  assert.match(t, /los finales de línea no cuentan, salvo que el archivo mezcle CRLF y LF: se rechaza/u);
  assert.doesNotMatch(t, /los finales de línea no cuentan\./u);
});
