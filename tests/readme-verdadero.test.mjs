// F4 · El README real pasa su propio verificador y tiene la estructura pedagógica del diseño.
//
// EL PROBLEMA QUE RESUELVE. `verificar-readme.mjs` sabe validar un README, pero nada obligaba a que
// el README de ESTE repositorio lo pasara. Acá se corre el verificador sobre el archivo real y se
// comprueba la forma que pide el diseño F4: el primer `##` es «Para quién es», hay un glosario de 15
// a 25 términos (ronda 1 de EGM: subió de 10-12 para definir token, host, CI, producción...) y los tres diagramas son bloques `text` de 72 columnas como máximo, solo ASCII.
//
// LÍMITE HONESTO: comprueba forma y respaldo nombrado, no que la prosa sea clara ni que cada
// aserción citada pruebe lo que dice la oración. Eso lo cubre la revisión EGM del README.
//
// Es un self-check del repositorio: el instalador no copia el README, así que en un runtime
// instalado se saltea diciendo por qué.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { saltarSiEsRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const leerReadme = () => readFileSync(join(repoRoot, 'README.md'), 'utf8');
const MAX_COLUMNAS = 72;

/** Secciones `##` con su cuerpo, en orden. */
function secciones(texto) {
  const salida = [];
  let actual = null;
  let cerca = false;
  for (const linea of texto.split(/\r?\n/u)) {
    if (/^\s*```/u.test(linea)) cerca = !cerca;
    const titulo = !cerca && /^## (.+)$/u.exec(linea);
    if (titulo) {
      actual = { titulo: titulo[1].trim(), lineas: [] };
      salida.push(actual);
    } else if (actual) {
      actual.lineas.push(linea);
    }
  }
  return salida;
}

/** Bloques ```text de un cuerpo, cada uno como lista de líneas. */
function bloquesText(lineas) {
  const salida = [];
  let actual = null;
  for (const linea of lineas) {
    if (actual) {
      if (/^\s*```\s*$/u.test(linea)) { salida.push(actual); actual = null; } else actual.push(linea);
    } else if (/^\s*```text\s*$/u.test(linea)) {
      actual = [];
    }
  }
  return salida;
}

test('el README real pasa verificar-readme check con exit 0', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README con respaldo')) return;
  const r = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'verificar-readme.mjs'), 'check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, `verificar-readme rechazó el README:\n${r.stderr}`);
  assert.match(r.stdout, /^OK: \d+ afirmación\(es\) con respaldo/u);
  const sin = Number(/; (\d+) sin respaldo/u.exec(r.stdout)?.[1]);
  assert.ok(sin <= 6, `sin-respaldo: ${sin}`);
});

test('el primer ## es «Para quién es»', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: Para quién es')) return;
  assert.equal(secciones(leerReadme())[0]?.titulo, 'Para quién es');
});

test('hay un ## Glosario con 15 a 25 términos', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: glosario')) return;
  const glosario = secciones(leerReadme()).find((s) => s.titulo === 'Glosario');
  assert.ok(glosario, 'falta ## Glosario');
  const terminos = glosario.lineas.filter((l) => /^- \*\*[^*]+\*\*/u.test(l));
  assert.ok(terminos.length >= 15 && terminos.length <= 25, `términos: ${terminos.length}`);
});

test('los 3 diagramas son bloques text de hasta 72 columnas, solo ASCII', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: diagramas')) return;
  const todas = secciones(leerReadme());
  for (const titulo of ['El método en un dibujo', 'Cómo aprobás', 'Contexto y handoff']) {
    const s = todas.find((x) => x.titulo === titulo);
    assert.ok(s, `falta ## ${titulo}`);
    const diagramas = bloquesText(s.lineas);
    assert.equal(diagramas.length, 1, `## ${titulo}: ${diagramas.length} diagrama(s)`);
    for (const linea of diagramas[0]) {
      assert.ok([...linea].length <= MAX_COLUMNAS, `## ${titulo}: línea de ${[...linea].length} columnas`);
      assert.match(linea, /^[\x20-\x7e]*$/u, `## ${titulo}: carácter no ASCII en «${linea}»`);
    }
  }
});
