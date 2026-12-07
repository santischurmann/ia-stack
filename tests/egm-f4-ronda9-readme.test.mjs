// F4 · Ronda 9 de EGM sobre README e INSTALL: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 9 encontró que README e INSTALL decían qué hace reinstalar pero
// no CÓMO actualizar a una versión nueva (bajar los cambios del clon y volver a instalar), y que
// «Migrar desde una versión anterior» parecía el camino para actualizar. También: sin el hook de
// aprobaciones, `aprobar.mjs registrar` registra `quien=usuario` por defecto, así que un agente podría
// aprobar solo; el README lo presentaba como camino normal sin declarar ese límite. Y Minors: el aviso
// `ventana no aplicada` decía dos cosas distintas, el paso 4 no decía que con `--sin-ventana` el mensaje
// empieza con `/ia-stack`, faltaba cuándo no hay slug y qué pedir, e INSTALL mandaba pegar el bloque JSON
// entero antes de decir que se copia sólo la línea de `UserPromptSubmit`.
//
// LÍMITE HONESTO: busca frases y su orden, no comprueba que la prosa sea clara ni que Claude se
// comporte así (eso lo revisa el EGM). Es un self-check del repositorio: en un runtime instalado se saltea.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { saltarSiEsRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (archivo) => readFileSync(join(repoRoot, archivo), 'utf8');
const PAGINA = ['READ', 'ME.md'].join('');
const plano = (texto) => texto.replace(/\s+/gu, ' ');

function seccion(titulo, archivo = PAGINA) {
  let actual = null;
  let cerca = false;
  const cuerpos = new Map();
  for (const linea of leer(archivo).split(/\r?\n/u)) {
    if (/^\s*```/u.test(linea)) cerca = !cerca;
    const t = !cerca && /^## (.+)$/u.exec(linea);
    if (t) { actual = t[1].trim(); cuerpos.set(actual, ''); } else if (actual) cuerpos.set(actual, `${cuerpos.get(actual)}${linea}\n`);
  }
  assert.ok(cuerpos.has(titulo), `${archivo}: falta ## ${titulo}`);
  return cuerpos.get(titulo);
}

function pasos(cuerpo) {
  const salida = [];
  let actual = false;
  for (const linea of cuerpo.split('\n')) {
    if (/^\d+\. /u.test(linea)) { salida.push(linea); actual = true; continue; }
    if (actual && /^ {2,}\S/u.test(linea)) { salida[salida.length - 1] += ` ${linea.trim()}`; continue; }
    actual = false;
  }
  return salida;
}

const contiene = (texto, frases, donde) => {
  const p = plano(texto);
  for (const frase of frases) assert.ok(p.includes(frase), `${donde} no dice «${frase}»`);
};
const noContiene = (texto, frases, donde) => {
  const p = plano(texto);
  for (const frase of frases) assert.ok(!p.includes(frase), `${donde} todavía dice «${frase}»`);
};

const ACTUALIZAR = ['`cd ~/ia-stack`', '`git pull`', '`./scripts/install.sh --project <ruta de tu proyecto>`', 'reiniciá la sesión'];
const SLUG = ['volvé a aprobar', 'repetí las rondas EGM', 'sin slug no cuentan', 'no cambies el slug a mitad de un pedido'];
const MANUAL = 'el registro manual confía en que lo corra Claude después de que vos escribiste la frase; el hook es lo que lo ata a tu mensaje; por eso conviene tener el hook';
const FALTA = ['sin la línea `**Feature slug:**`', '«anotá el slug del pedido»'];

test('MAJOR A · README tiene «Actualizar a una versión nueva» con los pasos y la nota del slug', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: actualizar ronda 9')) return;
  const s = seccion('Actualizar a una versión nueva');
  contiene(s, [...ACTUALIZAR, ...SLUG], 'README: Actualizar');
  const p = plano(s);
  const orden = ACTUALIZAR.map((f) => p.indexOf(f));
  assert.deepEqual([...orden].sort((a, b) => a - b), orden, 'README: los pasos de actualizar no van en orden');
  contiene(seccion('Migrar desde una versión anterior'), ['sólo para proyectos sin `.ia-stack/`'], 'README: Migrar');
});

test('MAJOR A · INSTALL tiene «Actualizar a una versión nueva» alineado con el README', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: actualizar ronda 9')) return;
  contiene(seccion('Actualizar a una versión nueva', 'INSTALL.md'), [...ACTUALIZAR, ...SLUG], 'INSTALL: Actualizar');
  contiene(seccion('Migrar un proyecto de una versión anterior', 'INSTALL.md'), ['sólo para proyectos sin `.ia-stack/`'], 'INSTALL: Migrar');
});

test('MAJOR B · README e INSTALL declaran el límite del registro manual sin hook', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: registro manual ronda 9')) return;
  contiene(seccion('Cómo aprobás'), [MANUAL, '`usuario`'], 'README: Cómo aprobás');
  contiene(seccion('Hooks a mano', 'INSTALL.md'), [MANUAL], 'INSTALL: Hooks a mano');
});

test('gates por pedido · un slug repetido o mal escrito frena con error; sin línea o plantilla, modo viejo', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: slug mal escrito ronda 9')) return;
  contiene(seccion('Cómo aprobás'), ['piezas de otro pedido', 'mal escrito', 'frenan con error', 'si falta la línea o es la plantilla'], 'README: Cómo aprobás');
  contiene(seccion('Actualizar a una versión nueva', 'INSTALL.md'), ['mal escrito', 'frenan con error'], 'INSTALL: Actualizar');
});

test('Minor 1 y 2 · `ventana no aplicada` unificado y `/ia-stack` explícito en el paso 4', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: pasos ronda 9')) return;
  const ps = pasos(seccion('Instalación'));
  contiene(ps[1], ['no hay hook de inicio', 'volvé a correr el instalador del paso 2 y reiniciá'], 'README: paso 2');
  noContiene(ps[1], ['puede faltar el hook de inicio'], 'README: paso 2');
  contiene(ps[3], ['con `--sin-ventana`, ese mensaje empieza con `/ia-stack`'], 'README: paso 4');
});

test('Minor 3 · cuándo falta el slug y qué pedirle a Claude', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: falta slug ronda 9')) return;
  contiene(seccion('Cómo aprobás'), FALTA, 'README: Cómo aprobás');
  contiene(seccion('Reinstalar', 'INSTALL.md'), FALTA, 'INSTALL: Reinstalar');
});

test('Minor 4 · INSTALL paso 3 dice primero que se copia sólo la línea de UserPromptSubmit', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: paso 3 ronda 9')) return;
  const p3 = plano(pasos(seccion('Después', 'INSTALL.md'))[2]);
  const copia = p3.indexOf('copiá sólo la línea que empieza con `"UserPromptSubmit"`');
  assert.ok(copia >= 0, `INSTALL paso 3 no dice que se copia sólo la línea: ${p3}`);
  const bloque = p3.indexOf('bloque JSON');
  assert.ok(bloque > copia, 'INSTALL paso 3 nombra el bloque JSON antes de decir que se copia sólo la línea');
  noContiene(p3, ['pegale el bloque JSON'], 'INSTALL paso 3');
});
