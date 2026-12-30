// rastro: en qué se fueron los tokens de una sesión, sin mostrar nunca su contenido.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test, { after, before } from 'node:test';
import { slug } from '../scripts/medir-contexto.mjs';
import { claveDe, comando, comparar, mediana, peso } from '../scripts/rastro.mjs';

const script = fileURLToPath(new URL('../scripts/rastro.mjs', import.meta.url));
let home; let proyecto; let dir;
const correr = (...a) => spawnSync(process.execPath, [script, ...a, '--home', home, '--proyecto', proyecto], { encoding: 'utf8' });
const uso = (id, model, nuevos, escritos, leidos, salida) => ({ type: 'assistant', message: { id, model, content: [], usage: { input_tokens: nuevos, cache_creation_input_tokens: escritos, cache_read_input_tokens: leidos, output_tokens: salida } } });
const llamada = (id, name, input) => ({ type: 'assistant', message: { id: `m-${id}`, model: 'claude-opus', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } } });
const resultado = (id, texto) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: texto }] } });
const guardar = (nombre, filas) => writeFileSync(join(dir, `${nombre}.jsonl`), filas.map((f) => (typeof f === 'string' ? f : JSON.stringify(f))).join('\n'));

before(() => {
  home = mkdtempSync(join(tmpdir(), 'rastro-'));
  proyecto = join(home, 'app');
  dir = join(home, '.claude', 'projects', slug(proyecto));
  mkdirSync(join(dir, 'aaa', 'subagents'), { recursive: true });
  const grande = 'SECRETO'.repeat(4000);
  guardar('aaa', [
    uso('1', 'claude-opus', 10, 900, 90, 5), uso('1', 'claude-opus', 10, 900, 90, 50), // la misma respuesta escrita dos veces
    ...[1, 2, 3].flatMap((i) => [llamada(`r${i}`, 'Read', { file_path: join(proyecto, 'src', 'a.js') }), resultado(`r${i}`, 'x')]),
    llamada('g', 'Read', { file_path: join(home, 'privado', 'z.js') }), resultado('g', [{ type: 'text', text: grande }]),
    ...[1, 2].flatMap((i) => [llamada(`b${i}`, 'Bash', { command: 'npm test -- --clave=SECRETO' }), resultado(`b${i}`, grande)]),
    ...[3, 4].flatMap((i) => [llamada(`b${i}`, 'Bash', { command: 'cat x.js' }), resultado(`b${i}`, 'z'.repeat(3000))]),
    uso('s', '<synthetic>', 0, 0, 0, 0), uso('2', 'claude-haiku', 1, 0, 1000, 7), { type: 'user', message: { content: 'hola' } }, { type: 'otra' }, '{cortada',
  ]);
  writeFileSync(join(dir, 'aaa', 'subagents', 'agent-1.jsonl'), JSON.stringify(uso('9', 'claude-haiku', 100, 400, 0, 3)));
  mkdirSync(join(dir, 'aaa', 'subagents', 'workflows', 'wf_1'), { recursive: true });
  writeFileSync(join(dir, 'aaa', 'subagents', 'workflows', 'wf_1', 'agent-2.jsonl'), JSON.stringify(uso('8', 'claude-sonnet', 300, 0, 0, 2)));
  guardar('vacia', [{ type: 'user', message: { content: 'x' } }]);
});
after(() => rmSync(home, { recursive: true, force: true }));

test('cuenta cada respuesta una vez y separa por modelo y por subagentes', () => {
  const s = correr('sesiones').stdout;
  assert.match(s, /arranque 1\.000 \(incluye el primer mensaje\)/u);
  assert.match(s, /claude-opus: nuevos 10 · escritos 900 · releídos 90 · salida 50/u);
  assert.match(s, /claude-haiku: nuevos 101 · escritos 400 · releídos 1\.000 · salida 10/u);
  assert.match(s, /2 subagentes, arranque mediano 400/u);
  assert.match(s, /claude-sonnet: nuevos 300/u, 'los agentes de un workflow viven en una subcarpeta');
});

