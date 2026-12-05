// F3 · lección → regla. `leccion.mjs promover` registra una regla `R-NNN` en `.ia-stack/REGLAS.md`
// con cuatro campos (Herida, Texto, Detector, Sabotaje) y `verify-lessons.mjs check-reglas` la valida.
// Idea (no texto ni código) inspirada en el formato de reglas con detector y sabotaje de
// github.com/nahuelangeles/laboratorio, que no tiene licencia: el diseño y el texto son propios.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PLANTILLA_REGLAS, agregarRegla, siguienteId } from '../scripts/leccion.mjs';
import {
  CAMPOS_REGLA, LIMITS, archivosDelDetector, avisosReglas, main, validateReglas,
} from '../scripts/verify-lessons.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'leccion.mjs');
const HOY = '04-12-2026';
const datos = (c = {}) => ({
  herida: 'el test pasaba con datos de prueba y fallaba con los reales',
  texto: 'Toda pantalla nueva se prueba una vez contra la API real antes de cerrar',
  detector: 'tests/api-real.test.mjs',
  sabotaje: 'cambiar el cliente para que use el mock y ver que el test se pone rojo',
  ...c,
});
const bloque = (id = 'R-001', c = {}, fecha = '01-12-2026') => {
  const v = { Herida: datos().herida, Texto: datos().texto, Detector: 'manual', Sabotaje: datos().sabotaje, ...c };
  const campos = Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => `${k}: ${x}`).join('\n');
  return `## ${id} · ${fecha}\n\n${campos}\n`;
};
const archivo = (...b) => `${PLANTILLA_REGLAS}\n${b.join('\n')}`;

