// EGM ronda 8 sobre F3 (docs de seguridad y publicación): la doc viva entra al commit si es nueva
// (sin seguimiento) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN
// (igual en las fases 8 y 9); la lista real de instalaciones en CI que no avisan; la excepción del
// árbol limpio de la fase 8; cuándo se borra el secret-in-history del baseline; proyectos sin
// lockfile de npm en `limits`; y el `<tarea>` de un recibo que cubre varias tareas.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que el escáner
// acepte esas instalaciones lo cubre verify-security-f3.test.mjs.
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
const fase8 = () => plano(leer('phases/08-publicar.md'));
const fase9 = () => plano(leer('phases/09-cierre.md'));
const paso = (n) => {
  const t = plano(fase8().split('## Pasos')[1].split('## Entrega')[0]);
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};
const CRITERIO = /la doc viva \(`CLAUDE\.md` o `AGENTS\.md`\) si es nueva \(sin seguimiento\) o si `git diff HEAD -- <doc>` sólo agrega o quita líneas con el Texto de R-NNN de `\.ia-stack\/REGLAS\.md`(?:, y los archivos del instalador [^]*?)?[;.] [Cc]ualquier otro cambio: frená y decide la persona/u;

test('hallazgo 1: el criterio de la doc viva cubre la doc nueva, lo indexado y el borrado, igual en 8 y 9', () => {
  assert.match(paso(5), CRITERIO);
  assert.match(fase9(), CRITERIO);
  for (const t of [paso(5), fase9()]) {
    assert.doesNotMatch(t, /si `git diff` muestra en ella sólo/u);
    assert.doesNotMatch(t, /cualquier otro cambio sin commitear en la doc viva/u);
  }
});

test('hallazgo 2: las instalaciones en CI que no avisan son las del escáner', SOLO_FUENTE, () => {
  const lista = /sin `npm ci`, `--frozen-lockfile`, `--immutable` ni `-g`\/`--global`/u;
  assert.match(seguridadTexto(), lista);
  assert.match(skill(), lista);
});

test('hallazgo 3: el árbol limpio de la fase 8 exceptúa lo que commitea el paso 5', () => {
  assert.match(fase8(), /Árbol de trabajo limpio, salvo lo que el paso 5 suma al commit del recibo \(`\.ia-stack\/`, lo nuevo o cambiado en `docs\/` y la doc viva\)/u);
});

test('hallazgo 4: la skill dice que la entrada del secret-in-history se borra después del push', () => {
  assert.match(skill(), /La entrada se borra después del push, recién cuando `git merge-base --is-ancestor <sha-del-secreto> <base>` sale 0/u);
});

test('hallazgo 5: un proyecto sin lockfile de npm no lo cubre verify-deps y va en limits', () => {
  assert.match(paso(2), /un proyecto sin lockfile de npm, p\. ej\. pip o poetry: verify-deps no lo cubre y el SCA queda a cargo de la persona con la herramienta de su ecosistema\) va en `limits`/u);
});

test('hallazgo 6: un recibo que cubre varias tareas lleva el id de la primera del plan', () => {
  assert.match(skill(), /`<tarea>`: el `task` del recibo, el `id` de la tarea en `docs\/tasks\.json`; si cubre varias, el `id` de la primera del plan que cubre/u);
});

function seguridadTexto() {
  return plano(leer('SECURITY.md'));
}
