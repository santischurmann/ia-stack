// EGM ronda 9 sobre F3 (fase 3 y skills/stack.md):
//   - la salida (a) de captura vencida tiene dueño (la persona, en el repo de IA Stack) y el comando real de
//     reinstalación de INSTALL.md (install.sh --project / install.ps1 -ProjectDir).
//   - la sección Gate de la fase 3 dice que, con la salida (b) anotada en docs/research.md, el exit 1 por
//     captura vencida no frena (el gate 7 no es protegido en contracts/gates.json).
//   - en tamaño medio sobre un proyecto existente se mantiene el stack; el radar mira sólo dependencias
//     nuevas o a subir.
//   - la compatibilidad tiene un solo dueño: el agente de la fase 3, anotada en docs/research.md; el script
//     no la verifica, aunque el gate 7 se llame «estables y compatibles».
//
// LO QUE NO CUBRE: que el agente cumpla lo escrito; sólo que el texto lo diga y coincida con INSTALL.md y gates.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const plano = (rel) => readFileSync(join(raiz, rel), 'utf8').replace(/\s+/gu, ' ');
const FASE = 'phases/03-research.md';
const STACK = 'skills/stack.md';
const gate7 = () => JSON.parse(readFileSync(join(raiz, 'contracts/gates.json'), 'utf8')).gates.find((g) => g.n === 7);

test('R9-1: la salida (a) tiene dueño y el comando real de reinstalación de INSTALL.md', () => {
  const install = plano('INSTALL.md');
  assert.match(install, /\.\/scripts\/install\.sh --project /u, 'INSTALL.md cambió el comando bash');
  assert.match(install, /\.\\scripts\\install\.ps1 -ProjectDir /u, 'INSTALL.md cambió el comando PowerShell');
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /\(a\)[^;]*: la hace la persona en el repo de IA Stack/u, `${rel}: la salida (a) no tiene dueño`);
    assert.match(t, /`\.\/scripts\/install\.sh --project <proyecto>`/u, `${rel}: falta el comando bash`);
    assert.match(t, /`\.\\scripts\\install\.ps1 -ProjectDir <proyecto>`/u, `${rel}: falta el comando PowerShell`);
  }
});

test('R9-2: el Gate de la fase 3 dice que con la salida (b) el exit 1 por captura vencida no frena', () => {
  assert.equal(gate7().protegido, false, 'el gate 7 pasó a protegido: revisar el texto');
  const t = plano(FASE);
  const gate = t.slice(t.indexOf('## Gate'), t.indexOf('## Modelo'));
  assert.match(gate, /salida \(b\)[^.]*`docs\/research\.md`[^.]*exit 1 por captura vencida no frena/u);
});

test('R9-3: en un proyecto existente se mantiene el stack y el radar mira sólo dependencias nuevas o a subir', () => {
  const t = plano(FASE);
  assert.match(t, /en un proyecto existente se mantiene el stack; el radar sólo mira las dependencias nuevas o a subir/iu);
});

test('R9-4: la compatibilidad tiene un solo dueño, el agente de la fase 3, y el script no la verifica', () => {
  assert.equal(gate7().nombre, 'versiones de stack estables y compatibles', 'el nombre del gate 7 cambió');
  for (const rel of [FASE, STACK]) {
    const t = plano(rel);
    assert.match(t, /la decide el agente de la fase 3 y la anota en `docs\/research\.md`/u, `${rel}: falta el dueño único`);
    assert.match(t, /el script no la verifica/u, `${rel}: no aclara que el script no la verifica`);
    assert.doesNotMatch(t, /quien elige|lo decidís vos/u, `${rel}: quedó un dueño ambiguo`);
  }
  const gate = plano(FASE);
  assert.match(gate.slice(gate.indexOf('## Gate')), /pese al nombre/u, 'el Gate no aclara el nombre del gate 7');
});
