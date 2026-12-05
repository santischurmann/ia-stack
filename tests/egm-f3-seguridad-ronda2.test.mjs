// EGM ronda 2 sobre F3 (seguridad de la fase 8): `limits` y `regressions` con su forma real, los
// comandos de seguridad con `--baseline`, qué va al baseline y qué a `limits`, needs_validation por
// cualquier causa, lockfiles no auditados, VACÍO no es verde, la entrada del baseline tras el push,
// rutas una vez y lo que bloquea completo.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió y que las
// claves nombradas sean las que verify-receipt.mjs exige de verdad.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { validateLimits, validateRegressions } from '../scripts/verify-receipt.mjs';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const f8 = () => leer('phases/08-publicar.md');
// El paso entero: su línea numerada y las de continuación (con sangría) hasta el próximo.
const paso = (n) => {
  const l = f8().split('\n');
  const i = l.findIndex((x) => x.startsWith(`${n}. `));
  let j = i + 1;
  while (j < l.length && /^\s+\S/u.test(l[j])) j += 1;
  return l.slice(i, j).join(' ');
};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const BASELINE = '[--baseline .ia-stack/security-baseline.json]';

test('M1: la skill nombra las claves de `limits` y `regressions` que verify-receipt exige', () => {
  const t = skill();
  assert.ok(t.includes('`limits`: objetos con `id`, `what`, `why_acceptable` y `owner`'), t);
  assert.ok(t.includes('`regressions`: objetos con `id`, `what`, `before`, `after` y `evidence`'), t);
  // Las claves nombradas alcanzan para que el script acepte un límite y frena si falta una.
  const limite = { id: 'L1', what: 'pnpm no se audita', why_acceptable: 'solo npm', owner: 'devops' };
  assert.equal(validateLimits([limite]).ok, true);
  assert.equal(validateLimits([{ ...limite, owner: '' }]).ok, false);
  assert.equal(validateRegressions([{ id: 'R1', what: 'x' }], []).ok, false);
});

test('M2: los comandos de seguridad llevan --baseline; baseline para el escáner, `limits` para deps', () => {
  assert.ok(paso(2).includes(BASELINE), paso(2));
  assert.ok(paso(7).includes(BASELINE) || paso(7).includes('los dos comandos del paso 2'), paso(7));
  assert.match(paso(7), /hallazgo del escáner que la persona aceptó[^.]*va en el baseline/u);
  assert.match(paso(7), /vulnerabilidad sin parche o `needs_validation`[^.]*en `limits`[^.]*se sigue/u);
  if (!SOLO_FUENTE.skip) {
    const sec = plano(leer('SECURITY.md'));
    assert.ok(sec.includes(`--history origin/main ${BASELINE}`), sec);
    assert.match(sec, /excepción de `limits` es sólo de verify-deps/u);
    assert.match(sec, /un hallazgo del escáner que la persona acepta va en `--baseline`/u);
  }
});

test('minor 3, 4 y 6: needs_validation por cualquier causa, lockfiles no auditados y VACÍO', () => {
  const p2 = paso(2);
  assert.match(p2, /`needs_validation` \(exit 3: sin red, npm no corrió o salida ilegible\) no es verde/u);
  assert.doesNotMatch(p2, /`needs_validation` sin red/u);
  assert.ok(p2.includes("git ls-files '*pnpm-lock.yaml' '*yarn.lock' '*bun.lock*'"), p2);
  assert.match(p2, /`--dir` es la carpeta del lockfile/u);
  assert.match(p2, /`VACÍO` \(exit 0, no escaneó nada\) no es verde: revisá `--base`/u);
});

test('minor 5 y 7: el paso 7 nombra qué repite y el 9 borra la entrada de secret-in-history', () => {
  assert.match(paso(7), /repetí los dos comandos del paso 2/u);
  assert.doesNotMatch(paso(7), /el comando de seguridad del paso 2/u);
  assert.match(paso(9), /si se aceptó un `secret-in-history`, borrá su entrada del baseline en ese commit local/u);
});

test('minor 10: fase 8 dice las rutas una vez, al inicio de los pasos', () => {
  const l = f8().split('\n');
  const i = l.indexOf('## Pasos');
  assert.ok(l[i + 1].startsWith('Rutas: `scripts/...`'), l[i + 1]);
  assert.ok(l[i + 1].includes('(en un proyecto instalado: `.ia-stack/runtime/scripts/...`)'));
  assert.equal(f8().split('(en un proyecto instalado:').length - 1, 1);
});

test('minor 8, 9, 11 y 12: AVISO en `limits`, quién actualiza, VACÍO con árbol limpio y lo que bloquea', () => {
  const t = skill();
  assert.match(t, /AVISO \(medio, moderada o baja\) se anota en `limits` del recibo/u);
  assert.match(t, /la actualiza devops por encargo; backend si el cambio toca código/u);
  assert.doesNotMatch(t, /backend o devops por encargo/u);
  assert.match(t, /sin él[^)]*sale `VACÍO` con 0 sólo con el árbol limpio/u);
  assert.match(t, /`ci-expression-in-run`/u);
  assert.match(t, /`client-exposed-secret`/u);
});
