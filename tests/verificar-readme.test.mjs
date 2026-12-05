// F4 · Cada afirmación del README nombra un respaldo versionado que contiene la misma ancla.
//
// EL PROBLEMA QUE RESUELVE. Un README que promete comportamientos sin que nada los respalde se
// desincroniza en silencio: la frase sigue ahí cuando el comportamiento ya cambió. La marca
// `<!-- respaldo: ruta "ancla" -->` ata cada oración a un archivo versionado que dice lo mismo, y
// una afirmación que cambia sin su respaldo frena el check.
//
// LÍMITE HONESTO: el check no corre el test nombrado ni entiende la prosa. Comprueba que el ancla
// esté en la oración y en una línea de aserción del respaldo; que la aserción pruebe lo que dice la
// oración lo cubren la revisión EGM y las suites.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const {
  USAGE, EMPTY, MAX_SIN_RESPALDO, MIN_ANCLA, normalizar, bloques, parsearMarca,
  lineasEjecutables, anclaEnRespaldo, digitosIguales, checkReadme, main,
} = await import(pathToFileURL(script).href);

const LICENCIA = 'MIT License\nLicencia libre\n';
const RESPALDO_TEST ="test('ruteo', () => { assert.equal(esfuerzo, 'medium'); assert.equal(n, 120000); });\n";

/** Arma un proyecto temporal con README y archivos de respaldo. */
function proyecto(readme, archivos = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'verificar-readme-'));
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true });
    writeFileSync(join(dir, ruta), contenido);
  }
  if (readme !== null) writeFileSync(join(dir, 'README.md'), readme);
  return dir;
}

/** Corre main en proceso y junta stdout y stderr. */
function correr(args, options = {}) {
  const out = [];
  const err = [];
  const code = main(args, { tracked: () => true, limpio: () => true, write: (l) => out.push(l), writeError: (l) => err.push(l), ...options });
  return { code, out, err };
}

test('constantes del contrato', () => {
  assert.equal(MAX_SIN_RESPALDO, 6);
  assert.equal(MIN_ANCLA, 4);
  assert.equal(EMPTY, 'VACÍO');
});

test('uso incorrecto: sin args, comando distinto, args de más o ruta vacía → exit 2 y USAGE', () => {
  for (const args of [[], ['verificar'], ['check', 'a', 'b'], ['check', '']]) {
    const r = correr(args);
    assert.equal(r.code, 2, JSON.stringify(args));
    assert.deepEqual(r.err, [USAGE]);
  }
});

test('bloques: párrafo multilínea, ítem, filas de tabla, títulos y código exentos', () => {
  const md = [
    '# Título',
    'línea uno',
    'línea dos',
    '',
    '- ítem uno',
    '  sigue el ítem',
    '* ítem dos',
    '1. ítem tres',
    '',
    '| a | b |',
    '|---|:-:|',
    '| fila | uno |',
    '| fila | dos |',
    '',
    '```js',
    'código que no cuenta',
    '~~~',
    '```',
    '~~~',
    '``` adentro de tildes',
    '~~~',
    '<!-- suelto -->',
    '## Otro',
    'último párrafo sin línea en blanco',
  ].join('\r\n');
  const b = bloques(md);
  assert.deepEqual(b.map((x) => [x.linea, x.tipo, x.texto]), [
    [2, 'parrafo', 'línea uno línea dos'],
    [5, 'item', '- ítem uno sigue el ítem'],
    [7, 'item', 'ítem dos'],
    [8, 'item', '1. ítem tres'],
    [12, 'fila', '| fila | uno |'],
    [13, 'fila', '| fila | dos |'],
    [24, 'parrafo', 'último párrafo sin línea en blanco'],
  ]);
});

test('bloques: separa las marcas del texto y detecta sin-respaldo', () => {
  const md = 'Usa `medium` siempre. <!-- respaldo: tests/r.test.mjs "medium" -->\n\nPúblico. <!-- sin-respaldo: es una descripción del público -->\n\nCon un <!-- comentario cualquiera --> en el medio.';
  const [a, b, c] = bloques(md);
  assert.equal(a.texto, 'Usa medium siempre.');
  assert.deepEqual(a.marcas, ['respaldo: tests/r.test.mjs "medium"']);
  assert.equal(a.sinRespaldo, false);
  assert.equal(b.sinRespaldo, true);
  assert.deepEqual(c.marcas, []);
  assert.equal(c.texto, 'Con un en el medio.');
});

test('bloques: un párrafo que arranca pegado a una tabla o a un ítem queda separado', () => {
  const md = '| fila suelta |\ntexto después\n- ítem\n| otra fila |';
  assert.deepEqual(bloques(md).map((x) => x.tipo), ['fila', 'parrafo', 'item', 'fila']);
});

