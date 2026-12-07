// F4 · Ronda 7 de EGM sobre README, INSTALL y las fases 0, 7 y 9: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 7 encontró que «Tu segundo pedido», con un pedido anterior
// abandonado, sólo mandaba a sacar el hook: ESTADO.md seguía en la fase vieja, `inicio.mjs` inyectaba
// esa fase y Claude mezclaba los dos pedidos. Además: «la fase 0 te dice dónde quedó el trabajo» tras
// reiniciar en la fase 7 (el hook inyecta la fase en curso), quién edita el hook del gate 1 (las fases
// decían «pedile a la persona», el README que lo hace Claude), qué hacer con `aviso: ventana no
// aplicada`, Remote Control prendido por Claude sin respaldo, y varias frases que el lector no entendía.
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
const sinMarcas = (texto) => texto.replace(/<!--[\s\S]*?-->/gu, '');
const PERMISO = 'Claude lo suma (aceptá el permiso para editar `.claude/settings.local.json`); después reiniciá vos la sesión';
const REMOTE = 'puede intentar prenderla con sus herramientas, si la app lo permite; si no, te la pide';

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
const noContiene = (texto, frases, donde) => {
  const p = plano(texto);
  for (const frase of frases) assert.ok(!p.includes(frase), `${donde} todavía dice «${frase}»`);
};
const lineas = (archivo) => leer(archivo).trimEnd().split('\n').length;

test('Major 1 · segundo pedido con el anterior abandonado: Claude cierra el anterior con la fase 9', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: segundo pedido ronda 7')) return;
  const s = plano(seccion('Instalación'));
  const segundo = s.slice(s.indexOf('**Tu segundo pedido.**'), s.indexOf('El instalador también escribe'));
  contiene(segundo, ['pedile a Claude que cierre el pedido anterior', 'la fase 9 sirve también para trabajo abandonado',
    'deja la fase en `1 · Pedido`', 'después reiniciá la sesión', 'retomaría la fase en curso del pedido viejo',
    'phases/09-cierre.md "trabajo abandonado"'], 'README: segundo pedido');
  // c3: no da por sabido si el hook quedó puesto.
  contiene(segundo, ['se fija si el hook del gate 1 sigue en `.claude/settings.local.json` y, si está, lo saca'], 'README: segundo pedido');
  contiene(leer('phases/09-cierre.md'), ['trabajo abandonado a propósito'], 'phases/09');
});

test('Minor 3 · tras reiniciar se retoma con la fase en curso del hook de inicio, y el cupo se lee en la fase 0', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: retomar ronda 7')) return;
  const s = seccion('Instalación');
  noContiene(s, ['la fase 0 te dice dónde quedó el trabajo'], '## Instalación');
  contiene(s, ['retoma leyendo `.ia-stack/ESTADO.md` y la fase en curso, que carga el hook de inicio', 'scripts/inicio.mjs "fase en curso"'], '## Instalación');
  assert.ok(/'[^'\n]*fase en curso[^'\n]*'/u.test(leer('scripts/inicio.mjs')), 'inicio.mjs ya no tiene «fase en curso» en un string');
  contiene(seccion('Qué es'), ['La fase 0 lee plan y cupo al arrancar', 'SKILL.md "La fase 0 lee plan y cupo"'], '## Qué es');
  contiene(leer('SKILL.md'), ['La fase 0 lee plan y cupo'], 'SKILL.md');
});

test('Minor 4 · el hook del gate 1 lo suma y lo saca Claude, con el permiso de la app, y reinicia la persona', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'docs: quién edita ronda 7')) return;
  const siete = leer('phases/07-build.md');
  const nueve = leer('phases/09-cierre.md');
  contiene(siete, ['ofrecé sumarlo vos (la app pide permiso para editar `.claude/settings.local.json`) y pedile que reinicie la sesión'], 'phases/07');
  contiene(nueve, ['ofrecé sacarlo vos (la app pide permiso para editar `.claude/settings.local.json`) y pedile que reinicie la sesión'], 'phases/09');
  noContiene(siete, ['pedile a la persona que lo sume'], 'phases/07');
  noContiene(nueve, ['pedile a la persona que lo saque'], 'phases/09');
  const s = seccion('Instalación');
  contiene(s, [PERMISO, 'phases/07-build.md "permiso para editar"'], '## Instalación');
  noContiene(s, ['Claude te pide que lo sumes', 'Claude te pide sacarlo'], '## Instalación');
  const hooks = seccion('Hooks a mano', 'INSTALL.md');
  noContiene(hooks, ['Claude te pide sacarlo', 'Claude te lo pide'], 'INSTALL: Hooks a mano');
  contiene(hooks, ['Claude lo suma', 'Claude lo saca'], 'INSTALL: Hooks a mano');
  noContiene(seccion('Después', 'INSTALL.md'), ['Cuando sumes el hook del gate 1'], 'INSTALL: Después');
  assert.ok(lineas('phases/07-build.md') <= 60 && lineas('phases/09-cierre.md') <= 60, 'una fase pasa de 60 líneas');
});

