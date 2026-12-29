// rastro: en qué se fueron los tokens de una sesión, sin mostrar nunca su contenido.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test, { after, before } from 'node:test';
import { slug } from '../scripts/medir-contexto.mjs';
import { comando, comparar, peso } from '../scripts/rastro.mjs';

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
  guardar('vacia', [{ type: 'user', message: { content: 'x' } }]);
});
after(() => rmSync(home, { recursive: true, force: true }));

test('cuenta cada respuesta una vez y separa por modelo y por subagentes', () => {
  const s = correr('sesiones').stdout;
  assert.match(s, /arranque 1\.000/u);
  assert.match(s, /claude-opus: nuevos 10 · escritos 900 · releídos 90 · salida 50/u);
  assert.match(s, /claude-haiku: nuevos 101 · escritos 400 · releídos 1\.000 · salida 10/u);
  assert.match(s, /1 subagente, arranque mediano 500/u);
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
  assert.match(correr('sesiones').stdout, /vacia: formato no reconocido/u);
});

test('comando: a lo sumo programa y subcomando', () => {
  assert.equal(comando('cd /x/y && git log --all'), 'git log');
  assert.equal(comando('/usr/bin/node /home/ana/x.mjs'), 'node');
  assert.equal(comando('TOKEN=abc curl http://x'), 'curl');
  assert.equal(comando('cd /x/y\nls -la'), 'ls');
  assert.equal(comando('for f in a b; do cat $f; done'), 'for');
  assert.equal(comando(''), '(comando)');
});

test('comparar: ahorro sólo si los rangos no se pisan', () => {
  assert.match(comparar([100, 110, 120], [50, 60, 70]), /mediana 110 → 60 \(-45 %\): indicio de ahorro/u);
  assert.match(comparar([50, 60, 70], [100, 110, 120]), /indicio de gasto mayor/u);
  assert.match(comparar([100, 110, 120], [90, 105, 130]), /no concluyente/u);
  assert.match(comparar([100, 110], [50, 60, 70]), /hacen falta 3 corridas/u);
  assert.equal(peso({ nuevos: 10, escritos: 100, releidos: 100, salida: 10 }), 10 + 125 + 10 + 50);
});

test('CLI comparar: exige los mismos modelos en los dos lados', () => {
  for (const n of ['a1', 'a2', 'a3']) guardar(n, [uso('1', 'claude-opus', 1000, 0, 0, 0)]);
  for (const n of ['d1', 'd2', 'd3']) guardar(n, [uso('1', 'claude-opus', 100, 0, 0, 0)]);
  guardar('h1', [uso('1', 'claude-haiku', 100, 0, 0, 0)]);
  const r = correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,d3');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /-90 %\): indicio de ahorro/u);
  assert.match(correr('comparar', '--antes', 'a1,a2,a3', '--despues', 'd1,d2,h1').stderr, /modelos distintos/u);
  assert.match(correr('comparar', '--antes', 'a1,a2,vacia', '--despues', 'd1,d2,d3').stderr, /formato no reconocido/u);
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
});

test('tolera campos ausentes en un registro reconocible', () => {
  guardar('rara', [{ type: 'assistant', message: { id: '1', model: 'claude-x', usage: {} } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'nadie' }, { type: 'tool_result', tool_use_id: 'i', content: [{ type: 'image' }] }] } }, llamada('i', 'Bash', {}), llamada('sin', 'Bash'), resultado('sin', 'x'.repeat(3000))]);
  mkdirSync(join(dir, 'rara', 'subagents'), { recursive: true });
  for (const n of [1, 2]) writeFileSync(join(dir, 'rara', 'subagents', `agent-${n}.jsonl`), JSON.stringify(uso('9', 'claude-x', 7, 0, 0, 0)));
  writeFileSync(join(dir, 'rara', 'subagents', 'agent-3.jsonl'), '{}');
  assert.equal(comando('git'), 'git');
  const s = correr('--ultimas', '50').stdout;
  assert.match(s, /SESIÓN rara · arranque 0/u);
  assert.match(s, /2 subagentes, arranque mediano 7/u);
});