test('parsearMarca: una entrada, varias, dos anclas y sin-respaldo', () => {
  assert.deepEqual(parsearMarca('<!-- respaldo: tests/r.test.mjs "medium" -->'), {
    tipo: 'respaldo', entradas: [{ ruta: 'tests/r.test.mjs', anclaReadme: 'medium', anclaArchivo: 'medium' }],
  });
  assert.deepEqual(parsearMarca('respaldo: tests/v.test.mjs "300.000" "300000"; contracts/gates.json "protegido"'), {
    tipo: 'respaldo',
    entradas: [
      { ruta: 'tests/v.test.mjs', anclaReadme: '300.000', anclaArchivo: '300000' },
      { ruta: 'contracts/gates.json', anclaReadme: 'protegido', anclaArchivo: 'protegido' },
    ],
  });
  assert.deepEqual(parsearMarca('sin-respaldo: es una descripción del público'), { tipo: 'sin-respaldo', motivo: 'es una descripción del público' });
});

test('parsearMarca: comillas faltantes, ruta vacía, respaldo vacío o tipo desconocido → mal formada', () => {
  for (const c of ['respaldo: tests/r.test.mjs medium', 'respaldo: "medium"', 'respaldo:', 'respaldo:   ', 'respaldo: a "b";', 'otra: cosa', 'respaldo: a "b" "c" "d"']) {
    assert.equal(parsearMarca(c).tipo, 'mal', c);
  }
});

test('normalizar: quita backticks y negritas, colapsa espacios y normaliza a NFC', () => {
  assert.equal(normalizar('  Usa `medium`   y **siempre**\n\taca  '), 'Usa medium y siempre aca');
  assert.equal(normalizar('caf\u0065\u0301'), 'caf\u00e9');
});

test('lineasEjecutables: borra comentarios de línea y de bloque, conserva strings', () => {
  const fuente = [
    '// comentario entero',
    "assert.ok(x); // al final",
    '/* bloque',
    'sigue */ assert.ok(y);',
    "const u = 'http://no-es-comentario';",
    'const v = "con \\" escape // y barra";',
    'const w = `plantilla // adentro`;',
    'const d = a / b;',
  ].join('\n');
  assert.deepEqual(lineasEjecutables(fuente), [
    '',
    'assert.ok(x); ',
    '',
    ' assert.ok(y);',
    "const u = 'http://no-es-comentario';",
    'const v = "con \\" escape // y barra";',
    'const w = `plantilla // adentro`;',
    'const d = a / b;',
  ]);
});

test('anclaEnRespaldo: en un test exige el ancla en los argumentos de un assert; fuera de tests vale cualquier parte', () => {
  assert.equal(anclaEnRespaldo("assert.equal(e, 'medium');", 'medium', true), true);
  assert.equal(anclaEnRespaldo("assert.ok(x, 'usa  medium');", 'usa medium', true), true);
  assert.equal(anclaEnRespaldo("// assert medium\nconst e = 'otro';", 'medium', true), false);
  assert.equal(anclaEnRespaldo("const e = 'medium';", 'medium', true), false);
  assert.equal(anclaEnRespaldo('{ "esfuerzo": "medium" }', 'medium', false), true);
  assert.equal(anclaEnRespaldo('{ "esfuerzo": "high" }', 'medium', false), false);
});

test('digitosIguales: compara solo dígitos y exige que haya alguno', () => {
  assert.equal(digitosIguales('120.000', '120000'), true);
  assert.equal(digitosIguales('120.000', '12000'), false);
  assert.equal(digitosIguales('medium', 'medium'), false);
});

const opts = (archivos, over = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, abs.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').replace(/^\/raiz\//, '')),
  read: (abs) => archivos[abs.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').replace(/^\/raiz\//, '')],
  tracked: () => true,
  limpio: () => true,
  ...over,
});

test('checkReadme: ancla ausente en la afirmación, corta o numérica', () => {
  const archivos = { 'tests/r.test.mjs': RESPALDO_TEST };
  const md = 'Título\n\nUsa alto. <!-- respaldo: tests/r.test.mjs "medium" -->\n\nCorta. <!-- respaldo: tests/r.test.mjs "ass" -->\n\nSon 8 gates. <!-- respaldo: contracts/autolimpieza.json "8" -->';
  const r = checkReadme(md, opts({ ...archivos, 'contracts/autolimpieza.json': '{"gates": 8}' }));
  assert.equal(r.ok, false);
  assert.deepEqual(r.violaciones.map((v) => v.linea), [1, 3, 5, 7]);
  assert.match(r.violaciones[1].motivo, /no aparece en la afirmación/u);
  assert.match(r.violaciones[2].motivo, /ancla demasiado corta/u);
  assert.match(r.violaciones[3].motivo, /ancla demasiado corta «8»: .* o 2 si tiene un dígito/u);
  assert.match(r.violaciones[0].motivo, /sin marca/u);
});

