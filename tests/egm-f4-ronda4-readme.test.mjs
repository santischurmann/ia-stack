// F4 · Ronda 4 de EGM sobre README e INSTALL: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 4 encontró que el hook del gate 1 se sumaba antes de la fase 6,
// y ese hook frena la escritura de html/js/ts sin recibo rojo: la maqueta de la fase 6 (o el boceto
// de un chico) no tiene tests, así que quedaba bloqueada. Además, afirmaciones de herramientas de
// terceros estaban «respaldadas» con frases de INSTALL.md escritas para eso, Codex recibía una
// instrucción (`/ia-stack`) sin respaldo y varios pasos de instalación no decían qué se ve.
//
// LÍMITE HONESTO: busca frases y su orden, no comprueba que la prosa sea clara ni que el hook se
// comporte así (eso lo prueban tests/pretooluse-red.test.mjs y la revisión EGM). Es un self-check del
// repositorio: en un runtime instalado se saltea.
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

const contiene = (texto, frases, donde) => {
  const p = plano(texto);
  for (const frase of frases) assert.ok(p.includes(frase), `${donde} no dice «${frase}»`);
};

/** Bloques de prosa (separados por línea en blanco) con su marca. */
const bloques = (texto) => texto.split(/\n\s*\n/u).map((b) => b.trim()).filter(Boolean);

test('M1 · gate 1 al entrar a la fase 7, en los dos casos, con reinicio, y la fase 7 lo pide', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: gate 1 ronda 4')) return;
  const s = seccion('Instalación');
  // ronda 7: el hook lo suma Claude (con el permiso de la app) y la persona reinicia.
  contiene(s, ['al entrar a la fase 7', 'después reiniciá vos la sesión para que cargue', 'todavía no el `PreToolUse`',
    'Claude lo suma (aceptá el permiso para editar `.claude/settings.local.json`)', 'en el mismo mensaje del paso 4'], '## Instalación');
  assert.ok(!plano(s).includes('pedile también el del gate 1'), 'el paso de hooks todavía pide el del gate 1');
  const fase7 = leer('phases/07-build.md');
  assert.ok(fase7.includes('al entrar a la fase 7') && fase7.includes('reinicie la sesión'), 'phases/07 no le dice a Claude que proponga sumar el hook');
  assert.ok(fase7.split(/\r?\n/u).length <= 61, 'phases/07 pasa de 60 líneas');
  const hooks = seccion('Hooks a mano', 'INSTALL.md');
  contiene(hooks, ['En los dos casos, proyecto nuevo o existente, se suma al entrar a la fase 7'], 'INSTALL: Hooks a mano');
  contiene(seccion('Después', 'INSTALL.md'), ['el del gate 1 va al entrar a la fase 7', 'reiniciá de nuevo'], 'INSTALL: Después');
});

test('M2 · terceros agrupados en bloques sin-respaldo honestos y sin respaldos de INSTALL escritos para eso', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: terceros ronda 4')) return;
  const s = seccion('Instalación');
  for (const ancla of ['Claude Code carga los hooks al arrancar', 'botón verde «Code»', 'sin los `< >`', 'cd ~', 'elegí la carpeta', 'Reiniciá Claude Code', 'Node 20 o más', 'mantener la PC activa']) {
    assert.ok(!s.includes(`INSTALL.md "${ancla}"`), `«${ancla}» sigue respaldado con INSTALL.md`);
  }
  const terceros = bloques(s).filter((b) => b.includes('sin-respaldo: pasos de herramientas de terceros'));
  assert.equal(terceros.length, 2, 'los pasos de terceros van en dos bloques sin-respaldo');
  assert.ok(terceros[0].includes('botón verde «Code»') && terceros[0].includes('Node 24'), 'el primer bloque agrupa descargas, dirección y Node');
  assert.ok(s.includes('phases/00-arranque.md "mantener la PC activa"'), '«mantener la PC activa» se respalda en la fase 0');
  assert.ok(!leer('INSTALL.md').includes('Node 20'), 'INSTALL sigue diciendo Node 20 sin respaldo');
});

test('M3 · Codex: sólo lo que respalda el repo, sin `/ia-stack` para Codex', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: Codex ronda 4')) return;
  const s = plano(seccion('Instalación'));
  contiene(s, ['Esta guía paso a paso es para Claude Code', '`.agents/skills/ia-stack/`', 'Codex ya ve el protocolo'], '## Instalación');
  assert.ok(!/usás Codex[^.]*\/ia-stack/u.test(s), 'sigue diciendo que en Codex se escribe /ia-stack');
});

test('lector · paso 4 dice qué vas a ver y que pases al 5; el 5 reinicia', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: lector ronda 4')) return;
  contiene(seccion('Instalación'), ['te muestra hasta 5 líneas de estado: no sigas con tu pedido, pasá al paso 5',
    'cerrándola y abriendo una nueva desde la pestaña Code (o cerrando y reabriendo la app)'], '## Instalación');
});

test('menores de la ronda 4', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: menores ronda 4')) return;
  const ins = seccion('Instalación');
  contiene(ins, ['(si ya tenés un proyecto, usá su carpeta)', 'buscá «Git Bash» en el menú Inicio', '`OK: project runtime`',
    'la carpeta `.ia-stack/`', 'los hooks (comandos que Claude Code corre', 'un gate es un script que frena', 'adaptador de test rojo'], '## Instalación');
  contiene(seccion('Para quién es'), ['nivel fuerte (el modelo más capaz', 'el host es la app donde corre el agente'], '## Para quién es');
  contiene(seccion('Los gates'), ['la pieza es lo que se revisa'], '## Los gates');
  contiene(seccion('Rondas de brainstorming y EGM'), ['**Fase 7:** ronda de brainstormings del diseño y EGM sobre su plan'], '## Rondas');
  contiene(seccion('El método en un dibujo'), ['aprueba un boceto en la fase 1', 'se aprueba en la 3'], '## El método en un dibujo');
  assert.ok(leer(PAGINA).includes('solo si no se cerro'), 'el dibujo de contexto no rotula el tramo 120K-180K');
  contiene(seccion('Qué archivos crea en tu proyecto'), ['`.claude/settings.local.json` al `.gitignore`'], '## Qué archivos crea');
  contiene(leer('INSTALL.md'), ['`.claude/settings.local.json` al `.gitignore`', '`<proyecto>/.claude/skills/ia-stack/`.'], 'INSTALL');
  contiene(seccion('Cómo aprobás'), ['Nada va pegado a la versión', 'ni otro signo', '`apruebo spec v1`'], '## Cómo aprobás');
});
