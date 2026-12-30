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
  for (const parte of ['ARCHIVOS: src/T2.js, tests/T2.test.js', 'git switch -c enjambre/', 'npm ci', 'PORT=4101', 'pretooluse-red.mjs emit --feature demo --task T2 --tests tests/T2.test.js --files src/T2.js --command \'node --test\'', 'NIVEL: medio']) assert.ok(e.includes(parte), `falta ${parte}\n${e}`);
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
  writeFileSync(f, `FALLA\ncomando: x\nghp_${'a1B2c3D4e5'.repeat(4)}`);
  p.git('add', '-A'); p.git('commit', '-qm', 'falla');
  const r = p.plan('construir', ...PROBAR, '--falla', `B:barato:${f}`, '--falla', `C:fuerte:${f}`);
  assert.deepEqual(r.workflow.args.items, [{ id: 'A', modelo: 'opus' }, { id: 'B', modelo: 'sonnet' }, { id: 'D', modelo: 'sonnet' }, { id: 'E', modelo: 'sonnet' }]);
  assert.match(motivo(r, 'C'), /preguntale a la persona/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'B.md'), 'utf8'), /FALLA\ncomando: x/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'B.md'), 'utf8'), /no lleva prueba propia/u);
  assert.doesNotMatch(readFileSync(join(r.workflow.args.carpeta, 'B.md'), 'utf8'), /ghp_/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /cada migración tiene vuelta atrás probada/u);
  assert.equal(p.correr('construir', ...PROBAR, '--falla', 'B:raro:x').status, 2);
  assert.match(p.correr('construir', ...PROBAR, '--falla', `Z:medio:${f}`).stderr, /Z.*pendiente/u, 'un id mal escrito no se ignora');
  assert.match(p.correr('construir', ...PROBAR, '--falla', 'B:barato:no-existe').stderr, /no-existe/u);
}));

test('construir: una tarea mecánica sin prueba va en el nivel barato', () => proyecto([tarea('A', { description: 'actualizar el readme', test_files: [], files_to_create: ['README.md'] })], (p) => {
  assert.equal(p.plan('construir', ...PROBAR).workflow.args.items[0].modelo, 'haiku');
}));

test('construir: --max, otro runner, encargo gigante y nada para hacer', () => proyecto([tarea('A'), tarea('B'), tarea('C', { goal: 'x'.repeat(20000) })], (p) => {
  const r = p.plan('construir', '--probar', 'pytest', '--max', '1');
  assert.deepEqual(r.workflow.args.items.map((i) => i.id), ['A']);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /verify-red\.mjs check --test tests\/A\.test\.js --command pytest/u);
  assert.match(motivo(p.plan('construir', ...PROBAR), 'C'), /tokens/u);
  p.poner('docs/tasks.json', JSON.stringify({ feature: 'demo', tasks: [tarea('A', { status: 'done' })] }));
  p.git('commit', '-qam', 'todo hecho');
  assert.deepEqual(p.plan('construir', ...PROBAR), { decision: 'nada', motivo: 'todas las tareas están done: no queda nada por construir', base: p.git('rev-parse', 'HEAD'), agentes_max: 0, workflow: null, integrar: [], al_final: [], ayuda: [], afuera: [], siguiente: null });
}));

test('construir: una rama anterior sin integrar frena esa tarea, salvo que vuelva con su falla', () => proyecto([tarea('A')], (p) => {
  p.git('switch', '-qc', 'enjambre/00000000-A'); p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('switch', '-q', 'trabajo');
  assert.match(motivo(p.plan('construir', ...PROBAR), 'A'), /enjambre\/00000000-A.*integrala.*--falla/u);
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
    assert.match(p.correr('construir', ...PROBAR).stderr, /ia-constructor.*agentes\.mjs instalar.*reabrí/su);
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
  const r = p.plan('construir', '--probar', 'node --test tests/', '--preparar', 'node --version');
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
  assert.match(r.siguiente, /revisar --base [0-9a-f]{40} --desde 5 --hasta [0-9a-f]{40}$/u);
  assert.ok(r.ayuda.some((x) => x.startsWith('src/a.js') && /líneas muy largas/u.test(x)));
  assert.match(r.afuera.at(-1).motivo, /próxima tanda/u);
  for (let i = 1; i <= 4; i++) assert.ok(readFileSync(join(r.workflow.args.carpeta, `lote-${i}.diff`), 'utf8').length <= 61000);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'lote-1.diff'), 'utf8'), /línea cortada/u);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'lote-3.diff'), 'utf8'), /^diff --git a\/src\/grande\.js/u);
  const s = p.plan('revisar', '--base', base, '--desde', '5');
  assert.equal(s.siguiente, null);
  assert.equal(s.workflow.args.items[0].id, 'L5');
  assert.match(p.plan('revisar', '--base', base, '--desde', '99').motivo, /hay \d+ lote/u);
  assert.match(p.correr('revisar', '--base', 'no-existe').stderr, /no-existe/u);
  const t = p.plan('revisar', '--base', 'todo');
  assert.match(readFileSync(join(t.workflow.args.carpeta, 'lote-1.diff'), 'utf8'), /tasks\.json/u, 'incluye lo del primer commit');
  assert.match(t.siguiente, /--base todo --desde 5 --hasta [0-9a-f]{40}$/u);
}));