test('señala relecturas, lecturas enormes y comandos ruidosos, sin mostrar contenido ni rutas ajenas', () => {
  const s = correr('sesiones').stdout;
  assert.match(s, /releído ×3: src\/a\.js/u);
  assert.match(s, /lectura de 28\.000 caracteres: \(fuera del proyecto\)/u);
  assert.match(s, /ruidoso ×2 \(56\.000 caracteres\): npm test → corrélo con salida-corta/u);
  assert.match(s, /ruidoso ×2 \(6\.000 caracteres\): cat → buscá con mapa\.mjs/u);
  assert.doesNotMatch(s, /SECRETO|privado|clave|synthetic/u);
});

test('un formato que no reconoce se dice, no se informa como cero', () => {
  assert.match(correr('sesiones').stdout, /vacia: sin respuestas/u);
  guardar('cambiada', [{ type: 'assistant', message: { id: '1', model: 'claude-x', usage: { tokens_de_entrada: 5 } } }]);
  assert.match(correr('--ultimas', '50').stdout, /cambiada: formato no reconocido/u);
  const usage = { input_tokens: 5, cache_creation_input_tokens: 5, cache_read_input_tokens: 5, output_tokens: 5 };
  for (const campo of ['cache_read_input_tokens', 'cache_creation_input_tokens']) {
    guardar('cambiada', [{ type: 'assistant', message: { id: '1', model: 'claude-x', usage: { ...usage, [campo]: undefined } } }]);
    assert.match(correr('--ultimas', '50').stdout, /cambiada: formato no reconocido/u, campo);
  }
  guardar('cambiada', [{ type: 'respuesta', message: { id: '1', role: 'assistant', model: 'claude-x', usage } }]);
  assert.match(correr('--ultimas', '50').stdout, /cambiada: formato no reconocido/u, 'el tipo de fila cambió de nombre');
});

test('comando: a lo sumo programa y subcomando', () => {
  assert.equal(comando('cd /x/y && git log --all'), 'git log');
  assert.equal(comando('/usr/bin/node /srv/app/x.mjs'), 'node');
  assert.equal(comando('TOKEN=abc curl http://x'), 'curl');
  assert.equal(comando('cd /x/y\nls -la'), 'ls');
  for (const c of ['for f in a b; do cat $f; done', 'CLAVE123 --x', "$env:TOKEN = 'abc123'"]) assert.equal(comando(c), '(comando)');
  for (const c of ['$env:TOKEN="abc123"; npm test', "TOKEN='Bearer abc123' npm test", 'PASS="hola abc123" npm test']) assert.equal(comando(c), 'npm test');
  assert.equal(comando(''), '(comando)');
});

test('comparar: ahorro sólo si los rangos no se pisan', () => {
  assert.match(comparar([100, 110, 120], [50, 60, 70]), /mediano 110 → 60 .*\(-45 %\): indicio de ahorro/u);
  assert.match(comparar([50, 60, 70], [100, 110, 120]), /indicio de gasto mayor/u);
  assert.match(comparar([100, 110, 120], [90, 105, 130]), /no concluyente/u);
  assert.match(comparar([100, 110], [50, 60, 70]), /hacen falta 3 corridas/u);
  assert.equal(peso({ nuevos: 10, escritos: 100, hora: 0, releidos: 100, salida: 10 }, 'claude-opus-5-6'), 10 + 125 + 5 + 50);
  assert.equal(peso({ nuevos: 0, escritos: 100, hora: 100, releidos: 0, salida: 0 }, 'claude-opus-5-6'), 200);
  assert.equal(peso({ nuevos: 100, escritos: 0, hora: 0, releidos: 0, salida: 0 }, 'claude-sonnet-5-6'), 50);
  assert.equal(peso({ nuevos: 100 }, 'otro-modelo'), null);
  assert.equal(mediana([10, 20, 30, 40]), 25);
});

