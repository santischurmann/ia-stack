// EGM ronda 11 sobre F2: orden de INSTALL § Después, frase de producción con sha, tamaño de un cambio
// ya hecho sin `--diff`, `## Fase` se reemplaza (no se agrega), slug sensible a mayúsculas en el hook,
// «Interrumpido en» sin títulos ni tildes vacíos en migrar, y textos de fases, INSTALL y contratos.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parseEstado } from '../scripts/estado.mjs';
import { armarEstado } from '../scripts/migrar.mjs';
import { asHook, RECEIPT_DIR, RECEIPT_TTL_MS } from '../scripts/pretooluse-red.mjs';
import { createHash } from 'node:crypto';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const lineas = (t) => t.split(/\r?\n/u);
const seccion = (t, titulo) => t.split(`## ${titulo}`)[1].split(/\n## /u)[0];
const REEMPLAZA = 'la línea del número de fase (no la del slug) de `## Fase` de ESTADO.md por el número y nombre de la fase siguiente'; // ronda 12
const NOTA = '(en un proyecto instalado: `.ia-stack/runtime/scripts/...`)';

test('MAJOR: INSTALL § Después abre el proyecto antes de pegar el bloque JSON de § Hooks', () => {
  const pasos = lineas(seccion(leer('INSTALL.md'), 'Después')).filter((l) => /^\d+\. /u.test(l));
  assert.match(pasos[0], /^1\. Reiniciá Claude Code\./u);
  assert.match(pasos[1], /^2\. Abrí el proyecto/u);
  // ronda 9 de F4: primero «copiá sólo la línea», y el bloque JSON sólo como lugar donde está.
  assert.ok(pasos[2].includes('En una sesión de Claude abierta en tu proyecto, copiá sólo la línea que empieza con `"UserPromptSubmit"` del bloque JSON de la sección «§ Hooks a mano» (está en INSTALL.md del clon de ia-stack'), pasos[2]);
});

test('MAJOR: la fase 8 dice que Claude muestra la frase exacta con el sha para copiarla', () => {
  assert.ok(leer('phases/08-publicar.md').includes('Claude te muestra la frase exacta con el sha (el commit donde salió verde el CI que cuenta (el subido o, con rama distinta de la principal, el commit de la principal tras el merge, haya CI o no); sin remoto, el del recibo) para que la copies'));
});

test('MAJOR: fase 1 paso 4 cuenta un cambio ya hecho con git diff --name-only y --archivos, sin --diff', () => {
  const l = lineas(leer('phases/01-pedido.md'));
  const i = l.findIndex((x) => x.startsWith('4. '));
  const paso = l.slice(i, l.findIndex((x, j) => j > i && /^\d+\. /u.test(x))).join(' ');
  assert.doesNotMatch(paso, /--diff/u);
  assert.ok(paso.includes('contá los archivos con `git diff --name-only <base>` y pasalos con `--archivos <n>`'), paso);
  const r = spawnSync(process.execPath, [join(raiz, 'scripts/tamano.mjs'), '--archivos', '2'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /chico/u);
});

test('minor: cada fase de la 00 a la 08 dice «reemplazá» la línea de fase, y parseEstado toma la primera', () => {
  for (const f of ['00-arranque', '01-pedido', '02-caio', '03-research', '04-marca', '05-spec', '06-preview', '07-build', '08-publicar']) {
    const t = leer(`phases/${f}.md`);
    assert.ok(t.includes(REEMPLAZA), f);
    assert.doesNotMatch(t, /anotá en `## Fase`/u, f);
    assert.ok(lineas(t.trimEnd()).length <= 60, f);
  }
  assert.equal(parseEstado('## Fase\n\n3 · Research\n4 · Marca\n').fase, '3 · Research');
});

test('minor: el slug del hook del gate 1 distingue mayúsculas como FEATURE', () => {
  const root = mkdtempSync(join(tmpdir(), 'ia-r11-slug-'));
  try {
    const now = Date.parse('2026-08-23T12:00:00.000Z');
    const contenido = "import test from 'node:test'; import assert from 'node:assert/strict'; test('x', () => assert.equal(1, 2));\n";
    mkdirSync(join(root, 'test'), { recursive: true });
    writeFileSync(join(root, 'test/billing.test.mjs'), contenido);
    mkdirSync(join(root, RECEIPT_DIR, 'billing-fix'), { recursive: true });
    writeFileSync(join(root, RECEIPT_DIR, 'billing-fix', 'T01.json'), JSON.stringify({
      schema: 'ia.red-receipt/v2', feature: 'billing-fix', task: 'T01',
      emitted_at: new Date(now).toISOString(), expires_at: new Date(now + RECEIPT_TTL_MS).toISOString(),
      tests: { 'test/billing.test.mjs': createHash('sha256').update(contenido).digest('hex') }, allowed_paths: ['src/billing.mjs'],
      red_proofs: [{ test_path: 'test/billing.test.mjs', command: 'node --test', exit_code: 1, output_sha256: 'a'.repeat(64) }],
    }));
    const hook = () => asHook({ tool_name: 'Write', tool_input: { file_path: 'src/billing.mjs' } }, root, now);
    mkdirSync(join(root, '.ia-stack'), { recursive: true });
    writeFileSync(join(root, '.ia-stack/ESTADO.md'), '**Feature slug:** billing-fix\n');
    assert.deepEqual(hook(), {});
    writeFileSync(join(root, '.ia-stack/ESTADO.md'), '**feature slug:** billing-fix\n');
    assert.equal(hook().hookSpecificOutput?.permissionDecision, 'deny');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('minor: migrar, en «Interrumpido en», saltea títulos `#` y tildes vacíos', () => {
  const tildes = Array.from({ length: 20 }, (_, i) => `- [x] tarea ${i}`);
  const texto = ['## Interrumpido en', '### Detalle', '- [ ]', '-  [ ]   ', 'seguir con el login', '', '## Tareas', ...tildes].join('\n');
  const retomar = seccion(armarEstado(texto).estado, 'Cómo retomar');
  assert.ok(retomar.includes('seguir con el login'), retomar);
  assert.doesNotMatch(retomar, /###|\[ \]/u, retomar);
  assert.ok(seccion(armarEstado('## Interrumpido en\n### solo\n- [ ]\n').estado, 'Cómo retomar').includes('(sin punto de retome registrado)'));
});

test('minor: INSTALL nombra AGENTS.md del proyecto y los extras del runtime', () => {
  const inst = seccion(leer('INSTALL.md'), 'Instalación en un proyecto');
  assert.match(inst, /crea `AGENTS\.md` en el proyecto si no existe, o lo actualiza si es el de un instalador anterior sin editar/u);
  for (const p of ['`tests/`', '`.agents/`', '`SECURITY.md`', '`AGENTS.md`']) assert.ok(inst.split('3. Un runtime')[1].split('\n\n')[0].includes(p), p);
  const sh = leer('scripts/install.sh');
  for (const p of ['"$destination/tests"', '"$destination/.agents"', '"$destination/SECURITY.md"', '"$destination/AGENTS.md"', 'OK: AGENTS.md creado', 'ACTUALIZADO:']) assert.ok(sh.includes(p), p);
});

test('minor: --command exacto como en red-adapters.json (fase 7 e INSTALL)', () => {
  const comandos = JSON.parse(leer('contracts/red-adapters.json')).adapters.map((a) => a.command);
  const frase = `\`--command\` tiene que coincidir exacto con \`contracts/red-adapters.json\` (${comandos.map((c) => `\`${c}\``).join(', ')}): \`npx vitest run\` no vale`;
  assert.ok(seccion(leer('phases/07-build.md'), 'Gate').includes(frase), 'fase 7');
  assert.ok(seccion(leer('INSTALL.md'), 'Problemas comunes').includes(frase), 'INSTALL');
});

test('minor: fase 7 (pieza o no-aplica, rojo/verde/limpio en el paso 1, encargo)', () => {
  const t = leer('phases/07-build.md');
  assert.ok(t.includes('frena si una tarea no declara pieza aprobada o «no-aplica: <motivo>»'));
  const paso1 = t.split('\n1. ')[1].split('\n2. ')[0];
  for (const p of ['rojo = ', 'verde = ', 'limpio = ']) assert.ok(paso1.includes(p), p);
  assert.doesNotMatch(seccion(t, 'Modelo'), /rojo = /u);
  assert.match(t, /encargo = /u);
});

test('minor: contratos y plantilla (sesiones, ESTADO)', () => {
  const s = JSON.parse(leer('contracts/sesiones.json')).fases_del_orquestador;
  assert.match(s, /delega .*por encargo.* a un subagente del nivel que fija `SKILL\.md`/u);
  assert.match(lineas(leer('templates/estado/ESTADO.md'))[2], /Lo leen `scripts\/arranque\.mjs`, `scripts\/inicio\.mjs`/u);
});

test('minor: fase 0 (glosario de nivel, --ventana) y fase 1 (lo justo igual en dos lugares)', () => {
  const f0 = lineas(leer('phases/00-arranque.md'));
  assert.ok(f0.slice(6, 8).join('\n').includes('nivel = barato (haiku), medio (sonnet), fuerte (opus)'));
  assert.ok(f0.some((l) => l.includes('`--ventana <pct>` = % del límite de 5 h')));
  const f1 = leer('phases/01-pedido.md');
  const def = 'lo justo para que ande';
  assert.ok(f1.split('## Pasos')[1].split('## Entrega')[0].includes(`**mínimo**: ${def}`));
  assert.ok(seccion(f1, 'Preguntas').includes(`mínimo, ${def}`));
  assert.doesNotMatch(f1, /lo justo con margen/u);
});

test('minor: fase 8 (sesión de revisión, push de corrección) y fases 4, 6, 9', () => {
  const f8 = leer('phases/08-publicar.md');
  assert.ok(f8.includes('Claude abre una nueva de nivel fuerte en la app (sesión nueva, con la spec); si no puede, te pide que la abras vos'));
  assert.match(lineas(f8).find((x) => x.includes('subir otro arreglo')), /el gate 8 no cuenta pushes: no hay frase ni comando/u);
  assert.match(leer('scripts/verify-ci-push.mjs'), /Tampoco ve\s*\n?\/\/?\s*quién dispara.*cuántas veces se pushea/su);
  const f6 = leer('phases/06-preview.md');
  // Aprobaciones por pedido: el registrar manual nombra la pieza del pedido activo (`<slug>-preview`).
  assert.match(f6, /--tipo preview --pieza <slug>-preview --ref v<N>/u);
  assert.match(seccion(f6, 'Entra'), /En chico no corre: vale el boceto\./u);
  for (const f of ['04-marca', '09-cierre']) {
    const p = seccion(leer(`phases/${f}.md`), 'Preguntas');
    assert.doesNotMatch(p, /Ninguna\./u, f);
    assert.ok(p.includes('- ¿'), f);
  }
  const f9 = leer('phases/09-cierre.md');
  assert.ok(f9.includes(NOTA));
});
