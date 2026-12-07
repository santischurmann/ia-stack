// F4 · Ronda 5 de EGM sobre README, INSTALL y las fases 7 y 9: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 5 encontró que el hook del gate 1 (`PreToolUse` de
// pretooluse-red.mjs) se sumaba al entrar a la fase 7 pero nunca se sacaba: en el segundo pedido del
// mismo proyecto frenaba la maqueta de la fase 6 (html/js/ts) y el boceto de la fase 1. Regla
// decidida: en la fase 9 Claude le pide a la persona sacarlo y reiniciar; en la fase 7 del próximo
// pedido se vuelve a sumar. Además, la fase 7 mandaba a INSTALL.md, que no va al runtime instalado,
// y el README tenía afirmaciones que fallaban con `--sin-ventana` o citaban recortada la salida del
// instalador.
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
const VUELVE = 'en la fase 7 de ese pedido se vuelve a sumar';
const COMANDO = 'node "$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs"';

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

test('Major · el hook del gate 1 se saca en la fase 9 y vuelve en la fase 7 del próximo pedido', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: gate 1 ronda 5')) return;
  const nueve = leer('phases/09-cierre.md');
  // ronda 7: Claude ofrece sacarlo y la persona reinicia.
  contiene(nueve, ['`PreToolUse` de `pretooluse-red.mjs`', '.claude/settings.local.json', 'ofrecé sacarlo vos', 'reinicie la sesión', VUELVE], 'phases/09');
  assert.ok(nueve.trimEnd().split('\n').length <= 60, 'phases/09 pasa de 60 líneas');
  contiene(seccion('Hooks a mano', 'INSTALL.md'), ['En la fase 9 (cierre) Claude lo saca', VUELVE], 'INSTALL: Hooks a mano');
  // ronda 7: lo saca Claude.
  contiene(seccion('Después', 'INSTALL.md'), ['cuando lo saque, en la fase 9'], 'INSTALL: Después');
  const s = seccion('Instalación');
  contiene(s, ['se saca en la fase 9 (cierre)', VUELVE, 'phases/09-cierre.md "en la fase 7 de ese pedido se vuelve a sumar"',
    'cuando lo saque, en la fase 9'], '## Instalación');
});

test('3 · la fase 7 trae el comando del hook, sin mandar a INSTALL.md', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: fase 7 ronda 5')) return;
  const siete = leer('phases/07-build.md');
  assert.ok(siete.includes(COMANDO), 'phases/07 no trae el comando del hook');
  assert.ok(siete.includes('`Write|Edit`'), 'phases/07 no trae el matcher');
  assert.ok(!siete.includes('INSTALL.md § Hooks a mano, en el clon'), 'phases/07 sigue mandando a INSTALL.md del clon');
  assert.ok(siete.trimEnd().split('\n').length <= 60, 'phases/07 pasa de 60 líneas');
  assert.ok(leer('scripts/install.sh').includes('$STATE_DIR/runtime'), 'el runtime ya no está en .ia-stack/runtime');
});

test('4 y 5 · `--sin-ventana` en el paso 4 y la última línea del instalador entera', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: instalador ronda 5')) return;
  const s = seccion('Instalación');
  // ronda 7: «ya cuenta» dice como qué cuenta.
  contiene(s, ['Ese mensaje ya cuenta como tu primer mensaje y arranca la fase 0 (salvo con `--sin-ventana`: ver paso 6)',
    '`Next: restart Claude Code, open the project, then invoke /ia-stack.`', '`/ia-stack` es opcional'], '## Instalación');
  assert.ok(leer('scripts/install.sh').includes('Next: restart Claude Code, open the project, then invoke /ia-stack.'), 'install.sh cambió su última línea');
});

test('comprensión · rutas, decisión primero, runner, preguntas, permisos, problemas y cupo', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: lector ronda 5')) return;
  const s = seccion('Instalación');
  contiene(s, ['`/c/Users/', 'entre comillas', 'arrastrar la carpeta',
    // ronda 6: el aviso empieza por lo que hay que hacer y el porqué va después de los bullets.
    'Ojo antes del paso 4. Lo que tenés que hacer: en el paso 4 sumás sólo el hook de aprobaciones',
    'el programa que corre las pruebas', 'Si la fase 0 te hace preguntas, contestalas: sólo el pedido espera al paso 6',
    'Después de sumar el hook de aprobaciones, reiniciá', 'te pide permiso para editar `.claude/settings.local.json`: aceptalo',
    'Si no ves `OK: project runtime`', '`git clone` crea la carpeta', 'selector de modelo', 'xcode-select'], '## Instalación');
  // e: la fase 0 entrega «hasta» 5 líneas, en el paso 4 y en Las fases.
  contiene(seccion('El recorrido'), ['entrega hasta 5 líneas de estado'], '## El recorrido');
  contiene(seccion('Problemas comunes', 'INSTALL.md'), ['node: command not found', '`OK: project runtime`'], 'INSTALL: Problemas comunes');
  contiene(seccion('Los gates'), ['la pieza es lo que se revisa, y acá es el preview'], '## Los gates');
  assert.ok(leer(PAGINA).split('\n')[2].includes('gastando lo mínimo del cupo de tu plan'), 'la línea 3 no dice «del cupo de tu plan»');
});