function run(args, cwd) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env, cwd });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function conProyecto(callback) {
  const root = mkdtempSync(join(tmpdir(), 'ia-reglas-'));
  mkdirSync(join(root, '.ia-stack'));
  try {
    callback(root, join(root, '.ia-stack', 'REGLAS.md'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('reglas · la plantilla del repo es la que se crea y pasa el validador', () => {
  assert.equal(readFileSync(join(repoRoot, 'templates', 'estado', 'REGLAS.md'), 'utf8'), PLANTILLA_REGLAS);
  assert.deepEqual(validateReglas(PLANTILLA_REGLAS, { today: HOY }), []);
  assert.deepEqual(CAMPOS_REGLA, ['Herida', 'Texto', 'Detector', 'Sabotaje']);
});

test('reglas · el esquema de contracts/ coincide con lo que validan los scripts', () => {
  const esquema = JSON.parse(readFileSync(join(repoRoot, 'contracts', 'lecciones.schema.json'), 'utf8'));
  const { leccion, regla } = esquema.$defs;
  assert.deepEqual(leccion.required, ['fecha', 'tipo', 'sintoma', 'causa', 'archivo', 'evitar']);
  assert.deepEqual(leccion.properties.tipo.enum, ['escalada', 'retrabajo']);
  assert.deepEqual(regla.required, ['id', 'fecha', 'herida', 'texto', 'detector', 'sabotaje']);
  assert.match('R-001', new RegExp(regla.properties.id.pattern, 'u'));
  assert.doesNotMatch('R-1', new RegExp(regla.properties.id.pattern, 'u'));
  assert.match('04-12-2026', new RegExp(regla.properties.fecha.pattern, 'u'));
});

test('reglas · agregarRegla numera correlativo y valida', () => {
  assert.equal(siguienteId(PLANTILLA_REGLAS), 'R-001');
  const a = agregarRegla(PLANTILLA_REGLAS, datos(), HOY);
  assert.equal(a.ok, true);
  assert.equal(a.id, 'R-001');
  assert.match(a.texto, /^## R-001 · 04-12-2026$/mu);
  assert.match(a.texto, /^Detector: tests\/api-real\.test\.mjs$/mu);
  const b = agregarRegla(a.texto, datos({ detector: 'manual' }), HOY);
  assert.equal(b.id, 'R-002');
  assert.equal(siguienteId(archivo(bloque('R-007'))), 'R-008');
  assert.deepEqual(validateReglas(b.texto, { today: HOY }), []);
});

test('reglas · agregarRegla rechaza campos vacíos o cortos y valores multilínea no rompen el formato', () => {
  for (const c of ['herida', 'texto', 'detector', 'sabotaje']) assert.equal(agregarRegla(PLANTILLA_REGLAS, datos({ [c]: '' }), HOY).ok, false, c);
  assert.equal(agregarRegla(PLANTILLA_REGLAS, datos({ herida: 'corta' }), HOY).ok, false);
  const m = agregarRegla(PLANTILLA_REGLAS, datos({ texto: 'uno\n## R-009 · 01-01-2026\nDetector: x y más texto de la regla' }), HOY);
  assert.equal(m.ok, true);
  assert.deepEqual(validateReglas(m.texto, { today: HOY }), []);
});

test('FALSIFICACIÓN · reglas: encabezado, fecha, ID repetido y campos', () => {
  for (const h of ['R-1', 'R001', 'regla-001']) assert.match(validateReglas(archivo(bloque(h)), { today: HOY })[0], /encabezado/, h);
  assert.match(validateReglas(archivo(bloque('R-001', {}, '31-02-2026')), { today: HOY })[0], /no existe/);
  assert.match(validateReglas(archivo(bloque('R-001', {}, '05-12-2026')), { today: HOY })[0], /futuro/);
  assert.match(validateReglas(archivo(bloque('R-001'), bloque('R-001')), { today: HOY })[0], /R-001.*repetido/);
  for (const c of CAMPOS_REGLA) {
    assert.match(validateReglas(archivo(bloque('R-001', { [c]: null })), { today: HOY })[0], new RegExp(`falta el campo ${c}`, 'u'));
    assert.match(validateReglas(archivo(bloque('R-001', { [c]: ' ' })), { today: HOY })[0], new RegExp(`${c} está vacío`, 'u'));
  }
  assert.match(validateReglas(archivo(`${bloque()}Texto: otra vez el texto de la regla\n`), { today: HOY })[0], /Texto.*más de una vez/);
  assert.match(validateReglas(archivo(bloque('R-001', { Sabotaje: 'corto' })), { today: HOY })[0], /Sabotaje.*corto/);
  assert.match(validateReglas(archivo(bloque('R-001', { Herida: 'pendiente' })), { today: HOY })[0], /Herida.*no dice nada/);
  assert.deepEqual(validateReglas(archivo(bloque('R-001', {}, HOY))), []);
});

test('reglas · archivosDelDetector saca las rutas de un comando o grep', () => {
  assert.deepEqual(archivosDelDetector('manual'), []);
  assert.deepEqual(archivosDelDetector('node --test tests/a.test.mjs'), ['tests/a.test.mjs']);
  assert.deepEqual(archivosDelDetector('grep -q "R-001" `AGENTS.md`'), ['AGENTS.md']);
  assert.deepEqual(archivosDelDetector('revisar la versión 1.5 a mano'), []);
  // Un acceso a propiedad (process.env, fs.readFileSync) no es un archivo: sin «/» hace falta una extensión de la lista.
  assert.deepEqual(archivosDelDetector('grep -q process.env scripts/leccion.mjs console.log fs.readFileSync'), ['scripts/leccion.mjs']);
  assert.deepEqual(archivosDelDetector('CLAUDE.md a.json b.sql c.py d.ts e.js f.mjs'), ['CLAUDE.md', 'a.json', 'b.sql', 'c.py', 'd.ts', 'e.js', 'f.mjs']);
  assert.deepEqual(archivosDelDetector('src/process.env'), ['src/process.env']);
});

test('reglas · avisa si el Detector nombra un archivo que no existe o no nombra ninguno', () => {
  const t = archivo(
    bloque('R-001', { Detector: 'manual' }),
    bloque('R-002', { Detector: 'node --test tests/existe.test.mjs' }),
    bloque('R-003', { Detector: 'node --test tests/falta.test.mjs' }),
    bloque('R-004', { Detector: 'lo revisa alguien a ojo' }),
    '## mal formado\n',
  );
  const avisos = avisosReglas(t, { root: '/proyecto', exists: (r) => r.replace(/\\/gu, '/').endsWith('tests/existe.test.mjs') });
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /R-003.*tests\/falta\.test\.mjs.*no existe/u);
  assert.match(avisos[1], /R-004.*no nombra ningún archivo/u);
});

test('reglas · CLI promover crea REGLAS.md, numera y check-reglas lo valida y avisa', () => {
  conProyecto((root, ruta) => {
    const args = (c = {}) => {
      const d = datos(c);
      return ['promover', '--herida', d.herida, '--texto', d.texto, '--detector', d.detector, '--sabotaje', d.sabotaje, '--proyecto', root, '--hoy', HOY];
    };
    const r = run(args(), root);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /OK: regla R-001/);
    assert.match(r.out, /AVISO: .*tests\/api-real\.test\.mjs/);
    mkdirSync(join(root, 'tests'));
    writeFileSync(join(root, 'tests', 'api-real.test.mjs'), '');
    const r2 = run(args({ detector: 'manual' }), root);
    assert.equal(r2.status, 0, r2.out);
    assert.match(r2.out, /OK: regla R-002/);
    assert.doesNotMatch(r2.out, /AVISO/);
    assert.match(readFileSync(ruta, 'utf8'), /^## R-002 · 04-12-2026$/mu);
    const out = [];
    const err = [];
    const code = main(['check-reglas', '.ia-stack/REGLAS.md'], { root, today: HOY, write: (x) => out.push(x), writeError: (x) => err.push(x) });
    assert.equal(code, 0, err.join('\n'));
    assert.match(out.join('\n'), /OK: .*2 regla/);
    assert.match(out.join('\n'), new RegExp(LIMITS, 'u'));
  });
});

test('reglas · CLI promover: 2 con flags faltantes, 1 con contenido inválido o archivo roto', () => {
  conProyecto((root, ruta) => {
    assert.equal(run(['promover', '--proyecto', root], root).status, 2);
    assert.equal(run(['promover', '--herida', 'corta', '--texto', 'corto', '--detector', 'manual', '--sabotaje', 'corto', '--proyecto', root], root).status, 1);
    writeFileSync(ruta, '## R-1 roto\n');
    const d = datos();
    assert.equal(run(['promover', '--herida', d.herida, '--texto', d.texto, '--detector', 'manual', '--sabotaje', d.sabotaje, '--proyecto', root], root).status, 1);
    assert.equal(readFileSync(ruta, 'utf8'), '## R-1 roto\n');
  });
});

test('reglas · main check-reglas: rojo con ID repetido, VACÍO sin archivo, avisos en verde', () => {
  conProyecto((root, ruta) => {
    const correr = () => {
      const s = { out: [], err: [] };
      const code = main(['check-reglas', '.ia-stack/REGLAS.md'], { root, today: HOY, write: (x) => s.out.push(x), writeError: (x) => s.err.push(x) });
      return { code, ...s };
    };
    const vacio = correr();
    assert.equal(vacio.code, 0);
    assert.match(vacio.out.join('\n'), /VACÍO/);
    writeFileSync(ruta, archivo(bloque('R-001'), bloque('R-001')));
    const rojo = correr();
    assert.equal(rojo.code, 1);
    assert.match(rojo.err.join('\n'), /REJECTED: .*REGLAS\.md.*repetido/);
    assert.match(rojo.err.join('\n'), new RegExp(LIMITS, 'u'));
    writeFileSync(ruta, archivo(bloque('R-001', { Detector: 'node --test tests/falta.test.mjs' })));
    const aviso = correr();
    assert.equal(aviso.code, 0);
    assert.match(aviso.out.join('\n'), /AVISO: .*R-001/);
  });
});

test('cobertura · leccion.mjs: texto sin salto final, bloques sin causa o mal formados, flag desconocida', async () => {
  const { PLANTILLA, agregarLeccion, causasRepetidas } = await import('../scripts/leccion.mjs');
  const sinSalto = PLANTILLA.trimEnd();
  assert.equal(agregarLeccion(sinSalto, { tipo: 'retrabajo', sintoma: 'síntoma suficientemente largo', causa: 'causa suficientemente larga', archivo: 'a.mjs' }, HOY).ok, true);
  assert.equal(agregarRegla(PLANTILLA_REGLAS.trimEnd(), datos(), HOY).id, 'R-001');
  assert.deepEqual(causasRepetidas('## mal formado\n\n## 01-12-2026 · retrabajo\n\nSíntoma: sin causa declarada acá\n', { hoy: HOY }), []);
  assert.deepEqual(avisosReglas(archivo(bloque('R-001', { Detector: null }))), ['R-001: el Detector no nombra ningún archivo (nombrá el archivo que mira el detector, o poné «manual»)']);
  conProyecto((root) => {
    assert.equal(run(['promover', '--inventada', 'x', '--proyecto', root], root).status, 2);
    const r = run(['repetidas', '--proyecto', root], root);
    assert.equal(r.status, 0);
    assert.match(r.out, /sin repetidas/);
  });
});

test('reglas · la fase 0 registra la regla con promover y la 9 lo menciona, sin pasar de 60 líneas', () => {
  const cero = readFileSync(join(repoRoot, 'phases', '00-arranque.md'), 'utf8');
  const nueve = readFileSync(join(repoRoot, 'phases', '09-cierre.md'), 'utf8');
  const paso5 = cero.split('\n').filter((l, i, t) => i >= t.findIndex((x) => x.startsWith('5. ')) && i < t.findIndex((x) => x.startsWith('6. '))).join(' ');
  assert.match(paso5, /leccion\.mjs promover/u);
  assert.match(paso5, /Herida, Texto, Detector y Sabotaje/u);
  assert.match(nueve, /leccion\.mjs promover/u);
  for (const t of [cero, nueve]) assert.ok(t.trimEnd().split('\n').length <= 60);
});

test('reglas · la plantilla aclara que una regla retirada sale de la doc viva y acá queda como historia', () => {
  assert.match(PLANTILLA_REGLAS, /doc viva \(CLAUDE\.md o AGENTS\.md\)/u);
  assert.match(PLANTILLA_REGLAS, /queda como historia/u);
  assert.match(readFileSync(join(repoRoot, 'phases', '00-arranque.md'), 'utf8'), /sale de la doc viva[^\n]*REGLAS\.md/u);
});

test('reglas · la fase 9 manda validar LECCIONES.md y REGLAS.md y corregir si sale REJECTED', () => {
  const nueve = readFileSync(join(repoRoot, 'phases', '09-cierre.md'), 'utf8');
  assert.match(nueve, /verify-lessons\.mjs check \.ia-stack\/LECCIONES\.md/u);
  assert.match(nueve, /verify-lessons\.mjs check-reglas \.ia-stack\/REGLAS\.md/u);
  assert.match(nueve, /REJECTED[^\n]*(corregí|arregl)/iu);
});

test('fase 9 · validar LECCIONES.md y REGLAS.md es un paso propio que corre siempre, no sólo si hubo escalada', () => {
  const nueve = readFileSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'phases', '09-cierre.md'), 'utf8');
  const pasos = nueve.split('## Pasos')[1].split(/\n## /u)[0];
  const siete = pasos.split(/\n(?=\d+\. )/u).find((p) => p.startsWith('7. '));
  assert.ok(siete, pasos);
  assert.match(siete, /^7\. Siempre, haya habido escalada o no, validá los dos archivos/u);
  assert.match(siete, /verify-lessons\.mjs check-reglas \.ia-stack\/REGLAS\.md/u);
  assert.ok(pasos.includes('`scripts/...` de los pasos 2, 6, 7 y 8'));
});
