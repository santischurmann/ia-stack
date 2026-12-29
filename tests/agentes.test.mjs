// agentes: subagentes propios con pocas herramientas. Arrancar uno común cuesta muchas veces más.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AGENTES, estadoDe, render } from '../scripts/agentes.mjs';

const script = fileURLToPath(new URL('../scripts/agentes.mjs', import.meta.url));
const contrato = JSON.parse(readFileSync(new URL('../contracts/model-routing.json', import.meta.url), 'utf8'));
const enCarpeta = (f) => { const d = mkdtempSync(join(tmpdir(), 'agentes-')); try { f(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const correr = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('modelo y esfuerzo salen del contrato; las herramientas están contadas y sin conectores', () => {
  assert.deepEqual(AGENTES.map((a) => a.nombre), ['ia-lector', 'ia-investigador', 'ia-constructor', 'ia-revisor']);
  for (const a of AGENTES) {
    const t = render(a);
    assert.match(t, new RegExp(`^model: ${contrato.niveles[a.nivel].modelo}$`, 'mu'));
    assert.match(t, /^effort: medium$/mu);
    assert.ok(a.tools.length <= 6 && a.tools.every((x) => /^[A-Z][A-Za-z]+$/u.test(x)), a.nombre);
    assert.ok(t.length < 1500, `${a.nombre}: ${t.length}`);
  }
  for (const n of ['ia-lector', 'ia-investigador', 'ia-revisor']) assert.ok(!AGENTES.find((a) => a.nombre === n).tools.some((x) => ['Edit', 'Write', 'Bash'].includes(x)), `${n} sólo lee`);
});

test('instala, es repetible, actualiza lo propio y no toca lo ajeno ni lo editado', () => enCarpeta((d) => {
  const dir = join(d, 'agents');
  assert.equal(correr('instalar', dir).status, 0);
  assert.equal(readdirSync(dir).length, 4);
  assert.match(correr('instalar', dir).stdout, /4 al día/u);
  const lector = join(dir, 'ia-lector.md');
  writeFileSync(lector, render({ ...AGENTES[0], cuerpo: ['versión anterior'] }).replaceAll('\n', '\r\n'));
  assert.equal(estadoDe(AGENTES[0], dir), 'viejo');
  assert.match(correr('instalar', dir).stdout, /1 instalado.*3 al día/u);
  assert.doesNotMatch(readFileSync(lector, 'utf8'), /versión anterior/u);
  const editado = `${readFileSync(lector, 'utf8')}mío\n`;
  writeFileSync(lector, editado);
  writeFileSync(join(dir, 'ia-revisor.md'), 'de otra persona');
  const r = correr('instalar', dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no se toca.*ia-lector\.md/u);
  assert.match(r.stdout, /no se toca.*ia-revisor\.md/u);
  assert.equal(readFileSync(lector, 'utf8'), editado);
  assert.equal(correr('check', dir).status, 1);
}));

test('check pasa recién instalado; falta o uso malo se dicen', () => enCarpeta((d) => {
  assert.equal(correr('check', d).status, 1);
  assert.equal(existsSync(join(d, 'ia-lector.md')), false);
  correr('instalar', d);
  assert.equal(correr('check', d).status, 0);
  assert.equal(correr('otra', d).status, 2);
  assert.equal(correr('instalar').status, 2);
}));
