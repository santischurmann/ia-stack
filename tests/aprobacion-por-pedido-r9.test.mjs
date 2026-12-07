// aprobacion-por-pedido-r9 — revisión adversarial ronda 9 de los gates atados al slug del pedido.
// Cada hallazgo deja una prueba que antes fallaba:
//   MAJOR 1: con slug `pagos`, `--pieza login-google-preview` (o el mismo valor en el campo `preview`
//            de tasks.json) pasaba con la aprobación del pedido viejo: sólo se traducían `preview`/`boceto`.
//   MAJOR 2: con dos líneas `**Feature slug:**` en ESTADO.md ganaba la primera, sin avisar.
//   MAJOR 3: un slug presente pero inválido (`Login-Google`, `login_google`, `login-google (v2)`) se
//            leía como «sin slug» y volvía en silencio al modo viejo (heredar lo del pedido anterior).
//   MINOR a: `\s*` cruzaba saltos de línea: `**Feature slug:**` vacío + `7-build` debajo daba slug `7-build`.
//   MINOR c: el hook prefiere `CLAUDE_PROJECT_DIR` al `cwd` del evento.
// Todo por los CLIs, en un proyecto temporal; las rutas de los fixtures son marcadores ficticios.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const scripts = join(repoRoot, 'scripts');

function correr(script, args, { input, cwd = tmpdir(), env: extra = {} } = {}) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.IA_STACK_QUIEN;
  delete env.CLAUDE_PROJECT_DIR;
  Object.assign(env, extra);
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { encoding: 'utf8', env, input, cwd });
  assert.equal(r.error, undefined);
  return { status: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
}

function conProyecto(callback) {
  const root = mkdtempSync(join(tmpdir(), 'ia-r9-'));
  mkdirSync(join(root, '.ia-stack'));
  try {
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const ledger = (root) => join(root, '.ia-stack', 'APROBACIONES.md');
const metricas = (root) => join(root, '.ia-stack', 'metricas.jsonl');
const estado = (root, fase) => writeFileSync(join(root, '.ia-stack', 'ESTADO.md'), `# Estado\n\n## Fase\n${fase}\n\n## Tamaño\nmedio\n`);
const pedido = (root, slug) => estado(root, `**Feature slug:** ${slug}\n6 · Preview`);
const apruebo = (root, texto, env) => correr('aprobar.mjs', ['hook'], { input: JSON.stringify({ prompt: texto, cwd: root }), env });
const objetos = (root) => (existsSync(ledger(root)) ? readFileSync(ledger(root), 'utf8') : '').split(/\r?\n/u)
  .filter((l) => /^\| (pedido|research|marca|boceto|spec|preview|produccion) \|/u.test(l)).map((l) => l.split('|')[2].trim());
const previewGate = (root, pieza) => correr('verify-aprobacion-humana.mjs', ['preview', ledger(root), '--pieza', pieza]);
const tareas = (root, tasks) => {
  const plan = join(root, 'tasks.json');
  writeFileSync(plan, JSON.stringify({ tasks }));
  return correr('verify-aprobacion-humana.mjs', ['tareas', plan, ledger(root), '--tamano', 'medio']);
};
const egm = (root) => correr('verify-egm-convergencia.mjs', ['check', '--pieza', 'spec', '--tamano', 'medio', '--proyecto', root]);
const ronda = (root) => correr('metricas.mjs', ['egm', '--pieza', 'spec', '--lectores', '2', '--ronda', '1', '--altos', '0', '--medios', '0', '--bajos', '0', '--proyecto', root]);
const registrar = (root) => correr('aprobar.mjs', ['registrar', '--tipo', 'preview', '--ref', 'v1', '--texto', 'apruebo preview v1', '--quien', 'usuario', '--proyecto', root]);
const red = (root, archivo = 'src/<a>.js') => {
  const r = correr('pretooluse-red.mjs', [], { cwd: root, input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: archivo } }) });
  return JSON.parse(r.stdout).hookSpecificOutput;
};

