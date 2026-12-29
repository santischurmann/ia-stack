// comprimir: el agente acorta un archivo de instrucciones; esto prueba que no se perdió nada que importe.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { perdidas } from '../scripts/comprimir.mjs';

const script = fileURLToPath(new URL('../scripts/comprimir.mjs', import.meta.url));
const ORIGINAL = '# Reglas\n\nEs muy importante que siempre recuerdes correr `npm test` antes de subir, y nunca uses --force en main.\nEl límite es de 60 segundos. Ver https://example.com/guia y src/app/main.js.\n\n```\nnpm ci\n```\n';
const CORTO = '# Reglas\n\nCorré `npm test` antes de subir. Nunca --force en main.\nLímite: 60 segundos. Ver https://example.com/guia y src/app/main.js.\n\n```\nnpm ci\n```\n';

test('una compresión fiel no pierde nada', () => assert.deepEqual(perdidas(ORIGINAL, CORTO), []));

test('detecta cada pérdida por separado', () => {
  const casos = [
    ['título', (t) => t.replace('# Reglas', '# Otra cosa'), /título/u],
    ['bloque de código', (t) => t.replace('npm ci', 'npm install'), /bloque de código/u],
    ['código en línea', (t) => t.replace('`npm test`', 'las pruebas'), /código: npm test/u],
    ['enlace', (t) => t.replace('/guia', ''), /enlace/u],
    ['número', (t) => t.replace('60 segundos', 'un minuto'), /número: 60/u],
    ['ruta', (t) => t.replace('src/app/main.js', 'el principal'), /ruta/u],
    ['opción', (t) => t.replace('--force', 'forzar'), /opción: --force/u],
    ['negación', (t) => t.replace('Nunca --force', '--force'), /negaciones: 1 → 0/u],
    ['más largo', (t) => t + 'x'.repeat(300), /no es más corto/u],
  ];
  for (const [nombre, romper, esperado] of casos) assert.match(perdidas(ORIGINAL, romper(CORTO)).join('\n'), esperado, nombre);
});

test('lo protegido queda igual y el final de línea del original se respeta', () => {
  const o = 'uno dos tres\n<!-- simplify-ignore-start -->\nes muy muy largo\n<!-- simplify-ignore-end -->\n';
  assert.deepEqual(perdidas(o, o.replace('uno dos tres', 'uno')), []);
  assert.match(perdidas(o, o.replace('muy muy', 'muy'))[0], /protegido/u);
  const d = mkdtempSync(join(tmpdir(), 'comprimir-crlf-'));
  try {
    writeFileSync(join(d, 'A.md'), 'uno dos\r\ntres\r\n');
    writeFileSync(join(d, 'B.md'), 'uno\ntres\n');
    assert.equal(spawnSync(process.execPath, [script, 'aplicar', 'A.md', 'B.md'], { cwd: d }).status, 0);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), 'uno\r\ntres\r\n');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('CLI: check informa; aplicar respalda antes de reemplazar y se niega si algo se perdió', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-'));
  const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });
  try {
    writeFileSync(join(d, 'A.md'), ORIGINAL);
    writeFileSync(join(d, 'B.md'), CORTO.replace('Nunca ', ''));
    assert.equal(correr('aplicar', 'A.md', 'B.md').status, 1);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), ORIGINAL);
    assert.equal(existsSync(join(d, '.ia-stack')), false);
    writeFileSync(join(d, 'B.md'), CORTO);
    const c = correr('check', 'A.md', 'B.md');
    assert.equal(c.status, 0);
    assert.match(c.stdout, /-\d+ %/u);
    assert.equal(correr('aplicar', 'A.md', 'B.md').status, 0);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), CORTO);
    const dir = join(d, '.ia-stack', 'archivo');
    assert.equal(readFileSync(join(dir, readdirSync(dir)[0]), 'utf8'), ORIGINAL);
    assert.equal(correr('otra').status, 2);
    assert.equal(correr('check', 'A.md').status, 2);
    assert.equal(correr('check', 'A.md', 'falta.md').status, 1);
    writeFileSync(join(d, '.env'), 'X=1');
    assert.match(correr('check', '.env', 'B.md').stderr, /no se comprime/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