test('CLI comparar: pesa cada modelo por su precio y no compara lo que no conoce', () => {
  for (const n of ['a1', 'a2', 'a3']) guardar(n, [uso('1', 'claude-opus', 1000, 0, 0, 0)]);
  for (const n of ['d1', 'd2', 'd3']) guardar(n, [uso('1', 'claude-opus', 100, 0, 0, 0)]);
  guardar('h1', [uso('1', 'claude-haiku', 100, 0, 0, 0)]);
  const r = correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,d3');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /-90 %\): indicio de ahorro/u);
  for (const n of ['s1', 's2', 's3']) guardar(n, [uso('1', 'claude-sonnet', 1000, 0, 0, 0)]);
  assert.match(correr('comparar', '--antes', 'a1,a2,a3', '--despues', 's1,s2,s3').stdout, /-50 %\): indicio de ahorro/u);
  guardar('raro', [uso('1', 'modelo-nuevo', 100, 0, 0, 0)]);
  assert.match(correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,raro').stderr, /modelo-nuevo/u);
  assert.match(correr('comparar', '--antes', 'a1,a1,a1', '--despues', 'd1,d2,d3').stderr, /repetida/u);
  assert.match(correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,a1').stderr, /repetida/u);
  assert.equal(correr('comparar', '--antes', 'a1,a2', '--despues', 'd1,d2').status, 1);
  mkdirSync(join(dir, 'd3', 'subagents'), { recursive: true });
  writeFileSync(join(dir, 'd3', 'subagents', 'agent-1.jsonl'), JSON.stringify({ type: 'assistant', message: { id: 'q', model: 'm' } }));
  assert.match(correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,d3').stderr, /formato no reconocido/u, 'un subagente sin medir no es ahorro');
  assert.match(correr('comparar', '--antes', 'a1,a2,vacia', '--despues', 'd1,d2,d3').stderr, /vacia: sin respuestas/u);
  assert.equal(correr('comparar', '--antes', 'a1').status, 2);
  assert.equal(correr('comparar', '--antes', '../x', '--despues', 'd1').status, 2);
  assert.equal(correr('comparar', '--antes', 'falta', '--despues', 'd1').status, 1);
});

test('uso, sin sesiones y --ultimas', () => {
  assert.equal(correr('otra').status, 2);
  assert.equal(correr('--ultimas', 'x').status, 2);
  assert.equal(correr('sesiones', '--rara', '1').status, 2);
  assert.equal(correr('--ultimas', '1').stdout.match(/^SESIÓN/gmu).length, 1);
  const r = spawnSync(process.execPath, [script, '--home', home, '--proyecto', join(home, 'otro')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /sin registros/u);
  const solo = join(home, '.claude', 'projects', slug(join(home, 'solo')));
  mkdirSync(solo, { recursive: true });
  writeFileSync(join(solo, 'x.jsonl'), '{}');
  assert.equal(spawnSync(process.execPath, [script, '--home', home, '--proyecto', join(home, 'solo')]).status, 1, 'nada medido no es éxito');
});

test('tolera campos ausentes en un registro reconocible', () => {
  guardar('rara', [{ type: 'assistant', message: { id: '1', model: 'claude-x', usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'nadie' }, { type: 'tool_result', tool_use_id: 'i', content: [{ type: 'image' }] }] } }, llamada('i', 'Bash', {}), llamada('sin', 'Bash'), resultado('sin', 'x'.repeat(3000))]);
  mkdirSync(join(dir, 'rara', 'subagents'), { recursive: true });
  for (const n of [1, 2]) writeFileSync(join(dir, 'rara', 'subagents', `agent-${n}.jsonl`), JSON.stringify(uso('9', 'claude-x', 7, 0, 0, 0)));
  writeFileSync(join(dir, 'rara', 'subagents', 'agent-3.jsonl'), '{}');
  assert.equal(comando('git'), 'git');
  const s = correr('--ultimas', '50').stdout;
  assert.match(s, /SESIÓN rara · arranque 0/u);
  assert.match(s, /2 subagentes, arranque mediano 7/u);
});

test('relectura es el mismo rango, en el mismo contexto', () => {
  const leer = (id, extra) => [llamada(id, 'Read', { file_path: join(proyecto, 'b.js'), ...extra }), resultado(id, 'x')];
  guardar('rangos', [1, 2, 3].flatMap((i) => leer(`k${i}`, { offset: i * 100, limit: 100 })));
  mkdirSync(join(dir, 'rangos', 'subagents'), { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(join(dir, 'rangos', 'subagents', `agent-${n}.jsonl`), leer(`z${n}`, {}).map((f) => JSON.stringify(f)).join('\n'));
  assert.doesNotMatch(correr('--ultimas', '1').stdout, /releído ×/u);
});

test('si hay más de 8 avisos, dice cuántos quedaron afuera', () => {
  guardar('muchas', Array.from({ length: 10 }, (_, i) => [llamada(`w${i}`, 'Read', { file_path: join(proyecto, `f${i}.js`) }), resultado(`w${i}`, 'y'.repeat(21000))]).flat());
  assert.match(correr('--ultimas', '1').stdout, /… 2 más/u);
});

test('un solo subagente se nombra en singular', () => {
  guardar('uno', [uso('1', 'claude-opus', 1, 0, 0, 1)]);
  mkdirSync(join(dir, 'uno', 'subagents'), { recursive: true });
  writeFileSync(join(dir, 'uno', 'subagents', 'agent-1.jsonl'), JSON.stringify(uso('2', 'claude-opus', 5, 0, 0, 1)));
  assert.match(correr('--ultimas', '1').stdout, /1 subagente, arranque mediano 5/u);
});

test('releer tras editar, o por otras páginas, no es una fuga; lo de afuera cuenta sin su ruta; una salida enorme se avisa', () => {
  const leer = (id, extra) => [llamada(id, 'Read', { file_path: join(proyecto, 'b.js'), ...extra }), resultado(id, 'x')];
  guardar('cuaderno', [1, 2, 3].flatMap((i) => [llamada(`c${i}`, 'Read', { file_path: join(proyecto, 'n.ipynb') }), resultado(`c${i}`, 'z'.repeat(900)), llamada(`d${i}`, 'NotebookEdit', { notebook_path: join(proyecto, 'n.ipynb') }), resultado(`d${i}`, 'ok')]));
  assert.doesNotMatch(correr('sesiones').stdout, /releído ×3: n\.ipynb/u);
  guardar('editada', [1, 2, 3].flatMap((i) => [...leer(`e${i}`), llamada(`w${i}`, 'Edit', { file_path: join(proyecto, 'b.js') }), resultado(`w${i}`, 'ok')]));
  assert.doesNotMatch(correr('--ultimas', '1').stdout, /releído ×/u);
  guardar('paginas', ['1-5', '6-10', '11-15'].flatMap((pages, i) => leer(`p${i}`, { pages })));
  assert.doesNotMatch(correr('--ultimas', '1').stdout, /releído ×/u);
  guardar('afuera', [1, 2, 3].flatMap((i) => [llamada(`f${i}`, 'Read', { file_path: join(home, 'privado', 'q.js') }), resultado(`f${i}`, 'x')]));
  assert.match(correr('--ultimas', '1').stdout, /releído ×3: \(fuera del proyecto\) → puede que ya/u);
  guardar('enorme', [llamada('g1', 'Grep', { pattern: 'x' }), resultado('g1', 'y'.repeat(25000)), llamada('m1', 'mcp__cliente-privado__leer', {}), resultado('m1', 'y'.repeat(26000)), llamada('c1', 'Bash', { command: 'cat x' }), resultado('c1', 'y'.repeat(27000))]);
  const s = correr('--ultimas', '1').stdout;
  for (const parte of [/25\.000 caracteres\): Grep/u, /26\.000 caracteres\): \(herramienta externa\)/u, /27\.000 caracteres\): cat/u]) assert.match(s, parte);
  assert.doesNotMatch(s, /cliente-privado/u);
});

