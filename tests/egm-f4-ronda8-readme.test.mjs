// F4 · Ronda 8 de EGM sobre README, INSTALL y la fase 9: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 8 encontró que con `--sin-ventana` (o tras `aviso: ventana no
// aplicada`) no hay hook de inicio en NINGUNA sesión, pero el README mandaba escribir `/ia-stack` una
// sola vez y, en los reinicios de las fases 7 y 9 y en el segundo pedido, daba por hecho el hook. Además:
// el pedido de crear `UserPromptSubmit` no cuidaba el JSON ni la clave existente, en trabajo abandonado
// la fase 9 devolvía las tareas a la cola, y varias frases que el lector no entendía. También documenta
// que las aprobaciones y las rondas EGM se atan al `**Feature slug:**` del pedido (commit c0a4590).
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
const CADA = 'en el primer mensaje de cada sesión nueva';
const TAMBIEN = 'también tras los reinicios de las fases 7 y 9 y en tu segundo pedido';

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
const entre = (texto, desde, hasta) => {
  const p = plano(texto);
  const i = p.indexOf(desde);
  assert.ok(i !== -1, `falta «${desde}»`);
  const j = hasta ? p.indexOf(hasta, i + 1) : p.length;
  return p.slice(i, j === -1 ? p.length : j);
};

test('MAJOR 2 · con `--sin-ventana`, `/ia-stack` en el primer mensaje de cada sesión nueva', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: sin-ventana ronda 8')) return;
  const s = seccion('Instalación');
  const p = pasos(s);
  const seis = p.find((l) => l.startsWith('6. Recién ahí empezá con tu pedido'));
  contiene(seis, [`\`/ia-stack\` ${CADA} (${TAMBIEN})`, 'no hay hook de inicio en ninguna sesión'], 'README: paso 6');
  contiene(entre(s, 'Por qué:', '**Tu segundo pedido.**'), ['con `--sin-ventana`, empezá ese mensaje con `/ia-stack`'], 'README: Por qué');
  contiene(entre(s, '**Tu segundo pedido.**', 'El instalador también escribe'), ['con `--sin-ventana`, empezá con `/ia-stack`'], 'README: segundo pedido');
  const cinco = p.find((l) => l.startsWith('5. '));
  contiene(cinco, ['escribí «seguí»', 'con `--sin-ventana`, ver paso 6'], 'README: paso 5');
  const despues = pasos(seccion('Después', 'INSTALL.md'));
  contiene(despues[3], [`ahí escribilo ${CADA} (${TAMBIEN})`], 'INSTALL: Después, paso 4');
  contiene(seccion('Ventana de 300K y hooks de contexto', 'INSTALL.md'), [
    `con \`--sin-ventana\`, escribí \`/ia-stack\` ${CADA}`,
    `Si avisa \`ventana no aplicada\`, seguí como con \`--sin-ventana\`: escribí \`/ia-stack\` ${CADA}`,
  ], 'INSTALL: ventana');
});

test('MINOR 3 · crear `UserPromptSubmit` sólo si no existe y dejar el JSON válido', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: JSON válido ronda 8')) return;
  const PIDE = 'pedile que cree la clave `UserPromptSubmit` sólo si no existe y que deje `.claude/settings.local.json` como JSON válido';
  contiene(seccion('Instalación'), [PIDE], '## Instalación');
  contiene(seccion('Hooks a mano', 'INSTALL.md'), [PIDE], 'INSTALL: Hooks a mano');
  contiene(seccion('Ventana de 300K y hooks de contexto', 'INSTALL.md'), ['como JSON válido'], 'INSTALL: ventana no aplicada');
  // c8 de la ronda 7: el paso 2 no adelanta `UserPromptSubmit` antes de su explicación.
  const dos = pasos(seccion('Instalación')).find((l) => l.startsWith('2. '));
  assert.ok(!dos.includes('`UserPromptSubmit`') && !dos.includes('primer mensaje'), 'el paso 2 adelanta el paso 4 o el 6');
});

