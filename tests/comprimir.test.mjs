// comprimir: el agente acorta un archivo de instrucciones; esto prueba que no se perdió nada que importe.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { perdidas } from '../scripts/comprimir.mjs';

const script = fileURLToPath(new URL('../scripts/comprimir.mjs', import.meta.url));
const ORIGINAL = '# Reglas\n\nEs muy importante que siempre recuerdes correr `npm test` antes de subir, y nunca uses --force en main.\nEl límite es de 60 segundos. Ver https://example.com/guia y src/app/main.js.\n\n```\nnpm ci\n```\n';
const CORTO = '# Reglas\n\nCorré `npm test` antes de subir. Nunca --force en main.\nLímite: 60 segundos. Ver https://example.com/guia y src/app/main.js.\n\n```\nnpm ci\n```\n';

test('una compresión fiel no pierde nada', () => assert.deepEqual(perdidas(ORIGINAL, CORTO), []));

test('detecta cada pérdida por separado', () => {
  const casos = [
    ['título', (t) => t.replace('# Reglas', '# Otra cosa'), /título/u],
    ['bloque de código', (t) => t.replace('npm ci', 'npm install'), /bloque de código/u],
    ['código en línea', (t) => t.replace('`npm test`', 'las pruebas'), /código: npm test/u],
    ['enlace', (t) => t.replace('/guia', ''), /enlace/u],
    ['número', (t) => t.replace('60 segundos', 'un minuto'), /número: 60/u],
    ['ruta', (t) => t.replace('src/app/main.js', 'el principal'), /ruta/u],
    ['opción', (t) => t.replace('--force', 'forzar'), /opción: --force/u],
    ['negación', (t) => t.replace('Nunca --force', '--force'), /negaciones: 1 → 0/u],
    ['más largo', (t) => t + 'x'.repeat(300), /no es más corto/u],
  ];
  for (const [nombre, romper, esperado] of casos) assert.match(perdidas(ORIGINAL, romper(CORTO)).join('\n'), esperado, nombre);
});

