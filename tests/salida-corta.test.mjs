// salida-corta: el comando corre igual, todo queda en disco y al contexto sólo llega lo que decide.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { ejecutable, main, resumir, tapar } from '../scripts/salida-corta.mjs';

const script = fileURLToPath(new URL('../scripts/salida-corta.mjs', import.meta.url));
const enCarpeta = (f) => { const d = mkdtempSync(join(tmpdir(), 'salida-')); try { return f(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const correr = (d, ...args) => spawnSync(process.execPath, [script, ...args], { cwd: d, encoding: 'utf8' });
const clave = `ghp_${'a1B2c3D4e5'.repeat(4)}`;

test('muestra el error con su traza y el final, y omite el ruido', () => {
  const ruido = Array.from({ length: 200 }, (_, i) => `✔ pasa ${i}`);
  const t = [...ruido.slice(0, 100), 'TypeError: x is undefined', '    at f (a.js:3:1)', '    at g (b.js:9:2)', ...ruido.slice(100), 'pass 200', 'fail 1'].join('\n');
  const r = resumir(t);
  assert.match(r.texto, /TypeError: x is undefined\n {4}at f \(a\.js:3:1\)\n {4}at g/u);
  assert.match(r.texto, /pass 200\nfail 1$/u);
  assert.match(r.texto, /… 100 líneas/u);
  assert.equal(r.total, 205);
  assert.ok(r.texto.length < 400, r.texto);
});

test('los contadores en cero no son errores y las repetidas se juntan', () => {
  const t = ['0 errors, 0 warnings', '# fail 0', ...Array(50).fill('ERROR: conexión rechazada'), ...Array.from({ length: 10 }, (_, i) => `ok ${i}`)].join('\n');
  const r = resumir(t);
  assert.match(r.texto, /ERROR: conexión rechazada {2}×50/u);
  assert.doesNotMatch(r.texto, /0 errors|# fail 0/u);
});

test('respeta el tope, dice que recortó y nunca pierde el final', () => {
  const t = [...Array.from({ length: 500 }, (_, i) => `Error: caso ${i} ${'x'.repeat(400)}`), 'fail 500'].join('\n');
  const r = resumir(t, 1000);
  assert.ok(r.texto.length <= 1100, String(r.texto.length));
  assert.equal(r.recortado, true);
  assert.match(r.texto, /Error: caso 0 /u);
  assert.match(r.texto, /fail 500$/u);
  assert.equal(resumir('').texto, '');
  assert.equal(resumir('hola\n').recortado, false);
});

test('tapa claves en lo que muestra y en lo que guarda, sin colores de terminal', () => {
  assert.equal(tapar(`token ${clave} fin`), 'token [clave tapada] fin');
  assert.equal(tapar('api_key="abcd1234efgh5678"'), 'api_key="[clave tapada]"');
  assert.equal(tapar('DB_PASSWORD=supersecreta99'), 'DB_PASSWORD=[clave tapada]');
  assert.equal(tapar('postgres://ana:clavelarga@host/db'), 'postgres://ana:[clave tapada]@host/db');
  assert.equal(tapar(`-----BEGIN PRIVATE${' '}KEY-----\nMIIE\n-----END PRIVATE${' '}KEY-----`), '[clave tapada]');
  assert.equal(tapar('\u001b[31mrojo\u001b[0m'), 'rojo');
  enCarpeta((d) => {
    const r = correr(d, '--', process.execPath, '-e', `for(let i=0;i<99;i++)console.log(${JSON.stringify(clave)}+i)`);
    assert.doesNotMatch(r.stdout, /ghp_/u);
    const dir = join(d, '.ia-stack', 'salidas');
    for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /ghp_/u);
  });
});

test('conserva el código de salida, guarda todo y no se versiona', () => enCarpeta((d) => {
  const r = correr(d, '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.log('línea '+i);console.error('Error: roto');process.exit(3)");
  assert.equal(r.status, 3);
  assert.match(r.stdout, /^salida 3 · .*100 líneas/u);
  assert.match(r.stdout, /Error: roto/u);
  const ruta = /\.ia-stack\/salidas\/\S+\.txt/u.exec(r.stdout)[0];
  assert.match(readFileSync(join(d, ruta), 'utf8'), /línea 50/u);
  assert.equal(readFileSync(join(d, '.ia-stack', 'salidas', '.gitignore'), 'utf8'), '*\n');
}));

test('si falla sin decir «error», muestra más cola', () => {
  const t = Array.from({ length: 200 }, (_, i) => `paso ${i}`).join('\n');
  assert.match(resumir(t, 2000, true).texto, /^… 170 líneas\npaso 170\n/u);
  assert.match(resumir(t).texto, /^… 194 líneas\npaso 194\n/u);
});

test('una salida corta va entera y sin archivo', () => enCarpeta((d) => {
  const r = correr(d, '--', process.execPath, '-e', "console.log('listo')");
  assert.equal(r.stdout, 'salida 0 · 1 línea\nlisto\n');
  assert.equal(existsSync(join(d, '.ia-stack')), false);
}));

test('guarda las últimas 20 y no borra archivos ajenos', () => enCarpeta((d) => {
  const dir = join(d, '.ia-stack', 'salidas');
  mkdirSync(dir, { recursive: true });
  for (let i = 10; i < 40; i++) writeFileSync(join(dir, `2020-01-01T00-00-${i}-000-node.txt`), '');
  writeFileSync(join(dir, 'mio.txt'), 'mío');
  correr(d, '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.log(i)");
  const quedan = readdirSync(dir);
  assert.equal(quedan.filter((f) => /^\d{4}-/u.test(f)).length, 20);
  assert.ok(quedan.includes('mio.txt'));
  assert.ok(!quedan.includes('2020-01-01T00-00-10-000-node.txt'));
}));

test('uso incorrecto sale 2; comando inexistente 127; sin shell', () => enCarpeta((d) => {
  assert.equal(correr(d).status, 2);
  assert.equal(correr(d, '--').status, 2);
  assert.equal(correr(d, '--tope', 'x', '--', 'node').status, 2);
  assert.equal(correr(d, '--tope', '100', '--', 'node').status, 2);
  const r = correr(d, '--', 'no-existe-este-comando');
  assert.equal(r.status, 127);
  assert.match(r.stderr, /no se pudo correr/u);
  assert.match(correr(d, '--', process.execPath, '-e', 'console.log(process.argv[1])', 'a && b').stdout, /a && b/u);
}));

test('npm y npx corren por node, sin .cmd; una señal da 1', () => {
  const [cmd, args] = ejecutable('npm', ['test'], { existe: () => true, node: '/n/node' });
  assert.equal(cmd, '/n/node');
  assert.match(args[0], /npm-cli\.js$/u);
  assert.equal(args[1], 'test');
  assert.match(ejecutable('npx', ['x'], { existe: () => true, node: '/n/node' })[1][0], /npx-cli\.js$/u);
  assert.deepEqual(ejecutable('npm', ['test'], { existe: () => false }), ['npm', ['test']]);
  assert.deepEqual(ejecutable('git', ['status']), ['git', ['status']]);
  const dicho = [];
  assert.equal(main(['--', 'x'], { lanzar: () => ({ status: null, signal: 'SIGKILL', stdout: '', stderr: '' }), escribir: (s) => dicho.push(s) }), 1);
  assert.match(dicho.join(''), /cortado por SIGKILL/u);
});

test('salida sin salto final, sólo de error, y con más errores que lugar', () => enCarpeta((d) => {
  assert.equal(correr(d, '--', process.execPath, '-e', "process.stdout.write('a')").stdout, 'salida 0 · 1 línea\na\n');
  const r = correr(d, '--tope', '500', '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.error('Error: '+i+'x'.repeat(200));process.exitCode=1");
  assert.match(r.stdout, /hay más errores ahí: leelo por rango/u);
}));
