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
  assert.match(t, /--baseline[^.]*el valor sube igual\..*La entrada se borra después del push/u);
  assert.match(t, /El escáner de patrones no hace SCA; eso es verify-deps, sólo npm/u);
  assert.doesNotMatch(t, /ni SCA, ni búsqueda/u);
});

test('la skill de recibo dice qué hacer con secret-in-history', () => {
  const t = plano(readFileSync(join(repoRoot, 'skills', 'recibo-y-seguridad.md'), 'utf8'));
  assert.match(t, /secret-in-history[^.]*rotar siempre la credencial/u);
  assert.match(t, /--baseline[^.]*el valor sube igual\..*La entrada se borra después del push/u);
});

test('fase 8: primer push, una vez por carpeta con lockfile, rojo sin parche y --history antes del push', () => {
  const lineas = fase8();
  const paso2 = lineas.find((l) => l.startsWith('2. Seguridad base'));
  assert.ok(paso2.includes('primer push: `<base>` = árbol vacío `4b825dc'), paso2);
  assert.ok(paso2.includes('una vez por carpeta con lockfile (`--dir`)'), paso2);
  // EGM F3 ronda 2 (minor 3): needs_validation es exit 3 por cualquier causa, no sólo «sin red».
  assert.match(paso2, /vulnerabilidad crítica o alta sin parche o `needs_validation`[^.]*se frena y decide la persona; si publica con verify-deps en rojo, va anotado en `limits` del recibo/u);
  const paso7 = lineas.find((l) => l.startsWith('7. Antes del push'));
  // EGM F3 ronda 1 (M1, minor 7): «se vuelve al paso 6» a secas chocaba con publicar en rojo
  // anotado en `limits` (bucle) y no decía cómo corregir. Ahora remite a la skill y tiene excepción.
  assert.match(paso7, /--history/u);
  assert.ok(paso7.includes('Si encuentra algo, corregí según `skills/recibo-y-seguridad.md` (un secreto ya commiteado es `secret-in-history`), repetí los pasos 1 a 3 y volvé al paso 6 (si el arreglo cambia código, repetí también el 4)'), paso7);
  // EGM F3 ronda 2 (M2): el hallazgo del escáner aceptado va al baseline; `limits` sólo para verify-deps.
  assert.ok(paso7.includes('si es una vulnerabilidad sin parche o `needs_validation` que la persona aceptó y está en `limits`, se sigue'), paso7);
});

test('EGM F3 ronda 1: excepción de `limits`, bloquea/avisa separados, forma del baseline, carpetas y revisión', () => {
  const sec = plano(readFileSync(join(repoRoot, 'SECURITY.md'), 'utf8'));
  const skill = plano(readFileSync(join(repoRoot, 'skills', 'recibo-y-seguridad.md'), 'utf8'));
  const encargo = plano(readFileSync(join(repoRoot, 'skills', 'encargo.md'), 'utf8'));
  const f8 = plano(fase8().join('\n'));
  // M1: SECURITY.md con la misma excepción que la fase 8.
  assert.match(sec, /Única excepción: la persona decide publicar con ese mismo hallazgo anotado en `limits`/u);
  // Minor 1: RLS sin habilitar avisa; la política abierta bloquea.
  for (const t of [sec, skill]) {
    assert.doesNotMatch(t, /tablas SQL sin RLS/u);
    assert.match(t, /USING \(true\)/u);
    assert.match(t, /AVISO MEDIUM/u);
  }
  // M2: forma del baseline y origen del finding_id.
  for (const p of ['ia.security-baseline/1', '"finding_id", "category", "path", "evidence", "reason", "accepted_by", "accepted_at"', '8 caracteres o más', '`AAAA-MM-DD`', '.ia-stack/security-baseline.json', '(finding_id <64 hex>)']) assert.ok(skill.includes(p), p);
  // Minor 4 y 6: cómo hallar las carpetas y cuándo va el árbol vacío.
  assert.ok(f8.includes("git ls-files '*package-lock.json' '*npm-shrinkwrap.json'"));
  assert.ok(skill.includes("git ls-files '*package-lock.json' '*npm-shrinkwrap.json'"));
  for (const t of [sec, f8, skill]) assert.match(t, /árbol vacío `4b825dc[0-9a-f]+` si el remoto no tiene ninguna rama/u); // ronda 11: definición única de <base>
  // Minor 9: --base obligatorio en la práctica.
  assert.match(skill, /`--base` es obligatorio en la práctica/u);
  // Minor 3 y 8: una sola regla de revisión en los tres, con «no sabe leer código».
  for (const t of [f8, skill, encargo]) {
    assert.match(t, /la persona revisa sólo si sabe leer código; si no, decide publicar sin revisión con eso anotado en `limits`/u);
    assert.match(t, /rechazo cuenta como un intento/u);
  }
  // Minor 5: quién corrige una vulnerabilidad alta con parche.
  // EGM F3 ronda 2 (minor 9): con criterio, devops salvo que el cambio toque código.
  assert.match(skill, /devops por encargo; backend si el cambio toca código/u);
});
