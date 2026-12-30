// mapa: encontrar sin leer. Consulta en vivo lo que git sigue o seguiría; ningún índice que envejezca.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import test, { after, before } from 'node:test';
import { PRIVADO, noAbrir } from '../scripts/mapa.mjs';

const script = fileURLToPath(new URL('../scripts/mapa.mjs', import.meta.url));
let d;
const poner = (ruta, texto) => { mkdirSync(dirname(join(d, ruta)), { recursive: true }); writeFileSync(join(d, ruta), texto); };
const git = (...a) => spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', ...a], { cwd: d });
const correr = (...a) => spawnSync(process.execPath, [script, ...a], { cwd: d, encoding: 'utf8' });

/** Un zip sin comprimir: alcanza para probar Office. */
function zip(miembros) {
  const [locales, central] = [[], []];
  let pos = 0;
  for (const [nombre, texto] of Object.entries(miembros)) {
    const [n, b] = [Buffer.from(nombre), Buffer.from(texto)];
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt32LE(b.length, 18); l.writeUInt32LE(b.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt32LE(b.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locales.push(l, n, b); central.push(c, n); pos += 30 + n.length + b.length;
  }
  const dir = Buffer.concat(central);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50); fin.writeUInt16LE(Object.keys(miembros).length, 10); fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...locales, dir, fin]);
}

before(() => {
  d = mkdtempSync(join(tmpdir(), 'mapa-'));
  git('init', '-q');
  poner('src/carrito.js', "import x from 'y';\nexport function calcularTotal(items) {\n  return items.length;\n}\nconst IVA = 21;\n  const interno = 1;\nclass Carrito {}\n");
  poner('src/pantalla.js', "import { calcularTotal } from './carrito.js';\nconsole.log(calcularTotal([]));\n");
  poner('src/calcularTotales.py', 'def otra_cosa():\n    pass\n');
  poner('docs/guia.md', '# Guía\n\ntexto del carrito\n\n## Uso\n');
  poner('package-lock.json', '{"calcularTotal": 1}');
  poner('.env', 'calcularTotal=1\n');
  poner('datos.json', JSON.stringify({ tienda: { nombre: 'x', items: [1, 2, 3] }, activo: true, nada: null }));
  git('add', '-A', '-f'); git('commit', '-qm', 'uno');
  poner('src/carrito.js', "import x from 'y';\nexport function calcularTotal(items) {\n  return items.length;\n}\nconst IVA = 21;\n  const interno = 1;\nclass Carrito {}\n// fin\n");
  git('commit', '-qam', 'dos');
});
after(() => rmSync(d, { recursive: true, force: true }));

test('simbolo: la definición primero, después los usos, con archivo y línea', () => {
  const l = correr('simbolo', 'calcularTotal').stdout.trim().split('\n');
  assert.equal(l[0], 'src/carrito.js:2 define · export function calcularTotal(items) {');
  assert.match(l[1], /^src\/pantalla\.js:1 usa · /u);
  assert.equal(l.length, 4);
  assert.equal(l[3], 'Puede haber más: 1 archivo sin leer (generados, de terceros, registros, Office, PDF, ilegibles o con claves).'); // el .env; el lock no cuenta
  assert.doesNotMatch(l.join('\n'), /package-lock|\.env/u);
});

test('donde: junta nombre de archivo, definiciones y texto; lo mejor arriba', () => {
  const s = correr('donde', 'carrito', 'total').stdout;
  assert.match(s.split('\n')[0], /^src\/carrito\.js:2 · /u);
  assert.match(s, /docs\/guia\.md:3 · texto del carrito/u);
  assert.match(correr('donde', 'zzz').stdout, /^Sin resultados/u);
});

test('texto: literal, sin expresiones regulares; máximo 8 y dice cuántos faltan', () => {
  assert.match(correr('texto', 'calcularTotal([])').stdout, /^src\/pantalla\.js:2 · /u);
  assert.match(correr('texto', 'a.*b').stdout, /^Sin resultados/u);
  poner('src/muchos.js', Array.from({ length: 30 }, () => `marca ${'x'.repeat(300)}`).join('\n'));
  const l = correr('texto', 'marca').stdout.trim().split('\n');
  assert.equal(l.length, 10); // 8 resultados, lo que falta y el aviso de lo que no se leyó
  assert.equal(l[8], '… 22 más: afiná la búsqueda');
  assert.ok(l.every((x) => x.length <= 200));
  rmSync(join(d, 'src/muchos.js'));
});

test('no muestra claves aunque estén en el código', () => {
  const clave = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
  poner('src/mal.js', `const llave = '${clave}';\n`);
  const s = correr('texto', 'llave').stdout;
  assert.match(s, /clave tapada/u);
  assert.doesNotMatch(s, /ghp_/u);
  rmSync(join(d, 'src/mal.js'));
});

test('zonas: carpetas, lo más tocado y qué no abrir, en poco espacio', () => {
  const s = correr().stdout;
  assert.equal(s, correr('zonas').stdout);
  assert.match(s, /src\/ +3 archivos/u);
  assert.match(s, /src\/carrito\.js \(2\)/u);
  assert.match(s, /package-lock\.json · generado/u);
  assert.ok(s.length <= 3000);
});

test('zonas recorta en 3.000 caracteres y lo dice', () => {
  for (let i = 0; i < 200; i++) poner(`carpeta-con-nombre-largo-${i}/a.js`, '');
  const s = correr('zonas').stdout;
  assert.ok(s.length <= 3000);
  assert.match(s, /carpetas más/u);
  for (let i = 0; i < 200; i++) rmSync(join(d, `carpeta-con-nombre-largo-${i}`), { recursive: true });
});

