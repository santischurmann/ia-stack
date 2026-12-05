// EGM ronda 5 sobre F3 (fase 3 y skills/stack.md): el gate 7 manda correr verify-stack-matrix con las rutas
// de un proyecto instalado. El argumento se resuelve contra el cwd (la raíz del proyecto); si la ruta no
// existe el script sale `VACÍO` con exit 0, o sea «verde» sin verificar nada.
//
// LO QUE NO CUBRE: que el comando corra de punta a punta en una instalación real; sólo que el texto
// diga la forma instalada y que `VACÍO` no cuenta como verde.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const INSTALADO = /node \.ia-stack\/runtime\/scripts\/verify-stack-matrix\.mjs check \.ia-stack\/runtime\/contracts\/stack-matrix\.json/gu;
const SUELTO = /node scripts\/verify-stack-matrix\.mjs check/gu;
// Ronda 7: la forma suelta sólo vive en la línea «Rutas:», como equivalente en el repo; fuera de ella
// ningún paso la manda (en un proyecto instalado sale VACÍO).
const sinRutas = (rel) => readFileSync(join(raiz, rel), 'utf8').split(/\r?\n/u)
  .filter((l) => !l.startsWith('Rutas: ')).join(' ').replace(/\s+/gu, ' ');

test('R5-1: la fase 3 manda el check con script y matriz instalados, en el paso 5 y en el gate', () => {
  const t = plano('phases/03-research.md');
  assert.equal(t.match(INSTALADO)?.length, 2, 'paso 5 y gate 7');
  assert.equal(sinRutas('phases/03-research.md').match(SUELTO), null, 'ninguna forma suelta fuera de Rutas (cwd = raíz del proyecto)');
  assert.equal(t.match(SUELTO)?.length, 1, 'sólo el equivalente en el repo de la línea Rutas');
});

test('R5-2: skills/stack.md manda el check con rutas instaladas', () => {
  const t = plano('skills/stack.md');
  assert.equal(t.match(INSTALADO)?.length, 1);
  assert.equal(sinRutas('skills/stack.md').match(SUELTO), null);
  assert.equal(t.match(SUELTO)?.length, 1);
});

test('R5-3: ambos dicen que VACÍO (exit 0) no es verde y que se revise la ruta', () => {
  for (const rel of ['phases/03-research.md', 'skills/stack.md']) {
    assert.match(plano(rel), /`VACÍO` \(exit 0\) no es verde: revisá la ruta/u, rel);
  }
});