test('uso incorrecto sale 2', () => proyecto([tarea('A')], (p) => {
  for (const a of [[], ['otra'], ['construir'], ['construir', '--probar'], ['construir', ...PROBAR, '--max', '5'], ['construir', ...PROBAR, '--base', 'x'], ['revisar'], ['revisar', '--base', 'HEAD', '--desde', '0'], ['construir', 'suelto', 'x']]) assert.equal(p.correr(...a).status, 2, a.join(' '));
}));

test('construir: las rutas y la suite van escapadas, y una ruta con coma queda afuera', () => proyecto([
  tarea('A', { files_to_create: ['app/(shop)/$(x).js'], test_files: ["app/(shop)/it's.test.js"] }), tarea('B', { files_to_create: ['a,b.js'] }),
], (p) => {
  const r = p.plan('construir', '--probar', 'npm test -- -t "login"');
  const e = readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8');
  assert.ok(e.includes(`--test 'app/(shop)/it'\\''s.test.js' --command 'npm test -- -t "login"'`), e);
  assert.match(motivo(r, 'B'), /coma/u);
}));

test('construir: una opción de node no se pierde al registrar el rojo', () => proyecto([tarea('A')], (p) => {
  const r = p.plan('construir', '--probar', 'node --test --import tsx');
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /verify-red\.mjs check .*--command 'node --test --import tsx'/u);
}));

test('construir: lo que no cabe no ocupa el lugar de otra, y dos ids iguales salvo mayúsculas no van juntos', () => proyecto([
  tarea('A', { goal: 'x'.repeat(20000) }), tarea('B'), tarea('b', { files_to_create: ['src/otro.js'], test_files: ['tests/otro.test.js'] }), tarea('C'),
], (p) => {
  const r = p.plan('construir', ...PROBAR, '--max', '1');
  assert.deepEqual(r.workflow.args.items.map((i) => i.id), ['B']);
  assert.match(motivo(r, 'A'), /tokens/u);
  assert.match(motivo(r, 'b'), /mismo nombre que B/u);
  assert.ok(r.siguiente !== null);
  assert.match(r.ayuda.join('\n'), /git worktree list[\s\S]*git merge --abort[\s\S]*git revert -m 1 --no-edit HEAD/u);
}));

test('construir: una rama anterior ya integrada o vacía pide mirar antes de repetir', () => proyecto([tarea('A')], (p) => {
  p.git('branch', 'enjambre/00000000-A');
  assert.match(motivo(p.plan('construir', ...PROBAR), 'A'), /marcala done.*worktree/u);
}));

test('nada no deja carpetas vacías', () => proyecto([tarea('A', { locked: true })], (p) => {
  assert.equal(p.plan('construir', ...PROBAR).decision, 'nada');
  assert.equal(existsSync(join(p.d, '.ia-stack', 'enjambre')), false);
}));