test('esquema: código, títulos y JSON con su línea o su tamaño', () => {
  assert.equal(correr('esquema', 'src/carrito.js').stdout, '8 líneas\n2 export function calcularTotal(items) {\n5 const IVA = 21;\n7 class Carrito {}\n');
  assert.equal(correr('esquema', 'docs/guia.md').stdout, '5 líneas\n1 # Guía\n5 ## Uso\n');
  assert.equal(correr('esquema', 'datos.json').stdout, 'tienda: objeto (2)\ntienda.nombre: string\ntienda.items: lista (3)\nactivo: boolean\nnada: null\n');
  poner('roto.json', '{');
  assert.match(correr('esquema', 'roto.json').stdout, /^1 línea\nno es JSON válido\n$/u);
  poner('lista.json', '[{"a":1},{"a":2}]');
  assert.equal(correr('esquema', 'lista.json').stdout, 'lista (2)\n0: objeto (1)\n0.a: number\n');
});

test('esquema y leer: Word, PowerPoint, Excel y páginas de PDF', () => {
  const p = (t, estilo = '') => `<w:p>${estilo && `<w:pPr><w:pStyle w:val="${estilo}"/></w:pPr>`}<w:r><w:t>${t}</w:t></w:r></w:p>`;
  poner('a.docx', zip({ 'word/document.xml': `<w:body>${p('Informe &amp; más', 'Heading1')}${p('uno')}${p('Cierre', 'Ttulo2')}</w:body>` }));
  assert.equal(correr('esquema', 'a.docx').stdout, '3 párrafos\n1 Informe & más\n3 Cierre\n');
  assert.equal(correr('leer', 'a.docx', '2-3').stdout, '2 uno\n3 Cierre\n');
  poner('a.pptx', zip({ 'ppt/slides/slide2.xml': '<a:p><a:r><a:t>Dos</a:t></a:r></a:p>', 'ppt/slides/slide1.xml': '<a:p><a:r><a:t>Uno</a:t></a:r></a:p><a:p><a:r><a:t>detalle</a:t></a:r></a:p>' }));
  assert.equal(correr('esquema', 'a.pptx').stdout, '2 diapositivas\n1 Uno\n2 Dos\n');
  assert.equal(correr('leer', 'a.pptx', '1-1').stdout, '1 Uno / detalle\n');
  poner('a.xlsx', zip({ 'xl/workbook.xml': '<sheets><sheet name="Ventas" sheetId="1"/><sheet name="Costos" sheetId="2"/></sheets>' }));
  assert.equal(correr('esquema', 'a.xlsx').stdout, '2 hojas\n1 Ventas\n2 Costos\n');
  poner('a.pdf', '%PDF-1.4\n1 0 obj <</Type /Pages /Count 2>>\n2 0 obj <</Type /Page>>\n3 0 obj <</Type/Page>>');
  assert.match(correr('esquema', 'a.pdf').stdout, /^2 páginas/u);
  poner('b.pdf', Buffer.concat([Buffer.from('%PDF-1.5\n1 0 obj <</Type /ObjStm /Filter /FlateDecode>>\nstream\n'), deflateSync('<</Type /Page>> <</Type /Page>> <</Type /Page>>'), Buffer.from('\nendstream')]));
  assert.match(correr('esquema', 'b.pdf').stdout, /^3 páginas/u);
  poner('c.pdf', '%PDF-1.5\n<</Type /ObjStm>>\nstream\nroto\nendstream');
  assert.match(correr('esquema', 'c.pdf').stderr, /no se pudo contar/u);
  poner('d.docx', 'no es zip');
  assert.equal(correr('esquema', 'd.docx').status, 1);
  poner('e.docx', zip({ 'otro.xml': '' }));
  assert.equal(correr('esquema', 'e.docx').status, 1);
  assert.equal(correr('leer', 'a.xlsx', '1-2').status, 2);
});

test('noAbrir: lo generado, lo ajeno, los registros y lo enorme', () => {
  for (const [ruta, bytes, motivo] of [['pnpm-lock.yaml', 1, 'generado'], ['a/app.min.js', 1, 'generado'], ['dist/x.js', 1, 'generado'], ['vendor/x.js', 1, 'de terceros'],
    ['salida.log', 1, 'registro'], ['datos.csv', 200000, 'más de 100 KB'], ['foto.png', 2000000, 'binario']]) assert.equal(noAbrir(ruta, bytes), motivo, ruta);
  assert.equal(noAbrir('src/a.js', 5000), null);
});

test('uso incorrecto sale 2; archivo inexistente, privado o fuera de git sale 1', () => {
  for (const a of [['otra'], ['simbolo'], ['texto'], ['donde'], ['esquema'], ['leer', 'a.docx'], ['leer', 'a.docx', 'x']]) assert.equal(correr(...a).status, 2, a.join(' '));
  assert.equal(correr('esquema', 'falta.js').status, 1);
  assert.match(correr('esquema', '.env').stderr, /claves/u);
  const fuera = mkdtempSync(join(tmpdir(), 'mapa-fuera-'));
  try { assert.match(spawnSync(process.execPath, [script, 'zonas'], { cwd: fuera, encoding: 'utf8' }).stderr, /no es un repo git/u); } finally { rmSync(fuera, { recursive: true, force: true }); }
});

