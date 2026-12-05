// EGM ronda 6 sobre F3 (docs de seguridad y publicación): quién escribe `docs/phase-decisions.json`
// y con qué forma; cada categoría de entrada que el escáner no mira, con su nombre; que aceptar
// `unscanned-large-source` no vence; que la credencial la rota la persona; qué es `<base>` después
// del primer push; la excepción de `limits` atada a verify-deps; los recibos del gate 1; el criterio
// único de la doc viva; repetir la revisión si el arreglo de CI cambia código; y la ruta instalada
// de los comandos de SECURITY.md.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que los
// scripts hagan lo que el texto describe lo cubren verify-security-baseline.test.mjs y los tests de
// verify-receipt.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const fase8 = () => leer('phases/08-publicar.md');
const paso = (n) => {
  const t = plano(fase8().split('## Pasos')[1].split('## Entrega')[0]);
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};

test('hallazgo 1: la skill dice quién escribe docs/phase-decisions.json, su forma mínima y su límite', () => {
  const t = skill();
  assert.match(t, /lo escribe Claude con la decisión literal de la persona/u);
  assert.match(t, /`\{"decisions":\[\{"status":"decided","current_hash":"<id>"\}\]\}`/u);
  assert.match(t, /`<id>`: cualquier id único que el recibo cita/u);
  assert.match(t, /el script sólo comprueba que coincidan, no quién decidió/u);
});

test('hallazgo 2: la skill nombra cada categoría de entrada que no se escanea', () => {
  assert.match(skill(), /entradas fuera del proyecto o enlaces \(`unsafe-scan-path`, `unsafe-scan-input`\), ilegibles \(`unscannable-source`\) o de más de 1 MiB \(`unscanned-large-source`\)/u);
});

const noVence = (t, donde) => {
  assert.match(t, /la aceptación de `unscanned-large-source` no vence: mientras el archivo pese más de 1 MiB, lo que se le agregue tampoco se escanea \(`--history` sólo busca secretos en sus líneas nuevas\)/u, donde);
};

test('hallazgo 3: aceptar unscanned-large-source no vence (skill)', () => noVence(skill(), 'skill'));
test('hallazgo 3: aceptar unscanned-large-source no vence (SECURITY.md)', SOLO_FUENTE, () => noVence(seguridad(), 'SECURITY.md'));

const rotaLaPersona = (t, donde) => {
  assert.match(t, /rotar siempre la credencial \(la rota la persona en el proveedor: el agente no tiene acceso y se frena hasta que ella confirme\)/u, donde);
};

test('hallazgo 4: la credencial la rota la persona (skill)', () => rotaLaPersona(skill(), 'skill'));
test('hallazgo 4: la credencial la rota la persona (SECURITY.md)', SOLO_FUENTE, () => rotaLaPersona(seguridad(), 'SECURITY.md'));

const BASE_TRAS_PRIMER_PUSH = /`<base>`: `origin\/<rama de trabajo>` tras el push \(ese push ya subió el secreto\), también en el primer push/u;

test('hallazgo 5: después del primer push, <base> es la rama remota recién creada (fase 8 y skill)', () => {
  assert.match(paso(9), BASE_TRAS_PRIMER_PUSH, 'fase 8');
  assert.match(skill(), BASE_TRAS_PRIMER_PUSH, 'skill');
});

test('hallazgo 5: después del primer push, <base> es la rama remota recién creada (SECURITY.md)', SOLO_FUENTE, () => {
  assert.match(seguridad(), BASE_TRAS_PRIMER_PUSH);
});

test('hallazgo 6: publicar en rojo va en limits sólo con verify-deps en rojo', () => {
  assert.match(paso(2), /si publica con verify-deps en rojo, va anotado en `limits` del recibo/u);
  assert.doesNotMatch(paso(2), /gate 4 en rojo/u);
});

test('hallazgo 7: los recibos son los del gate 1 (test rojo)', () => {
  assert.match(paso(5), /recibos del gate 1 \(test rojo\)/u);
  assert.doesNotMatch(paso(5), /recibos del rojo/u);
});

test('hallazgo 8: criterio único de la doc viva', () => {
  // EGM ronda 7 (hallazgo 1): ya no depende de la sesión que promovió la R-NNN.
  assert.match(paso(5), /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`/u);
  assert.doesNotMatch(paso(5), /le sumó una regla/u);
});

test('hallazgo 9: el push de corrección repite la revisión si cambia código y LECCIONES.md va con el git add del paso 5', () => {
  assert.match(paso(8), /si el arreglo cambia código, repetí también el 4/u);
  assert.match(paso(8), /`LECCIONES\.md`, si cambió, va con el `git add` del paso 5/u);
});

test('hallazgo 10: SECURITY.md da la ruta de los comandos en un proyecto instalado', SOLO_FUENTE, () => {
  assert.match(seguridad(), /En un proyecto instalado: `\.ia-stack\/runtime\/scripts\/\.\.\.`/u);
});