test('checkReadme: ancla presente en la afirmación pero ausente en el respaldo', () => {
  const r = checkReadme('Usa high. <!-- respaldo: tests/r.test.mjs "high" -->', opts({ 'tests/r.test.mjs': RESPALDO_TEST }));
  assert.match(r.violaciones[0].motivo, /no aparece en tests\/r\.test\.mjs/u);
});

test('checkReadme: forma con dos anclas solo para números con los mismos dígitos', () => {
  const archivos = { 'tests/r.test.mjs': RESPALDO_TEST };
  const ok = checkReadme('Tope de 120.000 tokens. <!-- respaldo: tests/r.test.mjs "120.000" "120000" -->', opts(archivos));
  assert.equal(ok.ok, true);
  const mal = checkReadme('Usa medio. <!-- respaldo: tests/r.test.mjs "medio" "medium" -->', opts(archivos));
  assert.match(mal.violaciones[0].motivo, /solo para números y «medio» tiene letras/u);
  const otraCifra = checkReadme('Tope de 120.000 tokens. <!-- respaldo: tests/r.test.mjs "120.000" "12000" -->', opts(archivos));
  assert.match(otraCifra.violaciones[0].motivo, /mismos dígitos/u);
});

test('checkReadme: rutas inexistente, absoluta, con .., no versionada o circular → un motivo distinto cada una', () => {
  const archivos = { 'tests/r.test.mjs': RESPALDO_TEST, 'contracts/agents-publicados.json': 'medium, ver README.md' };
  const md = [
    'A medium. <!-- respaldo: tests/no.test.mjs "medium" -->',
    'B medium. <!-- respaldo: /etc/x "medium" -->',
    'C medium. <!-- respaldo: C:/x "medium" -->',
    'D medium. <!-- respaldo: tests/../x "medium" -->',
    'E medium. <!-- respaldo: tests/r.test.mjs "medium" -->',
    'F medium. <!-- respaldo: contracts/agents-publicados.json "medium" -->',
  ].join('\n\n');
  const r = checkReadme(md, opts(archivos, { tracked: (ruta) => ruta !== 'tests/r.test.mjs' }));
  const motivos = r.violaciones.map((v) => v.motivo);
  assert.equal(motivos.length, 6);
  assert.match(motivos[0], /no existe/u);
  assert.match(motivos[1], /absoluta/u);
  assert.match(motivos[2], /absoluta/u);
  assert.match(motivos[3], /\.\./u);
  assert.match(motivos[4], /no está versionad/u);
  assert.match(motivos[5], /circular/u);
});

test('checkReadme: respaldo que existe pero no se puede leer', () => {
  const r = checkReadme('Usa medium. <!-- respaldo: tests/r.test.mjs "medium" -->', opts({ 'tests/r.test.mjs': '' }, {
    read: () => { throw new Error('EACCES'); },
  }));
  assert.match(r.violaciones[0].motivo, /no se pudo leer.*EACCES/u);
});

test('checkReadme: marca mal formada', () => {
  const r = checkReadme('Usa medium. <!-- respaldo: tests/r.test.mjs medium -->', opts({}));
  assert.match(r.violaciones[0].motivo, /mal formada/u);
});

test('checkReadme: sin-respaldo corto, 6 permitidos, 7 rechazados', () => {
  const corto = checkReadme('Público. <!-- sin-respaldo: corto -->', opts({}));
  assert.match(corto.violaciones[0].motivo, /15 caracteres/u);
  const seis = Array.from({ length: 6 }, (_, i) => `P${i}. <!-- sin-respaldo: descripción del público número ${i} -->`).join('\n\n');
  const r6 = checkReadme(seis, opts({}));
  assert.equal(r6.ok, true);
  assert.equal(r6.sinRespaldo.length, 6);
  const r7 = checkReadme(`${seis}\n\nP7. <!-- sin-respaldo: descripción del público número 7 -->`, opts({}));
  assert.equal(r7.ok, false);
  assert.equal(r7.violaciones.length, 1);
  assert.equal(r7.violaciones[0].linea, 13);
  assert.match(r7.violaciones[0].motivo, /tope/u);
});

test('checkReadme: README vacío o solo con títulos nunca aprueba', () => {
  for (const md of ['', '# Uno\n\n## Dos\n\n```\ncódigo\n```']) {
    const r = checkReadme(md, opts({}));
    assert.equal(r.ok, false);
    assert.equal(r.afirmaciones, 0);
    assert.match(r.violaciones[0].motivo, /ninguna afirmación/u);
  }
});