test('casos raros: binario sin extensión, archivo borrado, varias definiciones, Office incompleto y muchos cerrados', () => {
  poner('crudo', Buffer.from('raro\0raro'));
  poner('src/dos.js', 'usa(raro);\nfunction raro() {}\nraro();\nclass raro {}\n');
  const l = correr('simbolo', 'raro').stdout.trim().split('\n').map((x) => x.split(' ')[1]);
  assert.deepEqual(l.slice(0, 4), ['define', 'define', 'usa', 'usa']);
  assert.equal(l.length, 5); // más el aviso de lo que no se leyó
  poner('src/borrado.js', 'raro');
  git('add', 'src/borrado.js');
  rmSync(join(d, 'src/borrado.js'));
  assert.doesNotMatch(correr('texto', 'raro').stdout, /borrado|crudo/u);
  poner('v.docx', zip({ 'word/document.xml': '<w:body/>' }));
  assert.equal(correr('esquema', 'v.docx').stdout, '0 párrafos\n');
  poner('v.pptx', zip({ 'ppt/slides/slide1.xml': '<p:sld/>', 'ppt/presentation.xml': '' }));
  assert.equal(correr('esquema', 'v.pptx').stdout, '1 diapositiva\n1 \n');
  poner('w.pptx', zip({ 'ppt/presentation.xml': '' }));
  assert.equal(correr('esquema', 'w.pptx').status, 1);
  for (let i = 0; i < 14; i++) poner(`logs/${i}.log`, '');
  assert.match(correr('zonas').stdout, /… 3 más/u);
});

test('un miembro cifrado de un Office no rompe la lectura', () => {
  const z = zip({ 'word/document.xml': '<w:p ><w:t>x</w:t></w:p>', 'otro.xml': 'y' });
  z.writeUInt16LE(1, z.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1')) + 8);
  poner('cifrado.docx', z);
  assert.equal(correr('leer', 'cifrado.docx', '1-1').stdout, '1 x\n');
});

test('una variable no es la definición de su clase; un método sí aparece en el esquema', () => {
  poner('src/u.js', 'const usuario = new Usuario();\nclass Usuario {\n  async guardarTodo(x) {\n    if (x) {\n    }\n  }\n}\n');
  assert.match(correr('simbolo', 'Usuario').stdout, /^src\/u\.js:2 define/u);
  const s = correr('esquema', 'src/u.js').stdout;
  assert.match(s, /3 +async guardarTodo/u);
  assert.doesNotMatch(s, / if \(/u);
});

test('donde también encuentra por nombre lo que no se abre, y avisa lo que no leyó', () => {
  poner('docs/contrato.docx', zip({ x: 'y' }));
  assert.match(correr('donde', 'contrato').stdout, /docs\/contrato\.docx · no busco adentro: usá .esquema./u);
  assert.match(correr('texto', 'cosaquenoexiste').stdout, /\d+ archivos? sin leer/u);
});

test('desde una subcarpeta busca en todo el proyecto', () => {
  const r = spawnSync(process.execPath, [script, 'simbolo', 'calcularTotal'], { cwd: join(d, 'docs'), encoding: 'utf8' });
  assert.match(r.stdout, /src\/carrito\.js:2 define/u);
});

test('no muestra el cuerpo de una clave de varias líneas ni archivos de credenciales', () => {
  poner('src/clave.js', `const k = \`-----BEGIN PRIVATE${' '}KEY-----\n${'MIIE'.repeat(16)}\n-----END PRIVATE${' '}KEY-----\`;\nconst despues = 1;\n`);
  assert.doesNotMatch(correr('texto', 'MIIE').stdout, /MIIEMIIE/u);
  assert.match(correr('simbolo', 'despues').stdout, /clave\.js:4 /u, 'la numeración no se corre');
  for (const f of ['prod.env', '.npmrc', '.netrc', 'config/secrets.yml', '.env.local']) assert.ok(PRIVADO.test(f), f);
  for (const f of ['.env.example', 'src/secretaria.js', 'environment.js']) assert.ok(!PRIVADO.test(f), f);
});

test('zonas con rutas larguísimas corta por línea y dice cuántas faltan; sin git, lo explica', () => {
  const otro = mkdtempSync(join(tmpdir(), 'mapa-largo-'));
  try {
    spawnSync('git', ['init', '-q'], { cwd: otro });
    for (let i = 0; i < 30; i++) { const c = join(otro, `${'c'.repeat(150)}${i}`); mkdirSync(c); writeFileSync(join(c, 'a.js'), 'x'); }
    const r = spawnSync(process.execPath, [script], { cwd: otro, encoding: 'utf8' });
    assert.ok(r.stdout.length <= 3000);
    assert.match(r.stdout, /… \d+ líneas más\n$/u);
    assert.match(spawnSync(process.execPath, [script], { cwd: otro, encoding: 'utf8', env: { ...process.env, PATH: '', Path: '' } }).stderr, /ENOENT/u);
  } finally { rmSync(otro, { recursive: true, force: true }); }
});

test('leer: rango invertido o fuera del documento, y párrafo vacío autocerrado', () => {
  poner('n.docx', zip({ 'word/document.xml': '<w:p w:rsidR="1"/><w:p><w:t>dos</w:t></w:p>' }));
  assert.match(correr('leer', 'n.docx', '2-2').stdout, /^2 dos/u);
  assert.match(correr('leer', 'n.docx', '2-1').stderr, /2 párrafos/u);
  assert.match(correr('leer', 'n.docx', '9-10').stderr, /2 párrafos/u);
});

test('un JSON con muchas claves dice cuántas faltan', () => {
  poner('muchas.json', JSON.stringify(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, 1]))));
  assert.match(correr('esquema', 'muchas.json').stdout, /… 20 claves más/u);
});

test('definiciones de otros lenguajes, y métodos con tipo de retorno', () => {
  poner('src/v.go', 'package v\nfunc (s *Server) Arrancar() {\n}\n');
  poner('src/V.java', 'class V {\n  public String getNombre() {\n  }\n  private List<String> otros()\n  {\n  }\n}\n');
  poner('src/v.ts', 'class W {\n  async buscarTodo(id: string): Promise<X> {\n  }\n}\n');
  poner('src/v.sql', 'CREATE TABLE IF NOT EXISTS usuarios (id int);\n');
  poner('src/v.kt', 'fun saludar() {}\n');
  for (const [n, donde] of [['Arrancar', 'v.go:2'], ['getNombre', 'V.java:2'], ['buscarTodo', 'v.ts:2'], ['usuarios', 'v.sql:1'], ['saludar', 'v.kt:1']]) assert.match(correr('simbolo', n).stdout, new RegExp(`${donde} define`, 'u'), n);
  assert.match(correr('esquema', 'src/v.go').stdout, /2 func/u);
  assert.match(correr('esquema', 'src/V.java').stdout, /getNombre[\s\S]*otros/u);
});

