// atajos: el libro de deuda de los atajos que se tomaron a propósito.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { atajosEn } from '../scripts/atajos.mjs';

const script = fileURLToPath(new URL('../scripts/atajos.mjs', import.meta.url));
const M = 'atajo'; // partido para que este archivo no sea su propio hallazgo

test('lee límite y disparador en cada estilo de comentario, y marca el que no dice cuándo', () => {
  const t = [`x = 1 # ${M}: lista en memoria, pasar a base si supera 10.000`, `// ${M}: sin reintentos`, `/* shortcut: one tenant, when a second signs up */`, `<!-- ${M}: texto fijo, traducir si hay otro idioma -->`, `const s = 'un ${M}: que no es comentario'`, '-- ponytail: full scan, add index over 1M rows', `; ${M}: coma sola,`].join('\n');
  assert.deepEqual(atajosEn('a.py', t), [
    { archivo: 'a.py', linea: 1, limite: 'lista en memoria', cuando: 'pasar a base si supera 10.000' },
    { archivo: 'a.py', linea: 2, limite: 'sin reintentos', cuando: null },
    { archivo: 'a.py', linea: 3, limite: 'one tenant', cuando: 'when a second signs up' },
    { archivo: 'a.py', linea: 4, limite: 'texto fijo', cuando: 'traducir si hay otro idioma' },
    { archivo: 'a.py', linea: 6, limite: 'full scan', cuando: 'add index over 1M rows' },
    { archivo: 'a.py', linea: 7, limite: 'coma sola', cuando: null },
  ]);
});

test('CLI: lista, cuenta, y con --check frena si alguno no dice cuándo', () => {
  const d = mkdtempSync(join(tmpdir(), 'atajos-'));
  const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });
  try {
    assert.equal(correr().status, 1, 'fuera de git');
    spawnSync('git', ['init', '-q'], { cwd: d });
    assert.match(correr().stdout, /Sin atajos/u);
    writeFileSync(join(d, 'a.js'), `// ${M}: uno solo, cuando haya dos\n// ${M}: a secas\n`);
    writeFileSync(join(d, '.gitignore'), 'b.js\n');
    writeFileSync(join(d, 'b.js'), `// ${M}: ignorado\n`);
    writeFileSync(join(d, 'c.bin'), Buffer.from([0, 1, 2]));
    const r = correr();
    assert.equal(r.status, 0);
    assert.match(r.stdout, /a\.js:1 · uno solo · mejorar: cuando haya dos/u);
    assert.match(r.stdout, /a\.js:2 · a secas · SIN CUÁNDO/u);
    assert.match(r.stdout, /2 atajos, 1 sin cuándo/u);
    assert.equal(correr('--check').status, 1);
    assert.equal(correr('--otra').status, 2);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