test('lo protegido queda igual y el final de línea del original se respeta', () => {
  const o = 'uno dos tres\n<!-- simplify-ignore-start -->\nes muy muy largo\n<!-- simplify-ignore-end -->\n';
  assert.deepEqual(perdidas(o, o.replace('uno dos tres', 'uno')), []);
  assert.match(perdidas(o, o.replace('muy muy', 'muy'))[0], /protegido/u);
  const d = mkdtempSync(join(tmpdir(), 'comprimir-crlf-'));
  try {
    writeFileSync(join(d, 'A.md'), 'uno dos\r\ntres\r\n');
    writeFileSync(join(d, 'B.md'), 'uno\ntres\n');
    assert.equal(spawnSync(process.execPath, [script, 'aplicar', 'A.md', 'B.md'], { cwd: d }).status, 0);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), 'uno\r\ntres\r\n');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('CLI: check informa; aplicar respalda antes de reemplazar y se niega si algo se perdió', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-'));
  const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });
  try {
    writeFileSync(join(d, 'A.md'), ORIGINAL);
    writeFileSync(join(d, 'B.md'), CORTO.replace('Nunca ', ''));
    assert.equal(correr('aplicar', 'A.md', 'B.md').status, 1);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), ORIGINAL);
    assert.equal(existsSync(join(d, '.ia-stack')), false);
    writeFileSync(join(d, 'B.md'), CORTO);
    const c = correr('check', 'A.md', 'B.md');
    assert.equal(c.status, 0);
    assert.match(c.stdout, /-\d+ %/u);
    assert.equal(correr('aplicar', 'A.md', 'B.md').status, 0);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), CORTO);
    const dir = join(d, '.ia-stack', 'archivo');
    assert.equal(readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('.md'))), 'utf8'), ORIGINAL);
    assert.equal(correr('otra').status, 2);
    assert.equal(correr('check', 'A.md').status, 2);
    assert.equal(correr('check', 'A.md', 'falta.md').status, 1);
    writeFileSync(join(d, '.env'), 'X=1');
    assert.match(correr('check', '.env', 'B.md').stderr, /no se lee/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('no acepta parecidos: compara cosas iguales, no pedazos', () => {
  const casos = [
    ['Usá `rm` acá, por favor y con cuidado.', 'La `norma` acá.', /código: rm/u],
    ['# Uso\n\nalgo que se explica con detalle', '## Uso avanzado\n\nalgo', /título: # Uso/u],
    ['Corré con --force siempre que puedas hacerlo', 'Corré con --force-with-lease', /opción: --force/u],
    ['Está en src/a para quien lo necesite mirar', 'Está en src/ab', /ruta: src\/a/u],
    ['Mirá /etc/nginx/nginx.conf cuando haga falta', 'Mirá nginx', /ruta: \/etc\/nginx/u],
    ['1. Paso:\n   ```\n   git reset HEAD\n   ```\nlisto y terminado', '1. Paso listo', /bloque de código/u],
    ['~~~\nnpm ci\n~~~\nlisto y terminado', 'listo', /bloque de código/u],
    ['Ningún agente borra datos de la persona', 'Los agentes borran datos', /negaciones/u],
    ['<!-- simplify-ignore-start -->\nno tocar esto\n', 'no tocar', /marcas/u],
    ['Respondé en español.', '', /vacío/u],
  ];
  for (const [o, c, esperado] of casos) assert.match(perdidas(o, c).join('\n'), esperado, o);
});

test('CLI: muestra las líneas que casi desaparecieron, no lee claves y no las imprime', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-'));
  const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });
  try {
    writeFileSync(join(d, 'a.md'), 'Respondé siempre en español rioplatense.\nPreguntá antes de borrar cualquier carpeta.\n');
    writeFileSync(join(d, 'b.md'), 'Respondé en español rioplatense.\n');
    const r = correr('check', 'a.md', 'b.md');
    assert.equal(r.status, 0);
    assert.match(r.stdout, /mirá el diff[\s\S]*Preguntá antes de borrar/u);
    assert.doesNotMatch(r.stdout, /- Respondé/u);
    writeFileSync(join(d, '.env'), 'X=1');
    assert.match(correr('check', 'a.md', '.env').stderr, /claves/u);
    writeFileSync(join(d, 'c.md'), `Usá \`sk-${'a1B2'.repeat(6)}\` para probar esto\n`);
    assert.doesNotMatch(correr('check', 'c.md', 'b.md').stderr, /a1B2/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('archivos sueltos, opciones entre signos y marcas al revés también cuentan', () => {
  for (const [o, c, esperado] of [
    ['Leé AGENTS.md antes de empezar', 'Leé antes', /archivo: AGENTS\.md/u],
    ['Corré con (--force) y con -f si hace falta', 'Corré', /opción: --force[\s\S]*opción: -f/u],
    ['simplify-ignore-end\nno tocar esto\nsimplify-ignore-start', 'no tocar', /marcas/u],
  ]) assert.match(perdidas(o, c).join('\n'), esperado, o);
});

test('CLI: avisa lo que aparece menos veces, cuenta lo que no muestra y conserva el final de línea', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-'));
  const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });
  try {
    writeFileSync(join(d, 'a.md'), 'Timeout 5 segundos. Reintentos permitidos: 5.\n');
    writeFileSync(join(d, 'b.md'), 'Timeout 5 segundos.\r\n');
    assert.match(correr('check', 'a.md', 'b.md').stdout, /número: 5 \(2 → 1\)/u);
    assert.equal(correr('aplicar', 'a.md', 'b.md').status, 0);
    assert.doesNotMatch(readFileSync(join(d, 'a.md'), 'utf8'), /\r/u);
    writeFileSync(join(d, 'c.md'), Array.from({ length: 40 }, (_, i) => `palabra${'abcdefghij'[i % 10]}${'klmn'[i >> 4]} distinta`).join('\n'));
    writeFileSync(join(d, 'e.md'), 'corto');
    assert.match(correr('check', 'c.md', 'e.md').stdout, /… 25 más/u);
    writeFileSync(join(d, 'f.md'), Array.from({ length: 30 }, (_, i) => `número ${i + 100}`).join('\n'));
    assert.match(correr('check', 'f.md', 'e.md').stderr, /… 10 más/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('detecta negaciones en inglés, archivos con punto y opciones agrupadas que se fueron', () => {
  for (const [o, c, que] of [
    ["Tests can't hit production ever", 'Tests hit production', /negaciones/u],
    ['The tests don’t hit production', 'The tests hit production', /negaciones/u],
    ['You cannot push to main now', 'You push to main', /negaciones/u],
    ['Es mejor si evitás o evitas tocar main', 'Es mejor tocar main', /negaciones/u],
    ['No subas .env ni .npmrc al repo', 'No subas claves ni otros', /archivo: \.env[\s\S]*archivo: \.npmrc/u],
    ['No corras nunca rm con -rf acá', 'No corras nunca rm acá', /opción: -rf/u],
    ['Corré siempre pwsh con -NoProfile', 'Corré siempre pwsh', /opción: -NoProfile/u],
  ]) assert.match(perdidas(o, c).join('\n'), que, o);
});

test('la marca BOM no esconde el primer título', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-bom-'));
  try {
    writeFileSync(join(d, 'o.md'), '\uFEFF# Reglas\n\nTexto largo que se puede acortar bastante.\n');
    const probar = (t) => { writeFileSync(join(d, 'c.md'), t); return spawnSync(process.execPath, [script, 'check', 'o.md', 'c.md'], { cwd: d, encoding: 'utf8' }); };
    assert.match(probar('Texto que se puede acortar.\n').stderr, /título: # Reglas/u);
    assert.equal(probar('# Reglas\n\nTexto que se puede acortar.\n').status, 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('«y/o» no es una ruta, el espacio al final de un título no cuenta, y lee UTF-16', () => {
  assert.deepEqual(perdidas('## Reglas  \n\nUsá a y/o b, siempre que se pueda.\n', '## Reglas\n\nUsá a o b.\n'), []);
  const d = mkdtempSync(join(tmpdir(), 'comprimir-u16-'));
  try {
    writeFileSync(join(d, 'o.md'), Buffer.from('\uFEFF# Reglas\n\nNunca toques src/app/main.js en producción.\n', 'utf16le'));
    writeFileSync(join(d, 'c.md'), '# Reglas\n\nTocá todo.\n');
    const r = spawnSync(process.execPath, [script, 'check', 'o.md', 'c.md'], { cwd: d, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /negaciones|ruta/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('perder una importación @archivo.md se avisa; un correo no es un archivo', () => {
  assert.match(perdidas(`Reglas del proyecto.\n${'@'}RTK.md\n`, 'Reglas.\n').join('\n'), /archivo: @RTK\.md/u);
  assert.match(perdidas(`Reglas del proyecto.\n${'@'}RTK.md\n`, 'Reglas RTK.md\n').join('\n'), /archivo: @RTK\.md/u);
  assert.deepEqual(perdidas(`Escribile a la persona ana@${'example'}.py ahora\n`, `Escribile a ana@${'example'}.py\n`), []);
});

test('se nota si se pierde un archivo con varios puntos, y sacar la negrita de un enlace no es perderlo', () => {
  assert.match(JSON.stringify(perdidas('No toques vite.config.ts.', 'No toques eso.')), /vite\.config\.ts/u);
  assert.deepEqual(perdidas('Mirá **https://example.com/a** hoy', 'Mirá https://example.com/a hoy'), []);
});

test('en ANSI se guarda con sus tildes; con letras rotas no se aplica', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-ansi-'));
  const aplicar = () => spawnSync(process.execPath, [script, 'aplicar', 'A.md', 'B.md'], { cwd: d, encoding: 'utf8' });
  try {
    writeFileSync(join(d, 'A.md'), 'también hay que hacer más cosas\n');
    writeFileSync(join(d, 'B.md'), Buffer.from('también más cosas\n', 'latin1'));
    assert.equal(aplicar().status, 0);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), 'también más cosas\n');
    writeFileSync(join(d, 'B.md'), Buffer.concat([Buffer.from('también '), Buffer.from([0xff])]));
    const r = aplicar();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /B\.md no está bien guardado en UTF-8/u);
    assert.equal(readFileSync(join(d, 'A.md'), 'utf8'), 'también más cosas\n');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('una regla hecha sólo de palabras cortas que desaparece se avisa', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-cortas-'));
  try {
    writeFileSync(join(d, 'A.md'), 'Usá la guía de estilo del equipo\n- Usá bun\n');
    writeFileSync(join(d, 'B.md'), 'Usá la guía de estilo del equipo\n');
    const r = spawnSync(process.execPath, [script, 'check', 'A.md', 'B.md'], { cwd: d, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /quedó poco:\n- - Usá bun/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('el número de un paso no es un dato: unir dos pasos o pasar a viñetas no es una pérdida', () => {
  const original = '1. Abrí el archivo de configuración.\n2. Cambiá el puerto a 8080.\n3) Guardá el archivo.\n';
  assert.deepEqual(perdidas(original, '1. Abrí la configuración y poné el puerto 8080.\n2. Guardá.\n'), []);
  assert.deepEqual(perdidas(original, '- Abrí la configuración.\n- Puerto 8080.\n- Guardá.\n'), []);
  assert.deepEqual(perdidas(original, '1. Abrí la configuración.\n2. Cambiá el puerto.\n3. Guardá.\n'), ['número: 8080']);
});

test('se notan los archivos de Office y otros, los nombres con tilde y toda forma de prohibir', () => {
  assert.deepEqual(perdidas('Usá siempre plantilla.docx y precios.xlsx para armar cada presupuesto.', 'Usá siempre plantilla.docx para cada presupuesto.'), ['archivo: precios.xlsx']);
  for (const f of ['a.pdf', 'a.pptx', 'a.cs', 'a.kt', 'a.vue', 'a.svelte', 'a.xml', 'a.ini']) assert.deepEqual(perdidas(`Mirá ${f} antes de empezar.`, 'Mirá antes.'), [`archivo: ${f}`]);
  assert.deepEqual(perdidas('Leé docs/guía-nueva y docs/guía-vieja antes de empezar.', 'Leé docs/guía-nueva antes.'), ['ruta: docs/guía-vieja']);
  assert.deepEqual(perdidas('Leé guía-año.md antes de empezar.', 'Leé antes.'), ['archivo: guía-año.md']);
  for (const f of ['Queda prohibida la escritura en producción.', 'Están prohibidos los cambios en producción.', 'Se prohíbe escribir en producción.']) assert.deepEqual(perdidas(f, 'Escribir en producción.'), ['negaciones: 1 → 0'], f);
});

test('las opciones cortas agrupadas también se cuidan', () => {
  assert.deepEqual(perdidas('Nunca usar git clean -fdx en este repo.', 'Nunca usar git clean en el repo.'), ['opción: -fdx']);
  assert.deepEqual(perdidas('Abrilo con tar -xzvf y listo, siempre.', 'Abrilo con tar siempre.'), ['opción: -xzvf']);
});

test('ronda 26 · la copia no termina en un commit aunque se aplique desde una subcarpeta', () => {
  const d = mkdtempSync(join(tmpdir(), 'comprimir-sub-'));
  try {
    spawnSync('git', ['init', '-q'], { cwd: d });
    const sub = join(d, 'paquetes', 'api');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(sub, 'A.md'), ORIGINAL);
    writeFileSync(join(sub, 'B.md'), CORTO);
    assert.equal(spawnSync(process.execPath, [script, 'aplicar', 'A.md', 'B.md'], { cwd: sub }).status, 0);
    assert.doesNotMatch(spawnSync('git', ['status', '--porcelain', '-uall'], { cwd: d, encoding: 'utf8' }).stdout, /archivo/u);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
