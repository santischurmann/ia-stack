// enjambre: el planificador de ultracode. Decide sin IA qué va en paralelo, con qué modelo y qué no conviene.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { hayBash, gitBash } from './_install-fixture.mjs';
import { checkBrief } from '../scripts/verify-brief-size.mjs';

const script = fileURLToPath(new URL('../scripts/enjambre.mjs', import.meta.url));
const agentes = fileURLToPath(new URL('../scripts/agentes.mjs', import.meta.url));
const tarea = (id, extra = {}) => ({ id, description: `agregar el módulo ${id}`, files_to_create: [`src/${id}.js`], files_to_modify: [], test_files: [`tests/${id}.test.js`], depends_on: [], visible: false, preview: 'no-aplica: módulo interno', status: 'pending', ...extra });

function proyecto(tareas, f, { slug = 'demo', conAgentes = true } = {}) {
  const d = realpathSync.native(mkdtempSync(join(tmpdir(), 'enjambre-')));
  const p = {
    d,
    poner: (r, t) => { mkdirSync(dirname(join(d, r)), { recursive: true }); writeFileSync(join(d, r), t); },
    git: (...a) => { const r = spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', '-c', 'core.autocrlf=false', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); },
    correr: (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8', env: { ...process.env, HOME: join(d, '..', 'sin-casa'), USERPROFILE: join(d, '..', 'sin-casa') } }),
    plan: (...a) => { const r = p.correr(...a); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); },
  };
  try {
    p.git('init', '-q', '-b', 'trabajo');
    p.poner('.ia-stack/ESTADO.md', `# Estado\n\n## Fase\n7 · Construir\n**Feature slug:** ${slug}\n\n## Tamaño\nchico\n`);
    p.poner('.ia-stack/APROBACIONES.md', readFileSync(new URL('../templates/estado/APROBACIONES.md', import.meta.url), 'utf8'));
    p.poner('docs/tasks.json', JSON.stringify({ feature: slug, tasks: tareas }));
    if (conAgentes) spawnSync(process.execPath, [agentes, 'instalar', join(d, '.claude', 'agents')]);
    p.git('add', '-A'); p.git('commit', '-qm', 'base');
    f(p);
  } finally { rmSync(d, { recursive: true, force: true, maxRetries: 5 }); }
}
const PROBAR = ['--probar', 'node --test'];
const motivo = (r, id) => r.afuera.find((a) => a.id === id)?.motivo;

test('construir: arma la ola, un encargo válido por tarea y modelos explícitos', () => proyecto([tarea('T1'), tarea('T2')], (p) => {
  const r = p.plan('construir', ...PROBAR, '--preparar', 'npm ci');
  assert.equal(r.decision, 'enjambre');
  assert.equal(r.base, p.git('rev-parse', 'HEAD'));
  assert.equal(r.agentes_max, 2);
  assert.deepEqual(r.workflow.args.items, [{ id: 'T1', modelo: 'sonnet' }, { id: 'T2', modelo: 'sonnet' }]);
  assert.match(r.workflow.args.carpeta, /^(?:[A-Z]:)?\/.*\.ia-stack\/enjambre\/[0-9a-f]{8}$/iu);
  assert.ok(existsSync(r.workflow.scriptPath));
  const e = readFileSync(join(r.workflow.args.carpeta, 'T2.md'), 'utf8');
  assert.equal(checkBrief(e).ok, true);
  for (const parte of ['ARCHIVOS: src/T2.js, tests/T2.test.js', 'git switch -c enjambre/', 'npm ci', 'PORT=4101', 'pretooluse-red.mjs" emit --feature demo --task T2 --tests tests/T2.test.js --files src/T2.js --command "node --test"', 'NIVEL: medio']) assert.ok(e.includes(parte), `falta ${parte}\n${e}`);
  assert.equal(p.git('status', '--porcelain'), '', 'los encargos no ensucian el árbol');
  assert.deepEqual(JSON.parse(readFileSync(join(r.workflow.args.carpeta, 'plan.json'), 'utf8')), r);
}));

test('construir: lo que no puede ir en paralelo queda afuera con su motivo', () => proyecto([
  tarea('A'), tarea('B', { files_to_create: ['./SRC/a.js'] }), tarea('C', { depends_on: ['A'] }), tarea('D', { locked: true }),
  tarea('E', { description: 'agregar el cobro con tarjeta' }), tarea('F', { files_to_modify: ['x.js', 'y.js'] }), tarea('G', { status: 'done' }),
  tarea('H', { files_to_modify: ['package.json'] }), tarea('I', { files_to_modify: ['package-lock.json'] }), tarea('J', { files_to_create: [], test_files: [] }),
  tarea('K', { depends_on: ['G'] }), tarea('L'), tarea('M'), tarea('mal id'),
], (p) => {
  // El gate 3 exige rondas EGM para la tarea de plata: se prueba aparte.
  p.poner('docs/tasks.json', readFileSync(join(p.d, 'docs/tasks.json'), 'utf8').replace('agregar el cobro con tarjeta', 'agregar otra cosa'));
  p.git('commit', '-qam', 'sin plata');
  const r = p.plan('construir', ...PROBAR);
  assert.deepEqual(r.workflow.args.items.map((i) => i.id), ['A', 'E', 'H', 'K']);
  assert.match(motivo(r, 'B'), /comparte archivos con A/u);
  assert.match(motivo(r, 'C'), /espera a A/u);
  assert.match(motivo(r, 'D'), /locked/u);
  assert.match(motivo(r, 'F'), /4 archivos.*partila/u);
  assert.equal(motivo(r, 'G'), undefined);
  assert.match(motivo(r, 'I'), /dependencias o migraciones.*H/u);
  assert.match(motivo(r, 'J'), /no writer paths/u);
  assert.match(motivo(r, 'L'), /próxima ola/u);
  assert.match(motivo(r, 'mal id'), /id/u);
}));

test('construir: riesgo y alto requisito van de a una, por la fase 7', () => proyecto([tarea('A', { description: 'agregar el cobro con tarjeta' })], (p) => {
  assert.match(p.correr('construir', ...PROBAR).stderr, /aprobaci|EGM/iu);
  const metricas = fileURLToPath(new URL('../scripts/metricas.mjs', import.meta.url));
  for (let n = 1; n <= 5; n++) assert.equal(spawnSync(process.execPath, [metricas, 'egm', '--pieza', 'plan-A', '--lectores', '2', '--ronda', String(n), '--altos', '0', '--medios', '0', '--bajos', '0'], { cwd: p.d }).status, 0);
  p.git('add', '-A'); p.git('commit', '-qm', 'rondas');
  const r = p.plan('construir', ...PROBAR);
  assert.equal(r.decision, 'nada');
  assert.match(motivo(r, 'A'), /riesgo.*fase 7/u);
}));

test('construir: nivel por área, por escalada y sin escalada posible', () => proyecto([
  tarea('A', { area: 'datos' }), tarea('B', { description: 'renombrar la clave', test_files: [], files_to_modify: ['z.js'] }), tarea('C'), tarea('D', { area: 'docs', description: 'actualizar el readme' }), tarea('E', { area: 'nada' }),
], (p) => {
  const f = join(p.d, '.ia-stack', 'falla.md');
  writeFileSync(f, 'FALLA\ncomando: x');
  p.git('add', '-A'); p.git('commit', '-qm', 'falla');
  const r = p.plan('construir', ...PROBAR, '--falla', `B:barato:${f}`, '--falla', `C:fuerte:${f}`);
  assert.deepEqual(r.workflow.args.items, [{ id: 'A', modelo: 'opus' }, { id: 'B', modelo: 'sonnet' }, { id: 'D', modelo: 'sonnet' }, { id: 'E', modelo: 'sonnet' }]);
  assert.match(motivo(r, 'C'), /preguntale a la persona/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'B.md'), 'utf8'), /FALLA\ncomando: x/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'B.md'), 'utf8'), /no lleva prueba propia/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /cada migración tiene vuelta atrás probada/u);
  assert.match(p.correr('construir', ...PROBAR, '--falla', 'B:raro:x').stderr, /--falla/u);
  assert.match(p.correr('construir', ...PROBAR, '--falla', 'B:barato:no-existe').stderr, /no-existe/u);
}));