test('MINOR 6 · en trabajo abandonado las tareas pasan a historial.md', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'phases/09 ronda 8')) return;
  const nueve = leer('phases/09-cierre.md');
  contiene(nueve, ['en trabajo abandonado, sus tareas pasan a `.ia-stack/historial.md`', 'no vuelven a la cola de `ESTADO.md` ni quedan en `docs/tasks.json`'], 'phases/09');
  assert.ok(nueve.trimEnd().split('\n').length <= 60, 'phases/09 pasa de 60 líneas');
});

test('por pedido · README e INSTALL cuentan que lo aprobado se ata al slug del pedido, con sus límites', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: slug ronda 8')) return;
  const aprobas = seccion('Cómo aprobás');
  contiene(aprobas, ['`**Feature slug:**` de `.ia-stack/ESTADO.md`', 'uno nuevo por pedido', 'las aprobaciones y las rondas EGM se atan a él',
    '`login-google-preview`', '«no hay preview registrado»', 'sigue atada a su commit', 'puede heredar', 'no tiene slug'], '## Cómo aprobás');
  contiene(aprobas, ['tests/aprobacion-por-pedido.test.mjs "login-google-preview"', 'scripts/verify-aprobacion-humana.mjs "no hay preview registrado"',
    'phases/01-pedido.md "uno nuevo por pedido"', 'scripts/aprobar.mjs "produccion"'], '## Cómo aprobás: respaldos');
  contiene(entre(seccion('Instalación'), '**Tu segundo pedido.**', 'El instalador también escribe'), ['un nombre corto nuevo (el slug, uno nuevo por pedido)'], 'README: segundo pedido');
  contiene(seccion('Reinstalar', 'INSTALL.md'), ['**Feature slug:**', 'puede heredar', 'no tiene slug', 'volvé a aprobar'], 'INSTALL: Reinstalar');
  // Anclas reales: el código y el test dicen lo que el README cita.
  assert.ok(leer('scripts/verify-aprobacion-humana.mjs').includes('`no hay preview registrado para «${pieza}»`'));
  assert.ok(leer('tests/aprobacion-por-pedido.test.mjs').includes("'login-google-preview'"));
  assert.ok(leer('phases/01-pedido.md').includes('uno nuevo por pedido: las aprobaciones y las rondas EGM se atan a él'));
});

test('comprensión · pregunta del runner, qué copiar de INSTALL, abandonado y Remote Control', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: lector ronda 8')) return;
  const s = seccion('Instalación');
  contiene(s, ['«¿con qué se prueba este proyecto?» (es para que Claude lo anote; vos no hacés nada con la respuesta)'], 'c1');
  contiene(s, ['abrí INSTALL.md (en GitHub o en la carpeta `ia-stack`)', 'copiá sólo la línea que empieza con `"UserPromptSubmit"` (no la del `PreToolUse`)'], 'c2');
  noContiene(s, ['pegale el bloque de la sección'], 'c2');
  const segundo = entre(s, '**Tu segundo pedido.**', 'El instalador también escribe');
  contiene(segundo, ['si no sabés en qué fase quedó, preguntale a Claude', 'después reiniciá la sesión y contá el pedido nuevo'], 'c5');
  const tres = pasos(s).find((l) => l.startsWith('3. '));
  contiene(tres, ['eso se resuelve primero: el aviso pide prender una antes de seguir', 'scripts/arranque.mjs "antes de seguir"'], 'c6');
  assert.ok(leer('scripts/arranque.mjs').includes('antes de seguir (la sesión se corta si la PC duerme)'));
  const marcas = leer(PAGINA).match(/<!-- sin-respaldo:/gu) ?? [];
  assert.ok(marcas.length <= 6, `hay ${marcas.length} bloques sin respaldo`);
});
