// Descompresores propios: BZIP2, LZMA, XZ y 7z contra archivos reales hechos con Python y bsdtar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { crc32, inflateSync } from 'node:zlib';
import { abrir, reconocer } from '../scripts/auditoria/contenedores.mjs';
import { bunzip2, leer7z, lzma, lzma2, unxz } from '../scripts/auditoria/descompresion.mjs';

const V = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('./fixtures/auditoria-formatos.json', import.meta.url), 'utf8'))).map(([k, x]) => [k, Buffer.from(x, 'base64')]));
const ORIGINAL = inflateSync(V.original);
const MAX = 1e6;
const con = (b, cambios) => { const c = Buffer.from(b); for (const [i, x] of cambios) c[i] = x; return c; };

test('BZIP2 devuelve el contenido exacto, también con varios bloques pegados', () => {
  assert.ok(bunzip2(V.bz2, MAX).equals(ORIGINAL));
  assert.equal(bunzip2(V.bz2x2, MAX).toString(), 'unodos');
});

test('XZ y LZMA devuelven el contenido exacto, con cualquier propiedad y suma de control', () => {
  assert.ok(unxz(V.xz, MAX).equals(ORIGINAL));
  assert.equal(unxz(V.xzx2, MAX).toString(), `${'uno'.repeat(50)}dos`);
  assert.ok(lzma(V.lzma.subarray(13), V.lzma[0], Infinity, MAX).equals(ORIGINAL));
  assert.ok(lzma(V.lzma.subarray(13), V.lzma[0], ORIGINAL.length, MAX).equals(ORIGINAL));
  assert.ok(unxz(V.xz_ceros, MAX).equals(Buffer.alloc(200000)), 'crece más allá del primer bloque de memoria');
});

for (const m of ['deflate', 'bzip2', 'lzma1', 'lzma2', 'zstd']) {
  test(`7z con ${m}: nombres, contenido y archivos vacíos`, () => {
    const r = leer7z(V[`7z_${m}`], MAX);
    assert.ok(r.find((x) => x.nombre === 'in/d/b.bin').bytes.equals(ORIGINAL));
    assert.equal(r.find((x) => x.nombre === 'in/vacio').bytes.length, 0);
    assert.ok(!r.some((x) => x.nombre === 'in/d'), 'las carpetas no son archivos');
  });
}

for (const m of ['bzip2', 'lzma', 'xz', 'zstd']) {
  test(`ZIP con ${m}`, () => {
    const { miembros, hallazgos } = abrir({ ruta: 'a.zip', bytes: V[`zip_${m}`] }, reconocer(V[`zip_${m}`]));
    assert.deepEqual(hallazgos, []);
    assert.ok(ORIGINAL.includes(miembros[0].bytes.subarray(0, 500)));
  });
}

test('los archivos sueltos comprimidos se abren y conservan el nombre de adentro', () => {
  for (const [ruta, k] of [['x.tar.bz2', 'bz2'], ['x.tar.xz', 'xz']]) {
    const { miembros } = abrir({ ruta, bytes: V[k] }, reconocer(V[k]));
    assert.equal(miembros[0].nombre, 'x.tar');
    assert.ok(miembros[0].bytes.equals(ORIGINAL));
  }
  assert.match(abrir({ ruta: 'x.rar', bytes: Buffer.from('Rar!\x1a\x07') }, reconocer(Buffer.from('Rar!\x1a\x07'))).hallazgos[0].detalle, /formato RAR, sin descompresor/u);
  const siete = abrir({ ruta: 'x.7z', bytes: V['7z_lzma2'] }, reconocer(V['7z_lzma2']));
  assert.ok(siete.miembros.some((x) => x.nombre === 'in/a.txt'));
});