test('MAJOR 1 · con slug activo, una pieza *-preview / *-boceto de otro pedido no pasa (CLI y tasks.json)', () => {
  conProyecto((root) => {
    pedido(root, 'login-google');
    assert.equal(apruebo(root, 'apruebo preview v1').status, 0);
    assert.equal(apruebo(root, 'apruebo boceto v1').status, 0);
    pedido(root, 'pagos');
    for (const pieza of ['login-google-preview', 'login-google-boceto']) {
      const r = previewGate(root, pieza);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, new RegExp(`REJECTED: pieza de otro pedido: «${pieza}»`, 'u'));
      const t = tareas(root, [{ id: 'T1', description: 'pantalla de bienvenida', preview: pieza, visible: true }]);
      assert.equal(t.status, 1, t.out);
      assert.match(t.out, new RegExp(`T1: pieza de otro pedido: «${pieza}»`, 'u'));
    }
    assert.equal(apruebo(root, 'apruebo preview v1').status, 0);
    assert.equal(previewGate(root, 'pagos-preview').status, 0, 'la pieza del pedido activo, con nombre explícito, pasa');
    assert.equal(previewGate(root, 'preview').status, 0);
  });
});

test('MAJOR 1 · sin slug, una pieza con nombre explícito va tal cual (modo viejo, límite declarado)', () => {
  conProyecto((root) => {
    pedido(root, 'login-google');
    apruebo(root, 'apruebo preview v1');
    estado(root, '6 · Preview');
    assert.equal(previewGate(root, 'login-google-preview').status, 0);
  });
});

const ROTOS = {
  'dos líneas': '**Feature slug:** login-google\n**Feature slug:** pagos\n6 · Preview',
  'mayúsculas': '**Feature slug:** Login-Google\n6 · Preview',
  'guion bajo': '**Feature slug:** login_google\n6 · Preview',
  'paréntesis': '**Feature slug:** login-google (v2)\n6 · Preview',
};
const MOTIVO = /Feature slug/u;

for (const [caso, fase] of Object.entries(ROTOS)) {
  test(`MAJOR 2/3 · ${caso}: aprobar (hook y registrar) no registra y avisa`, () => {
    conProyecto((root) => {
      estado(root, fase);
      const h = apruebo(root, 'apruebo preview v1');
      assert.equal(h.status, 1, h.out);
      assert.match(h.out, /REJECTED: no se registró la aprobación: .*Feature slug/u);
      const r = registrar(root);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, /REJECTED: .*Feature slug/u);
      assert.doesNotMatch(r.out, /at .*\.mjs:\d+/u, 'sin stack trace: un mensaje claro');
      assert.deepEqual(objetos(root), [], 'no se escribió ninguna fila');
    });
  });

  test(`MAJOR 2/3 · ${caso}: metricas egm sale 1 sin anotar la ronda`, () => {
    conProyecto((root) => {
      estado(root, fase);
      const r = ronda(root);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, /REJECTED: .*Feature slug/u);
      assert.equal(existsSync(metricas(root)), false);
    });
  });

  test(`MAJOR 2/3 · ${caso}: los gates salen REJECTED (preview, tareas, egm)`, () => {
    conProyecto((root) => {
      pedido(root, 'login-google');
      apruebo(root, 'apruebo preview v1');
      for (let n = 1; n <= 5; n += 1) {
        correr('metricas.mjs', ['egm', '--pieza', 'spec', '--lectores', '2', '--ronda', String(n), '--altos', '0', '--medios', '0', '--bajos', '0', '--proyecto', root]);
      }
      assert.equal(egm(root).status, 0, 'antes de romper ESTADO.md converge');
      estado(root, fase);
      for (const r of [previewGate(root, 'preview'), previewGate(root, 'login-google-preview'), tareas(root, [{ id: 'T1', description: 'pantalla', preview: 'preview' }]), egm(root)]) {
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, /REJECTED: .*Feature slug/u);
      }
    });
  });

  test(`MAJOR 2/3 · ${caso}: pretooluse-red deniega con una razón clara`, () => {
    conProyecto((root) => {
      estado(root, fase);
      const d = red(root);
      assert.equal(d.permissionDecision, 'deny');
      assert.match(d.permissionDecisionReason, MOTIVO);
      assert.equal(red(root, '.ia-stack/ESTADO.md'), undefined, 'ESTADO.md (sin gate RED) se puede editar para arreglarlo');
    });
  });
}

