// Regla fija «ronda de brainstormings + EGM» (13-11-2026): siempre nivel fuerte (Opus),
// 5 pasos en orden, EGM de 5 rondas o más, y enrutamiento por falla barato -> medio -> fuerte.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const contrato = JSON.parse(leer('contracts/model-routing.json'));

test('el rol ronda_brainstorm_egm es de nivel fuerte, es decir Opus', () => {
  const rol = contrato.roles.ronda_brainstorm_egm;
  assert.ok(rol, 'falta el rol ronda_brainstorm_egm');
  assert.equal(rol.nivel, 'fuerte');
  assert.equal(contrato.niveles[rol.nivel].modelo, 'opus');
});

test('la ronda de brainstormings tiene 5 pasos en el orden fijado', () => {
  const r = contrato.rondas;
  assert.ok(r, 'falta contrato.rondas');
  assert.equal(r.nivel, 'fuerte');
  assert.deepEqual(r.brainstorming.pasos, ['brainstorming', 'adversarial', 'brainstorming', 'adversarial', 'brainstorming final']);
});

test('EGM: mínimo 5 rondas, sin máximo, sigue hasta una ronda limpia', () => {
  const e = contrato.rondas.egm;
  assert.equal(e.minimo, 5);
  assert.equal(e.maximo, undefined);
  assert.match(e.hasta, /limpia/u);
  assert.equal(contrato.rondas.excepcion_a, 'el_modelo_mas_barato');
});

test('el enrutamiento por falla pasa de barato a medio y de medio a fuerte con la falla exacta', () => {
  const f = contrato.escalada.por_falla;
  assert.ok(f, 'falta escalada.por_falla');
  assert.deepEqual(f, { barato: 'medio', medio: 'fuerte' });
  assert.match(contrato.escalada.pasa_la_falla, /comando, la salida, archivo:línea/u);
});

test('la skill, la fase 5 y SKILL.md nombran la ronda', () => {
  assert.match(leer('skills/brainstorm-egm.md'), /ronda de brainstormings/iu);
  assert.match(leer('skills/brainstorm-egm.md'), /mínimo 5/iu);
  assert.match(leer('phases/05-spec.md'), /ronda de brainstormings/iu);
  assert.match(leer('SKILL.md'), /ronda de brainstormings/iu);
});

const FASES_RONDA = ['02-caio', '04-marca', '05-spec', '07-build', '08-publicar'];

test('el contrato dice en qué fases va la ronda, y cada fase lo nombra', () => {
  const f = contrato.rondas.fases;
  assert.deepEqual(Object.keys(f), FASES_RONDA);
  for (const fase of FASES_RONDA) {
    assert.ok(f[fase].cuando && f[fase].que, fase);
    const texto = leer(`phases/${fase}.md`);
    assert.match(texto, /ronda/iu, `${fase} no nombra la ronda`);
    assert.ok(texto.includes('skills/brainstorm-egm.md'), fase);
  }
});

test('chico no corre rondas; la tarea de alto requisito sí, una por tarea', () => {
  assert.match(contrato.rondas.chico, /^no corre, salvo .*alto requisito.*publicar.*protocolo/u);
  assert.match(contrato.rondas.fases['07-build'].cuando, /alto_requisito/u);
});

test('las skills son nativas: ninguna fase ni skill depende de un plugin externo', () => {
  for (const rel of ['SKILL.md', ...FASES_RONDA.map((f) => `phases/${f}.md`), 'skills/brainstorm-egm.md']) {
    assert.ok(!/\b(egm|caveman|superpowers|graphify):[a-z]/iu.test(leer(rel)), rel);
  }
  assert.match(leer('skills/brainstorm-egm.md'), /nativ/iu);
});

test('la versión es 3.7.0 en SKILL.md, README y CHANGELOG, y la entrada de 3.5.2 sigue', () => {
  assert.match(leer('SKILL.md'), /\*\*Versión:\*\* 3\.7\.0 · 29-12-2026 · /u);
  assert.match(leer('README.md'), /Versión \*\*3\.7\.0\*\*/u);
  assert.match(leer('CHANGELOG.md'), /^# Cambios\r?\n\r?\n## \[3\.7\.0\] - 29-12-2026/u);
  assert.match(leer('CHANGELOG.md'), /^## \[3\.5\.2\] - 07-12-2026/mu);
  for (const s of ['arranque', 'aprobar', 'contraste', 'leccion', 'metricas', 'radar-stack', 'verify-ci-push', 'tamano']) {
    assert.match(leer(`scripts/${s}.mjs`).split('\n')[1], /IA Stack 3\.7\.0/u, s);
  }
});

test('fase 5 · la spec corre la ronda completa: sin tope de 2 rondas ni lectores baratos', () => {
  const t = readFileSync(new URL('../phases/05-spec.md', import.meta.url), 'utf8');
  assert.ok(!/M[aá]ximo 2 rondas/iu.test(t), 'sigue diciendo «Máximo 2 rondas»');
  assert.ok(!/ronda 2 quedan altos/u.test(t), 'sigue cerrando en la ronda 2');
  assert.ok(t.includes('--pieza spec'));
  assert.ok(!/Lectores EGM: barato/u.test(t), 'sigue nombrando lectores baratos');
  assert.match(t, /No hay máximo de rondas/u);
  assert.doesNotMatch(t, /aceptar con los hallazgos/u);
});

test('fase 8 · EGM sobre lo que se publica con su pieza, sin reemplazar al revisor', () => {
  const t = leer('phases/08-publicar.md');
  assert.ok(t.includes('--pieza publicar'));
  assert.ok(t.includes('no reemplaza al revisor'));
});

test('skill · plantilla única de los 5 pasos, en el orden del contrato', () => {
  const t = leer('skills/brainstorm-egm.md');
  assert.ok(!t.includes('pedida por la persona'), 'la ronda corre sola en las fases, no sólo a pedido');
  for (const campo of ['paso:', 'entrada:', 'entrega:']) assert.ok(t.includes(campo), `falta ${campo}`);
  const pasos = contrato.rondas.brainstorming.pasos;
  const lineas = t.split(/\r?\n/u).filter((l) => /^paso: \d /u.test(l.trim())).map((l) => l.trim());
  assert.deepEqual(lineas, pasos.map((nombre, i) => `paso: ${i + 1} ${nombre}`));
  assert.match(t, /piezas simples/iu, 'el tope de 2 rondas queda sólo para las piezas simples');
  assert.match(t, /limpia/iu);
});