test('revisar: cada ruta lleva su propio diff aunque un archivo cambie de tipo', () => proyecto([tarea('A')], (p) => {
  p.poner('a', 'texto\n'); p.git('add', '-A'); p.git('commit', '-qm', 'a');
  const base = p.git('rev-parse', 'HEAD');
  p.poner('b.env', 'UNICO_PRIVADO\n'); p.poner('z.txt', 'UNICO_VISIBLE\n'); p.poner('destino', 'z.txt');
  p.git('add', '-A', '-f');
  p.git('update-index', '--cacheinfo', `120000,${p.git('hash-object', '-w', 'destino')},a`);
  p.git('commit', '-qm', 'enlace'); p.git('config', 'core.symlinks', 'false'); p.git('checkout', '-q', '--', 'a');
  const r = p.plan('revisar', '--base', base);
  const d = readFileSync(join(r.workflow.args.carpeta, 'lote-1.diff'), 'utf8');
  assert.match(d, /UNICO_VISIBLE/u);
  assert.doesNotMatch(d, /UNICO_PRIVADO/u);
}));

test('revisar: todo privado no se informa como «sin cambios», y --hasta no deja revisar otro commit', () => proyecto([tarea('A')], (p) => {
  const base = p.git('rev-parse', 'HEAD');
  p.poner('.env', 'x'); p.git('add', '-A', '-f'); p.git('commit', '-qm', 'env');
  assert.match(p.plan('revisar', '--base', base).motivo, /quedó afuera/u);
  const hasta = p.git('rev-parse', 'HEAD');
  p.poner('nuevo.js', 'NUEVO\n'); p.git('add', '-A'); p.git('commit', '-qm', 'n');
  assert.match(p.correr('revisar', '--base', base, '--hasta', hasta).stderr, /otro commit/u);
  assert.equal(p.plan('revisar', '--base', base).decision, 'enjambre');
}));

test('construir: avisa que sigue otra ola con el comando exacto, sin las fallas ya usadas', () => proyecto([tarea('T1'), tarea('T2', { depends_on: ['T1'] }), tarea('T3', { status: 'in_progress' })], (p) => {
  p.poner('.ia-stack/enjambre/.gitignore', '*\n'); p.poner('.ia-stack/enjambre/f.log', 'rompe');
  const r = p.plan('construir', ...PROBAR, '--falla', 'T1:medio:.ia-stack/enjambre/f.log', '--max', '2');
  const sigue = r.siguiente;
  assert.match(sigue, /enjambre\.mjs construir --probar 'node --test' --max 2/u);
  assert.doesNotMatch(sigue, /--falla/u);
  assert.match(motivo(r, 'T3'), /in_progress/u);
  assert.ok(r.ayuda.some((a) => /no mergees/u.test(a) && /--falla/u.test(a)));
}));

