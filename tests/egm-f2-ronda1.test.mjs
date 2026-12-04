// EGM ronda 1 sobre F2: textos para alguien que no programa, INSTALL y contrato de sesiones.
//
// LO QUE NO CUBRE: que la ruta del menú de la app sea exacta; sólo que el texto diga dónde se prende.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');

test('INSTALL · ejemplo con --sesion-activa remote, de dónde sale, el hook de inicio y cinco cosas', () => {
  const t = leer('INSTALL.md');
  assert.match(t, /arranque\.mjs --sesion-activa remote/u);
  assert.match(t, /configuración de la app/u);
  assert.match(t, /SessionStart` con matcher `startup\|clear` y `inicio\.mjs/u);
  assert.match(t, /saltea las cinco cosas/u);
  assert.doesNotMatch(t, /saltea las cuatro cosas/u);
});

test('instaladores · el comentario dice tres hooks', () => {
  assert.match(leer('scripts/install.sh'), /LA VENTANA DE CONTEXTO Y LOS TRES HOOKS/u);
  assert.match(leer('scripts/install.ps1'), /LA VENTANA DE CONTEXTO Y LOS TRES HOOKS/u);
});

test('fase 0 · dónde se prende, sin «sale 1» y con glosario', () => {
  const t = leer('phases/00-arranque.md');
  assert.match(t, /configuración de la app de Claude \(Code\)/u);
  assert.match(t, /el script se frena y avisa/u);
  assert.doesNotMatch(t, /sale 1/u);
  assert.match(t, /Glosario: .*cupo.*huérfana.*tamaño/u);
});

test('preguntas sin jerga en las fases 2, 5 y 8', () => {
  assert.match(leer('phases/02-caio.md'), /- ¿.*CAIO \(.*\).*proceso .*\?/u);
  assert.match(leer('phases/05-spec.md'), /la revisión número 10 del documento de especificación todavía encontró problemas/iu);
  assert.match(leer('phases/08-publicar.md'), /- ¿Las pruebas automáticas fallaron otra vez después del arreglo: ¿?frenamos y revisamos en tu PC|las pruebas automáticas fallaron otra vez después del arreglo/iu);
});

test('fases 1 y 6 · enfoques explicados y vuelta nombrada', () => {
  const uno = leer('phases/01-pedido.md');
  for (const e of ['mínimo', 'equilibrado', 'ambicioso']) assert.ok(uno.includes(`**${e}**: `), e);
  assert.match(leer('phases/06-preview.md'), /volver a la especificación \(5\) o al pedido \(1\)/u);
});

test('arranque.mjs · cabecera: se frena antes de leer el proyecto y qué hacer con ESTADO.md largo', () => {
  const cab = leer('scripts/arranque.mjs').split('\n').slice(0, 25).join('\n');
  assert.match(cab, /sale 1 antes de leer el proyecto/u);
  assert.match(cab, /más de 60 líneas.*(compact|archiv|resum)/u);
});

test('sesiones.json · glosario, regla para lo que no encaja y siglas explicadas', () => {
  const s = JSON.parse(leer('contracts/sesiones.json'));
  for (const k of ['sesión anidada', 'orquestador', 'piso por riesgo', 'escalada']) assert.ok(s.glosario.includes(k), k);
  assert.ok(typeof s.sin_area === 'string' && s.sin_area.length > 0);
  const t = leer('contracts/sesiones.json');
  for (const sigla of ['RLS (', 'QA (', 'CI (', 'MT5 (']) assert.ok(t.includes(sigla), sigla);
});