test('busca en archivos enormes, centra el recorte en lo encontrado y avisa si no vio la definición', () => {
  poner('src/enorme.ts', `${'// relleno\n'.repeat(12000)}export function escondida() {}\n`);
  assert.match(correr('simbolo', 'escondida').stdout, /enorme\.ts:12001 define/u);
  poner('src/larga.js', `const z = '${'a'.repeat(300)}AGUJA${'b'.repeat(300)}';\n`);
  assert.match(correr('texto', 'AGUJA').stdout, / · ….*AGUJA.*…\n/u);
  poner('src/build/gen.js', 'function soloGenerada() {}\n');
  poner('src/usa.js', 'soloGenerada();\n');
  assert.match(correr('simbolo', 'soloGenerada').stdout, /sin leer/u);
});

test('Office: orden real de las láminas, sin texto borrado, con espacios; y rango que se pasa', () => {
  const lamina = (t) => `<a:p><a:t>${t}</a:t></a:p>`;
  poner('o.pptx', zip({ 'ppt/presentation.xml': '<p:sldIdLst><p:sldId id="1" r:id="r3"/><p:sldId id="2" r:id="r1"/></p:sldIdLst>',
    'ppt/_rels/presentation.xml.rels': '<Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Target="slides/slide3.xml" Id="r3"/>', 'ppt/slides/slide1.xml': lamina('uno'), 'ppt/slides/slide3.xml': lamina('tres') }));
  assert.match(correr('leer', 'o.pptx', '1-1').stdout, /^1 tres/u);
  poner('c.docx', zip({ 'word/document.xml': '<w:p><w:t>Nombre</w:t><w:tab/><w:t>Juan</w:t><w:delText>viejo</w:delText><w:instrText xml:space="preserve">PAGEREF</w:instrText></w:p>' }));
  const s = correr('leer', 'c.docx', '1-9').stdout;
  assert.match(s, /^1 Nombre Juan\n.*tiene 1 párrafo/u);
  assert.doesNotMatch(s, /viejo|PAGEREF/u);
});