test('construir: entre dos ramas viejas manda la que tiene trabajo; una rama «enjambre» frena antes de gastar', () => proyecto([tarea('A')], (p) => {
  p.git('branch', 'enjambre/00000000-A');
  p.git('switch', '-qc', 'enjambre/ffffffff-A'); p.poner('x.js', 'x'); p.git('add', '-A'); p.git('commit', '-qm', 'x'); p.git('switch', '-q', 'trabajo');
  assert.match(motivo(p.plan('construir', ...PROBAR), 'A'), /ffffffff-A quedó sin integrar.*git branch -m enjambre\/ffffffff-A guardado\//u);
  p.git('branch', '-m', 'enjambre/00000000-A', 'g1'); p.git('branch', '-m', 'enjambre/ffffffff-A', 'g2'); p.git('branch', 'enjambre');
  assert.match(p.correr('construir', ...PROBAR).stderr, /rama llamada enjambre/u);
}));

test('revisar: frena si la carpeta no está en ese commit o no hay historia común; lo binario queda afuera', () => proyecto([tarea('A')], (p) => {
  const base = p.git('rev-parse', 'HEAD');
  p.poner('.gitattributes', '*.sql -diff\n'); p.poner('t.sql', 'select 1;\n'); p.poner('largo.txt', `${'x'.repeat(2500)}\n`);
  p.git('add', '-A'); p.git('commit', '-qm', 'sql');
  const r = p.plan('revisar', '--base', base);
  assert.match(motivo(r, 't.sql'), /binario/u);
  assert.equal(motivo(r, 'largo.txt'), undefined);
  assert.ok(r.ayuda.some((a) => /largo\.txt/u.test(a)));
  assert.match(p.correr('revisar', '--base', base, '--hasta', base).stderr, /otro commit/u);
  p.git('switch', '-q', '--orphan', 'suelta'); p.git('commit', '-q', '--allow-empty', '-m', 'o'); p.git('switch', '-q', 'trabajo');
  assert.match(p.correr('revisar', '--base', 'suelta').stderr, /historia en común/u);
}));

test('los worktrees de Claude Code no cuentan como cambios sin commitear', () => proyecto([tarea('A')], (p) => {
  p.poner('.claude/worktrees/x/a.js', 'x');
  assert.equal(p.plan('construir', ...PROBAR).decision, 'enjambre');
}));

test('construir: no pisa archivos de una tarea en curso ni de una rama sin integrar', () => proyecto([
  tarea('B', { files_to_modify: ['src/comun.js'] }), tarea('A', { status: 'in_progress', files_to_modify: ['src/comun.js'] }), tarea('D', { files_to_modify: ['src/otro.js'] }), tarea('C', { files_to_modify: ['src/otro.js'] }), tarea('rota', { status: 'in_progress', files_to_create: ['../afuera'] }),
], (p) => {
  p.git('switch', '-qc', 'enjambre/ffffffff-C'); p.poner('x.js', 'x'); p.git('add', '-A'); p.git('commit', '-qm', 'x'); p.git('switch', '-q', 'trabajo');
  const r = p.plan('construir', ...PROBAR);
  assert.match(motivo(r, 'B'), /archivos con A/u);
  assert.match(motivo(r, 'D'), /archivos con C/u);
}));

test('la ayuda dice qué integrar según el estado, y las líneas largas sólo de esta tanda', () => proyecto([tarea('A')], (p) => {
  const c = p.plan('construir', ...PROBAR);
  assert.ok(c.ayuda.some((a) => /sólo las que volvieron en «hecho»/u.test(a)));
  assert.ok(c.ayuda.some((a) => /antes de lanzar/iu.test(a)));
  const base = p.git('rev-parse', 'HEAD');
  for (const n of ['a', 'b', 'c', 'd', 'e']) p.poner(`${n}.txt`, 'línea de relleno del lote\n'.repeat(1800));
  p.poner('z.txt', `${'x'.repeat(2500)}\n`); p.git('add', '-A'); p.git('commit', '-qm', 'g');
  const r = p.plan('revisar', '--base', base);
  assert.ok(r.siguiente);
  assert.ok(!r.ayuda.some((a) => a.startsWith('z.txt')));
}));

test('cada tarea dice con qué nivel corrió, y la ola siguiente va en su propio campo', () => proyecto([tarea('A'), tarea('B', { depends_on: ['A'] })], (p) => {
  const r = p.plan('construir', ...PROBAR);
  assert.deepEqual(r.integrar.map((i) => i.nivel), ['medio']);
  assert.match(r.siguiente, /enjambre\.mjs construir/u);
  assert.ok(!r.al_final.some((x) => / construir /u.test(x)), 'al_final no replanifica');
  assert.ok(r.ayuda.some((a) => /sin_respuesta.*la misma --falla/u.test(a)));
}));

test('revisar: un archivo que pasó a ser carpeta no mete lo privado de adentro', () => proyecto([tarea('A')], (p) => {
  p.poner('config', 'viejo\n'); p.git('add', '-A'); p.git('commit', '-qm', 'uno');
  const base = p.git('rev-parse', 'HEAD');
  p.git('rm', '-q', 'config'); p.poner('config/.env', 'VALOR=zzPrivado\n'); p.poner('config/a.js', 'const a = 1;\n'); p.git('add', '-A', '-f'); p.git('commit', '-qm', 'dos');
  const r = p.plan('revisar', '--base', base);
  assert.match(motivo(r, 'config'), /cambió entre archivo y carpeta/u);
  assert.doesNotMatch(readFileSync(join(r.workflow.args.carpeta, 'lote-1.diff'), 'utf8'), /zzPrivado/u);
}));

test('chocar con una tarea en curso no promete otra ola; revisar explica qué hacer con lo que nadie miró y el control tiene el diff', () => proyecto([
  tarea('B', { files_to_modify: ['src/comun.js'] }), tarea('A', { status: 'in_progress', files_to_modify: ['src/comun.js'] }), tarea('C'),
], (p) => {
  const c = p.plan('construir', ...PROBAR);
  assert.match(motivo(c, 'B'), /archivos con A.*cerrala primero/u);
  assert.equal(c.siguiente, null);
  const base = p.git('rev-parse', 'HEAD');
  p.poner('z.js', 'const z = 1;\n'); p.git('add', '-A'); p.git('commit', '-qm', 'z');
  const r = p.plan('revisar', '--base', base);
  assert.ok(r.ayuda.some((a) => /sin_revisar/u.test(a)));
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'control.md'), 'utf8'), /lote-<n>\.diff/u);
}));

