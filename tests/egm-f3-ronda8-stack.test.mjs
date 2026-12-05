// EGM ronda 8 sobre F3 (fase 3 y skills/stack.md):
//   - una captura vencida de contracts/free-tier-limits.json deja rojo el check (exit 1, `REJECTED: <servicio>:
//     la captura tiene N dias y el período declarado es 90`). Los docs dicen dueño y salida: los datos viven en
//     el repo de IA Stack; se actualiza la captura ahí y se reinstala el runtime, o la persona decide seguir con
//     el dato vencido anotado en docs/research.md con la fecha de captura. El agente no edita el contrato instalado.
//   - la compatibilidad entre piezas la verifica el research leyendo docs oficiales y se anota; no es un gate.
//   - el check de la matriz va antes de recomendar el stack.
//   - un tipo sin fila (o «H») se agrega en contracts/stack-matrix.json del repo de IA Stack, no en el proyecto.
//
// LO QUE NO CUBRE: que el agente cumpla lo escrito; sólo que el texto lo diga.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const FASE = 'phases/03-research.md';
const STACK = 'skills/stack.md';

test('R8-1: captura vencida — mensaje real, dueño y las dos salidas, en fase 3 y stack.md', () => {
  const script = readFileSync(join(raiz, 'scripts/verify-stack-matrix.mjs'), 'utf8');
  assert.match(script, /la captura tiene \$\{dias\} dias y el período declarado es \$\{limite\}/u, 'el mensaje citado cambió en el script');
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /exit 1/u, `${rel}: no cita el exit code`);
    assert.match(t, /la captura tiene N dias y el período declarado es/u, `${rel}: no cita el mensaje`);
    assert.match(t, /viven en el repo de IA Stack/u, `${rel}: no dice dónde viven los datos`);
    assert.match(t, /actualizar la captura en el repo de IA Stack y reinstalar el runtime/u, `${rel}: falta la salida (a)`);
    assert.match(t, /la persona decide seguir con el dato vencido[^.]*`docs\/research\.md`[^.]*fecha de captura/u, `${rel}: falta la salida (b)`);
    assert.match(t, /El agente no edita `free-tier-limits\.json` del runtime instalado/u, `${rel}: falta la prohibición`);
  }
});

test('R8-2: la compatibilidad la verifica el research con docs oficiales, queda en docs/research.md y no es un gate', () => {
  for (const rel of [FASE, STACK]) {
    assert.match(plano(rel), /compatibilidad entre piezas la verifica el research \(fase 3\) leyendo la documentación oficial y queda anotada en `docs\/research\.md`; no es un gate/u, rel);
  }
});

test('R8-3: en la fase 3 el check de la matriz va antes de recomendar el stack', () => {
  const t = plano(FASE);
  const check = t.indexOf('Corré siempre `node .ia-stack/runtime/scripts/verify-stack-matrix.mjs check');
  const recomendar = t.indexOf('Presentá el recomendado');
  assert.ok(check !== -1 && recomendar !== -1, 'falta el check o la recomendación');
  assert.ok(check < recomendar, 'el check de la matriz aparece después de recomendar');
});

test('R8-4: un tipo sin fila (o «H») se agrega en contracts/stack-matrix.json del repo de IA Stack', () => {
  for (const rel of [FASE, STACK]) {
    assert.match(plano(rel), /fila nueva va en `contracts\/stack-matrix\.json` del repo de IA Stack, no en el proyecto/u, rel);
  }
  assert.match(plano(STACK), /«H» \(Otro\)/u);
});
