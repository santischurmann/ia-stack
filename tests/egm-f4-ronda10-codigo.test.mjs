// F4 · Ronda 10 de EGM, Minors de código.
//
// EL PROBLEMA QUE RESUELVE. `slugDe` sólo reconocía la línea canónica `**Feature slug:** x`: una línea con
// sangría, viñeta, otra mayúscula o los dos puntos fuera de las negritas daba null, y los gates seguían en
// modo sin slug sin avisar. Ahora cualquier línea que nombre «feature slug» y no calce con el formato
// canónico lanza (falla cerrado). Línea ausente o el marcador `<…>` de la plantilla siguen dando null.
// También: el docstring de `resolverPieza` hablaba de «empieza con `<slug>-`» y el match es exacto.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { slugDe } from '../scripts/estado.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

test('slugDe · una línea de slug con otro formato lanza en vez de caer en modo sin slug', () => {
  for (const linea of [
    '  **Feature slug:** login-google',
    '\t**Feature slug:** login-google',
    '- **Feature slug:** login-google',
    '* **Feature slug:** login-google',
    '**Feature Slug:** login-google',
    '**feature slug:** login-google',
    '**Feature slug**: login-google',
    'Feature slug: login-google',
  ]) {
    assert.throws(() => slugDe(`# Estado\n\n${linea}\n`), /Feature slug/u, `no lanzó con «${linea}»`);
  }
});

test('slugDe · la línea canónica, la ausente y la plantilla siguen igual', () => {
  assert.equal(slugDe('**Feature slug:** login-google\n'), 'login-google');
  assert.equal(slugDe('**Feature slug:**   login-google  \r\n'), 'login-google');
  assert.equal(slugDe('# Estado\n\n## Fase\n1-pedido\n'), null);
  assert.equal(slugDe('**Feature slug:** <nombre corto de la función, en minúsculas y con guiones; ej.: login-google>\n'), null);
  assert.equal(slugDe('**Feature slug:**\n'), null);
});

test('slugDe · formato raro más una canónica también lanza', () => {
  assert.throws(() => slugDe('**Feature slug:** a\n- **Feature slug:** b\n'), /Feature slug/u);
});

test('resolverPieza · el docstring describe el match exacto `<slug>-<tipo>`', () => {
  const fuente = readFileSync(join(repoRoot, 'scripts', 'verify-aprobacion-humana.mjs'), 'utf8');
  assert.ok(!fuente.includes('que no empieza con `<slug>-`'), 'el docstring todavía dice «que no empieza con `<slug>-`»');
  assert.match(fuente, /que no es exactamente `<slug>-<tipo>`/u);
});

test('slugDe · sin ESTADO.md (null o undefined) da null, modo sin slug', () => {
  assert.equal(slugDe(null), null);
  assert.equal(slugDe(undefined), null);
});
