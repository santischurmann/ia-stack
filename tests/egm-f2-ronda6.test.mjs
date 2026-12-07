// EGM ronda 6 sobre F2: etiqueta `**Feature slug:**` de la plantilla leída por los parsers reales,
// aviso del límite de 5 h en el arranque, ramas de estado.mjs y textos de fases, INSTALL y SKILL.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { fechaAR, parseEstado } from '../scripts/estado.mjs';
import { asHook } from '../scripts/pretooluse-red.mjs';
import { resumenArranque } from '../scripts/arranque.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const PLANTILLA = 'templates/estado/ESTADO.md';

test('MAJOR: la plantilla real usa `**Feature slug:**` y parseEstado no la toma como fase', () => {
  const t = leer(PLANTILLA);
  assert.match(t, /^\*\*Feature slug:\*\* <nombre corto de la función, en minúsculas y con guiones; ej\.: login-google>$/mu);
  const lleno = t.replace(/^\*\*Feature slug:\*\*.*$/mu, '**Feature slug:** login-google').replace('0 · Arranque', '3 research');
  const e = parseEstado(lleno);
  assert.equal(e.fase, '3 research');
  for (const s of ['## Recorrido', '## Pruebas', '## Preview']) assert.ok(t.includes(s), s);
  assert.ok(e.lineas <= 60, String(e.lineas));
});

test('MAJOR: pretooluse-red deduce la función desde la plantilla real llena', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ronda6-'));
  try {
    mkdirSync(join(dir, '.ia-stack'), { recursive: true });
    const lleno = leer(PLANTILLA).replace(/^\*\*Feature slug:\*\*.*$/mu, '**Feature slug:** login-google');
    writeFileSync(join(dir, '.ia-stack', 'ESTADO.md'), lleno);
    const r = asHook({ tool_name: 'Write', tool_input: { file_path: join(dir, 'src', 'a.js') } }, dir);
    assert.match(r.hookSpecificOutput.permissionDecisionReason, /active feature login-google/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('minor: estado.mjs cubre texto sin secciones, sin salto final, tarea sin dueño e inválida', () => {
  const e = parseEstado('suelto\n## Cola\n- [hecha] a\n- [rara] b\n- nada');
  assert.equal(e.lineas, 5);
  assert.equal(e.fase, null);
  assert.equal(e.tamano, null);
  assert.deepEqual(e.cola, [{ estado: 'hecha', tarea: 'a', dueno: '' }]);
  assert.deepEqual(e.invalidas, ['- [rara] b', '- nada']);
  assert.equal(e.retomar, '');
  assert.match(fechaAR(), /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}$/u);
});

test('minor: el arranque aclara que --ventana es el límite de 5 h, no la ventana de contexto', () => {
  const e = parseEstado('## Fase\n\n1\n');
  const out = resumenArranque({ estado: e, ventana: 90, semana: 1, repetidas: [], huerfanas: [] }).join('\n');
  assert.match(out, /límite de 5 h 90% usado/u);
  assert.match(out, /límite de 5 h al 90% \(no es la ventana de contexto\)/u);
  assert.match(leer('scripts/arranque.mjs'), /--ventana.*límite de uso de 5 h.*no la ventana de contexto/su);
});

test('textos: fases, INSTALL y SKILL dicen lo que pidió la ronda', () => {
  assert.match(leer('phases/05-spec.md'), /EGM = revisión por lectores que no conocen el proyecto/u);
  const f0 = leer('phases/00-arranque.md');
  assert.match(f0, /`tamano\.mjs`/u);
  assert.doesNotMatch(f0, /tamaño[^.]*clasificar-tarea/u); // ronda 5: la fase 0 nombra `ritmoPresupuesto` sólo por el freno, no para el tamaño
  assert.match(f0, /`docs\/tasks\.json` es otra cosa/u);
  const inst = leer('INSTALL.md');
  // ronda 9 de F4: INSTALL dice primero que se copia sólo la línea de UserPromptSubmit; el bloque es dónde está.
  assert.ok(inst.includes('copiá sólo la línea que empieza con `"UserPromptSubmit"` del bloque JSON de la sección «§ Hooks a mano» (está en INSTALL.md del clon de ia-stack'));
  assert.match(inst, /rojo = la prueba que falla antes de escribir el código/u);
  assert.match(inst, /cualquier mensaje.*`\/ia-stack` es opcional/su);
  assert.match(leer('SKILL.md'), /--desde <barato\|medio\|fuerte> --hasta\s+<barato\|medio\|fuerte>/u);
  const f1 = leer('phases/01-pedido.md');
  assert.match(f1, /recorrido = qué fases se corren según el tamaño/u);
  assert.match(f1, /`docs\/tasks\.json`.*se crea.*desde `templates\/tasks\.json`/su);
  const f2 = leer('phases/02-caio.md');
  assert.doesNotMatch(f2, /En tamaño grande, antes del veredicto/u);
  assert.ok(f2.indexOf('brainstormings sobre qué automatizar') < f2.indexOf('Dá un veredicto'));
  const f4 = leer('phases/04-marca.md');
  assert.match(f4, /tokens de diseño = /u);
  assert.match(f4, /medio sin tokens/u);
  assert.match(f4, /avisa que no alcanza/u);
  assert.doesNotMatch(f4, /sale 1/u);
  const f6 = leer('phases/06-preview.md');
  assert.doesNotMatch(f6, /Tercera ronda de preview.*metricas\.mjs egm/u);
  assert.match(f6, /Tercera ronda de preview.*retrabajos del paso 6 en `LECCIONES\.md`/u);
  const f7 = leer('phases/07-build.md');
  assert.match(f7, /`alto_requisito` = /u);
  assert.match(f7, /`description` = /u);
  assert.match(f7, /rojo = /u);
  assert.doesNotMatch(f7, /presupuesto/u);
  assert.match(f7, /cupo no alcanza/u);
  const f8 = leer('phases/08-publicar.md');
  for (const g of ['host = ', 'git bundle = ', 'push = ', '/ship = ', '/steward = ', 'watch = ']) assert.ok(f8.includes(g), g);
  for (const f of ['00-arranque', '01-pedido', '02-caio', '04-marca', '05-spec', '06-preview', '07-build', '08-publicar']) {
    const n = leer(`phases/${f}.md`).split('\n').length - 1;
    assert.ok(n <= 60, `${f}: ${n}`);
  }
});
