// verify-egm-convergencia — la revisión EGM de una pieza convergió antes de seguir (gate 3).
// Dos regímenes según la pieza (listas en contracts/model-routing.json, `rondas.egm`):
// - simple (`preview`): chico pasa sin registro; medio 2 lectores, grande 4; sin mínimo de rondas.
// - ronda (`spec`, `plan-<id>`, `publicar`, `protocolo`): 5 rondas contiguas o más.
// En los dos se sigue hasta una ronda con 0 altos, 0 medios y 0 bajos: no hay máximo ni forma de saltearlo.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { LECTORES_MINIMOS, checkConvergencia, leerMetricas, regimenDe } from '../scripts/verify-egm-convergencia.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const gate = join(repoRoot, 'scripts', 'verify-egm-convergencia.mjs');

function run(args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8', env });
  assert.equal(r.error, undefined, `no pudo lanzar: ${r.error?.message}`);
  return { status: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

// ---- Régimen simple (pieza `preview`): sin mínimo de rondas ----
const L = (ronda, altos, extra = {}) => ({ tipo: 'egm', ts: '2026-11-10T14:35:00.000Z', pieza: 'preview', lectores: 4, ronda, altos, medios: 0, bajos: 0, ...extra });

test('lectores mínimos · chico 2 (cuando se pide), medio 2, grande 4', () => {
  assert.deepEqual(LECTORES_MINIMOS, { chico: 2, medio: 2, grande: 4 });
});

test('chico · pasa sin ningún registro', () => {
  assert.equal(checkConvergencia([], 'preview', 'chico').ok, true);
});

test('simple · sin registro: grande no pasa; medio sí, porque las guías no lo piden', () => {
  assert.deepEqual(checkConvergencia([], 'preview', 'medio'), { ok: true, rondas: 0 });
  assert.match(checkConvergencia([L(1, 0, { pieza: 'otra' })], 'preview', 'grande').reason, /sin rondas/);
});

test('simple · converge sólo cuando la última ronda no deja ningún hallazgo', () => {
  assert.equal(checkConvergencia([L(1, 2), L(2, 0)], 'preview', 'grande').ok, true);
  assert.equal(checkConvergencia([L(1, 0)], 'preview', 'grande').ok, true);
  assert.match(checkConvergencia([L(1, 2), L(2, 1)], 'preview', 'grande').reason, /la ronda 2 no es limpia \(1 altos, 0 medios, 0 bajos\)/);
  assert.match(checkConvergencia([L(1, 0, { medios: 1 })], 'preview', 'grande').reason, /no es limpia/);
  assert.match(checkConvergencia([L(1, 0, { bajos: 1 })], 'preview', 'grande').reason, /no es limpia/);
  for (const campo of ['altos', 'medios', 'bajos']) assert.match(checkConvergencia([L(1, 0, { [campo]: undefined })], 'preview', 'grande').reason, new RegExp(`registro inválido: ${campo}`));
});

test('lectores · medio exige 2 y grande 4 en cada ronda', () => {
  assert.equal(checkConvergencia([L(1, 0, { lectores: 2 })], 'preview', 'medio').ok, true);
  assert.match(checkConvergencia([L(1, 0, { lectores: 1 })], 'preview', 'medio').reason, /lectores/);
  assert.match(checkConvergencia([L(1, 1, { lectores: 4 }), L(2, 0, { lectores: 3 })], 'preview', 'grande').reason, /lectores/);
});

test('simple · no hay máximo de rondas, y decide_persona ya no aprueba una ronda sucia', () => {
  assert.equal(checkConvergencia([L(1, 2), L(2, 1), L(3, 0)], 'preview', 'grande').ok, true);
  assert.match(checkConvergencia([L(1, 2), L(2, 1), L(3, 1, { decide_persona: true })], 'preview', 'grande').reason, /no es limpia/);
});

test('sólo cuentan las líneas egm de la pieza pedida', () => {
  const mezcla = [{ tipo: 'bloque', fase: 5 }, L(1, 3, { pieza: 'otra' }), L(1, 0)];
  assert.equal(checkConvergencia(mezcla, 'preview', 'grande').ok, true);
});

test('CLI · converge sale 0, no converge sale 1, sin archivo sale 1 salvo chico, mal uso sale 2', () => {
  const root = mkdtempSync(join(tmpdir(), 'ia-egm-'));
  try {
    mkdirSync(join(root, '.ia-stack'));
    let r = run(['check', '--pieza', 'preview', '--tamano', 'chico', '--proyecto', root]);
    assert.equal(r.status, 0, r.output);
    r = run(['check', '--pieza', 'preview', '--tamano', 'grande', '--proyecto', root]);
    assert.equal(r.status, 1, r.output);
    assert.match(r.output, /REJECTED/);
    const jsonl = join(root, '.ia-stack', 'metricas.jsonl');
    writeFileSync(jsonl, `${[L(1, 2), L(2, 0)].map((x) => JSON.stringify(x)).join('\n')}\n`);
    r = run(['check', '--pieza', 'preview', '--tamano', 'grande', '--proyecto', root]);
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /OK: preview convergió en 2 rondas/);
    writeFileSync(jsonl, `${JSON.stringify(L(1, 1))}\n`);
    assert.equal(run(['check', '--pieza', 'preview', '--tamano', 'medio', '--proyecto', root]).status, 1);
    writeFileSync(jsonl, '{\n');
    r = run(['check', '--pieza', 'preview', '--tamano', 'medio', '--proyecto', root]);
    assert.equal(r.status, 1);
    assert.match(r.output, /metricas inválidas: línea 1/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  for (const args of [[], ['otro'], ['check'], ['check', '--pieza', 'a'], ['check', '--pieza', 'a', '--tamano', 'enorme'], ['check', '--pieza', 'spec', '--tamano', 'constructor']]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.output, /usage:/i);
  }
});

// ---- Régimen ronda ----
const EGM = { minimo: 5, piezas: ['spec', 'plan-*', 'publicar', 'protocolo'], piezas_simples: ['preview'] };
const R = (ronda, h = [0, 0, 0], extra = {}) => ({ tipo: 'egm', pieza: 'spec', lectores: 4, ronda, altos: h[0], medios: h[1], bajos: h[2], ...extra });
const serie = (n, ultima = [0, 0, 0], extra = {}) => Array.from({ length: n }, (_, i) => (i === n - 1 ? R(i + 1, ultima, extra) : R(i + 1, [1, 2, 3])));
const de = (pieza, filas) => filas.map((f) => ({ ...f, pieza }));

test('regimenDe · listas del contrato, comparación exacta, plan- exige id', () => {
  for (const p of ['spec', 'plan-T01', 'publicar', 'protocolo']) assert.equal(regimenDe(p, EGM), 'ronda', p);
  assert.equal(regimenDe('preview', EGM), 'simple');
  for (const p of ['Spec', 'plan_T01', 'plan-', 'plan-*', 'otra', '']) assert.equal(regimenDe(p, EGM), null, p);
});

test('ronda · pieza desconocida falla y nunca cae en el régimen simple', () => {
  for (const p of ['Spec', 'plan_T01', 'plan-']) assert.match(checkConvergencia([L(1, 0, { pieza: p })], p, 'grande').reason, /pieza desconocida/);
});

test('contrato sin listas falla nombrando lo que falta, para cualquier pieza', () => {
  assert.equal(checkConvergencia([], 'spec', 'grande', null).reason, 'contrato sin rondas.egm');
  assert.equal(checkConvergencia([], 'spec', 'grande', { ...EGM, piezas: undefined }).reason, 'contrato sin rondas.egm.piezas');
  assert.equal(checkConvergencia([], 'preview', 'grande', { ...EGM, piezas_simples: 'preview' }).reason, 'contrato sin rondas.egm.piezas_simples');
  assert.equal(checkConvergencia([], 'spec', 'grande', { ...EGM, piezas: ['spec', 7] }).reason, 'contrato sin rondas.egm.piezas');
  assert.equal(checkConvergencia([], 'spec', 'grande', { ...EGM, piezas_simples: [null] }).reason, 'contrato sin rondas.egm.piezas_simples');
});

test('contrato sin minimo entero (>= 1) falla nombrando el campo', () => {
  for (const minimo of [undefined, 0, '5']) assert.equal(checkConvergencia([], 'spec', 'grande', { ...EGM, minimo }).reason, 'contrato sin rondas.egm.minimo');
});

test('ronda · un contador que no es entero >= 0 es registro inválido, en cualquier ronda de la serie', () => {
  assert.match(checkConvergencia(serie(5, [0, 0, 0], { altos: 'x' }), 'spec', 'grande').reason, /^registro inválido: altos «x»$/u);
  assert.match(checkConvergencia(serie(5, [0, 0, 0], { medios: undefined }), 'spec', 'grande').reason, /^registro inválido: medios «undefined»$/u);
  assert.match(checkConvergencia(serie(5, [0, 0, 0], { bajos: -1 }), 'spec', 'grande').reason, /^registro inválido: bajos «-1»$/u);
  const medio = serie(5);
  medio[1] = R(2, [1, 1.5, 0]);
  assert.match(checkConvergencia(medio, 'spec', 'grande').reason, /^registro inválido: medios «1\.5»$/u);
});

test('lectores que no es entero >= 0 es registro inválido, en los dos regímenes', () => {
  for (const [malo, texto] of [['4', '4'], [2.5, '2\\.5'], [undefined, 'undefined'], [-4, '-4']]) {
    const esperado = new RegExp(`^registro inválido: lectores «${texto}»$`, 'u');
    assert.match(checkConvergencia(serie(5).map((f) => ({ ...f, lectores: malo })), 'spec', 'grande').reason, esperado);
    assert.match(checkConvergencia([L(1, 0, { lectores: malo })], 'preview', 'grande').reason, esperado);
  }
  assert.equal(checkConvergencia([L(1, 0, { lectores: '4' })], 'preview', 'chico').ok, false, 'con registro, chico se mira igual que los demás');
  const orden = serie(5, [0, 0, 0], { lectores: 'x', altos: 'y' });
  assert.match(checkConvergencia(orden, 'spec', 'grande').reason, /^registro inválido: lectores «x»$/u, 'lectores va antes que los contadores');
});

test('ronda · la regla de rondas se mira en toda la serie antes que los contadores', () => {
  assert.match(checkConvergencia([R(1, [0, 0, 0], { altos: 'x' }), R(3)], 'spec', 'grande').reason, /^rondas no contiguas: se esperaba 2 y vino 3$/u);
});

test('ronda · mínimo 5: 4 limpias falla, 5 con la quinta limpia pasa', () => {
  assert.match(checkConvergencia(serie(4), 'spec', 'grande').reason, /4 rondas: el mínimo es 5/);
  const r = checkConvergencia(serie(5), 'spec', 'grande');
  assert.equal(r.ok, true);
  assert.equal(r.rondas, 5);
  assert.match(checkConvergencia(de('protocolo', serie(2)), 'protocolo', 'medio').reason, /2 rondas: el mínimo es 5/);
});

test('ronda · limpia = 0 hallazgos aplicados de cualquier severidad', () => {
  assert.match(checkConvergencia(serie(5, [0, 0, 1]), 'spec', 'grande').reason, /la ronda 5 no es limpia \(0 altos, 0 medios, 1 bajos\): resolvelos y corré la 6$/);
  assert.equal(checkConvergencia([...serie(5, [0, 0, 1]), R(6)], 'spec', 'grande').ok, true);
});

test('ronda · cada ronda exige el mínimo de lectores; chico exige 2', () => {
  const pobre = serie(5);
  pobre[2] = R(3, [1, 0, 0], { lectores: 1 });
  assert.match(checkConvergencia(pobre, 'spec', 'medio').reason, /ronda 3: 1 lectores y se exigen 2/);
  assert.match(checkConvergencia(serie(5).map((f) => ({ ...f, lectores: 2 })), 'spec', 'grande').reason, /se exigen 4/);
  const plan = (lectores) => de('plan-T01', serie(5)).map((f) => ({ ...f, lectores }));
  assert.match(checkConvergencia(plan(1), 'plan-T01', 'chico').reason, /1 lectores y se exigen 2/);
  assert.equal(checkConvergencia(plan(2), 'plan-T01', 'chico').ok, true);
  assert.match(checkConvergencia(plan(2), 'plan-T01', 'enorme').reason, /tamaño inválido/);
  assert.match(checkConvergencia([], 'spec', 'enorme').reason, /tamaño inválido/);
  for (const heredado of ['toString', 'constructor', 'valueOf']) assert.equal(checkConvergencia([], 'preview', heredado).reason, `tamaño inválido «${heredado}»`);
});

test('ronda · rondas contiguas desde 1 y campo ronda entero', () => {
  assert.match(checkConvergencia([R(1), R(2), R(4)], 'spec', 'grande').reason, /rondas no contiguas: se esperaba 3 y vino 4/);
  assert.match(checkConvergencia([R(2), R(3)], 'spec', 'grande').reason, /rondas no contiguas: se esperaba 1 y vino 2/);
  for (const mala of [0, '1', '2', 1.5, null]) {
    assert.match(checkConvergencia([R(1), R(mala)], 'spec', 'grande').reason, /registro inválido: ronda/, String(mala));
  }
});

test('ronda · sin máximo: se sigue hasta una limpia, y decide_persona ya no aprueba una sucia', () => {
  for (const n of [10, 11, 25]) assert.equal(checkConvergencia(serie(n), 'spec', 'grande').ok, true, String(n));
  for (const h of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    assert.match(checkConvergencia(serie(10, h, { decide_persona: true }), 'spec', 'grande').reason, /la ronda 10 no es limpia .*: resolvelos y corré la 11$/);
  }
});

test('ronda · sólo cuenta la última serie (desde el último ronda: 1)', () => {
  assert.equal(checkConvergencia([R(1, [3, 0, 0]), R(2, [1, 0, 0]), R(3, [1, 0, 0]), ...serie(5)], 'spec', 'grande').ok, true);
  assert.match(checkConvergencia([...serie(5), R(1, [1, 0, 0])], 'spec', 'grande').reason, /1 rondas: el mínimo es 5/);
});

test('ronda · otra pieza intercalada no corta la serie; pieza en las dos listas va al régimen ronda', () => {
  const mezcla = serie(5).flatMap((f) => [f, R(1, [9, 9, 9], { pieza: 'publicar' })]);
  assert.equal(checkConvergencia(mezcla, 'spec', 'grande').ok, true);
  assert.equal(regimenDe('spec', { ...EGM, piezas_simples: ['preview', 'spec'] }), 'ronda');
});

test('ronda · spec en chico pasa sólo sin registros; con registro se comprueba', () => {
  assert.equal(checkConvergencia([R(3, [9, 9, 9])], 'spec', 'chico').ok, false);
  assert.deepEqual(checkConvergencia([], 'spec', 'chico'), { ok: true, rondas: 0 }, 'la regla 0 va antes que «sin rondas»');
  assert.match(checkConvergencia([], 'spec', 'medio').reason, /sin rondas EGM registradas para «spec»/);
  assert.match(checkConvergencia([], 'publicar', 'chico').reason, /sin rondas EGM registradas para «publicar»/);
});

test('el contrato real trae las dos listas y el gate 3 sigue protegido', () => {
  const egm = JSON.parse(readFileSync(join(repoRoot, 'contracts', 'model-routing.json'), 'utf8')).rondas.egm;
  assert.deepEqual(egm.piezas, ['spec', 'plan-*', 'publicar', 'protocolo', 'pedido-*']);
  assert.deepEqual(egm.piezas_simples, ['preview']);
  const g3 = JSON.parse(readFileSync(join(repoRoot, 'contracts', 'gates.json'), 'utf8')).gates.find((g) => g.n === 3);
  assert.equal(g3.protegido, true);
  assert.match(g3.nombre, /ronda o simple/);
});

test('leerMetricas · ausente da [], saltea líneas vacías, línea rota lanza con su número', () => {
  const root = mkdtempSync(join(tmpdir(), 'ia-egm-'));
  try {
    const ruta = join(root, 'metricas.jsonl');
    assert.deepEqual(leerMetricas(ruta), []);
    writeFileSync(ruta, `${JSON.stringify(R(1))}\r\n\n  \n${JSON.stringify(R(2))}\n`);
    assert.equal(leerMetricas(ruta).length, 2);
    writeFileSync(ruta, `${JSON.stringify(R(1))}\r\n\n  \n{rota\n`);
    assert.throws(() => leerMetricas(ruta), /metricas inválidas: línea 4/);
    writeFileSync(ruta, `﻿${JSON.stringify(R(1))}\n`);
    assert.deepEqual(leerMetricas(ruta), [R(1)], 'un BOM al principio no rompe la línea 1');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('CLI · régimen ronda: 5 con la quinta limpia sale 0; 4 sale 1; una sucia sale 1 aunque sea la décima; la 11 limpia sale 0; pieza desconocida sale 1', () => {
  const root = mkdtempSync(join(tmpdir(), 'ia-egm-'));
  try {
    mkdirSync(join(root, '.ia-stack'));
    const jsonl = join(root, '.ia-stack', 'metricas.jsonl');
    const escribir = (filas) => writeFileSync(jsonl, `${filas.map((x) => JSON.stringify(x)).join('\n')}\n`);
    const check = (pieza, tamano) => run(['check', '--pieza', pieza, '--tamano', tamano, '--proyecto', root]);
    escribir(serie(5).map((f) => ({ ...f, lectores: 2 })));
    let r = check('spec', 'medio');
    assert.equal(r.status, 0, r.output);
    assert.match(r.output, /OK: spec convergió en 5 rondas/);
    escribir(serie(4));
    assert.equal(check('spec', 'medio').status, 1);
    escribir(serie(5, [0, 0, 1]));
    assert.equal(check('spec', 'medio').status, 1);
    escribir(serie(10, [1, 0, 0]));
    assert.equal(check('spec', 'medio').status, 1);
    escribir(serie(10, [1, 0, 0], { decide_persona: true }));
    assert.equal(check('spec', 'medio').status, 1);
    escribir(serie(11));
    assert.equal(check('spec', 'medio').status, 0);
    r = check('Spec', 'medio');
    assert.equal(r.status, 1);
    assert.match(r.output, /pieza desconocida «Spec»/);
    r = check('spec', 'chico');
    assert.equal(r.status, 0, r.output);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('simple · una pieza rehecha no arrastra las rondas viejas', () => {
  const viejas = [L(1, 3, { lectores: 1 }), L(2, 1)];
  assert.equal(checkConvergencia([...viejas, L(1, 0)], 'preview', 'grande').ok, true);
  assert.match(checkConvergencia([...viejas, L(1, 1)], 'preview', 'grande').reason, /la ronda 1 no es limpia .*corré la 2$/);
});

test('chico a pedido · una revisión registrada y sucia no pasa; limpia, sí', () => {
  assert.match(checkConvergencia([L(1, 3, { lectores: 2 })], 'preview', 'chico').reason, /la ronda 1 no es limpia/u);
  assert.equal(checkConvergencia([L(1, 0, { lectores: 2, medios: 0, bajos: 0 })], 'preview', 'chico').ok, true);
  assert.match(checkConvergencia([L(1, 0, { lectores: 1 })], 'preview', 'chico').reason, /1 lectores y tamaño chico exige 2/u);
});

test('CLI · una opción desconocida es mal uso', () => {
  assert.equal(run(['check', '--otra']).status, 2);
});

test('preview · rondas fuera de orden o salteadas no pasan', () => {
  const sucia = L(3, 0, { medios: 1 });
  assert.match(checkConvergencia([L(1, 1), sucia, L(2, 0)], 'preview', 'grande').reason, /rondas no contiguas: se esperaba 2 y vino 3/u);
  assert.match(checkConvergencia([L(1, 1), L(3, 0)], 'preview', 'grande').reason, /no contiguas/u);
});

test('CLI · sin Feature slug avisa de cuándo es la última ronda; con slug no', () => {
  const dir = mkdtempSync(join(tmpdir(), 'egm-aviso-'));
  try {
    mkdirSync(join(dir, '.ia-stack'));
    const filas = (extra) => [1, 2, 3, 4, 5].map((n) => JSON.stringify({ ...L(n, 0), pieza: 'protocolo', ...extra })).join('\n');
    const args = ['check', '--pieza', 'protocolo', '--tamano', 'medio', '--proyecto', dir];
    writeFileSync(join(dir, '.ia-stack', 'metricas.jsonl'), filas({}));
    assert.match(run(args).output, /OK: protocolo convergió en 5 rondas\nAVISO: sin Feature slug no se sabe de qué cambio son; la última es del 10-11-2026\. Si el cambio es otro, empezá en --ronda 1\./u);
    writeFileSync(join(dir, '.ia-stack', 'metricas.jsonl'), filas({ ts: undefined }));
    assert.match(run(args).output, /la última es de fecha desconocida/u);
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), '**Feature slug:** login\n');
    writeFileSync(join(dir, '.ia-stack', 'metricas.jsonl'), filas({ slug: 'login' }));
    const r = run(args);
    assert.equal(r.status, 0, r.output);
    assert.doesNotMatch(r.output, /AVISO/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('la guía dice que cada cambio nuevo empieza en la ronda 1', () => {
  assert.match(readFileSync(join(repoRoot, 'skills', 'brainstorm-egm.md'), 'utf8'), /Cada cambio nuevo, y una pieza rehecha/u);
});