test('construir: una tarea mecánica sin prueba va en el nivel barato', () => proyecto([tarea('A', { description: 'actualizar el readme', test_files: [], files_to_create: ['README.md'] })], (p) => {
  assert.equal(p.plan('construir', ...PROBAR).workflow.args.items[0].modelo, 'haiku');
}));

test('construir: --max, otro runner, encargo gigante y nada para hacer', () => proyecto([tarea('A'), tarea('B'), tarea('C', { goal: 'x'.repeat(20000) })], (p) => {
  const r = p.plan('construir', '--probar', 'pytest', '--max', '1');
  assert.deepEqual(r.workflow.args.items.map((i) => i.id), ['A']);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /verify-red\.mjs" check --test tests\/A\.test\.js --command "pytest"/u);
  assert.match(motivo(p.plan('construir', ...PROBAR), 'C'), /tokens/u);
  p.poner('docs/tasks.json', JSON.stringify({ feature: 'demo', tasks: [tarea('A', { status: 'done' })] }));
  p.git('commit', '-qam', 'todo hecho');
  assert.deepEqual(p.plan('construir', ...PROBAR), { decision: 'nada', motivo: 'no hay tareas listas para una ola', base: p.git('rev-parse', 'HEAD'), agentes_max: 0, workflow: null, integrar: [], al_final: [], afuera: [], siguiente: null });
}));

