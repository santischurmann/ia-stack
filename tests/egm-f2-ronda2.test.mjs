// EGM ronda 2 sobre F2: fase 0 para alguien que no programa, rutas del runtime, INSTALL y contrato.
//
// LO QUE NO CUBRE: que los nombres de la app sean exactos; sólo que el texto los nombre.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const RUTA_VENTANA = '/.ia-stack/runtime/scripts/ventana.mjs\" aplicar --proyecto';

test('fase 0 · dónde se prende, para qué, la ruta del runtime y qué hace cada uno', () => {
  const t = leer('phases/00-arranque.md');
  assert.match(t, /pestaña Code/u);
  assert.match(t, /keep awake/u);
  assert.match(t, /si la PC se duerme, la sesión se corta/iu);
  // ronda 7 de F4: Claude puede intentar prenderlas, si la app lo permite (no hay código que lo respalde).
  assert.match(t, /puede intentar prenderlas\s+con sus herramientas, si la app lo permite/u);
  assert.ok(t.includes('node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote'));
  assert.match(t, /`scripts\/\.\.\.` sólo si trabajás dentro del repo de IA Stack/u);
  assert.match(t, /inicio\.mjs.*ya ordenó leer/u);
  assert.match(t, /porcentaje de uso que muestra la app/u);
  assert.match(t, /cerrá esa sesión|archiv/u);
  assert.match(t, /control obligatorio n\.º 6/u);
  assert.doesNotMatch(t, /Gate 6/u);
});

test('fase 5 · las rondas de revisión siguen hasta una limpia', () => {
  assert.match(leer('phases/05-spec.md'), /No hay máximo de rondas/u);
  assert.doesNotMatch(leer('phases/05-spec.md'), /máximo 10/u);
  for (const f of ['phases/05-spec.md', 'skills/brainstorm-egm.md']) assert.match(leer(f), /sólo (?:se )?descarta uno falso/u, f);
});

test('arranque y ventana · mandan a la ruta del runtime', () => {
  assert.ok(leer('scripts/arranque.mjs').includes('comandoAplicar(proyecto)'));
  assert.ok(leer('scripts/ventana.mjs').includes(RUTA_VENTANA));
});

test('INSTALL · hooks condicionados, ruta con CLAUDE_PROJECT_DIR, freno y frase por hook', () => {
  const t = leer('INSTALL.md');
  assert.match(t, /sólo si su archivo está en el runtime/u);
  assert.ok(t.includes('"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/aprobar.mjs'));
  assert.ok(t.includes('"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs'));
  assert.match(t, /sin `--sesion-activa` o con `ninguna` el script se frena/iu);
  assert.match(t, /Qué ve la persona/u);
});

test('sesiones.json · test que falla primero, recibos y niveles', () => {
  const s = JSON.parse(leer('contracts/sesiones.json'));
  assert.ok(s.areas.qa.rol.includes('el test que falla primero para cada criterio'));
  assert.match(s.glosario, /recibo = .*verify-receipt/u);
  assert.match(s.glosario, /barato = haiku.*medio = sonnet.*fuerte = opus/u);
});
