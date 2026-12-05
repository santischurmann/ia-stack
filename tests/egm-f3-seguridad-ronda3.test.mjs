// EGM ronda 3 sobre F3 (seguridad de la fase 8): verify-deps frena con crítica o alta (no sólo
// alta), qué hacer con una entrada vieja del baseline dicho sin ambigüedad, y la entrada de
// `secret-in-history` que se borra recién cuando el commit ya está en la base (no apenas se pushea:
// si el push fue a una rama nueva, el próximo `--history origin/main` lo vuelve a ver).
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que el
// script haga lo que el texto describe lo cubren verify-security-baseline.test.mjs y
// verify-security-f3.test.mjs.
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
// Ronda 4: el sha del merge-base es el de la evidencia del hallazgo, no el de producción.
// Ronda 5: contra `<base>` (la rama remota del `--base`), no contra `origin/main` fijo.
const ANCESTRO = '`git merge-base --is-ancestor <sha-del-secreto> <base>` sale 0';

test('hallazgo 1: la skill de recibo dice «crítica o alta» con parche y sin parche, como sale verify-deps', () => {
  const t = skill();
  assert.match(t, /una vulnerabilidad crítica o alta con parche la actualiza devops/u);
  assert.match(t, /Crítica o alta sin parche o `needs_validation`: decide la persona/u);
  assert.doesNotMatch(t, /una vulnerabilidad alta con parche/u);
  assert.doesNotMatch(t, /(^|\. )Alta sin parche/u);
});

test('hallazgo 2: la entrada vieja del baseline se dice sin ambigüedad', () => {
  const t = skill();
  assert.ok(t.includes('Si se escanea el archivo del hallazgo y el hallazgo ya no aparece, sale REJECTED: borrá esa entrada del baseline.'), t);
  assert.doesNotMatch(t, /REJECTED, se borra/u);
});

const condicionada = (t, donde) => {
  assert.ok(t.includes(ANCESTRO), `${donde}: borrar la entrada sólo cuando el commit ya está en la base`);
  // Lo que hace el código: una entrada sólo queda vieja si su archivo vuelve a entrar en el delta.
  assert.doesNotMatch(t, /si no, queda vieja y da REJECTED/u, donde);
};

test('hallazgo 4: la skill de recibo borra la entrada de secret-in-history recién con el commit en la base', () => {
  const t = skill();
  condicionada(t, 'skill');
  assert.match(t, /si la dejás después, da REJECTED sólo cuando ese archivo vuelve a cambiar/u);
});

test('hallazgo 4: SECURITY.md borra la entrada de secret-in-history recién con el commit en la base', SOLO_FUENTE, () => {
  const t = plano(leer('SECURITY.md'));
  condicionada(t, 'SECURITY.md');
  assert.match(t, /si la dejás después, da REJECTED sólo cuando ese archivo vuelve a cambiar/u);
});

test('hallazgo 4: la fase 8 borra la entrada de secret-in-history recién con el commit en la base', () => {
  condicionada(plano(leer('phases/08-publicar.md')), 'fase 8');
});
