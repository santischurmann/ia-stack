// F4 · Ronda 10 de EGM sobre README e INSTALL: fija en texto los Minors verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 10 encontró frases que no eran del todo ciertas o dejaban al lector
// sin qué hacer: el README decía que editar una línea de APROBACIONES.md «el chequeo lo rechaza» (los
// gates no miran la cadena; lo detecta `aprobar.mjs check`); «un gate rechaza las piezas de otro pedido»
// sin aclarar que un nombre libre no se ata al pedido; con el slug mal escrito no decía qué pedirle a
// Claude ni que ahora también frena una línea de slug con otro formato; INSTALL mandaba agregar el slug
// «a mano»; actualizar no decía que se repiten las opciones del instalador; INSTALL no decía que tras
// `ventana no aplicada` y el JSON válido se reinstala; y el paso 3 de INSTALL no decía que con
// `--sin-ventana` el mensaje empieza con `/ia-stack`.
//
// LÍMITE HONESTO: busca frases, no comprueba que la prosa sea clara (eso lo revisa el EGM). Es un
// self-check del repositorio: en un runtime instalado se saltea.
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

const PEDIR = '«dejá una sola línea `**Feature slug:**`, en minúsculas con guiones»';
const FORMATO = 'la línea de slug tiene otro formato (mayúsculas, sangría, viñeta)';
const OPCIONES = 'sumá las mismas opciones que usaste al instalar (`--sin-ventana`, `--project-only`)';

test('Minor 3 · la cadena la revisa `aprobar.mjs check`, no los gates', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: cadena ronda 10')) return;
  const s = seccion('Cómo aprobás');
  noContiene(s, ['rompe la cadena y el chequeo lo rechaza'], 'README: Cómo aprobás');
  contiene(s, ['rompe la cadena y lo detecta `node scripts/aprobar.mjs check`; los gates no revisan la cadena'], 'README: Cómo aprobás');
});

test('Minor 4 · el rechazo de piezas de otro pedido vale para `<slug>-<tipo>`/`preview`/`boceto`, no para un nombre libre', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: nombre libre ronda 10')) return;
  contiene(seccion('Cómo aprobás'), ['`<slug>-<tipo>`, `preview` o `boceto`', 'un nombre libre (por ejemplo `home`) no se ata al pedido'], 'README: Cómo aprobás');
});

test('Minor 5 · con slug repetido, mal escrito o de otro formato, qué pedirle a Claude', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: pedir slug ronda 10')) return;
  contiene(seccion('Cómo aprobás'), [PEDIR, FORMATO, 'frenan con error', 'si falta la línea o es la plantilla'], 'README: Cómo aprobás');
  contiene(seccion('Actualizar a una versión nueva', 'INSTALL.md'), [PEDIR, FORMATO, 'frenan con error'], 'INSTALL: Actualizar');
});

test('Minor 6 · migrar sin slug: pedirle a Claude, no agregarlo a mano', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: migrar slug ronda 10')) return;
  const s = seccion('Migrar un proyecto de una versión anterior', 'INSTALL.md');
  noContiene(s, ['agregalo a mano'], 'INSTALL: Migrar');
  contiene(s, ['la salida de migrar lo avisa: pedile a Claude «anotá el slug del pedido»'], 'INSTALL: Migrar');
});

test('Minor 7 · actualizar repite las opciones del instalador y da una ruta de ejemplo', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: opciones ronda 10')) return;
  contiene(seccion('Actualizar a una versión nueva'), [OPCIONES, '`~/proyectos/mi-tienda`'], 'README: Actualizar');
  contiene(seccion('Actualizar a una versión nueva', 'INSTALL.md'), [OPCIONES, '`~/proyectos/mi-tienda`'], 'INSTALL: Actualizar');
});

test('Minor 8 · `ventana no aplicada`: con el JSON válido se reinstala y reinicia; sin hook de inicio hasta reinstalar', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: ventana ronda 10')) return;
  contiene(seccion('Ventana de 300K y hooks de contexto', 'INSTALL.md'), ['Con el JSON válido, volvé a correr el instalador y reiniciá'], 'INSTALL: Ventana');
  const ps = pasos(seccion('Instalación'));
  contiene(ps[1], ['no hay hook de inicio hasta que reinstales con el JSON válido'], 'README: paso 2');
  contiene(ps[5], ['hasta que reinstales con el JSON válido', 'no hay hook de inicio en ninguna sesión'], 'README: paso 6');
});

test('Minor 9 · INSTALL paso 3: con `--sin-ventana`, ese primer mensaje empieza con `/ia-stack`', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: paso 3 ronda 10')) return;
  contiene(pasos(seccion('Después', 'INSTALL.md'))[2], ['con `--sin-ventana`, ese mensaje empieza con `/ia-stack`'], 'INSTALL: paso 3');
});
