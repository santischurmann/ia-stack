// EGM ronda 12 sobre la fase 0, paso 2: el commit del instalador en proyecto nuevo.
//   - Recién creado con `git init -b main` no hay HEAD: `git diff HEAD` falla con 128 (medido con git real),
//     y un archivo sin seguimiento no aparece en el diff. En esos casos se mira el archivo entero.
//   - Lo que es del instalador: en .gitignore sus 4 reglas con su comentario (scripts/install.sh);
//     AGENTS.md igual al del runtime. Lo demás frena y decide la persona.
//   - Repo recién creado con archivos que no son del instalador = código previo: decide la persona.
//   - Rutas del instalador ignoradas (`.claude/`, `.agents/`): `git check-ignore` antes del add.
//
// LO QUE NO CUBRE: una instalación real ni que la redacción se entienda; sólo que el texto lo diga
// y que las reglas que nombra la fase sean las que escribe el instalador.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const fase = () => plano('phases/00-arranque.md');

test('R12-1: sin HEAD o sin seguimiento se mira el archivo entero, no el diff', () => {
  const t = fase();
  assert.match(t, /`git rev-parse --verify -q HEAD` sale vacío/u);
  assert.match(t, /sin seguimiento.*archivo entero/u);
  assert.match(t, /`git diff HEAD` falla con 128/u);
});

test('R12-1: la fase nombra las reglas que escribe el instalador y el AGENTS.md del runtime', () => {
  const t = fase();
  const install = readFileSync(join(raiz, 'scripts/install.sh'), 'utf8');
  const reglas = [...install.matchAll(/^\s*[A-Z_]+_RULE="([^"]+)"/gmu)].map((m) => m[1]);
  assert.equal(reglas.length, 4, `install.sh tiene ${reglas.length} reglas`);
  for (const r of reglas) assert.ok(t.includes(`\`${r}\``), `la fase no nombra ${r}`);
  assert.match(t, /`AGENTS\.md` igual a `\.ia-stack\/runtime\/AGENTS\.md`/u);
});

test('R12-1: repo recién creado con archivos que no son del instalador = código previo, decide la persona', () => {
  assert.match(fase(), /recién creado.*`git status --porcelain`.*no son del instalador.*código previo.*decide la persona/u);
});

test('R12-2: rutas del instalador ignoradas se miran con git check-ignore antes del add', () => {
  assert.match(fase(), /`git check-ignore -- [^`]*\.claude\/skills\/ia-stack\/SKILL\.md[^`]*`.*decide la persona.*`-f`/u);
});
