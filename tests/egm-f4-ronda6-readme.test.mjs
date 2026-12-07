// F4 · Ronda 6 de EGM sobre README, INSTALL y la fase 7: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 6 encontró que INSTALL «Después» decía que con el primer mensaje
// corre la fase 0 por el hook de inicio y que `/ia-stack` era opcional, cosa falsa con `--sin-ventana`
// (no hay hook de inicio). Además: un retorno de carro literal donde iba `C:\ruta`, el aviso del
// gate 1 decía «después de la fase 3» (falso en un pedido chico, 0 1 7 8 9), «frena html, js y ts»
// achicaba lo que frena el hook, la fase 7 no traía la forma del JSON del hook, y el lector no sabía
// qué hacer con carpetas con espacios, el permiso de Claude Code, Remote Control que no aparece,
// cómo se suma el hook en la fase 7 ni qué pasa con el segundo pedido.
//
// LÍMITE HONESTO: busca frases y su orden, no comprueba que la prosa sea clara ni que el hook se
// comporte así (eso lo prueban tests/pretooluse-red.test.mjs y la revisión EGM). «el CI prueba con
// Node 24» sigue en un bloque sin respaldo de terceros: ci.yml no es un respaldo válido y no hay otro.
// Es un self-check del repositorio: en un runtime instalado se saltea.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { saltarSiEsRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (archivo) => readFileSync(join(repoRoot, archivo), 'utf8');
const PAGINA = ['READ', 'ME.md'].join('');
const plano = (texto) => texto.replace(/\s+/gu, ' ');
const FRENA = 'frena el código (html, js, ts y otros lenguajes; no css ni md)';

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

// Pasos numerados con sus líneas de continuación, crudos (con las marcas de respaldo).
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

test('Major · INSTALL «Después»: con `--sin-ventana` no hay hook de inicio ni `/ia-stack` opcional', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: sin-ventana ronda 6')) return;
  const p = pasos(seccion('Después', 'INSTALL.md'));
  contiene(p[2], ['(salvo con `--sin-ventana`: ver paso 4)', 'con tu primer mensaje Claude corre la fase 0'], 'INSTALL: paso 3');
  contiene(p[3], ['`/ia-stack` es opcional, salvo con `--sin-ventana`: ahí escribilo en el primer mensaje'], 'INSTALL: paso 4');
});

test('1 · sin retornos de carro sueltos y `C:\\ruta` escrito entero', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'docs: CR ronda 6')) return;
  const archivos = [PAGINA, 'INSTALL.md', ...readdirSync(join(repoRoot, 'phases')).map((f) => `phases/${f}`)];
  for (const a of archivos) assert.ok(!leer(a).includes('\r'), `${a} tiene un retorno de carro`);
  assert.ok(leer('INSTALL.md').includes('`C:\\ruta` se escribe `/c/ruta`'), 'INSTALL no escribe `C:\\ruta`');
});

test('2 y d · README paso 3: `/ia-stack` opcional en oración propia y qué hacer si no encontrás Remote Control', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: paso 3 ronda 6')) return;
  const p = pasos(seccion('Instalación'));
  assert.ok(!p[2].includes('(de esa última línea'), 'el paréntesis sigue partiendo la oración de Remote Control');
  contiene(p[2], ['De la línea `Next:` del instalador, `/ia-stack` es opcional', 'Si no las encontrás'], 'README: paso 3');
});

test('3 y g · el aviso del gate 1 empieza por lo que hay que hacer y no dice «después de la fase 3»', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: aviso ronda 6')) return;
  const s = plano(seccion('Instalación'));
  assert.ok(!s.includes('después de la fase 3'), 'sigue diciendo «después de la fase 3»');
  contiene(s, ['con el preview aprobado (o el boceto, en un pedido chico)'], '## Instalación');
  const hacer = s.indexOf('Ojo antes del paso 4. Lo que tenés que hacer:');
  const nuevo = s.indexOf('**Proyecto nuevo:**');
  const porque = s.indexOf('Por qué:');
  assert.ok(hacer !== -1 && hacer < nuevo && nuevo < porque, `orden: hacer (${hacer}) < bullets (${nuevo}) < porqué (${porque})`);
});