test('Minor 5 · `aviso: ventana no aplicada` se sigue como `--sin-ventana`', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: ventana no aplicada ronda 7')) return;
  assert.ok(leer('scripts/install.sh').includes('echo "aviso: ventana no aplicada'), 'install.sh cambió el aviso');
  contiene(seccion('Instalación'), ['`aviso: ventana no aplicada`', 'seguí los pasos como con `--sin-ventana`', 'scripts/install.sh "ventana no aplicada"'], '## Instalación');
  contiene(leer('INSTALL.md'), ['Si avisa `ventana no aplicada`, seguí como con `--sin-ventana`'], 'INSTALL');
});

test('Minor 7 · Remote Control: Claude puede intentar prenderla, si la app lo permite', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'docs: remote ronda 7')) return;
  const cero = leer('phases/00-arranque.md');
  contiene(seccion('Instalación'), [REMOTE, 'phases/00-arranque.md "puede intentar prenderla"'], '## Instalación');
  contiene(cero, [REMOTE, 'puede intentar prenderlas con sus herramientas, si la app lo permite; si no, te las pide']);
  noContiene(cero, ['Claude la prende con sus herramientas'], 'phases/00');
  noContiene(seccion('Instalación'), ['Claude la prende con sus herramientas'], '## Instalación');
  assert.ok(lineas('phases/00-arranque.md') <= 60, 'phases/00 pasa de 60 líneas');
});

test('comprensión · para qué la pregunta, remoto, `~`, primer mensaje, orden del aviso y `UserPromptSubmit`', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: lector ronda 7')) return;
  const crudo = seccion('Instalación');
  const s = plano(crudo);
  contiene(s, ['si contesta pytest o Vitest, en la fase 7 Claude no suma el hook', '`~` no se convierte en tu carpeta personal',
    'Ese mensaje ya cuenta como tu primer mensaje y arranca la fase 0 (salvo con `--sin-ventana`: ver paso 6)'], '## Instalación');
  noContiene(s, ['no se expande'], '## Instalación');
  // c4: dentro del bloque sin respaldo de requisitos.
  const requisitos = s.slice(s.indexOf('Necesitás'), s.indexOf('<!-- sin-respaldo: pasos de herramientas de terceros (git'));
  assert.ok(requisitos.includes('pedile a Claude que te guíe al llegar a la fase 8'), 'el remoto no dice que Claude guía');
  // c7: una sola oración antes de los bullets y el porqué después del paso 6.
  const ojo = plano(sinMarcas(s.slice(s.indexOf('Lo que tenés que hacer:'), s.indexOf('**Proyecto nuevo:**')))).trim();
  assert.equal((ojo.match(/[.!?](\s|$)/gu) ?? []).length, 1, `el aviso tiene más de una oración: «${ojo}»`);
  const seis = s.indexOf('6. Recién ahí empezá con tu pedido');
  assert.ok(seis !== -1 && seis < s.indexOf('Por qué:'), 'el porqué no está después del paso 6');
  // c8: la primera aparición de `UserPromptSubmit` se explica antes de la segunda.
  const pagina = leer(PAGINA);
  const primera = pagina.indexOf('`UserPromptSubmit`');
  const segunda = pagina.indexOf('`UserPromptSubmit`', primera + 1);
  const explica = pagina.indexOf('(la lista de hooks que corren con cada mensaje)');
  assert.ok(primera < explica && (segunda === -1 || explica < segunda), '`UserPromptSubmit` no se explica en su primera aparición');
  const marcas = pagina.match(/<!-- sin-respaldo:/gu) ?? [];
  assert.ok(marcas.length <= 6, `hay ${marcas.length} bloques sin respaldo`);
});
