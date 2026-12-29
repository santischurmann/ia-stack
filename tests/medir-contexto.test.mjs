import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { medir, conectoresFuera, tokens, slug } from '../scripts/medir-contexto.mjs';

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
    // Un contrato sin «permitidos» es inválido aunque no haya .mcp.json (EGM3).
    const vacio = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(vacio.status, 1);
    assert.match(vacio.stdout, /contrato inválido/);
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

test('P1: contrato con permitidos no-array es inválido y --check sale 1', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), JSON.stringify({ permitidos: 'neon,vercel,notion' }));
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /contrato inválido/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('P1: JSON roto da mensaje claro; con --check sale 1, sin --check 0', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.mcp.json'), '{');
    const c = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(c.status, 1);
    assert.match(c.stdout, /JSON inválido/);
    assert.doesNotMatch(c.stderr, /SyntaxError/);
    const s = spawnSync(process.execPath, [script, '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(s.status, 0);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('P1: un directorio llamado x.md en memory no rompe la medición', () => {
  const f = fixture();
  try {
    mkdirSync(join(f.proyecto, '.claude', 'memory', 'x.md'), { recursive: true });
    assert.ok(Number.isInteger(medir({ home: f.home, proyecto: f.proyecto }).total));
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('P1: cuenta CLAUDE.local.md y .claude/CLAUDE.md del proyecto', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, 'CLAUDE.local.md'), 'l'.repeat(40));
    mkdirSync(join(f.proyecto, '.claude'), { recursive: true });
    writeFileSync(join(f.proyecto, '.claude', 'CLAUDE.md'), 'c'.repeat(80));
    const r = medir({ home: f.home, proyecto: f.proyecto });
    assert.equal(r.bloques.find((b) => b.nombre === 'CLAUDE.local.md').tokens, 10);
    assert.equal(r.bloques.find((b) => b.nombre === '.claude/CLAUDE.md proyecto').tokens, 20);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('P1: flag sin valor sale 1', () => {
  const r = spawnSync(process.execPath, [script, '--proyecto', '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /falta el valor de --proyecto/);
});

test('P1: contrato inválido sin --check avisa y sale 0', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), JSON.stringify({ permitidos: 'neon' }));
    const r = spawnSync(process.execPath, [script, '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /contrato inválido/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('guarda de main: importado con argv[1] inexistente no ejecuta main', () => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(script).href)}); console.log('ok')`, 'no-existe'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^ok/);
});

test('EGM1: mide la memoria automática en ~/.claude/projects/<slug>/memory', () => {
  const f = fixture();
  try {
    const mem = join(f.home, '.claude', 'projects', slug(f.proyecto), 'memory');
    mkdirSync(mem, { recursive: true });
    writeFileSync(join(mem, 'MEMORY.md'), 'm'.repeat(40));
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === 'memoria automática').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM1: slug reemplaza todo lo no alfanumérico por guiones', () => {
  assert.equal(slug(String.raw`D:\proyectos\mi app`), 'D--proyectos-mi-app');
});

test('EGM1: suma los imports @archivo de CLAUDE.md y .claude/rules/*.md', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, 'CLAUDE.md'), 'ver @docs/extra.md y @falta.md');
    mkdirSync(join(f.proyecto, 'docs'));
    writeFileSync(join(f.proyecto, 'docs', 'extra.md'), 'e'.repeat(400));
    mkdirSync(join(f.proyecto, '.claude', 'rules'), { recursive: true });
    writeFileSync(join(f.proyecto, '.claude', 'rules', 'r.md'), 'r'.repeat(80));
    const r = medir({ home: f.home, proyecto: f.proyecto });
    assert.equal(r.bloques.find((b) => b.nombre === 'imports @ de CLAUDE.md').tokens, 100);
    assert.equal(r.bloques.find((b) => b.nombre === '.claude/rules').tokens, 20);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM1: sin .mcp.json dice «sin conectores declarados»', () => {
  const f = fixture();
  try {
    rmSync(join(f.proyecto, '.mcp.json'));
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /sin conectores declarados/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM1: opción desconocida sale 1', () => {
  const r = spawnSync(process.execPath, [script, '--chek'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /opción desconocida: --chek/);
});

test('EGM1: .mcp.json sin mcpServers y contrato con lista vacía: todos dentro, exit 0', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.mcp.json'), '{}');
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), '{"permitidos":[]}');
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /todos dentro/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

for (const [nombre, contrato, mcp] of [
  ['contrato sin «permitidos»', '{}', { mcpServers: { neon: {} } }],
  ['contrato null', 'null', { mcpServers: { neon: {} } }],
  ['mcpServers como lista', JSON.stringify({ permitidos: ['0'] }), { mcpServers: ['neon'] }],
]) {
  test(`EGM2: ${nombre} es inválido y --check sale 1`, () => {
    const f = fixture();
    try {
      writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), contrato);
      writeFileSync(join(f.proyecto, '.mcp.json'), JSON.stringify(mcp));
      const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stdout, /inválid/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
  });
}

test('EGM2: import @~/ruta se resuelve contra el home', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, 'CLAUDE.md'), '@~/extra.md');
    writeFileSync(join(f.home, 'extra.md'), 'h'.repeat(40));
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === 'imports @ de CLAUDE.md').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM2: un symlink roto .md en memory no rompe la medición', (t) => {
  const f = fixture();
  try {
    const mem = join(f.proyecto, '.claude', 'memory');
    mkdirSync(mem, { recursive: true });
    try { symlinkSync(join(f.raiz, 'no-existe.md'), join(mem, 'roto.md')); } catch { t.skip('sin permiso para symlinks'); return; }
    assert.ok(Number.isInteger(medir({ home: f.home, proyecto: f.proyecto }).total));
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM2: mcpServers como texto sin --check avisa y sale 0', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.mcp.json'), JSON.stringify({ mcpServers: 'neon' }));
    const r = spawnSync(process.execPath, [script, '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /mcpServers.*debe ser un objeto/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

for (const valor of ['null', '[]', '3', '"x"']) {
  test(`EGM3: .mcp.json con ${valor} es inválido: --check sale 1 sin stack`, () => {
    const f = fixture();
    try {
      writeFileSync(join(f.proyecto, '.mcp.json'), valor);
      const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stdout, /\.mcp\.json inválido/);
      assert.doesNotMatch(r.stderr, /TypeError/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
  });
}

test('EGM3: contrato mal formado falla con --check aunque no haya .mcp.json', () => {
  const f = fixture();
  try {
    rmSync(join(f.proyecto, '.mcp.json'));
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), '[]');
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /contrato inválido/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM3: los @ruta dentro de bloques de código o `comillas` no cuentan como imports', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, 'reglas'), 'a'.repeat(40));
    writeFileSync(join(f.proyecto, 'CLAUDE.md'), '@reglas\n```\n@reglas\n```\nver `@reglas`');
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === 'imports @ de CLAUDE.md').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM3: argumento suelto sin -- sale 1', () => {
  const r = spawnSync(process.execPath, [script, 'C:/algo'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /argumento suelto: C:\/algo/);
});

test('EGM4: un JSON con BOM (Bloc de notas) se lee bien', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, '.ia-stack', 'conectores.json'), '﻿' + JSON.stringify({ permitidos: ['neon', 'vercel', 'notion'] }));
    const r = spawnSync(process.execPath, [script, '--check', '--home', f.home, '--proyecto', f.proyecto], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /todos dentro/);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM4: la memoria automática cuenta sólo MEMORY.md (lo demás se lee bajo demanda)', () => {
  const f = fixture();
  try {
    const mem = join(f.home, '.claude', 'projects', slug(f.proyecto), 'memory');
    mkdirSync(mem, { recursive: true });
    writeFileSync(join(mem, 'MEMORY.md'), 'm'.repeat(40));
    writeFileSync(join(mem, 'otra.md'), 'o'.repeat(4000));
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === 'memoria automática').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM4: un import de un archivo que ya es bloque propio no se cuenta dos veces; la puntuación final no rompe el import', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.proyecto, 'AGENTS.md'), 'g'.repeat(40));
    writeFileSync(join(f.proyecto, 'reglas'), 'r'.repeat(40));
    writeFileSync(join(f.proyecto, 'CLAUDE.md'), 'ver @AGENTS.md y @reglas,');
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === 'imports @ de CLAUDE.md').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('EGM4: .claude/rules cuenta también .MD en mayúsculas', () => {
  const f = fixture();
  try {
    mkdirSync(join(f.proyecto, '.claude', 'rules'), { recursive: true });
    writeFileSync(join(f.proyecto, '.claude', 'rules', 'A.MD'), 'a'.repeat(40));
    assert.equal(medir({ home: f.home, proyecto: f.proyecto }).bloques.find((b) => b.nombre === '.claude/rules').tokens, 10);
  } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('avisa lo que encarece o ensucia el arranque: instrucciones largas, invisibles y skills repetidas', () => {
  const home = mkdtempSync(join(tmpdir(), 'medir-avisos-'));
  const proyecto = join(home, 'app');
  const correr = () => spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/medir-contexto.mjs', import.meta.url)), '--home', home, '--proyecto', proyecto], { encoding: 'utf8' }).stdout;
  try {
    for (const base of [home, proyecto]) {
      mkdirSync(join(base, '.claude', 'skills', 'comun'), { recursive: true });
      writeFileSync(join(base, '.claude', 'skills', 'comun', 'SKILL.md'), 'x');
    }
    writeFileSync(join(proyecto, 'CLAUDE.md'), 'corto\n');
    assert.doesNotMatch(correr(), /líneas|invisibles/u);
    assert.match(correr(), /AVISO: la skill «comun» está en el proyecto y en la global/u);
    writeFileSync(join(proyecto, 'CLAUDE.md'), `${'regla\n'.repeat(201)}oculto${String.fromCharCode(0x200b)}\n`);
    const s = correr();
    assert.match(s, /AVISO: CLAUDE\.md proyecto tiene 202 líneas.*comprimir\.mjs/u);
    assert.match(s, /AVISO: CLAUDE\.md proyecto tiene caracteres invisibles/u);
    assert.deepEqual(medir({ home, proyecto: home }).avisos, []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
