// EGM ronda 6 sobre F3 (fases 0 y 9): «ya cerrado» se decide con un dato verificable, las lecciones
// del mismo día dicen su hueco, el Gate aclara que lo que borra limpiar-temporales está fuera del repo
// y la doc viva entra al commit con un único criterio (`git diff` + R-NNN promovida).
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');

test('R6-1: «ya cerrado» se decide con el ts de la línea cierre contra la modificación de ESTADO.md', () => {
  const t = plano(leer('phases/00-arranque.md'));
  assert.doesNotMatch(t, /línea `cierre` de ese trabajo/u);
  assert.match(t, /«9 · Cierre» y `\.ia-stack\/metricas\.jsonl` ya tiene una línea `cierre` con `ts` posterior a esa fecha/u);
  assert.match(t, /el cierre no lleva slug/u);
  assert.match(t, /no repitas el cierre: reemplazá esa línea por `1 · Pedido`/u);
});

test('R6-2: las lecciones sólo traen fecha, y el hueco del mismo día se dice', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /las del mismo día del último cierre no cuentan, salvo que las hayas anotado en esta sesión/u);
  assert.match(t, /`LECCIONES\.md` guarda sólo la fecha, sin hora/u);
  assert.match(t, /las que otra sesión anotó ese día después del cierre no se distinguen y quedan sin contar \(hueco conocido\)/u);
});

test('R6-3: lo que borra limpiar-temporales está fuera del repo y no cuenta como «sin respaldo»', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /Muestra cada carpeta \(del temporal del sistema, fuera del repo\)/u);
  assert.match(t, /salvo lo que creaste vos en esta sesión \(paso 2\) y las carpetas viejas de pruebas del temporal del sistema que borra `limpiar-temporales\.mjs`, fuera del repo/u);
});

test('R6-4: la doc viva entra al commit sólo si git diff muestra el Texto de una R-NNN promovida en esta sesión', () => {
  const t = plano(leer('phases/09-cierre.md'));
  assert.match(t, /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`/u);
  assert.doesNotMatch(t, /`git status` los muestra modificados/u);
});

test('R6-T: topes de tamaño', () => {
  assert.ok(leer('phases/00-arranque.md').trimEnd().split('\n').length <= 60);
  assert.ok(leer('phases/09-cierre.md').trimEnd().split('\n').length <= 60);
});
