// EGM ronda 11 sobre las fases 0 y 3: el commit del instalador en proyecto nuevo y qué es «proyecto nuevo».
//   - El commit lleva las mismas rutas del `git add` (`-- <rutas>`): lo que la persona ya tenía staged no entra.
//   - Antes del add, `git diff HEAD -- .gitignore AGENTS.md`: cambios que no son del instalador frenan.
//   - «nothing to commit» = ya hecho en otra sesión; sin identidad de git se pide a la persona, no se inventa.
//   - Fase 3: «proyecto nuevo» = sin código previo, no el de la fase 0 (sin ESTADO.md).
//
// LO QUE NO CUBRE: una instalación real ni que la redacción se entienda; sólo que el texto lo diga.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const RUTAS = '.gitignore AGENTS.md .agents/skills/ia-stack/SKILL.md .claude/skills/ia-stack/SKILL.md .claude/agents/ia-*.md .ia-stack';

test('R11-1: el commit del instalador lleva las mismas rutas del git add', () => {
  const t = plano('phases/00-arranque.md');
  assert.ok(t.includes(`\`git add ${RUTAS}\``));
  assert.ok(t.includes(`\`git commit -m "chore: instala IA Stack" -- ${RUTAS}\``));
});

test('R11-2: cambios propios en .gitignore o AGENTS.md frenan antes del add', () => {
  assert.match(plano('phases/00-arranque.md'), /`git diff HEAD -- \.gitignore AGENTS\.md`.*no son del instalador.*decide la persona/u);
});

test('R11-3/4: nothing to commit = ya hecho; identidad de git la da la persona', () => {
  const t = plano('phases/00-arranque.md');
  assert.match(t, /«nothing to commit».*ya hecho/u);
  assert.match(t, /`git config user\.name`.*`user\.email`.*no la inventes/u);
});

test('R11-5: en la fase 3 proyecto nuevo = sin código previo, no el de la fase 0', () => {
  const t = plano('phases/03-research.md');
  assert.match(t, /proyecto nuevo = sin código previo \(no el «proyecto nuevo» de la fase 0/u);
  assert.match(t, /¿Qué tipo de producto y stack usamos\? \(sólo en proyecto nuevo, sin código previo;/u);
});
