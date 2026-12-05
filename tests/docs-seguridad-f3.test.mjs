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

const fase8 = () => readFileSync(join(repoRoot, 'phases', '08-publicar.md'), 'utf8').split('\n');

test('SECURITY.md: primer push con el árbol vacío, qué hacer con secret-in-history y quién hace SCA', SOLO_FUENTE, () => {
  const crudo = readFileSync(join(repoRoot, 'SECURITY.md'), 'utf8');
  assert.ok(crudo.split('\n').some((l) => l.includes('primer push') && l.includes('`<base>` = árbol vacío `4b825dc')), 'línea aparte del primer push');
  const t = plano(crudo);
  assert.match(t, /secret-in-history[^.]*rotar siempre la credencial/u);
  assert.match(t, /reescribe el commit sin pushear \(con OK explícito de la persona\)/u);
  assert.match(t, /--baseline[^.]*el valor sube igual[^.]*borrar la entrada después del push/u);
  assert.match(t, /El escáner de patrones no hace SCA; eso es verify-deps, sólo npm/u);
  assert.doesNotMatch(t, /ni SCA, ni búsqueda/u);
});

test('la skill de recibo dice qué hacer con secret-in-history', () => {
  const t = plano(readFileSync(join(repoRoot, 'skills', 'recibo-y-seguridad.md'), 'utf8'));
  assert.match(t, /secret-in-history[^.]*rotar siempre la credencial/u);
  assert.match(t, /--baseline[^.]*el valor sube igual[^.]*borrar la entrada después del push/u);
});

test('fase 8: primer push, una vez por carpeta con lockfile, rojo sin parche y --history antes del push', () => {
  const lineas = fase8();
  const paso2 = lineas.find((l) => l.startsWith('2. Seguridad base'));
  assert.ok(paso2.includes('primer push: `<base>` = árbol vacío `4b825dc'), paso2);
  assert.ok(paso2.includes('una vez por carpeta con lockfile (`--dir`)'), paso2);
  assert.match(paso2, /vulnerabilidad alta sin parche o `needs_validation` sin red[^.]*se frena y decide la persona; si publica con el gate 4 en rojo, va anotado en `limits` del recibo/u);
  const paso7 = lineas.find((l) => l.startsWith('7. Antes del push'));
  assert.match(paso7, /--history[^.]*si encuentra algo, se vuelve al paso 6/u);
});