test('main: afirmación sin marca y varias violaciones → todas listadas y exit 1', () => {
  const dir = proyecto('Primera sin marca.\n\nSegunda sin marca que es bastante más larga que sesenta caracteres de largo total.\n', {});
  try {
    const r = correr(['check', join(dir, 'README.md')]);
    assert.equal(r.code, 1);
    assert.deepEqual(r.err, [
      'REJECTED: README.md:1: afirmación sin marca de respaldo «Primera sin marca.»',
      'REJECTED: README.md:3: afirmación sin marca de respaldo «Segunda sin marca que es bastante más larga que sesenta cara»',
    ]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: camino feliz con conteos N/M/K y líneas LIMITE', () => {
  const md = [
    '# IA Stack',
    'Esfuerzo `medium` siempre. <!-- respaldo: tests/r.test.mjs "medium" -->',
    '',
    '| Tope | Valor |',
    '|---|---|',
    '| orquestador | 120.000 <!-- respaldo: tests/r.test.mjs "120.000" "120000" --> |',
    '',
    '- Licencia libre. <!-- respaldo: LICENSE "Licencia libre" -->',
    '',
    'Para quien empieza. <!-- sin-respaldo: es una descripción del público -->',
  ].join('\n');
  const dir = proyecto(md, { 'tests/r.test.mjs': RESPALDO_TEST, LICENSE: LICENCIA });
  try {
    const r = correr(['check', 'README.md'], { cwd: dir });
    assert.equal(r.code, 0, r.err.join('\n'));
    assert.equal(r.out[0], 'OK: 3 afirmación(es) con respaldo en 2 archivo(s); 1 sin respaldo declarada(s).');
    assert.equal(r.out[1], 'LIMITE: README.md:10: sin respaldo: es una descripción del público');
    assert.match(r.out[2], /^LIMITE: comprueba que cada afirmación NOMBRE un respaldo versionado/u);
    assert.equal(r.out.length, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: sin ruta y sin README en un runtime instalado (INSTALADO.json) → VACÍO y exit 0', () => {
  const dir = proyecto(null, { 'INSTALADO.json': '{}' });
  try {
    const r = correr(['check'], { root: dir });
    assert.equal(r.code, 0);
    assert.match(r.out[0], new RegExp(`^${EMPTY}: no hay README en `, 'u'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: sin ruta y con README en la raíz lo verifica', () => {
  const dir = proyecto('Sin marca.\n');
  try {
    assert.equal(correr(['check'], { root: dir }).code, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: ruta explícita ausente → REJECTED y exit 1', () => {
  const dir = proyecto(null);
  try {
    const r = correr(['check', join(dir, 'README.md')]);
    assert.equal(r.code, 1);
    assert.match(r.err[0], /^REJECTED: no existe el README/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('main: README ilegible (error distinto de ENOENT) → REJECTED y exit 1', () => {
  const r = correr(['check', 'README.md'], { read: () => { throw Object.assign(new Error('EACCES: permiso'), { code: 'EACCES' }); } });
  assert.equal(r.code, 1);
  assert.match(r.err[0], /^REJECTED: no se pudo leer el README.*EACCES/u);
});

test('main: tracked y limpio por defecto usan git dentro de un repo temporal', () => {
  const md = 'Esfuerzo medium. <!-- respaldo: tests/r.test.mjs "medium" -->\n\nLicencia libre. <!-- respaldo: LICENSE "Licencia libre" -->\n';
  const dir = proyecto(md, { 'tests/r.test.mjs': RESPALDO_TEST, LICENSE: LICENCIA });
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' });
    git('init', '-q');
    git('add', 'tests/r.test.mjs');
    git('commit', '-q', '-m', 'x');
    const out = [];
    const err = [];
    const code = main(['check', join(dir, 'README.md')], { write: (l) => out.push(l), writeError: (l) => err.push(l) });
    assert.equal(code, 1);
    assert.equal(err.length, 1);
    assert.match(err[0], /README\.md:3: .*LICENSE no está versionad/u);
    git('add', 'LICENSE');
    git('commit', '-q', '-m', 'y');
    assert.equal(main(['check', join(dir, 'README.md')], { write: () => {}, writeError: () => {} }), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('lineasEjecutables: un escape al final del fuente adentro de un string no rompe', () => {
  assert.deepEqual(lineasEjecutables("'abc\\"), ["'abc\\"]);
});

test('ejecución directa: el guard corre main con los valores por defecto y propaga el error de uso', () => {
  const r = spawnSync(process.execPath, [script, 'inesperado'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), USAGE);
});