test('una falla demasiado larga se explica como tal', () => proyecto([tarea('A')], (p) => {
  p.poner('.ia-stack/enjambre/larga.md', 'x'.repeat(20000)); p.poner('.ia-stack/enjambre/.gitignore', '*\n');
  const c = p.plan('construir', ...PROBAR, '--falla', 'A:medio:.ia-stack/enjambre/larga.md');
  assert.match(motivo(c, 'A'), /el archivo de --falla es muy largo/u);
}));

test('dos migraciones no van juntas aunque una ya esté en curso', () => proyecto([
  tarea('A', { status: 'in_progress', files_to_create: ['migrations/004_a.sql'] }), tarea('B', { files_to_create: ['migrations/004_b.sql'] }),
], (p) => assert.match(motivo(p.plan('construir', ...PROBAR), 'B'), /dependencias o migraciones, como A.*cerrala primero/u)));

test('un control que falla no deja la consola en la copia, y desde una rama de la ola no se planifica', () => proyecto([tarea('A'), tarea('B', { depends_on: ['A'] })], (p) => {
  const r = p.plan('construir', ...PROBAR);
  const { comandos, rama } = r.integrar[0];
  assert.ok(comandos.every((c) => !/^cd "<wt>"/u.test(c)));
  assert.ok(comandos.some((c) => /^\(cd "<wt>" && node .*verify-scope-diff\.mjs check .*\)$/u.test(c)));
  for (const c of [r.al_final[0], r.siguiente]) assert.match(c, /^cd \S.* && node /u);
  p.git('switch', '-qc', rama);
  assert.match(p.correr('construir', ...PROBAR).stderr, /rama de una ola/u);
}));

test('con todo hecho lo dice, y revisar avisa qué leer antes de tocar el código', () => proyecto([tarea('A', { status: 'done' })], (p) => {
  assert.match(p.plan('construir', ...PROBAR).motivo, /todas las tareas están done/u);
  const base = p.git('rev-parse', 'HEAD');
  p.poner('z.js', 'const z = 1;\n'); p.git('add', '-A'); p.git('commit', '-qm', 'z');
  const ayuda = p.plan('revisar', '--base', base).ayuda.join('\n');
  for (const re of [/no_revisado/u, /sin_verificar/u, /antes de tocar el código/u]) assert.match(ayuda, re);
}));

