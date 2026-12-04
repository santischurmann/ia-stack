import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { medir, conectoresFuera, tokens } from '../scripts/medir-contexto.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'medir-contexto.mjs');

function fixture() {
  const raiz = mkdtempSync(join(tmpdir(), 'medir-ctx-'));
  const home = join(raiz, 'home');
  const proyecto = join(raiz, 'proyecto');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(proyecto, '.ia-stack'), { recursive: true });
  writeFileSync(join(home, '.claude', 'CLAUDE.md'), 'x'.repeat(4000));
  writeFileSync(join(proyecto, 'CLAUDE.md'), 'y'.repeat(400));
  writeFileSync(join(proyecto, '.mcp.json'), JSON.stringify({ mcpServers: { neon: {}, vercel: {}, notion: {} } }));
  writeFileSync(join(proyecto, '.ia-stack', 'conectores.json'), JSON.stringify({ permitidos: ['neon'] }));
  return { raiz, home, proyecto };
}

test('tokens estima 1 token cada 4 bytes, redondeando hacia arriba', () => {
  assert.equal(tokens(''), 0);
  assert.equal(tokens('abcde'), 2);
});

test('medir suma bloques por archivo y los ordena de mayor a menor', () => {
  const f = fixture();
  try {
    const r = medir({ home: f.home, proyecto: f.proyecto });
    assert.equal(r.bloques[0].nombre, 'CLAUDE.md global');
    assert.equal(r.bloques[0].tokens, 1000);
    assert.equal(r.bloques.find((b) => b.nombre === 'CLAUDE.md proyecto').tokens, 100);
    assert.equal(r.total, r.bloques.reduce((s, b) => s + b.tokens, 0));
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('medir ignora archivos que no existen', () => {
  const f = fixture();
  try {
    const r = medir({ home: join(f.raiz, 'no-existe'), proyecto: f.proyecto });
    assert.ok(!r.bloques.some((b) => b.nombre === 'CLAUDE.md global'));
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('conectoresFuera lista los prendidos que el contrato no permite', () => {
  assert.deepEqual(conectoresFuera(['neon', 'vercel', 'notion'], ['neon']), ['notion', 'vercel']);
  assert.deepEqual(conectoresFuera(['neon'], ['neon']), []);
});

test('CLI --check sale 1 y nombra los conectores fuera del contrato', () => {
  const f = fixture();
  try {
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /vercel/);
    assert.match(r.stdout, /notion/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('CLI sin contrato de conectores no falla y lo avisa', () => {
  const f = fixture();
  try {
    rmSync(join(f.proyecto, '.ia-stack', 'conectores.json'));
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /sin contrato/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('medir cuenta la memoria del proyecto y omite archivos vacíos', () => {
  const f = fixture();
  try {
    mkdirSync(join(f.proyecto, '.claude', 'memory'), { recursive: true });
    writeFileSync(join(f.proyecto, '.claude', 'memory', 'a.md'), 'z'.repeat(80));
    writeFileSync(join(f.proyecto, '.claude', 'memory', 'nota.txt'), 'no cuenta');
    writeFileSync(join(f.proyecto, 'AGENTS.md'), '');
    const r = medir({ home: f.home, proyecto: f.proyecto });
    assert.equal(r.bloques.find((b) => b.nombre === 'memoria del proyecto').tokens, 20);
    assert.ok(!r.bloques.some((b) => b.nombre === 'AGENTS.md proyecto'));
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('medir sin argumentos usa el home y la carpeta actual', () => {
  assert.ok(Number.isInteger(medir().total));
});

test('CLI: contrato cumplido sale 0; fuera del contrato sin --check avisa y sale 0', () => {
  const f = fixture();
  try {
    const sin = spawnSync(process.execPath, [script, '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(sin.status, 0);
    assert.match(sin.stdout, /fuera del contrato/);
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), JSON.stringify({ permitidos: ['neon', 'vercel', 'notion'] }));
    const ok = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /todos dentro/);
    rmSync(join(f.proyecto, '.mcp.json'));
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), '{}');
    const vacio = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(vacio.status, 0);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('CLI sin --proyecto ni --home mide la carpeta actual', () => {
  const f = fixture();
  try {
    const r = spawnSync(process.execPath, [script], { cwd: f.proyecto, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /TOTAL/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});
