// EGM ronda 2 sobre F2: fase 0 para alguien que no programa, rutas del runtime, INSTALL y contrato.
//
// LO QUE NO CUBRE: que los nombres de la app sean exactos; sólo que el texto los nombre.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const RUTA_VENTANA = '/.ia-stack/runtime/scripts/ventana.mjs\" aplicar --proyecto';

test('fase 0 · dónde se prende, para qué, la ruta del runtime y qué hace cada uno', () => {
  const t = leer('phases/00-arranque.md');
  assert.match(t, /pestaña Code/u);
  assert.match(t, /keep awake/u);
  assert.match(t, /si la PC se duerme, la sesión se corta/iu);
  // ronda 7 de F4: Claude puede intentar prenderlas, si la app lo permite (no hay código que lo respalde).
  assert.match(t, /puede intentar prenderlas\s+con sus herramientas, si la app lo permite/u);
  assert.ok(t.includes('node .ia-stack/runtime/scripts/arranque.mjs --sesion-activa remote'));
  assert.match(t, /`scripts\/\.\.\.` sólo si trabajás dentro del repo de IA Stack/u);
  assert.match(t, /inicio\.mjs.*ya ordenó leer/u);
  assert.match(t, /porcentaje de uso que muestra la app/u);
  assert.match(t, /cerrá esa sesión|archiv/u);
  assert.match(t, /control obligatorio n\.º 6/u);
  assert.doesNotMatch(t, /Gate 6/u);
});

test('fase 5 · las rondas de revisión siguen hasta una limpia', () => {
  assert.match(leer('phases/05-spec.md'), /No hay máximo de rondas/u);
  assert.doesNotMatch(leer('phases/05-spec.md'), /máximo 10/u);
  for (const f of ['phases/05-spec.md', 'skills/brainstorm-egm.md']) assert.match(leer(f), /sólo (?:se )?descarta uno falso/u, f);
});

test('arranque y ventana · mandan a la ruta del runtime', () => {
  assert.ok(leer('scripts/arranque.mjs').includes('comandoAplicar(proyecto)'));
  assert.ok(leer('scripts/ventana.mjs').includes(RUTA_VENTANA));
});

test('INSTALL · hooks condicionados, ruta con CLAUDE_PROJECT_DIR, freno y frase por hook', () => {
  const t = leer('INSTALL.md');
  assert.match(t, /sólo si su archivo está en el runtime/u);
  assert.ok(t.includes('"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/aprobar.mjs'));
  assert.ok(t.includes('"$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/pretooluse-red.mjs'));
  assert.match(t, /sin `--sesion-activa` o con `ninguna` el script se frena/iu);
  assert.match(t, /Qué ve la persona/u);
});

test('sesiones.json · test que falla primero, recibos y niveles', () => {
  const s = JSON.parse(leer('contracts/sesiones.json'));
  assert.ok(s.areas.qa.rol.includes('el test que falla primero para cada criterio'));
  assert.match(s.glosario, /recibo = .*verify-receipt/u);
  assert.match(s.glosario, /barato = haiku.*medio = sonnet.*fuerte = opus/u);
});

test('ronda 12 · las guías dicen qué recibe cada paso, quién lo guarda, qué agente lee y cómo salir de un registro mal cargado', () => {
  const guia = leer('skills/brainstorm-egm.md');
  assert.match(guia, /en 3 y 5, dos rutas: la última propuesta y las fallas/u);
  assert.match(guia, /la sesión principal guarda cada salida en `\.ia-stack\/handoffs\/<pieza>-paso-<n>\.md`/u);
  assert.match(guia, /Lectores por ronda \(`ia-revisor`\)/u);
  assert.match(guia, /`publicar` no llega a chico/u);
  assert.match(guia, /contracts\/model-routing\.json/u);
  assert.match(guia, /repetida o mal cargada se corrige en `\.ia-stack\/metricas\.jsonl`/u);
  const spec = leer('phases/05-spec.md');
  assert.match(spec, /las del radar, en `docs\/research\.md`/u);
  assert.match(spec, /^10\. Corré el Gate; si pasa,/mu);
  assert.match(leer('skills/ultracode.md'), /`bloqueado`[^\n]*Mientras esperás la respuesta, ponela en `blocked`/u);
});