test('una carpeta que pasa a archivo también se avisa, y la falla se repite con ruta absoluta', () => proyecto([tarea('A'), tarea('B', { depends_on: ['A'] })], (p) => {
  p.poner('lib/x/uno.js', 'const uno = 1;\n'); p.git('add', '-A'); p.git('commit', '-qm', 'x');
  const base = p.git('rev-parse', 'HEAD');
  p.git('rm', '-rq', 'lib/x'); p.poner('lib/x', 'ahora archivo\n'); p.git('add', '-A'); p.git('commit', '-qm', 'y');
  assert.match(motivo(p.plan('revisar', '--base', base), 'lib/x'), /cambió entre archivo y carpeta/u);
  p.poner('.ia-stack/enjambre/.gitignore', '*\n'); p.poner('.ia-stack/enjambre/f.log', 'rompe');
  assert.match(p.plan('construir', ...PROBAR, '--falla', 'B:medio:.ia-stack/enjambre/f.log').siguiente, /--falla '?B:medio:(?:[A-Za-z]:|\/)/u);
}));

test('una tarea en curso mal escrita no libera los archivos que sí declara, ni frena a las demás', () => proyecto([
  tarea('A', { files_to_modify: ['src/comun.js'] }), { ...tarea('B', { status: 'in_progress', files_to_modify: ['src/Comun.js'] }), test_files: undefined }, tarea('C'),
], (p) => {
  const r = p.plan('construir', ...PROBAR);
  assert.match(motivo(r, 'A'), /archivos con B/u);
  assert.deepEqual(r.workflow.args.items.map((i) => i.id), ['C']);
}));

test('una tarea que sólo agrega pruebas no pide un rojo imposible, y se avisa que otras copias pueden ensuciar la suite', () => proyecto([tarea('A', { files_to_create: [], files_to_modify: [] })], (p) => {
  const r = p.plan('construir', ...PROBAR);
  const encargo = readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8');
  assert.doesNotMatch(encargo, /pretooluse-red|verify-red/u);
  assert.match(encargo, /sólo agrega pruebas/u);
  assert.ok(r.ayuda.some((a) => /\.claude\/worktrees/u.test(a) && /Vitest y Jest/u.test(a)));
  p.poner('suelto.js', 'x\n');
  assert.match(p.correr('revisar', '--base', 'HEAD').stderr, /no está en el diff/u);
}));

test('construir: una rama vieja sin commits igual reserva sus archivos, y un archivo sin seguimiento se ve aunque git esté configurado para ocultarlo', () => proyecto([
  tarea('A'), tarea('B', { files_to_modify: [], files_to_create: tarea('A').files_to_create, test_files: ['tests/b.test.js'] }),
], (p) => {
  p.git('branch', 'enjambre/00000000-A');
  assert.match(p.plan('construir', ...PROBAR).motivo, /no hay tareas listas/u);
  p.git('branch', '-m', 'enjambre/00000000-A', 'guardado/A');
  const r = p.plan('construir', ...PROBAR);
  assert.match(r.integrar[0].comandos[0], /git -C "<wt>" status --porcelain --untracked-files=normal/u);
  assert.match(r.al_final[2], /^git -c status\.showUntrackedFiles=normal worktree remove "<wt>"/u);
  p.git('config', 'status.showUntrackedFiles', 'no');
  p.poner('suelto.js', 'x\n');
  assert.match(p.correr('construir', ...PROBAR).stderr, /sin commitear/u);
}));

test('construir: una tarea que falló en el nivel fuerte espera a la persona y sigue reservando sus archivos', () => proyecto([
  tarea('A', { files_to_modify: ['src/comun.js'] }), tarea('B', { files_to_modify: ['src/comun.js'] }), tarea('C'),
], (p) => {
  const f = join(p.d, '.ia-stack', 'falla.md');
  writeFileSync(f, 'FALLA');
  p.git('add', '-A'); p.git('commit', '-qm', 'falla');
  const r = p.plan('construir', ...PROBAR, '--falla', `A:fuerte:${f}`);
  assert.match(motivo(r, 'A'), /preguntale a la persona/u);
  assert.match(motivo(r, 'B'), /archivos con A/u);
  assert.deepEqual(r.workflow.args.items.map((x) => x.id), ['C']);
  assert.ok(p.plan('construir', ...PROBAR, '--falla', `A:medio:${f}`).workflow.args.items.some((x) => x.id === 'A'));
}));

test('preparar y probar que entran a una subcarpeta no se pisan al integrar', { skip: !hayBash }, () => proyecto([tarea('A')], (p) => {
  p.poner('web/listo.txt', 'x'); p.git('add', '-A'); p.git('commit', '-qm', 'web');
  const r = p.plan('construir', '--preparar', 'cd web && test -f listo.txt', '--probar', 'cd web && test -f listo.txt');
  const { comandos } = r.integrar[0];
  const despues = comandos.slice(comandos.findIndex((c) => c.startsWith('git merge --no-ff')) + 1);
  const s = spawnSync(process.platform === 'win32' ? gitBash : 'bash', ['-c', ['set -e', ...despues].join('\n')], { cwd: p.d, encoding: 'utf8' });
  assert.equal(s.status, 0, s.stderr);
  assert.match(readFileSync(join(r.workflow.args.carpeta, 'A.md'), 'utf8'), /Cada comando se corre desde la raíz de tu copia/u);
}));

test('ronda 27 · un `depends_on` que no es una lista deja afuera esa tarea, no corta la ola', () => proyecto([tarea('A'), tarea('B', { depends_on: 'A' }), tarea('C', { depends_on: null })], (p) => {
  const r = p.plan('construir', ...PROBAR);
  assert.deepEqual(r.integrar.map((i) => i.id), ['A']);
  for (const id of ['B', 'C']) assert.match(r.afuera.find((a) => a.id === id).motivo, /depends_on.*lista/u);
}));
