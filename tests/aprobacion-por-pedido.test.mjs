// aprobacion-por-pedido — un proyecto acumula aprobaciones y rondas EGM de todos sus pedidos en
// `.ia-stack/APROBACIONES.md` y `.ia-stack/metricas.jsonl`. Antes, el objeto de la fila era el tipo
// (`preview`) y las rondas no decían de qué pedido eran: en el SEGUNDO pedido,
//   (a) «apruebo preview v1» chocaba con el `preview v3` del primero («lo aprobado vigente es v3»);
//   (b) `tareas` aceptaba `preview: "preview"` con la aprobación del pedido viejo, sin una nueva;
//   (c) `spec` (y `plan-<id>`, `publicar`) pasaban con la serie convergida del pedido viejo, y el
//       `preview` de régimen simple sumaba las rondas de los dos pedidos y superaba el tope.
// Ahora todo queda atado al `**Feature slug:**` de `.ia-stack/ESTADO.md`: el hook registra la pieza
// `<slug>-<tipo>`, `metricas.mjs egm` anota el `slug`, y los gates miran sólo lo del pedido activo.
// Todo se ejercita por los CLIs, en un proyecto temporal con dos pedidos de slug distinto.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const scripts = join(repoRoot, 'scripts');

function correr(script, args, input) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.IA_STACK_QUIEN;
  // El hook prefiere CLAUDE_PROJECT_DIR al cwd del evento: si la suite corre dentro de Claude Code, no escribe en el repo.
  delete env.CLAUDE_PROJECT_DIR;
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { encoding: 'utf8', env, input, cwd: tmpdir() });
  assert.equal(r.error, undefined);
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function conProyecto(callback) {
  const root = mkdtempSync(join(tmpdir(), 'ia-por-pedido-'));
  mkdirSync(join(root, '.ia-stack'));
  try {
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const ledger = (root) => join(root, '.ia-stack', 'APROBACIONES.md');
const pedido = (root, slug, tamano = 'medio') =>
  writeFileSync(join(root, '.ia-stack', 'ESTADO.md'), `# Estado\n\n## Fase\n**Feature slug:** ${slug}\n6 · Preview\n\n## Tamaño\n${tamano}\n`);
const apruebo = (root, texto) => correr('aprobar.mjs', ['hook'], JSON.stringify({ prompt: texto, cwd: root }));
const ronda = (root, pieza, n, { altos = 0, medios = 0, bajos = 0, lectores = 2 } = {}) =>
  correr('metricas.mjs', ['egm', '--pieza', pieza, '--lectores', String(lectores), '--ronda', String(n), '--altos', String(altos), '--medios', String(medios), '--bajos', String(bajos), '--proyecto', root]);
const tareas = (root, tasks) => {
  const plan = join(root, 'tasks.json');
  writeFileSync(plan, JSON.stringify({ tasks }));
  return correr('verify-aprobacion-humana.mjs', ['tareas', plan, ledger(root), '--tamano', 'medio']);
};
const egm = (root, pieza) => correr('verify-egm-convergencia.mjs', ['check', '--pieza', pieza, '--tamano', 'medio', '--proyecto', root]);

test('por pedido · el hook registra la pieza <slug>-<tipo>; produccion sigue por sha y sin slug queda el tipo', () => {
  conProyecto((root) => {
    assert.equal(apruebo(root, 'apruebo pedido v1').status, 0);
    pedido(root, 'login-google');
    for (const t of ['pedido', 'research', 'marca', 'boceto', 'spec', 'preview']) assert.equal(apruebo(root, `apruebo ${t} v1`).status, 0);
    assert.equal(apruebo(root, 'apruebo produccion a1b2c3d4e5f6071').status, 0);
    const objetos = readFileSync(ledger(root), 'utf8').split(/\r?\n/u).filter((l) => /^\| (pedido|research|marca|boceto|spec|preview|produccion) \|/u.test(l)).map((l) => l.split('|')[2].trim());
    assert.deepEqual(objetos, ['pedido', 'login-google-pedido', 'login-google-research', 'login-google-marca', 'login-google-boceto', 'login-google-spec', 'login-google-preview', 'produccion']);
    assert.equal(correr('aprobar.mjs', ['check', '--proyecto', root]).status, 0, 'la cadena sellada sigue íntegra');
  });
});

test('por pedido · (a) el preview v1 del segundo pedido no choca con el preview v3 del primero', () => {
  conProyecto((root) => {
    pedido(root, 'login-google');
    for (const v of ['v1', 'v2', 'v3']) apruebo(root, `apruebo preview ${v}`);
    pedido(root, 'pagos-mp');
    assert.equal(apruebo(root, 'apruebo preview v1').status, 0);
    const r = correr('verify-aprobacion-humana.mjs', ['preview', ledger(root), '--pieza', 'preview', '--version', 'v1']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /pagos-mp-preview v1/u);
    const explicita = correr('verify-aprobacion-humana.mjs', ['preview', ledger(root), '--pieza', 'pagos-mp-preview', '--version', 'v1']);
    assert.equal(explicita.status, 0, explicita.out);
  });
});

test('por pedido · (b) tareas no acepta preview/boceto con la aprobación del pedido viejo', () => {
  conProyecto((root) => {
    pedido(root, 'login-google');
    apruebo(root, 'apruebo preview v1');
    apruebo(root, 'apruebo boceto v1');
    const tasks = [{ id: 'T1', description: 'pantalla de bienvenida', preview: 'preview', visible: true }, { id: 'T2', description: 'ajuste de texto', preview: 'boceto', visible: true }];
    assert.equal(tareas(root, tasks).status, 0, 'en el primer pedido valen');
    pedido(root, 'pagos-mp');
    const viejo = tareas(root, tasks);
    assert.equal(viejo.status, 1, viejo.out);
    assert.match(viejo.out, /T1: no hay preview registrado para «pagos-mp-preview»/u);
    apruebo(root, 'apruebo preview v1');
    const sinBoceto = tareas(root, tasks);
    assert.equal(sinBoceto.status, 1, sinBoceto.out);
    assert.match(sinBoceto.out, /T2: no hay preview registrado para «pagos-mp-boceto»/u);
    apruebo(root, 'apruebo boceto v1');
    assert.equal(tareas(root, tasks).status, 0);
  });
});

test('por pedido · (c) spec y plan-<id> no pasan con la serie EGM convergida del pedido viejo', () => {
  conProyecto((root) => {
    pedido(root, 'login-google');
    for (let n = 1; n <= 5; n += 1) {
      assert.equal(ronda(root, 'spec', n).status, 0);
      ronda(root, 'plan-T1', n);
    }
    assert.equal(egm(root, 'spec').status, 0, 'en el primer pedido converge');
    pedido(root, 'pagos-mp');
    const spec = egm(root, 'spec');
    assert.equal(spec.status, 1, spec.out);
    assert.match(spec.out, /sin rondas EGM registradas para «spec»/u);
    apruebo(root, 'apruebo preview v1');
    const plan = tareas(root, [{ id: 'T1', description: 'migración de la base de datos de pagos', preview: 'preview' }]);
    assert.equal(plan.status, 1, plan.out);
    assert.match(plan.out, /T1: tarea de alto requisito sin ronda EGM convergida en plan-T1/u);
    const registro = readFileSync(join(root, '.ia-stack', 'metricas.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(registro.every((l) => l.slug === 'login-google'), 'cada ronda anota el slug del pedido');
  });
});

test('por pedido · (c) el preview de régimen simple no suma las rondas del pedido viejo al tope', () => {
  conProyecto((root) => {
    pedido(root, 'login-google', 'grande');
    ronda(root, 'preview', 1, { altos: 1, lectores: 4 });
    ronda(root, 'preview', 2, { lectores: 4 });
    pedido(root, 'pagos-mp', 'grande');
    ronda(root, 'preview', 1, { lectores: 4 });
    const r = correr('verify-egm-convergencia.mjs', ['check', '--pieza', 'preview', '--tamano', 'grande', '--proyecto', root]);
    assert.equal(r.status, 0, r.out);
  });
});

test('por pedido · sin slug en ESTADO.md el comportamiento es el de antes (límite declarado)', () => {
  conProyecto((root) => {
    apruebo(root, 'apruebo preview v1');
    assert.equal(correr('verify-aprobacion-humana.mjs', ['preview', ledger(root), '--pieza', 'preview', '--version', 'v1']).status, 0);
    for (let n = 1; n <= 5; n += 1) ronda(root, 'spec', n);
    assert.equal(egm(root, 'spec').status, 0);
    const registro = readFileSync(join(root, '.ia-stack', 'metricas.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(registro.every((l) => !('slug' in l)));
  });
});