test('ronda 13 · chico corre la ronda si la persona la pide, y el paso 5 se pasa al documento antes del EGM', () => {
  const guia = leer('skills/brainstorm-egm.md');
  assert.match(guia, /Chico no la corre, salvo la de una tarea de alto requisito, la del protocolo y la que\s+pida la persona \(un área de riesgo nunca es chico\)/u);
  assert.match(guia, /chico \(alto requisito, `protocolo` o a pedido;/u);
  assert.match(guia, /[Aa]l terminar el 5, la sesión principal pasa esa propuesta al documento, antes del EGM/u);
  assert.match(leer('phases/05-spec.md'), /en nivel fuerte\. Al terminar el último de esos 5 \(brainstorming final\), volcá esa propuesta final en `docs\/spec\.md`, antes del paso 5/u);
});

test('ronda 14 · retomar no da por hecha una tarea a medias, el reintento cumple con el hook, y las guías aclaran fases, cupo y ruta', () => {
  assert.match(leer('skills/ultracode.md'), /El `estado` se perdió: compará el diff de la rama con los criterios de `<carpeta>\/<id>\.md`[^\n]*cambios sin commitear[^\n]*`sin_respuesta`/u);
  assert.match(leer('skills/brainstorm-egm.md'), /la 2 y la 4 corren sólo brainstormings, con `caio` y `marca` como `<pieza>`/u);
  const spec = leer('phases/05-spec.md');
  assert.match(spec, /`node scripts\/cerrar-fase\.mjs --fase 5`; instalado, con la ruta del paso 7/u);
  assert.match(spec, /sin respuesta, se sigue al renovarse/u);
});

test('ronda 15 · no se pierde lo suelto de un worktree, no se saca el hook, el reintento no se contradice y la spec lleva la versión final', () => {
  assert.match(leer('skills/ultracode.md'), /antes de quitar el worktree viejo, commiteá en su rama lo que quedó suelto \(nunca `--force`\)/u);
  assert.match(leer('skills/tdd.md'), /sacá ese caso de la prueba \(no el hook\)/u);
  assert.match(leer('phases/05-spec.md'), /Al terminar el último de esos 5 \(brainstorming final\), volcá esa propuesta final en `docs\/spec\.md`/u);
});

test('ronda 16 · una sola regla de reintento, bloqueado no es falla, rutas entre comillas y cuándo una prueba roja es falla', () => {
  const encargo = leer('skills/encargo.md');
  assert.match(encargo, /siempre con `isolation: worktree`[^\n]*`git switch -c <rama nueva> <rama anterior>`[^\n]*`git switch -c <rama nueva> <rama de trabajo>`/u);
  assert.doesNotMatch(encargo, /sin `isolation`|ese mismo worktree/u);
  assert.match(encargo, /`bloqueado` con una pregunta en SIGUE y el choque de un merge tampoco son falla ni intento/u);
  assert.doesNotMatch(encargo, /node <raíz>|--tasks <raíz>/u);
  const tdd = leer('skills/tdd.md');
  assert.match(tdd, /la prueba que sigue roja después de escribir el código y corregirlo una vez, sí/u);
  assert.match(tdd, /sólo mientras el recibo valga: si venció, salteá el limpio y anotalo en el reporte/u);
});

test('ronda 17 · si el archivo de producción todavía no existe, el ejemplo de la guía da un rojo que el control acepta', () => {
  const ejemplo = /todavía no existe[\s\S]*?`(const ruta = [^`]*)`/u.exec(leer('skills/tdd.md').replace(/\n\s*/gu, ' '))?.[1];
  assert.ok(ejemplo, 'la guía trae el ejemplo');
  const d = mkdtempSync(join(tmpdir(), 'rojo-nuevo-'));
  try {
    writeFileSync(join(d, 'package.json'), '{"type":"module"}');
    writeFileSync(join(d, 'a.test.js'), `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { existsSync } from 'node:fs';\nimport { resolve } from 'node:path';\nimport { pathToFileURL } from 'node:url';\ntest('suma', async () => { ${ejemplo} assert.equal(m.suma(1, 2), 3); });\n`);
    const gate = fileURLToPath(new URL('../scripts/verify-red.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [gate, 'check', '--test', 'a.test.js', '--command', 'node --test'], { cwd: d, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('ronda 18 · el ejemplo de la guía no esconde un archivo nuevo que está roto ni una dependencia que falta', () => {
  const ejemplo = /todavía no existe[\s\S]*?`(const ruta = [^`]*)`/u.exec(leer('skills/tdd.md').replace(/\n\s*/gu, ' '))[1];
  const d = mkdtempSync(join(tmpdir(), 'rojo-roto-'));
  try {
    writeFileSync(join(d, 'package.json'), '{"type":"module"}');
    writeFileSync(join(d, 'a.mjs'), `import assert from 'node:assert/strict';\nimport { existsSync } from 'node:fs';\nimport { resolve } from 'node:path';\nimport { pathToFileURL } from 'node:url';\n${ejemplo}\n`);
    for (const [codigo, error] of [['export const suma = (;', /SyntaxError/u], ["import './falta.js';\nexport const suma = () => 1;", /falta\.js/u]]) {
      writeFileSync(join(d, 'suma.js'), codigo);
      assert.match(spawnSync(process.execPath, ['a.mjs'], { cwd: d, encoding: 'utf8' }).stderr, error);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('ronda 18 · el encargo dice qué estado va con una falla y desde dónde sigue un bloqueado', () => {
  const t = leer('skills/encargo.md');
  assert.match(t, /si no llegó a mergearse \(por una falla, o por un `bloqueado` ya resuelto\)/u);
  // Va dentro del bloque que se pega en el encargo: el subagente no ve el resto de la guía.
  const bloque = /## Formato del reporte\n```\n([\s\S]*?)```/u.exec(t)[1];
  assert.match(bloque, /^ESTADO: hecho \| parcial \| bloqueado <hecho: sólo con evidencia; parcial: algo falló, y va FALLA; bloqueado: sólo falta un dato, un permiso o una decisión, sin FALLA>$/mu);
  assert.match(t, /si ya está integrada y la rechaza el revisor, también desde la de trabajo/u);
});

test('ronda 19 · la receta no importa lo que no existe (en Vitest el import literal corta antes de la aserción) y cubre pytest', () => {
  const t = leer('skills/tdd.md').replace(/\n\s*/gu, ' ');
  assert.match(t, /En Node y Vitest \(importando `existsSync` de `node:fs`, `resolve` de `node:path` y `pathToFileURL` de `node:url`\)/u);
  assert.match(t, /existsSync\(ruta\) \? await import\(pathToFileURL\(ruta\)\.href\) : \{\}/u);
  assert.match(t, /assert Path\('app\/suma\.py'\)\.exists\(\)/u, 'por la ruta: find_spec revienta si la carpeta tampoco existe');
});

test('ronda 20 · el encargo del lector pide sólo fallas reales y define las severidades', () => {
  const t = leer('skills/brainstorm-egm.md');
  const encargo = t.split('\n').filter((l) => l.startsWith('> ')).join(' ');
  assert.match(encargo, /Sólo fallas reales que harían actuar mal a alguien; sin elogios, gustos de estilo ni mejoras opcionales/u);
  assert.match(encargo, /alta: .+; media: .+; baja: /u);
  assert.match(t, /la 6 corre sólo EGM, de `preview`, y sólo en grande/u);
  assert.match(leer('skills/ultracode.md'), /`<base>` = el commit de la rama de trabajo desde el que planificaste \(campo `base` de la salida\)/u);
});

test('ronda 20 · la revisión por lotes avisa que se arregla recién al final', () => {
  assert.match(leer('scripts/enjambre.mjs'), /corré todas las tandas \(siguiente\) y los relanzamientos antes de tocar el código/u);
});

test('ronda 21 · la misma receta sirve para una función nueva en un archivo que ya existe', () => {
  const t = leer('skills/tdd.md').replace(/\n\s*/gu, ' ');
  assert.match(t, /Si el archivo o la función que la prueba importa todavía no existe/u);
  assert.match(t, /nombre nuevo, importado como dice el paso 1/u);
  assert.match(t, /`import app\.suma as m` y `assert hasattr\(m, 'suma'\)`/u);
  const ejemplo = /`(const ruta = [^`]*)`/u.exec(t)[1];
  const d = mkdtempSync(join(tmpdir(), 'rojo-funcion-'));
  const gate = fileURLToPath(new URL('../scripts/verify-red.mjs', import.meta.url));
  const probar = () => spawnSync(process.execPath, [gate, 'check', '--test', 'a.test.js', '--command', 'node --test'], { cwd: d, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } }).status;
  const encabezado = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n";
  try {
    writeFileSync(join(d, 'package.json'), '{"type":"module"}');
    writeFileSync(join(d, 'suma.js'), 'export const otra = 1;');
    writeFileSync(join(d, 'a.test.js'), `${encabezado}import { suma } from './suma.js';\ntest('suma', () => assert.equal(suma(1, 2), 3));\n`);
    assert.notEqual(probar(), 0, 'con el import arriba el control no lo acepta');
    writeFileSync(join(d, 'a.test.js'), `${encabezado}import { existsSync } from 'node:fs';\nimport { resolve } from 'node:path';\nimport { pathToFileURL } from 'node:url';\ntest('suma', async () => { ${ejemplo} assert.equal(m.suma(1, 2), 3); });\n`);
    assert.equal(probar(), 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('ronda 23 · la receta no usa new URL con import.meta.url: en Vitest con jsdom apunta a localhost y el rojo no se va nunca', () => {
  const t = leer('skills/tdd.md');
  assert.doesNotMatch(t, /import\.meta\.url/u);
  assert.match(t, /const ruta = resolve\('suma\.js'\);/u);
  assert.match(t, /con la ruta desde la carpeta donde corre la suite/u);
});

test('ronda 24 · un documento que la persona pide revisar tiene su nombre de pieza, con las reglas de la spec', () => {
  const egm = JSON.parse(leer('contracts/model-routing.json')).rondas.egm;
  assert.ok(egm.piezas.includes('pedido-*'));
  const t = leer('skills/brainstorm-egm.md');
  assert.match(t, /\| `spec`, `plan-<id>`, `publicar`, `protocolo`, `pedido-<id>` \(otro documento que la persona pide revisar, p\. ej\. `pedido-contrato`\) \|/u);
  const d = mkdtempSync(join(tmpdir(), 'egm-pedido-'));
  const guion = (nombre, ...a) => spawnSync(process.execPath, [fileURLToPath(new URL(`../scripts/${nombre}`, import.meta.url)), ...a, '--proyecto', d], { cwd: d, encoding: 'utf8' });
  try {
    const comprobar = () => guion('verify-egm-convergencia.mjs', 'check', '--pieza', 'pedido-contrato', '--tamano', 'medio').status;
    for (let n = 1; n <= 5; n++) {
      assert.equal(comprobar(), 1, `con ${n - 1} rondas todavía no`);
      assert.equal(guion('metricas.mjs', 'egm', '--pieza', 'pedido-contrato', '--lectores', '2', '--ronda', String(n), '--altos', '0', '--medios', '0', '--bajos', '0').status, 0);
    }
    assert.equal(comprobar(), 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('ronda 25 · una tarea sin `test_files` se integra con la suite en verde; la falla es sólo la que los tiene y no muestra el rojo', () => {
  const t = leer('skills/ultracode.md').replace(/\s+/gu, ' ');
  assert.match(t, /Si no hay ninguna y la tarea tiene `test_files`, es una falla: anotala para el paso 6 y seguí con la próxima\. Si no los tiene, integrala igual: alcanza con la suite en verde\./u);
});

test('ronda 26 · al retomar, un rojo tras el merge es una falla; `parcial` también', () => {
  const t = leer('skills/ultracode.md').replace(/\s+/gu, ' ');
  assert.match(t, /si no, corré la suite una vez: en verde, todas van al paso 5; en rojo, `git revert -m 1 --no-edit <sha del merge>` sólo del más reciente, que es una falla \(paso 6\), y volvé a correrla antes de juzgar el anterior/u);
  assert.match(t, /6\. Lo que falló \(`parcial`, sin evidencia del rojo o suite en rojo\): escribí el bloque FALLA/u);
});

test('ronda 29 · quien recibe un encargo de código sabe que tiene que leer tdd.md, y tdd.md dice dónde está el núcleo', () => {
  assert.match(leer('skills/encargo.md'), /CONTEXTO: <.*si escribe código, como primera lectura la ruta completa de `skills\/tdd\.md` \(las guías del protocolo no cuentan en los 3 archivos\) y los comandos `verify-red` y `emit` completos/u);
  assert.match(leer('skills/tdd.md'), /^Rutas: .*`SKILL\.md`, `\.ia-stack\/runtime\/SKILL\.md`/mu);
});