test('4 · lo que frena el hook del gate 1, igual que RED_GATED_EXTENSIONS', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'docs: extensiones ronda 6')) return;
  contiene(seccion('Instalación'), [FRENA], '## Instalación');
  contiene(seccion('Hooks a mano', 'INSTALL.md'), [FRENA], 'INSTALL: Hooks a mano');
  const lista = /RED_GATED_EXTENSIONS = Object\.freeze\(\[([^\]]+)\]/u.exec(leer('scripts/pretooluse-red.mjs'))[1];
  const ext = [...lista.matchAll(/'([a-z0-9]+)'/gu)].map((m) => m[1]);
  for (const e of ['html', 'js', 'ts']) assert.ok(ext.includes(e), `el hook ya no frena ${e}`);
  for (const e of ['css', 'md']) assert.ok(!ext.includes(e), `el hook ahora frena ${e}`);
  assert.ok(ext.length > 3, 'el hook frena más que html, js y ts');
});

test('5 · el reinicio de las fases 7 y 9 sale del bloque sin respaldo de terceros', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: reinicio ronda 6')) return;
  const p = pasos(seccion('Instalación'));
  // ronda 7: lo saca Claude.
  const cinco = p.find((l) => l.includes('cuando lo saque, en la fase 9'));
  assert.ok(cinco, 'ningún paso dice «cuando lo saque, en la fase 9»');
  assert.ok(!cinco.includes('sin-respaldo'), 'el reinicio de las fases 7 y 9 sigue tapado por un sin-respaldo');
  assert.ok(cinco.includes('INSTALL.md "reiniciá de nuevo"'), 'el reinicio de las fases 7 y 9 no se respalda en INSTALL');
});

test('6 · la fase 7 trae la forma del JSON del hook', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'fase 7: JSON ronda 6')) return;
  const siete = leer('phases/07-build.md');
  contiene(siete, ['{"matcher":"Write|Edit","hooks":[{"type":"command","command":', '`"hooks"."PreToolUse"`', 'sin pisar'], 'phases/07');
  assert.ok(siete.trimEnd().split('\n').length <= 60, 'phases/07 pasa de 60 líneas');
});

test('comprensión · espacios, permiso, preguntas, fase 7, segundo pedido, Node, remoto y permisos de comandos', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: lector ronda 6')) return;
  const crudo = seccion('Instalación');
  const s = plano(crudo);
  contiene(s, ['sin espacios', '`~/"mi tienda"`', 'bajá la versión LTS (24 o más nueva)', 'permiso para correr comandos',
    'escribí «seguí»', 'retoma leyendo `.ia-stack/ESTADO.md`', '**Tu segundo pedido.**', 'No hace falta reinstalar', 'frenaría la maqueta',
    'repositorio remoto'], '## Instalación');
  // i: phases/08 menciona el README (respaldo circular), así que el remoto va en el bloque sin respaldo de requisitos.
  const requisitos = s.slice(s.indexOf('Necesitás'), s.indexOf('<!-- sin-respaldo: pasos de herramientas de terceros (git'));
  assert.ok(requisitos.includes('repositorio remoto'), 'el repositorio remoto no está en el bloque de requisitos');
  const p = pasos(crudo);
  const cuatro = p.find((l) => l.includes('Hooks a mano'));
  contiene(cuatro, ['permiso para editar `.claude/settings.local.json`', 'respondé que lo contás después de reiniciar', 'sin-respaldo:'], 'README: paso 4');
  const cinco = p.find((l) => l.includes('Después de sumar el hook de aprobaciones'));
  assert.ok(!cinco.includes('permiso'), 'el aviso de permiso sigue en el paso 5');
  const marcas = leer(PAGINA).match(/<!-- sin-respaldo:/gu) ?? [];
  assert.ok(marcas.length <= 6, `hay ${marcas.length} bloques sin respaldo`);
});
