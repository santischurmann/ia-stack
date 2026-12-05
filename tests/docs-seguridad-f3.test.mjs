// SECURITY.md y skills/recibo-y-seguridad.md nombran lo que F3 sumó al gate de seguridad: el
// historial (--history), verify-deps y sus límites. Sin esto, la doc decía «no cubre dependencias»
// cuando ya hay un script para eso.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que nombre lo que el gate hace de verdad.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const SOLO_FUENTE = esRuntimeInstalado(repoRoot) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const plano = (t) => t.replace(/\s+/gu, ' ');

test('SECURITY.md muestra el comando de la fase 8 con --history y verify-deps', SOLO_FUENTE, () => {
  const t = plano(readFileSync(join(repoRoot, 'SECURITY.md'), 'utf8'));
  assert.ok(t.includes('verify-security-baseline.mjs check --base origin/main --history origin/main'), t);
  assert.ok(t.includes('node scripts/verify-deps.mjs check'));
  assert.match(t, /needs_validation/u);
  assert.match(t, /sólo lockfiles de npm/u);
});

test('la skill de recibo nombra --history y verify-deps, y ya no dice que no hay nada para dependencias', () => {
  const t = plano(readFileSync(join(repoRoot, 'skills', 'recibo-y-seguridad.md'), 'utf8'));
  assert.ok(t.includes('[--history <revisión>]'), t);
  assert.ok(t.includes('node scripts/verify-deps.mjs check [--dir <carpeta>]'));
  assert.doesNotMatch(t, /No cubre fallas de autenticación, dependencias con vulnerabilidades/u);
  assert.match(t, /needs_validation/u);
});