test('esquema: desde una subcarpeta con ruta de la raíz, JSON con BOM y títulos fuera de los bloques', () => {
  assert.equal(spawnSync(process.execPath, [script, 'esquema', 'docs/guia.md'], { cwd: join(d, 'src'), encoding: 'utf8' }).status, 0);
  poner('bom.json', '\ufeff{"clave1": 1}');
  assert.match(correr('esquema', 'bom.json').stdout, /clave1: number/u);
  poner('cerca.md', '# Real\n```sh\n# instalar\n```\n## Otro\n');
  const s = correr('esquema', 'cerca.md').stdout;
  assert.doesNotMatch(s, /instalar/u);
  assert.match(s, /1 # Real\n5 ## Otro/u);
});

test('reconoce SQL con esquema, comillas y «or replace», y métodos de C#, Java y TypeScript', () => {
  poner('sql/a.sql', 'CREATE TABLE public.usuarios (\n  id int\n);\nCREATE TABLE "Pedido" (\n);\ncreate or replace function public.total()\nreturns int;\nselect * from usuarios;\n');
  poner('src/A.cs', 'class A\n{\n    public void Guardar()\n    {\n    }\n}\n');
  poner('src/B.java', 'class B {\n  void cerrar() throws IOException {\n  }\n}\n');
  poner('src/c.ts', 'mapear<T>(x: T) {\n}\n');
  for (const [n, donde] of [['usuarios', 'sql/a.sql:1'], ['Pedido', 'sql/a.sql:4'], ['total', 'sql/a.sql:6'], ['Guardar', 'src/A.cs:3'], ['cerrar', 'src/B.java:2'], ['mapear', 'src/c.ts:1']]) assert.ok(correr('simbolo', n).stdout.startsWith(`${donde} define`), n);
  assert.match(correr('esquema', 'sql/a.sql').stdout, /1 CREATE TABLE public[\s\S]*4 CREATE TABLE "Pedido[\s\S]*6 create or replace/u);
});

test('dice cuando no reconoció nada, en vez de parecer un archivo sin estructura', () => {
  poner('compose.yml', 'services:\n  web:\n');
  poner('ts.json', '{ // nota\n}\n');
  assert.match(correr('esquema', 'compose.yml').stdout, /no reconocí definiciones/u);
  assert.match(correr('esquema', 'ts.json').stdout, /no es JSON válido/u);
});

test('donde acepta una frase entre comillas como varias palabras', () => {
  poner('src/acceso.js', '// login\n// usuario\n');
  assert.match(correr('donde', 'login usuario').stdout, /src\/acceso\.js/u);
});

test('lee UTF-16 de PowerShell, y cuenta lo que no puede leer y lo que guarda claves', () => {
  poner('notas.txt', Buffer.from('\uFEFFpalabraRara\r\n', 'utf16le'));
  assert.match(correr('texto', 'palabraRara').stdout, /notas\.txt:1/u);
  const antes = Number(/Hay (\d+)/u.exec(correr('texto', 'zzNoEstá').stdout)[1]);
  poner('crudo.dat', Buffer.from([1, 0, 2]));
  poner('.env.local', 'x');
  assert.equal(Number(/Hay (\d+)/u.exec(correr('texto', 'zzNoEstá').stdout)[1]), antes + 2);
});

test('credentials.ts es código; credentials.json no se abre; lo que no existe se dice', () => {
  assert.ok(!PRIVADO.test('src/auth/credentials.ts'));
  for (const r of ['credentials.json', '.aws/credentials', 'credentials.yml']) assert.ok(PRIVADO.test(r), r);
  assert.match(correr('leer', 'mal-escrito.docx', '1-3').stderr, /no existe/u);
  assert.match(correr('esquema', 'src').stderr, /no se pudo leer/u);
  const fuera = mkdtempSync(join(tmpdir(), 'mapa-fuera-'));
  try { assert.match(spawnSync(process.execPath, [script, 'esquema', 'nada.js'], { cwd: fuera, encoding: 'utf8' }).stderr, /no existe/u); } finally { rmSync(fuera, { recursive: true, force: true }); }
});

test('reconoce funciones flecha anidadas y clases con modificadores, y no toma un uso por definición', () => {
  poner('src/Boton.jsx', 'export function Boton() {\n  const alTocar = async () => {\n  };\n  setTimeout(function () {\n  });\n}\n');
  assert.match(correr('esquema', 'src/Boton.jsx').stdout, /2 {3}const alTocar/u);
  assert.doesNotMatch(correr('esquema', 'src/Boton.jsx').stdout, /setTimeout/u);
  poner('src/D.cs', 'public partial class Dueño\n{\n}\npublic record Ficha(int a);\n');
  poner('src/k.kt', 'data class Usuaria(val a: Int)\n');
  poner('src/v.go', 'if esValido(x) {\n}\nfunc esValido(x int) bool {\n}\n');
  for (const [n, d1] of [['Dueño', 'src/D.cs:1'], ['Ficha', 'src/D.cs:4'], ['Usuaria', 'src/k.kt:1'], ['esValido', 'src/v.go:3']]) assert.ok(correr('simbolo', n).stdout.startsWith(`${d1} define`), n);
});

test('Word sin estilos de título lo dice, y un archivo enorme se cuenta en vez de cortar la búsqueda', () => {
  poner('plano.docx', zip({ 'word/document.xml': '<w:p><w:t>hola</w:t></w:p>' }));
  assert.match(correr('esquema', 'plano.docx').stdout, /sin títulos/u);
  poner('gigante.csv', ''); truncateSync(join(d, 'gigante.csv'), 65 * 1024 * 1024);
  const r = correr('texto', 'zzNoEstá');
  assert.equal(r.status, 0, r.stderr);
  rmSync(join(d, 'gigante.csv'));
});

test('si hay dos archivos con la misma ruta relativa, dice cuál abrió', () => {
  poner('LEEME.md', '# Raíz\n'); poner('web/LEEME.md', '# Web\n');
  const r = spawnSync(process.execPath, [script, 'esquema', 'LEEME.md'], { cwd: join(d, 'web'), encoding: 'utf8' });
  assert.match(r.stdout, /# Web/u);
  assert.match(r.stderr, /hay otro.*raíz/u);
  assert.equal(correr('esquema', 'LEEME.md').stderr, '');
});

test('simbolo dice en qué otros archivos se usa lo que no entró', () => {
  for (const [i, n] of [['a', 9], ['b', 3], ...Array.from({ length: 11 }, (_, k) => [`c${k}`, 1])]) poner(`usos/${i}.js`, 'usarMucho();\n'.repeat(n));
  assert.match(correr('simbolo', 'usarMucho').stdout, /… 15 más: usos\/b\.js \(3\), [\s\S]*y 3 archivos más/u);
});

test('simbolo con pocos archivos los nombra todos', () => {
  poner('usos/solo.js', 'usarPoco();\n'.repeat(9));
  assert.match(correr('simbolo', 'usarPoco').stdout, /… 1 más: usos\/solo\.js \(1\)\n/u);
});

test('donde encuentra por nombre también lo que no se puede leer', () => {
  poner('img/logotipo.avif', Buffer.from([0, 1, 2]));
  assert.match(correr('donde', 'logotipo').stdout, /img\/logotipo\.avif/u);
});

test('Word: un cuadro de texto adentro de un párrafo no se come el resto', () => {
  poner('cuadro.docx', zip({ 'word/document.xml': '<w:body><w:p><w:r><w:txbxContent><w:p><w:t>cuadro</w:t></w:p></w:txbxContent></w:r><mc:Fallback><w:p><w:t>cuadro</w:t></w:p></mc:Fallback><w:r><w:t>texto del párrafo</w:t></w:r></w:p></w:body>' }));
  assert.equal(correr('leer', 'cuadro.docx', '1-9').stdout, '1 texto del párrafo\n2 cuadro\n(termina ahí: tiene 2 párrafos)\n');
});

test('esquema: clases con sangría y métodos con parámetros en varias líneas o con paréntesis adentro', () => {
  poner('src/largo.ts', ['namespace X {', '    public class Foo', '    {', '    }', '  interface Bar {', '}', 'class A {', '  constructor(', '    a,', '  ) {', '  }', '  on(cb: () => void) {', '  }', '  leer(a: number): Map<string, number> {', '  }',
    '  llamar(', '    1,', '  );', '  otra(() => {', '  });', '  abierta(', ...Array(40).fill('    1,')].join('\n'));
  assert.deepEqual(correr('esquema', 'src/largo.ts').stdout.trim().split('\n').slice(1).map((l) => Number(l.split(' ')[0])), [2, 5, 7, 8, 12, 14]);
});

test('un título de Word con « / » sale entero', () => {
  poner('barra.docx', zip({ 'word/document.xml': '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:t>Costos / beneficios</w:t></w:p>' }));
  assert.equal(correr('esquema', 'barra.docx').stdout, '1 párrafo\n1 Costos / beneficios\n');
});

test('un archivo que otro programa tiene tomado se cuenta y no frena la búsqueda', () => {
  poner('src/tomado.txt', 'calcularTotal');
  const traba = "import fs from 'node:fs'; import { syncBuiltinESMExports as s } from 'node:module'; const r = fs.readFileSync; fs.readFileSync = (p, ...a) => { if (String(p).endsWith('tomado.txt')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return r(p, ...a); }; s();";
  const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(traba)}`, script, 'simbolo', 'calcularTotal'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /carrito\.js/u);
  assert.doesNotMatch(r.stdout, /tomado/u);
});

test('PDF: cuenta por el total declarado, y avisa si una parte no se pudo leer', () => {
  poner('firmado.pdf', '%PDF-1.4\n<</Type /Pages /Kids [2 0 R] /Count 1>>\n<</Type /Page>>\n<</Count 1 /Type /Pages>>\n<</Type /Page>>');
  assert.match(correr('esquema', 'firmado.pdf').stdout, /^1 página:/u);
  poner('medio.pdf', '%PDF-1.5\n<</Type /Page>>\n<</Type /ObjStm>>\nstream\nroto\nendstream');
  assert.match(correr('esquema', 'medio.pdf').stdout, /^al menos 1 página/u);
});

test('esquema de Markdown: bloques anidados y código cerrado en el mismo renglón', () => {
  const [c3, c4] = ['`'.repeat(3), '`'.repeat(4)];
  poner('docs/anidado.md', `# Uno\n${c4}md\n${c3}sh\n# comentario\n${c3}\n# otro\n${c4}\n## Dos\n${c3}npm test${c3}\n## Tres\n~~~\n# no\n${c3}\n# tampoco\n~~~\n## Cuatro\n`);
  assert.equal(correr('esquema', 'docs/anidado.md').stdout, '16 líneas\n1 # Uno\n8 ## Dos\n10 ## Tres\n16 ## Cuatro\n');
});

test('un tipo con espacios (Java, C#) no esconde el método', () => {
  poner('src/Datos.java', 'class Datos {\n    public Map<String, Object> getDatos() {\n    }\n    public <T> List<T> listarTodo(int a) {\n    }\n    private x = f(1);\n}\n');
  const r = correr('esquema', 'src/Datos.java').stdout;
  assert.match(r, /^2 .*getDatos/mu);
  assert.match(r, /^4 .*listarTodo/mu);
  assert.doesNotMatch(r, /private x/u);
});

test('donde dice cuántas líneas más hay en el archivo, y esquema marca lo que corta', () => {
  poner('src/repetido.js', `function zorzalUno() {}\n// zorzal\n// zorzal otra vez\nfunction larga(${'parametro, '.repeat(30)}x) {}\n`);
  assert.match(correr('donde', 'zorzal').stdout, /repetido\.js:1 .*\(\+2 en este archivo\)$/mu);
  assert.match(correr('esquema', 'src/repetido.js').stdout, /^4 function larga.*…$/mu);
  for (let i = 0; i < 10; i++) poner(`hornero/n${i}.js`, 'const hornero = 1;\n');
  assert.match(correr('donde', 'hornero').stdout, /… 2 archivos más: afiná la búsqueda/u);
  poner('img/calandria.png', 'x'); poner('img/calandria.log', 'x');
  const r = correr('donde', 'calandria').stdout;
  assert.match(r, /calandria\.png · no se lee: binario/u);
  assert.match(r, /calandria\.log · no se lee: registro/u);
});

test('esquema y simbolo: tablas de MySQL, métodos privados y genéricos, y suspend de Kotlin', () => {
  poner('db/mysql.sql', `CREATE TABLE ${'`'}clientela${'`'} (\n  id INT\n);\n`);
  poner('src/formas.ts', 'class Formas {\n  #cargarTodo(x) {\n  }\n  mapearTodo<T>(x: T) {\n  }\n}\n');
  poner('src/Corrutina.kt', 'class Corrutina {\n    suspend fun cargarLento() {\n    }\n}\n');
  assert.match(correr('esquema', 'db/mysql.sql').stdout, /^1 CREATE TABLE/mu);
  assert.match(correr('simbolo', 'clientela').stdout, /mysql\.sql:1 define/u);
  const ts = correr('esquema', 'src/formas.ts').stdout;
  assert.match(ts, /^2 .*#cargarTodo/mu);
  assert.match(ts, /^4 .*mapearTodo/mu);
  assert.match(correr('esquema', 'src/Corrutina.kt').stdout, /^2 .*cargarLento/mu);
  assert.match(correr('simbolo', 'cargarLento').stdout, /Corrutina\.kt:2 define/u);
});

test('un documento de más de 1 MB también se abre con esquema, y un JSON sin claves lo dice', () => {
  poner('grande/ventas.pptx', 'x');
  truncateSync(join(d, 'grande/ventas.pptx'), 2 * 1024 * 1024);
  assert.match(correr('donde', 'ventas').stdout, /ventas\.pptx · no busco adentro: usá .esquema./u);
  for (const [i, t] of ['{}', 'null', '5'].entries()) {
    poner(`vacio${i}.json`, t);
    assert.equal(correr('esquema', `vacio${i}.json`).stdout, 'JSON sin claves\n');
  }
});

test('una diapositiva borrada que quedó dentro del archivo no se muestra; si el orden no se entiende, van por número', () => {
  const lamina = (t) => `<a:p><a:t>${t}</a:t></a:p>`;
  const laminas = { 'ppt/slides/slide1.xml': lamina('uno'), 'ppt/slides/slide2.xml': lamina('borrada'), 'ppt/slides/slide3.xml': lamina('tres') };
  const rels = (n3) => `<Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r3" Target="slides/${n3}.xml"/>`;
  const lista = '<p:sldIdLst><p:sldId id="1" r:id="r3"/><p:sldId id="2" r:id="r1"/></p:sldIdLst>';
  poner('b.pptx', zip({ 'ppt/presentation.xml': lista, 'ppt/_rels/presentation.xml.rels': rels('slide3'), ...laminas }));
  assert.equal(correr('esquema', 'b.pptx').stdout, '2 diapositivas\n1 tres\n2 uno\n');
  poner('b2.pptx', zip({ 'ppt/presentation.xml': lista, 'ppt/_rels/presentation.xml.rels': rels('slide9'), ...laminas }));
  assert.match(correr('esquema', 'b2.pptx').stdout, /^3 diapositivas\n1 uno/u);
});

test('esquema: métodos sin modificador, con visibilidad de Rust y propiedades con flecha; sin confundir lo que no define', () => {
  poner('CasoTest.java', 'class CasoTest {\n    void suma() {\n        return calcular(1) ;\n    }\n    List<String> nombres() throws IOException {\n    }\n}\n');
  assert.equal(correr('esquema', 'CasoTest.java').stdout, '7 líneas\n1 class CasoTest {\n2     void suma() {\n5     List<String> nombres() throws IOException {\n');
  poner('caja.rs', 'impl Caja {\n    pub(crate) fn abrir(&self) {\n        if lista() {\n        }\n    }\n}\n');
  assert.match(correr('esquema', 'caja.rs').stdout, /^2 +pub\(crate\) fn abrir/mu);
  assert.doesNotMatch(correr('esquema', 'caja.rs').stdout, /lista/u);
  poner('Boton.jsx', 'class Boton {\n  alTocar = () => {\n    this.x = 1;\n    total = sumar(1);\n  };\n  otro = async (e) => e;\n}\n');
  assert.equal(correr('esquema', 'Boton.jsx').stdout, '7 líneas\n1 class Boton {\n2   alTocar = () => {\n6   otro = async (e) => e;\n');
});

test('un archivo en ANSI se lee con sus tildes, y uno en UTF-8 con un byte roto sigue en UTF-8', () => {
  poner('ansi.txt', Buffer.from('la función única\n', 'latin1'));
  assert.match(correr('texto', 'función única').stdout, /ansi\.txt:1/u);
  poner('roto.txt', Buffer.concat([Buffer.from('canción rara '), Buffer.from([0xff]), Buffer.from('\n')]));
  assert.match(correr('texto', 'canción rara').stdout, /roto\.txt:1/u);
});

test('Word y PowerPoint avisan si traen notas que no se muestran', () => {
  const cuerpo = '<w:body><w:p><w:t>uno</w:t></w:p></w:body>';
  const lamina = '<a:p><a:r><a:t>Uno</a:t></a:r></a:p>';
  const numero = '<a:p><a:fld id="x" type="slidenum"><a:t>1</a:t></a:fld></a:p>';
  poner('notas.docx', zip({ 'word/document.xml': cuerpo, 'word/footnotes.xml': '<w:footnote><w:p><w:r><w:t>ver ley</w:t></w:r></w:p></w:footnote>' }));
  poner('vacias.docx', zip({ 'word/document.xml': cuerpo, 'word/footnotes.xml': '<w:footnote><w:p><w:r><w:separator/></w:r></w:p></w:footnote>' }));
  poner('notas.pptx', zip({ 'ppt/slides/slide1.xml': lamina, 'ppt/notesSlides/notesSlide1.xml': `<a:p><a:r><a:t>decir esto</a:t></a:r></a:p>${numero}` }));
  poner('vacias.pptx', zip({ 'ppt/slides/slide1.xml': lamina, 'ppt/notesSlides/notesSlide1.xml': numero }));
  for (const f of ['notas.docx', 'notas.pptx']) for (const a of [['esquema', f], ['leer', f, '1-1']]) assert.match(correr(...a).stdout, /\(tiene notas, comentarios, SmartArt o gráficos que no se muestran\)\n$/u, a.join(' '));
  for (const f of ['vacias.docx', 'vacias.pptx']) for (const a of [['esquema', f], ['leer', f, '1-1']]) assert.doesNotMatch(correr(...a).stdout, /tiene notas/u, a.join(' '));
});

test('PowerPoint avisa también si trae sólo comentarios', () => {
  poner('comentada.pptx', zip({ 'ppt/slides/slide1.xml': '<a:p><a:r><a:t>Uno</a:t></a:r></a:p>', 'ppt/comments/comment1.xml': '<p:cm><p:text>revisar la cifra</p:text></p:cm>' }));
  assert.match(correr('esquema', 'comentada.pptx').stdout, /\(tiene notas, comentarios, SmartArt o gráficos que no se muestran\)/u);
});

test('Word: las medidas de una imagen no son texto, y una clave privada en varios párrafos se tapa entera', () => {
  const parrafo = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  poner('imagen.docx', zip({ 'word/document.xml': `<w:body><w:p><w:r><w:drawing><wp:posOffset>914400</wp:posOffset><wp:align>center</wp:align></w:drawing><w:t xml:space="preserve">Presu</w:t></w:r><w:r><w:t>puesto &#8217;27</w:t></w:r></w:p></w:body>` }));
  assert.equal(correr('leer', 'imagen.docx', '1-1').stdout, '1 Presupuesto ’27\n');
  const renglon = 'A1b2'.repeat(16);
  poner('clave.docx', zip({ 'word/document.xml': `<w:body>${['antes', `-----BEGIN PRIVATE${' '}KEY-----`, renglon, renglon, `-----END PRIVATE${' '}KEY-----`, 'después'].map(parrafo).join('')}</w:body>` }));
  for (const r of ['1-6', '3-4']) assert.doesNotMatch(correr('leer', 'clave.docx', r).stdout, /A1b2/u, r);
  assert.match(correr('leer', 'clave.docx', '1-6').stdout, /^6 después$/mu);
  poner('clave.pptx', zip({ 'ppt/slides/slide1.xml': [`-----BEGIN PRIVATE${' '}KEY-----`, renglon, renglon].map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join('') }));
  assert.doesNotMatch(correr('leer', 'clave.pptx', '1-1').stdout, /A1b2/u);
});

test('SmartArt y gráficos se avisan; los nombres de un JSON también se tapan', () => {
  const lamina = '<a:p><a:r><a:t>Uno</a:t></a:r></a:p>';
  poner('smart.pptx', zip({ 'ppt/slides/slide1.xml': lamina, 'ppt/diagrams/data1.xml': '<a:t>paso</a:t>' }));
  poner('grafico.docx', zip({ 'word/document.xml': '<w:body><w:p><w:t>uno</w:t></w:p></w:body>', 'word/charts/chart1.xml': '<c:v>12</c:v>' }));
  for (const f of ['smart.pptx', 'grafico.docx']) assert.match(correr('leer', f, '1-1').stdout, /\(tiene notas, comentarios, SmartArt o gráficos que no se muestran\)/u, f);
  const nombre = `sk_live_${'abcdefgh'.repeat(2)}`;
  poner('claves.json', JSON.stringify({ [nombre]: { cliente: 'x' } }));
  assert.doesNotMatch(correr('esquema', 'claves.json').stdout, /abcdefgh/u);
});

test('el esquema de un JSON dice el tipo aunque el nombre parezca de clave, y tapa una clave usada como nombre', () => {
  const v = 'aB3d'.repeat(9);
  poner('conf.json', JSON.stringify({ secrets: { a: 1, b: 2 }, apiKey: { x: 1 }, [`ghp${'_'}${v}`]: { y: 1 } }));
  const s = correr('esquema', 'conf.json').stdout;
  assert.match(s, /^secrets: objeto \(2\)$/mu);
  assert.match(s, /^apiKey: objeto \(1\)$/mu);
  assert.ok(!s.includes(v));
});

test('ronda 26 · con resultados, avisa si además hay código en una carpeta que no abre; los lock y los minificados no cuentan', () => {
  poner('src/clave.mjs', 'export const CLAVE_RARA = 1;\n');
  poner('scripts/build/otra.mjs', 'usar(CLAVE_RARA);\n');
  poner('src/a.min.js', 'x\n');
  try {
    const s = correr('texto', 'CLAVE_RARA').stdout.trim().split('\n');
    assert.match(s[0], /^src\/clave\.mjs:1/u);
    const n = Number(/^Puede haber más: (\d+) archivos? sin leer/u.exec(s.at(-1))[1]);
    rmSync(join(d, 'scripts/build'), { recursive: true });
    assert.match(correr('texto', 'CLAVE_RARA').stdout, new RegExp(`Puede haber más: ${n - 1} archivo`, 'u'));
  } finally { for (const f of ['src/clave.mjs', 'src/a.min.js', 'scripts']) rmSync(join(d, f), { recursive: true, force: true }); }
});

test('ronda 27 · un repo anidado o un submódulo no se busca, y se avisa', () => {
  const dentro = join(d, 'lib', 'otro');
  mkdirSync(dentro, { recursive: true });
  try {
    spawnSync('git', ['init', '-q'], { cwd: dentro });
    writeFileSync(join(dentro, 'x.js'), 'function soloAnidada() {}\n');
    spawnSync('git', ['add', '-A'], { cwd: dentro });
    spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit', '-qm', 'uno'], { cwd: dentro });
    assert.match(correr('simbolo', 'soloAnidada').stdout, /^Sin resultados.* 1 repo anidado sin mirar/u);
    assert.match(correr('texto', 'const IVA').stdout, /Puede haber más: .*1 repo anidado sin mirar/u);
  } finally { rmSync(join(d, 'lib'), { recursive: true, force: true }); }
  assert.doesNotMatch(correr('texto', 'const IVA').stdout, /anidado/u);
});

test('ronda 28 · un Word o un PDF cuenta en el aviso, y zonas nombra los repos anidados y lo grande más tocado', () => {
  const cuantos = (s) => Number(/Puede haber más: (\d+)/u.exec(s)?.[1] ?? 0);
  const antes = cuantos(correr('texto', 'const IVA').stdout);
  poner('docs/r28.docx', 'x'); poner('docs/r28.pdf', 'x'); poner('docs/foto.png', 'x');
  poner('src/grande.js', `const a = 1;\n${'// relleno\n'.repeat(12000)}`);
  mkdirSync(join(d, 'lib', 'otro'), { recursive: true });
  try {
    assert.equal(cuantos(correr('texto', 'const IVA').stdout), antes + 2);
    git('add', 'src/grande.js'); git('commit', '-qm', 'grande');
    spawnSync('git', ['init', '-q'], { cwd: join(d, 'lib', 'otro') });
    writeFileSync(join(d, 'lib', 'otro', 'x.js'), 'x\n');
    spawnSync('git', ['add', '-A'], { cwd: join(d, 'lib', 'otro') });
    spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit', '-qm', 'uno'], { cwd: join(d, 'lib', 'otro') });
    const z = correr('zonas').stdout;
    assert.match(z, /src\/grande\.js \(1\)/u);
    assert.match(z, /1 repo anidado sin mirar[\s\S]*MÁS TOCADO/u);
  } finally {
    for (const f of ['docs/r28.docx', 'docs/r28.pdf', 'docs/foto.png', 'lib', 'src/grande.js']) rmSync(join(d, f), { recursive: true, force: true });
    git('add', '-A'); git('commit', '-qm', 'limpio');
  }
});