test('ningún formato pasa el tope de tamaño: una bomba no llena la memoria', () => {
  for (const f of [() => bunzip2(V.bz2, 100), () => unxz(V.xz, 100), () => lzma(V.lzma.subarray(13), V.lzma[0], Infinity, 100), () => lzma(V.lzma.subarray(13), V.lzma[0], 5000, 100)]) assert.throws(f, /más allá del límite/u);
  for (const m of ['bzip2', 'lzma1', 'lzma2']) assert.match(leer7z(V[`7z_${m}`], 700).find((x) => x.error).error, /más allá del límite/u);
});

test('LZMA2: un segundo bloque puede reiniciar el estado y conservar las propiedades', () => {
  const uno = V.lzma2_simple.subarray(0, -1);
  const otro = Buffer.concat([Buffer.from([0xa0 | (uno[0] & 0x1f)]), uno.subarray(1, 5), uno.subarray(6)]);
  const texto = 'hola hola hola hola hola hola hola hola hola hola'.repeat(3);
  assert.equal(lzma2(Buffer.concat([uno, otro, Buffer.from([0])]), MAX).datos.toString(), texto + texto);
});

test('XZ con los tamaños escritos en el bloque', () => {
  const cabeza = [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0, 0, 0, 0, 0, 0, 0];
  const bloque = [2, 0xc0, 0x87, 0, 3, 0x21, 1, 0, 0, 0, 0, 0, 1, 0, 2, 0x64, 0x6f, 0x73, 0, 0];
  const indice = [0, 1, 0x87, 0, 3, 0, 0, 0, 0, 0, 0, 0, ...Array(12).fill(0)];
  assert.equal(unxz(Buffer.from([...cabeza, ...bloque, ...indice]), MAX).toString(), 'dos');
  assert.throws(() => unxz(Buffer.from([...cabeza, 2, 0xc0, 0x87]), MAX), /XZ cortado/u);
  assert.throws(() => unxz(Buffer.from([...cabeza, ...bloque, 0, 0x81]), MAX), /XZ cortado/u);
  assert.throws(() => unxz(Buffer.from([...cabeza, ...bloque]), MAX), /XZ cortado/u);
});

test('lo dañado, cortado o no soportado se rechaza con un motivo, sin colgarse', () => {
  assert.throws(() => bunzip2(con(V.bz2x2, [[14, V.bz2x2[14] | 0x80]]), MAX), /versión vieja/u);
  for (const k of ['bz2x2', 'bz2_corrida']) assert.throws(() => bunzip2(con(V[k], [[3, 0x30]]), MAX), /dañado/u, 'más datos que los que declara el bloque');
  assert.throws(() => unxz(V.xzbcj, MAX), /filtros no soportados/u);
  assert.match(leer7z(V['7z_ppmd'], MAX)[0].error, /filtros no soportados/u);
  assert.deepEqual(leer7z(V['7z_vacios'], MAX).map((x) => [x.nombre, x.bytes.length]), [['in/vacio', 0]]);
  assert.throws(() => leer7z(Buffer.alloc(10), MAX), /dañado/u);
  assert.deepEqual(leer7z(Buffer.alloc(32), MAX), []);
  assert.throws(() => lzma(Buffer.alloc(3), 93, 5, MAX), /cortado/u);
  assert.throws(() => lzma(Buffer.alloc(9), 230, 5, MAX), /dañado/u);
  assert.throws(() => lzma2(Buffer.from([1, 0]), MAX), /dañado/u);
  assert.throws(() => lzma2(Buffer.from([0x80, 0]), MAX), /cortado/u);
  assert.throws(() => lzma2(Buffer.from([0x80, 0, 0, 0, 0, 0, 0]), MAX), /dañado/u);
  assert.throws(() => lzma2(Buffer.alloc(0), MAX), /cortado/u);
});

