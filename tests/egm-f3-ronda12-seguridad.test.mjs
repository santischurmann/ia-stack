// EGM ronda 12 sobre F3 (docs de seguridad y publicación), sólo Minors: la línea de espera del PR con
// el formato de la cola que lee estado.mjs; «Remoto: ninguno…» en `## Cómo retomar` (y que el cierre
// no la mueva al historial); `<base>` cae en `origin/<rama principal>`, no en `origin/main` fijo;
// `OK: 0 workflow(s)` sin `.yml` ni `.yaml`; hoja de marca y preview en el `git add` de 08 y 09;
// borrado del `secret-in-history` tras squash merge con la rama borrada; y el sha de producción con
// rama distinta de la principal es el commit de la principal tras el merge, haya CI o no.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. La línea de la
// cola y la de `## Cómo retomar` sí se pasan por `parseEstado` de verdad.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';
import { parseEstado } from '../scripts/estado.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const pasoDe = (texto, n) => {
  const t = texto.split('## Pasos')[1].split('## Entrega')[0];
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};
const paso = (n) => pasoDe(plano(leer('phases/08-publicar.md')), n);
const paso9 = (n) => pasoDe(plano(leer('phases/09-cierre.md')), n);

const COLA = '- [pendiente] esperando PR/merge de <rama>; retomar en el paso 7 (CI que cuenta) — persona';
const SIN_REMOTO = 'Remoto: ninguno, por decisión de la persona';
const PRINCIPAL = 'si no, `origin/<rama principal>` (`main`, `master` o la de `--principal`), también con rama nueva';
const SQUASH_REF = 'o contra cualquier ref remota que lo contenga (`git branch -r --contains <sha-del-secreto>` con salida)';
const SQUASH_SIGUE = 'tras un squash merge, la tarea siguiente arranca desde `origin/<rama principal>` (rama nueva, o reset con OK de la persona)';

test('minor 1: la línea de espera del PR tiene el formato de la cola y estado.mjs la lee como tarea', () => {
  assert.ok(paso(7).includes(`anotá en \`## Cola\` de ESTADO.md \`${COLA}\``), 'el paso 7 no usa el formato de la cola');
  const e = parseEstado(`## Fase\n8 · Publicar\n## Cola\n${COLA}\n`);
  assert.deepEqual(e.invalidas, []);
  assert.equal(e.cola[0].estado, 'pendiente');
  assert.equal(e.cola[0].dueno, 'persona');
});

test('minor 2: «Remoto: ninguno…» va en `## Cómo retomar` y estado.mjs la lee ahí', () => {
  const p2 = paso(2);
  assert.ok(p2.includes(`si \`## Cómo retomar\` de ESTADO.md tiene la línea «${SIN_REMOTO}», es el caso sin remoto de abajo y no se frena`));
  assert.ok(p2.includes(`va anotado en \`limits\` y en \`## Cómo retomar\` de ESTADO.md, en la línea «${SIN_REMOTO}»`));
  assert.match(parseEstado(`## Cómo retomar\n${SIN_REMOTO}\n`).retomar, new RegExp(SIN_REMOTO, 'u'));
});

test('minor 2: el cierre no mueve la línea «Remoto: ninguno…» al historial', () => {
  assert.ok(paso9(5).includes(`la línea «${SIN_REMOTO}» de \`## Cómo retomar\` no se mueve`), paso9(5));
});

test('minor 3: SECURITY.md también anota la decisión sin remoto en ESTADO.md', SOLO_FUENTE, () => {
  assert.ok(seguridad().includes(`va anotado en \`limits\` y en \`## Cómo retomar\` de ESTADO.md, en la línea «${SIN_REMOTO}»`));
});

test('minor 4: <base> cae en origin/<rama principal> en los tres documentos, y el merge es a la principal', () => {
  for (const [donde, t] of [['fase 8', paso(2)], ['skill', skill()]]) {
    assert.ok(t.includes(PRINCIPAL), `${donde}: <base> sigue en origin/main fijo`);
    assert.doesNotMatch(t, /si no, `origin\/main`, también con rama nueva/u, donde);
  }
  assert.match(paso(7), /si no es la principal, el merge a la principal \(y el PR, si lo hay\)/u);
  assert.match(paso(7), /el CI que cuenta es el del PR o el de la principal tras el merge/u);
});

test('minor 4: SECURITY.md con origin/<rama principal> y el ejemplo origin/main con la regla al lado', SOLO_FUENTE, () => {
  assert.ok(seguridad().includes(PRINCIPAL));
  assert.ok(seguridad().includes('--base origin/main --history origin/main'), 'el ejemplo sigue con origin/main');
  assert.match(seguridad(), /El ejemplo usa `origin\/main` \(con otra rama principal, la suya\)/u);
});

test('minor 5: OK: 0 workflow(s) = carpeta vacía o sin .yml ni .yaml', () => {
  assert.match(paso(7), /`OK: 0 workflow\(s\)` \(carpeta vacía o sin `\.yml` ni `\.yaml`\)/u);
});

test('minor 6: la hoja de marca y el preview entran en el git add de las fases 8 y 9', () => {
  const regla = /la hoja de marca \(fase 4\) y el preview \(fase 6\) no tienen ruta fija: van por la suya \(la de la hoja, en «Hoja de marca:» de `docs\/marca\.md`\) si están en el árbol; fuera del árbol, no van/u;
  assert.match(paso(5), regla);
  assert.match(paso9(10), regla);
  assert.match(leer('templates/marca.md'), /Hoja de marca: <ruta/u, 'la plantilla de marca ya no anota la ruta de la hoja');
});

test('minor 7: borrado del secret-in-history tras squash merge con la rama borrada', () => {
  for (const [donde, t] of [['fase 8', paso(9)], ['skill', skill()]]) {
    assert.ok(t.includes(SQUASH_REF), `${donde}: falta la ref remota que contiene el sha`);
    assert.ok(t.includes(SQUASH_SIGUE), `${donde}: falta de dónde arranca la tarea siguiente tras squash`);
  }
});

test('minor 7: SECURITY.md también cubre el squash merge', SOLO_FUENTE, () => {
  assert.ok(seguridad().includes(SQUASH_REF));
  assert.ok(seguridad().includes(SQUASH_SIGUE));
});

test('minor 8: con rama distinta de la principal, el sha del paso 9 es el commit de la principal tras el merge', () => {
  assert.match(paso(7), /Con rama de trabajo distinta de la principal, el sha del paso 9 es siempre el commit de la principal tras el merge, haya CI o no \(el merge o el squash crea otro commit\)/u);
  assert.match(paso(9), /el commit donde salió verde el CI que cuenta \(el subido o, con rama distinta de la principal, el commit de la principal tras el merge, haya CI o no\)/u);
  assert.doesNotMatch(paso(9), /la cabeza del PR/u);
});
