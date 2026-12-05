// EGM ronda 6 sobre F3 (fase 3, skills/stack.md y docs/fuentes.md): el texto dice sólo lo que el código hace.
//   - verify-stack-matrix mide la antigüedad por servicio de free-tier-limits.json contra `max_age_days`
//     (no por fila de la matriz) y rechaza el check entero.
//   - radar-stack descarta prereleases, retiradas y versiones de menos de 14 días; no mira compatibilidad.
//   - el gate 7 se llama «versiones estables y compatibles» en contracts/gates.json (no se renombra): el
//     script sólo comprueba que cada dato esté escrito y fechado.
//
// LO QUE NO CUBRE: que el texto sea la mejor redacción; sólo que no vuelvan las frases que prometían de más.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const FASE = 'phases/03-research.md';
const STACK = 'skills/stack.md';

test('R6-1: la fase 3 dice que frena si la captura de algún plan gratuito pasó el max_age_days del contrato', () => {
  const t = plano(FASE);
  assert.match(t, /frena si la captura de algún plan gratuito pasó el `max_age_days` del contrato/u);
  assert.doesNotMatch(t, /frena la fila cuya captura/u);
});

test('R6-2: el gate 7 conserva su nombre y aclara qué valida el script', () => {
  const t = plano(FASE);
  assert.match(t, /Gate 7 \(versiones estables y compatibles\)/u);
  assert.match(t, /el script sólo comprueba que cada dato esté escrito y fechado/iu);
  assert.match(t, /la compatibilidad la decide el agente de la fase 3/u); // ronda 9: dueño único
});

test('R6-3: el radar devuelve la última versión estable, sin «y compatible»', () => {
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /última versión estable/u, rel);
    assert.doesNotMatch(t, /última versión estable y compatible|última\s+estable y compatible/u, rel);
  }
  assert.match(plano(FASE), /Devuelve la última versión estable \(sin prerelease, retirada ni de menos de 14 días\)/u);
  assert.match(plano(STACK), /compatibilidad con el resto del conjunto la decide el agente de la fase 3/u); // ronda 9: dueño único
});

test('R6-4: ambos archivos traen una línea «Rutas:» que distingue repo e instalado', () => {
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /Rutas: `scripts\/\.\.\.`[^.]*en un proyecto instalado: `\.ia-stack\/runtime\/scripts\/\.\.\.`/u, rel);
    assert.match(t, /templates\/[^.]*contracts\//u, rel);
  }
});

test('R6-5: docs/fuentes.md no llama «fase 3» a F3', () => {
  const t = plano('docs/fuentes.md');
  assert.doesNotMatch(t, /F3 es la fase 3/u);
  assert.match(t, /F3 es la etapa del plan de mejoras de IA Stack/u);
});