// Corrupción sistemática: cada variante termina con el contenido o con un Error propio.
test('miles de variantes dañadas terminan rápido y con un motivo propio', () => {
  let x = 11;
  const azar = (n) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; };
  const casos = [['bz2', bunzip2], ['bz2x2', bunzip2], ['xz', unxz], ['xzx2', unxz], ['7z_bzip2', leer7z], ['7z_lzma1', leer7z], ['7z_lzma2', leer7z], ['7z_vacios', leer7z]];
  const motivos = new Set();
  for (let i = 0; i < 4000; i++) {
    const [k, f] = casos[i % casos.length];
    const cola = k.startsWith('7z') && azar(3);
    const dano = con(V[k], Array.from({ length: 1 + azar(3) }, () => [cola ? V[k].length - 1 - azar(Math.min(200, V[k].length)) : azar(Math.min(V[k].length, azar(2) ? 60 : 1e6)), azar(256)]));
    const b = azar(4) ? dano : dano.subarray(0, azar(dano.length));
    try { f(b, 20000); } catch (e) { motivos.add(e.message.split(/[ :]/u)[0]); assert.match(e.message, /^(?:BZIP2|LZMA2?|XZ|7z|se expande|cifrado)/u, e.stack); }
  }
  assert.ok(motivos.size >= 4, [...motivos].join());
});

// ---- 7z armado a mano, para las variantes que bsdtar no escribe.
const num = (n) => (n < 0x80 ? [n] : [0x80 | (n >> 8), n & 0xff]);
const nombres = (ns) => { const b = Buffer.from(ns.map((n) => `${n}\0`).join(''), 'utf16le'); return [17, ...num(b.length + 1), 0, ...b]; };
function siete(datos, cabecera) {
  const f = Buffer.alloc(32);
  f.writeUInt32BE(0x377abcaf, 0); f.writeUInt16BE(0x271c, 4);
  f.writeBigUInt64LE(BigInt(datos.length), 12); f.writeBigUInt64LE(BigInt(cabecera.length), 20);
  return Buffer.concat([f, datos, Buffer.from(cabecera)]);
}
const crc = (b) => { const c = Buffer.alloc(4); c.writeUInt32LE(crc32(b)); return [...c]; };
const COPIA = [1, 1, 0];
const enc = (datos, carpetas, { sub = [], subcrc = [] } = {}) => [6, 0, ...num(datos.length), 9, ...datos.map(num).flat(), 10, 1, ...datos.flatMap(() => [0, 0, 0, 0]), 0, 7, 11, ...num(carpetas.length), 0, ...carpetas.flat(), 12, ...datos.map(num).flat(), ...subcrc, 0, ...sub, 0];
const lista = (ns, extra = []) => [5, ...num(ns.length), ...nombres(ns), ...extra, 0];

test('7z: varias carpetas, partes, enlaces y cabecera comprimida', () => {
  const d = Buffer.from('holachau!!');
  const attr = Buffer.alloc(4); attr.writeUInt32LE((0o120777 << 16) >>> 0);
  const cab = [1, 4, ...enc([8, 2], [COPIA, COPIA], { sub: [8, 13, 2, 1, 9, 4, 10, 0, 0x80, ...crc(Buffer.from('hola')), 0], subcrc: [10, 0, 0x40, ...crc(Buffer.from('!!'))] }), ...lista(['a', 'b', 'c'], [21, 7, 0, 0x20, 0, ...attr]), 0];
  const r = leer7z(siete(d, cab), MAX);
  assert.deepEqual(r.map((x) => [x.nombre, x.bytes.toString(), x.enlace]), [['a', 'hola', false], ['b', 'chau', false], ['c', '!!', true]]);
  // La misma cabecera, guardada como un flujo más (tipo 0x17).
  const todo = Buffer.concat([d, Buffer.from(cab)]);
  const marco = [0x17, 6, ...num(10), 1, 9, ...num(cab.length), 0, 7, 11, 1, 0, ...COPIA, 12, ...num(cab.length), 0, 0];
  assert.deepEqual(leer7z(siete(todo, marco), MAX).map((x) => x.nombre), ['a', 'b', 'c']);
});