test('construir: una rama anterior sin integrar frena esa tarea, salvo que vuelva con su falla', () => proyecto([tarea('A')], (p) => {
  p.git('switch', '-qc', 'enjambre/00000000-A'); p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('switch', '-q', 'trabajo');
  assert.match(motivo(p.plan('construir', ...PROBAR), 'A'), /enjambre\/00000000-A.*integrala o borrala/u);
  writeFileSync(join(p.d, '..', 'falla-enjambre.md'), 'FALLA');
  assert.equal(p.plan('construir', ...PROBAR, '--falla', `A:medio:${join(p.d, '..', 'falla-enjambre.md')}`).workflow.args.items[0].modelo, 'opus');
  rmSync(join(p.d, '..', 'falla-enjambre.md'));
}));

test('frena antes de gastar: árbol sucio, sin rama, sin slug, sin agentes, fuera de git', () => {
  proyecto([tarea('A')], (p) => {
    p.poner('sucio.txt', 'x');
    assert.match(p.correr('construir', ...PROBAR).stderr, /árbol/u);
    rmSync(join(p.d, 'sucio.txt'));
    p.git('switch', '-q', '--detach');
    assert.match(p.correr('construir', ...PROBAR).stderr, /rama/u);
    p.git('switch', '-q', 'trabajo');
    writeFileSync(join(p.d, '.claude/agents/ia-constructor.md'), 'ajeno');
    p.git('commit', '-qam', 'ajeno');
    assert.match(p.correr('construir', ...PROBAR).stderr, /ia-constructor.*agentes\.mjs" instalar.*reabrí/su);
    p.poner('docs/tasks.json', '{');
    p.git('commit', '-qam', 'roto');
    assert.equal(p.correr('construir', ...PROBAR).status, 1);
  });
  proyecto([tarea('A')], (p) => assert.match(p.correr('construir', ...PROBAR).stderr, /slug/u), { slug: '<slug>' });
  proyecto([tarea('A')], (p) => { p.git('rm', '-q', '.ia-stack/ESTADO.md'); p.git('commit', '-qm', 'x'); assert.match(p.correr('construir', ...PROBAR).stderr, /slug/u); });
  proyecto([tarea('A')], (p) => assert.match(p.correr('construir', ...PROBAR).stderr, /ia-constructor/u), { conAgentes: false });
  const fuera = mkdtempSync(join(tmpdir(), 'enjambre-fuera-'));
  try { assert.match(spawnSync(process.execPath, [script, 'construir', ...PROBAR], { cwd: fuera, encoding: 'utf8' }).stderr, /repo git/u); } finally { rmSync(fuera, { recursive: true, force: true }); }
});

test('los comandos de integración impresos funcionan de verdad, uno por uno', { skip: !hayBash }, () => proyecto([tarea('A')], (p) => {
  const r = p.plan('construir', '--probar', 'node --test tests/');
  const [{ rama, comandos }] = r.integrar;
  const wt = join(p.d, '..', `wt-${r.workflow.args.carpeta.slice(-8)}`);
  try {
    p.git('worktree', 'add', '-q', '-b', rama, wt, r.base);
    mkdirSync(join(wt, 'src')); mkdirSync(join(wt, 'tests'));
    writeFileSync(join(wt, 'src/a.js'), 'export const a = 1;\n');
    writeFileSync(join(wt, 'tests/a.test.js'), "import test from 'node:test';\ntest('a', () => {});\n");
    const enWt = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...a], { cwd: wt }).status, 0);
    enWt('add', '-A'); enWt('commit', '-qm', 'A');
    const guion = ['set -e', 'export GIT_AUTHOR_NAME=x GIT_AUTHOR_EMAIL=x@example.com GIT_COMMITTER_NAME=x GIT_COMMITTER_EMAIL=x@example.com', ...comandos].join('\n').replaceAll('<wt>', wt.replaceAll('\\', '/')).replaceAll('node --test tests/', 'node --test tests/a.test.js');
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const s = spawnSync(process.platform === 'win32' ? gitBash : 'bash', ['-c', guion], { cwd: p.d, encoding: 'utf8', env });
    assert.equal(s.status, 0, s.stdout + s.stderr);
    assert.equal(p.git('log', '-1', '--format=%P').split(' ').length, 2, 'merge con dos padres: se puede revertir');
    assert.match(r.al_final[0], /revisar --base [0-9a-f]{40}$/u);
  } finally { p.git('worktree', 'remove', '--force', wt); }
}));