test('MAJOR 3 · el marcador de la plantilla `<…>` sigue siendo «sin slug» (modo viejo)', () => {
  conProyecto((root) => {
    estado(root, '**Feature slug:** <nombre corto de la función, en minúsculas y con guiones; ej.: login-google>\n0 · Arranque');
    assert.equal(apruebo(root, 'apruebo preview v1').status, 0);
    assert.deepEqual(objetos(root), ['preview']);
    assert.equal(ronda(root).status, 0);
    assert.equal(previewGate(root, 'preview').status, 0);
  });
});

test('MINOR a · `**Feature slug:**` vacío no toma la línea siguiente como slug', () => {
  conProyecto((root) => {
    estado(root, '**Feature slug:**\n7-build');
    assert.equal(apruebo(root, 'apruebo preview v1').status, 0);
    assert.deepEqual(objetos(root), ['preview'], 'sin slug: la pieza es el tipo, no «7-build-preview»');
    assert.equal(ronda(root).status, 0);
    assert.ok(!('slug' in JSON.parse(readFileSync(metricas(root), 'utf8').trim())));
  });
});

test('MINOR c · el hook prefiere CLAUDE_PROJECT_DIR al cwd del evento', () => {
  conProyecto((proyecto) => {
    conProyecto((otro) => {
      pedido(proyecto, 'pagos');
      const r = apruebo(otro, 'apruebo preview v1', { CLAUDE_PROJECT_DIR: proyecto });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(objetos(proyecto), ['pagos-preview']);
      assert.equal(existsSync(ledger(otro)), false);
    });
  });
});

test('MINOR b/e · los LIMITE declaran el filtro apagado sin ESTADO.md y la plantilla nombra a sus lectores', () => {
  for (const s of ['verify-aprobacion-humana.mjs', 'verify-egm-convergencia.mjs']) {
    assert.match(readFileSync(join(scripts, s), 'utf8'), /sin `?ESTADO\.md`? junto al (registro|ledger|metricas\.jsonl)[^\n]*el filtro (por pedido )?se apaga/iu, s);
  }
  const linea3 = readFileSync(join(repoRoot, 'templates', 'estado', 'ESTADO.md'), 'utf8').split(/\r?\n/u)[2];
  for (const lector of ['aprobar.mjs', 'metricas.mjs', 'verify-aprobacion-humana.mjs', 'verify-egm-convergencia.mjs']) assert.ok(linea3.includes(`scripts/${lector}`), lector);
});

test('fases · 01 pide una sola línea de slug; 07 pide re-aprobar y repetir la ronda al retomar con otro slug', () => {
  const f01 = readFileSync(join(repoRoot, 'phases', '01-pedido.md'), 'utf8');
  assert.match(f01, /reemplazá la línea `\*\*Feature slug:\*\*` existente \(debe haber una sola\)/u);
  const f07 = readFileSync(join(repoRoot, 'phases', '07-build.md'), 'utf8');
  assert.match(f07, /otro slug[^\n]*re-?aprob[^\n]*preview[^\n]*ronda EGM de `plan-<id>`/u);
  for (const f of [f01, f07]) assert.ok(f.split(/\r?\n/u).length <= 61, 'fase ≤60 líneas');
});