test('7z: cifrado, filtros, suma equivocada y estructuras rotas', () => {
  const d = Buffer.from('hola');
  const uno = (carpeta, o) => siete(d, [1, 4, ...enc([4], [carpeta], o), ...lista(['a']), 0]);
  assert.equal(leer7z(uno(COPIA), MAX)[0].bytes.toString(), 'hola');
  assert.match(leer7z(uno([1, 4, 0x06, 0xf1, 0x07, 0x01]), MAX)[0].error, /contraseña/u);
  assert.match(leer7z(uno([1, 1, 5]), MAX)[0].error, /filtros/u);
  assert.match(leer7z(uno(COPIA, { subcrc: [10, 1, 1, 2, 3, 4] }), MAX)[0].error, /suma de control/u);
  assert.throws(() => leer7z(uno([1, 0x11, 0]), MAX), /filtros/u);
  // Dos coders encadenados: se lee el enlace entre ellos y se declara sin abrir.
  assert.match(leer7z(siete(d, [1, 4, 6, 0, 1, 9, 4, 0, 7, 11, 1, 0, 2, 1, 0, 1, 0, 0, 1, 12, 4, 4, 0, 0, ...lista(['a']), 0]), MAX)[0].error, /filtros/u);
  // Menos contenidos que nombres.
  assert.match(leer7z(siete(d, [1, ...lista(['a']), 0]), MAX)[0].error, /dañado/u);
  for (const cab of [[9], [1, 9], [1, 4, 9], [1, 4, 6, 0, 1, 8], [1, 4, 7, 11, 1, 1], [1, 4, 7, 11, 1, 0, ...COPIA, 9], [1, 4, ...enc([4], [COPIA], { sub: [8, 5] })], [1, 5, 0xe0, 0xff, 0xff, 0xff], [1, 5, 1, 17, 90], [1, 5, ...Array(9).fill(0xff)], [0x17, 0]]) assert.throws(() => leer7z(siete(d, cab), MAX), /^Error: 7z/u, String(cab));
  // Una carpeta sin archivos y una cabecera que se contiene a sí misma.
  assert.deepEqual(leer7z(siete(d, [1, 4, ...enc([4], [COPIA], { sub: [8, 13, 0, 0] }), 0]), MAX), []);
  const bucle = [0x17, 6, ...num(0), 1, 9, 18, 0, 7, 11, 1, 0, ...COPIA, 12, 18, 0, 0];
  assert.throws(() => leer7z(siete(Buffer.from(bucle), bucle), MAX), /7z dañado/u);
});

test('un programa compilado declara por nombre lo que podría hacer', () => {
  const elf = (s) => abrir({ ruta: 'x.so', bytes: Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0]), Buffer.from(s)]) }, { clase: 'ejecutable' });
  const reglas = (s) => elf(s).hallazgos.map((h) => h.regla);
  assert.deepEqual(reglas('\0WriteProcessMemory\0CreateRemoteThread\0'), ['BINARIO_INYECTA']);
  assert.deepEqual(reglas('\0WriteProcessMemory\0'), [], 'un nombre solo no alcanza');
  assert.deepEqual(reglas('\0URLDownloadToFileA\0ShellExecuteA\0'), ['BINARIO_BAJA_Y_EJECUTA']);
  assert.deepEqual(reglas('\0GetAsyncKeyState\0'), ['BINARIO_ESPIA']);
  assert.deepEqual(reglas('\0printf_chk\0'), []);
  assert.match(elf(Buffer.from('C:\\ruta larga', 'utf16le')).miembros[0].bytes.toString(), /ruta larga/u, 'textos de 16 bits');
  const pyc = abrir({ ruta: 'a.pyc', bytes: Buffer.from('\x01\x02\0\0urllib.request\0urlopen\0system\0', 'latin1') }, null);
  assert.deepEqual(pyc.hallazgos.map((h) => h.regla), ['BINARIO_BAJA_Y_EJECUTA']);
});
