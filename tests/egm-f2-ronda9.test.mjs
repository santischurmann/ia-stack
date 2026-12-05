// EGM ronda 9 sobre F2: una sola línea de topes en fase 0 e INSTALL, coherente con model-routing;
// copia sin pisar de la plantilla, pausa al 85 %, glosarios, usage de arranque.mjs, bash vs PowerShell,
// matriz siempre chequeada y ruta del runtime en las fases con comandos.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const lineas = (t) => t.split(/\r?\n/u);
const TOPES = 'aviso al 70 % (84K orquestador / 42K subsesión); a 120K/60K, orden de cerrar; 180K, handoff de respaldo; 300K, compactación';
const NOTA = '(en un proyecto instalado: `.ia-stack/runtime/scripts/...`)';

test('MAJOR: la línea de topes sale de model-routing y está igual en fase 0 e INSTALL', () => {
  const c = JSON.parse(leer('contracts/model-routing.json')).contexto;
  const k = (n) => `${n / 1000}K`;
  assert.ok(TOPES.includes(`${c.aviso_desde * 100} % (${k(c.tope_orquestador * c.aviso_desde)} orquestador / ${k(c.tope_subsesion * c.aviso_desde)} subsesión)`));
  assert.ok(TOPES.includes(`a ${k(c.tope_orquestador)}/${k(c.tope_subsesion)}, orden de cerrar`));
  assert.ok(TOPES.includes(`${k(c.ventana_max * c.handoff.antes_de_compactar)}, handoff de respaldo`));
  assert.ok(TOPES.includes(`${k(c.ventana_max)}, compactación`));
  for (const f of ['phases/00-arranque.md', 'INSTALL.md']) {
    const t = leer(f);
    assert.ok(lineas(t).some((l) => l.includes(TOPES)), `${f} sin la línea de topes`);
    assert.doesNotMatch(t, /Orden de los topes|aviso de relevo|relevo al 70 % del tope \(orquestador/u, f);
  }
});

test('minor: fase 0 copia sólo lo que falta, pausa al 85 % y glosario con gate, EGM y brainstorming', () => {
  const t = leer('phases/00-arranque.md');
  assert.ok(t.includes('copia sólo los archivos que falten de `.ia-stack/runtime/templates/estado/`; APROBACIONES.md y LECCIONES.md existentes no se tocan'));
  assert.match(t, /pasa todo lo demás a [«"]en pausa[»"] en la cola y termina sólo la tarea en curso/u);
  const glosario = lineas(t).slice(6, 8).join('\n');
  for (const p of ['gate = ', 'EGM = ', 'brainstorming = ']) assert.ok(glosario.includes(p), p);
  assert.ok(lineas(t.trimEnd()).length <= 60);
});

test('minor: arranque.mjs con el usage en una línea y --ventana debajo', () => {
  const l = lineas(leer('scripts/arranque.mjs'));
  const i = l.findIndex((x) => x.includes('node scripts/arranque.mjs --sesion-activa'));
  assert.match(l[i], /\[--ventana <pct>\] \[--semana <pct>\] \[--sesiones <json>\]$/u);
  assert.match(l[i + 1], /^\/\/ {3}--ventana = /u);
});

test('minor: INSTALL dice que el instalador corre con bash o PowerShell y los hooks necesitan bash', () => {
  const t = leer('INSTALL.md');
  const frase = 'el instalador corre con bash o powershell; los hooks, incluido el del gate 1, necesitan bash';
  assert.ok(lineas(t).slice(0, 5).join(' ').toLowerCase().includes(frase), 'cabecera');
  assert.equal(t.toLowerCase().split(frase).length - 1, 2);
});

test('minor: fase 3 corre siempre el check de la matriz', () => {
  assert.match(leer('phases/03-research.md'), /Corré siempre `node \.ia-stack\/runtime\/scripts\/verify-stack-matrix\.mjs check/u);
});

test('minor: fase 8 glosa /code-review y las fases con comandos dicen la ruta del runtime una vez', () => {
  assert.match(leer('phases/08-publicar.md'), /\/code-review = /u);
  for (const f of ['01-pedido', '02-caio', '03-research', '04-marca', '05-spec', '06-preview', '07-build', '08-publicar']) {
    const t = leer(`phases/${f}.md`);
    const veces = t.split(NOTA).length - 1;
    assert.equal(veces, t.includes('node scripts/') ? 1 : 0, f);
    assert.ok(lineas(t.trimEnd()).length <= 60, f);
  }
});