test('revisar: escribe los diffs en lotes, sin claves ni archivos privados', () => proyecto([tarea('A')], (p) => {
  const base = p.git('rev-parse', 'HEAD');
  assert.equal(p.plan('revisar', '--base', base).decision, 'nada');
  p.poner('src/uno.js', `const llave = 'ghp_${'a1B2c3D4e5'.repeat(4)}';\n`);
  p.poner('.env', 'CLAVE=1\n'); p.poner('package-lock.json', '{}'); p.poner('foto.png', Buffer.from([0, 1])); p.poner('con espacio ñ.js', 'x\n');
  p.git('add', '-A', '-f'); p.git('commit', '-qm', 'cambios');
  const r = p.plan('revisar', '--base', base);
  assert.deepEqual(r.workflow.args.items, [{ id: 'L1', modelo: 'opus' }]);
  assert.equal(r.workflow.args.modo, 'revisar');
  assert.equal(r.agentes_max, 2);
  const diff = readFileSync(join(r.workflow.args.carpeta, 'lote-1.diff'), 'utf8');
  assert.match(diff, /uno\.js[\s\S]*clave tapada/u);
  assert.match(diff, /con espacio ñ\.js/u);
  assert.doesNotMatch(diff, /ghp_|CLAVE/u);
  assert.match(motivo(r, '.env'), /claves/u);
  assert.match(motivo(r, 'package-lock.json'), /generado/u);
  assert.match(motivo(r, 'foto.png'), /binario/u);
  assert.equal(checkBrief(readFileSync(join(r.workflow.args.carpeta, 'L1.md'), 'utf8')).ok, true);
  assert.ok(existsSync(join(r.workflow.args.carpeta, 'control.md')));
}));

test('revisar: corta lo grande, toma 4 lotes y dice cómo seguir', () => proyecto([tarea('A')], (p) => {
  const base = p.git('rev-parse', 'HEAD');
  p.poner('src/a.js', `${'a\n'.repeat(1000)}${'m'.repeat(5000)}\n`);
  p.poner('src/grande.js', `${'x'.repeat(98)}\n`.repeat(3000));
  p.git('add', '-A'); p.git('commit', '-qm', 'grande');
  const r = p.plan('revisar', '--base', base);
  assert.equal(r.workflow.args.items.length, 4);
  assert.match(r.siguiente, /revisar --base [0-9a-f]{40} --desde 5$/u);
  assert.match(r.afuera.at(-1).motivo, /próxima tanda/u);
  for (let i = 1; i <= 4; i++) assert.ok(readFileSync(join(r.workflow.args.carpeta, `lote-${i}.diff`), 'utf8').length <= 61000);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'lote-1.diff'), 'utf8'), /línea cortada/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'lote-3.diff'), 'utf8'), /^diff --git a\/src\/grande\.js/u);
  const s = p.plan('revisar', '--base', base, '--desde', '5');
  assert.equal(s.siguiente, null);
  assert.equal(s.workflow.args.items[0].id, 'L5');
  assert.equal(p.plan('revisar', '--base', base, '--desde', '99').decision, 'nada');
  assert.match(p.correr('revisar', '--base', 'no-existe').stderr, /no-existe/u);
  const t = p.plan('revisar', '--base', 'todo');
  assert.match(readFileSync(join(t.workflow.args.carpeta, 'lote-1.diff'), 'utf8'), /tasks\.json/u, 'incluye lo del primer commit');
  assert.match(t.siguiente, /--base todo --desde 5$/u);
}));

test('uso incorrecto sale 2', () => proyecto([tarea('A')], (p) => {
  for (const a of [[], ['otra'], ['construir'], ['construir', '--probar'], ['construir', ...PROBAR, '--max', '5'], ['construir', ...PROBAR, '--base', 'x'], ['revisar'], ['revisar', '--base', 'HEAD', '--desde', '0'], ['construir', 'suelto', 'x']]) assert.equal(p.correr(...a).status, 2, a.join(' '));
}));