test('comparar dice la unidad y qué sesión no sirve; cada orden acepta sólo lo suyo', () => {
  for (const n of ['k1', 'k2', 'k3', 'k4', 'k5', 'k6']) guardar(n, [uso('1', 'claude-opus', 100, 0, 0, 0)]);
  assert.match(correr('comparar', '--antes', 'k1,k2,k3', '--despues', 'k4,k5,k6').stdout, /^peso mediano .*no son tokens/u);
  assert.match(correr('comparar', '--antes', 'k1,k2,vacia', '--despues', 'k4,k5,k6').stderr, /vacia: sin respuestas/u);
  assert.equal(correr('sesiones', '--antes', 'k1').status, 2);
  assert.equal(correr('comparar', '--antes', 'k1', '--despues', 'k2', '--ultimas', '3').status, 2);
});

test('saltea el cambio de carpeta y el «&» de PowerShell, y no aconseja correr lo que no reconoció', () => {
  assert.equal(comando('Set-Location C:/x; npm test'), 'npm test');
  assert.equal(comando('& "C:/x/node.exe" a.mjs'), 'node');
});

test('comparar acepta la lista con espacios después de las comas, que la consola parte', () => {
  assert.equal(correr('comparar', '--antes', 'k1', 'k2', 'k3', '--despues', 'k4', 'k5', 'k6').stdout, correr('comparar', '--antes', 'k1,k2,k3', '--despues', 'k4,k5,k6').stdout);
  assert.match(correr('comparar', '--antes', 'k1,', 'k2,', 'k3', '--despues', 'k4,', 'k5,', 'k6').stdout, /^peso mediano/u);
  assert.equal(correr('sesiones', '--ultimas', '3', '4').status, 2);
});

test('dice qué es lo que quedó sin medir', () => {
  guardar('zz-raro', [uso('1', 'claude-opus', 1, 1, 1, 1)]);
  mkdirSync(join(dir, 'zz-raro', 'subagents'), { recursive: true });
  writeFileSync(join(dir, 'zz-raro', 'subagents', 'agent-1.jsonl'), JSON.stringify({ type: 'assistant', message: { id: 'q', model: 'm' } }));
  assert.match(correr('sesiones', '--ultimas', '99').stdout, /1 subagente\(s\) sin medir: formato no reconocido/u);
});

test('en Windows, la misma ruta escrita con otras mayúsculas es el mismo archivo; en Linux no', () => {
  assert.equal(claveDe('C:\\Repo\\A.ts', 'win32'), claveDe('c:\\repo\\a.ts', 'win32'));
  assert.notEqual(claveDe('/repo/A.ts', 'linux'), claveDe('/repo/a.ts', 'linux'));
  const usar = (id, name, file_path) => [llamada(id, name, { file_path }), resultado(id, 'x')];
  const ruta = join(proyecto, 'src', 'Mezcla.js');
  guardar('mezcla', [usar('z1', 'Read', ruta), usar('z2', 'Read', ruta), usar('z3', 'Read', claveDe(ruta))].flat());
  assert.match(correr('--ultimas', '99').stdout, /releído ×3: src\/Mezcla\.js/u);
});

test('ronda 25 · un separador de línea Unicode dentro de un texto no parte la fila; sin salto final y con CRLF también se lee', () => {
  const usar = (id) => [llamada(id, 'Read', { file_path: join(proyecto, 'src', 'separador.js') }), resultado(id, 'uno\u2028dos\u2029'.repeat(3000))];
  const filas = [usar('u1'), usar('u2'), usar('u3')].flat().map((f) => JSON.stringify(f));
  assert.ok(filas[1].includes('\u2028'));
  writeFileSync(join(dir, 'separador.jsonl'), filas.join('\r\n'));
  assert.match(correr('--ultimas', '99').stdout, /lectura de 24\.000 caracteres: src\/separador\.js/u);
});
