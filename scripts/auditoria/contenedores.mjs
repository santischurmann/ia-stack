// Abre contenedores en memoria (ZIP, TAR, GZIP, BZIP2, XZ, Zstandard, 7z, Office, PDF, .pyc, pickle) sin
// escribir en disco ni ejecutar nada. Lo que no se puede abrir se declara.
import { gunzipSync, inflateRawSync, inflateSync } from 'node:zlib';
import { hallazgo } from './comun.mjs';
import { bunzip2, leer7z, lzma, unxz, unzstd } from './descompresion.mjs';

export const LIMITE_MIEMBRO = 10 * 1024 * 1024;
const MAX_MIEMBROS = 2000;

const MAGIA = [
  ['ejecutable ELF', (b) => b.readUInt32BE(0) === 0x7f454c46, 'ejecutable'],
  ['ejecutable de Windows', (b) => b.toString('latin1', 0, 2) === 'MZ' && b.length > 64 && b.toString('latin1', b.readUInt32LE(60), b.readUInt32LE(60) + 2) === 'PE', 'ejecutable'],
  ['ejecutable Mach-O', (b) => [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(b.readUInt32BE(0)), 'ejecutable'],
  // Mach-O universal y .class comparten CAFEBABE; los dos son código compilado.
  ['código compilado (Mach-O universal o Java)', (b) => b.readUInt32BE(0) === 0xcafebabe, 'ejecutable'],
  ['módulo WebAssembly', (b) => b.readUInt32BE(0) === 0x0061736d, 'ejecutable'],
  ['código Android DEX', (b) => b.toString('latin1', 0, 4) === 'dex\n', 'ejecutable'],
  ['ZIP', (b) => b.readUInt32BE(0) === 0x504b0304 || b.readUInt32BE(0) === 0x504b0506, 'zip'],
  ['GZIP', (b) => b.readUInt16BE(0) === 0x1f8b, 'gzip'],
  ['TAR', (b) => b.length >= 512 && b.toString('latin1', 257, 262) === 'ustar', 'tar'],
  ['BZIP2', (b) => b.toString('latin1', 0, 3) === 'BZh', 'bzip2'],
  ['XZ', (b) => b.readUInt32BE(0) === 0xfd377a58, 'xz'],
  ['7-Zip', (b) => b.readUInt32BE(0) === 0x377abcaf, '7z'],
  ['RAR', (b) => b.toString('latin1', 0, 4) === 'Rar!', 'cerrado'],
  ['Zstandard', (b) => b.readUInt32BE(0) === 0x28b52ffd, 'zstd'],
  ['PDF', (b) => b.subarray(0, 1024).includes('%PDF-'), 'pdf'],
  ['documento OLE de Office', (b) => b.readUInt32BE(0) === 0xd0cf11e0, 'ole'],
  ['PNG', (b) => b.readUInt32BE(0) === 0x89504e47, 'imagen'],
  ['JPEG', (b) => b.readUIntBE(0, 3) === 0xffd8ff, 'imagen'],
  ['GIF', (b) => b.toString('latin1', 0, 4) === 'GIF8', 'imagen'],
];

export function reconocer(bytes) {
  if (bytes.length < 4) return null;
  const m = MAGIA.find(([, prueba]) => prueba(bytes));
  return m ? { nombre: m[0], clase: m[2] } : null;
}

const EXTENSION = { imagen: /\.(png|jpe?g|gif|webp|ico|bmp|tiff?)$/iu, pdf: /\.pdf$/iu };

export function disfrazado(ruta, magia) {
  return Object.entries(EXTENSION).some(([clase, re]) => re.test(ruta) && magia.clase !== clase);
}

const nombrePeligroso = (n) => /^([\\/]|[a-z]:)/iu.test(n) || n.split(/[\\/]/u).includes('..');

const ZIP_METODOS = {
  8: (d) => inflateRawSync(d, { maxOutputLength: LIMITE_MIEMBRO }),
  12: (d) => bunzip2(d, LIMITE_MIEMBRO),
  14: (d, largo) => lzma(d.subarray(4 + d.readUInt16LE(2)), d[4], largo, LIMITE_MIEMBRO),
  93: (d) => unzstd(d, LIMITE_MIEMBRO),
  95: (d) => unxz(d, LIMITE_MIEMBRO),
};

export function leerZip(b) {
  const fin = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (fin === -1) throw new Error('falta el directorio central');
  const total = b.readUInt16LE(fin + 10);
  let p = b.readUInt32LE(fin + 16);
  const miembros = [];
  for (let i = 0; i < total; i++) {
    if (b.readUInt32BE(p) !== 0x504b0102) throw new Error('directorio central dañado');
    const [n, x, c] = [b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32)];
    const m = { nombre: b.toString('utf8', p + 46, p + 46 + n), enlace: (b.readUInt32LE(p + 38) >>> 28) === 0xa };
    const [metodo, largo, local] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt32LE(p + 42)];
    const nl = b.readUInt16LE(local + 26);
    m.nombreLocal = b.toString('utf8', local + 30, local + 30 + nl);
    const datos = b.subarray(local + 30 + nl + b.readUInt16LE(local + 28)).subarray(0, largo);
    if (b.readUInt16LE(p + 8) & 1) m.error = 'cifrado con contraseña';
    else if (metodo === 0) m.bytes = datos;
    else if (ZIP_METODOS[metodo]) {
      try { m.bytes = ZIP_METODOS[metodo](datos, b.readUInt32LE(p + 24)); } catch (e) { m.error = e.code === 'ERR_BUFFER_TOO_LARGE' || e.message.startsWith('se expande') ? 'se expande más allá del límite' : 'compresión dañada'; }
    } else m.error = `compresión ${metodo} no soportada`;
    if (!m.nombre.endsWith('/')) miembros.push(m);
    p += 46 + n + x + c;
  }
  return miembros;
}

export function leerTar(b) {
  const miembros = [];
  let largo = '';
  for (let p = 0; p + 512 <= b.length && b[p] !== 0;) {
    const campo = (a, z) => b.toString('utf8', p + a, p + z).replace(/\0[^]*$/u, '');
    const tam = parseInt(campo(124, 136).trim() || '0', 8);
    if (!Number.isFinite(tam) || tam < 0) throw new Error('cabecera TAR dañada');
    const tipo = campo(156, 157);
    const datos = b.subarray(p + 512, p + 512 + tam);
    const prefijo = campo(345, 500);
    const nombre = largo || (prefijo ? `${prefijo}/` : '') + campo(0, 100);
    if (tipo === 'L') largo = datos.toString('utf8').replace(/\0+$/u, '');
    else if (tipo === 'x') largo = /\d+ path=([^\n]*)\n/u.exec(datos.toString('utf8'))?.[1] ?? '';
    else {
      largo = '';
      if (tipo === '1' || tipo === '2') miembros.push({ nombre, enlace: true });
      else if (tipo !== '5' && tipo !== 'g') miembros.push({ nombre, bytes: datos });
    }
    p += 512 + Math.ceil(tam / 512) * 512;
  }
  return miembros;
}

// MS-OVBA 2.4.1: descompresión del código fuente de las macros.
export function descomprimirVba(b, inicio) {
  const out = [];
  let p = inicio + 1;
  while (p + 2 <= b.length) {
    const cab = b.readUInt16LE(p);
    if (((cab >> 12) & 7) !== 3) break;
    const fin = Math.min(b.length, p + (cab & 0xfff) + 3);
    const base = out.length;
    p += 2;
    if (!(cab & 0x8000)) { while (p < fin) out.push(b[p++]); continue; }
    while (p < fin) {
      const marcas = b[p++];
      for (let i = 0; i < 8 && p < fin; i++) {
        if (!((marcas >> i) & 1)) { out.push(b[p++]); continue; }
        if (p + 2 > b.length) return Buffer.from(out);
        const v = b.readUInt16LE(p);
        p += 2;
        const bits = Math.max(4, Math.ceil(Math.log2(out.length - base)));
        const largo = (v & (0xffff >> bits)) + 3;
        const dist = (v >> (16 - bits)) + 1;
        for (let k = 0; k < largo; k++) out.push(out[out.length - dist] ?? 0);
      }
    }
  }
  return Buffer.from(out);
}

function macros(b) {
  const partes = [];
  for (let i = b.indexOf('\0Attribut'); i !== -1; i = b.indexOf('\0Attribut', i + 9)) {
    if (i >= 3 && b[i - 3] === 1) partes.push(descomprimirVba(b, i - 3).toString('latin1'));
  }
  return partes;
}

const cadenas = (b, minimo = 6) => (b.toString('latin1').match(/[\x20-\x7e]{4,}/gu) ?? []).filter((x) => x.length >= minimo).join('\n');
// Un ejecutable no se desarma: se leen sus textos, también los de 16 bits de Windows.
const MAX_CADENAS = 512 * 1024;
const cadenasEjecutable = (b) => `${cadenas(b).slice(0, MAX_CADENAS)}\n${Array.from(b.toString('latin1').matchAll(/(?:[\x20-\x7e]\0){6,}/gu), (m) => m[0].replace(/\0/gu, '')).join('\n').slice(0, MAX_CADENAS)}`;
// `x.tar.xz` y `x.txz` adentro llevan `x.tar`: el tipo real se vuelve a mirar por contenido.
const SUELTOS = { gzip: (b, n) => gunzipSync(b, { maxOutputLength: n }), bzip2: bunzip2, xz: unxz, zstd: unzstd };
const PICKLE_PELIGROSO = /(?:c|\x8c[^])((?:os|posix|nt|subprocess|sys|builtins|__builtin__|socket|shutil|runpy|importlib|webbrowser|pty)(?:\.\w+)?)(?:\n|\x94?\x8c[^])(\w+)/u;

function revisarPdf(a, h) {
  const crudo = a.bytes.toString('latin1');
  const partes = [crudo];
  for (const m of crudo.matchAll(/stream\r?\n/gu)) {
    const fin = crudo.indexOf('endstream', m.index);
    try { partes.push(inflateSync(a.bytes.subarray(m.index + m[0].length, fin === -1 ? undefined : fin), { maxOutputLength: LIMITE_MIEMBRO, finishFlush: 2 }).toString('latin1')); } catch { /* flujo sin FlateDecode: queda sólo el crudo */ }
  }
  // Los nombres PDF admiten escapes #xx: /J#61vaScript es /JavaScript.
  const todo = partes.join('\n').replace(/#([0-9a-f]{2})/giu, (_, x) => String.fromCharCode(parseInt(x, 16)));
  const activos = ['JavaScript', 'JS', 'Launch', 'EmbeddedFile', 'OpenAction', 'AA', 'RichMedia', 'XFA'].filter((n) => new RegExp(`/${n}(?![A-Za-z])`, 'u').test(todo));
  if (activos.length) h.push(hallazgo('PDF_ACTIVO', 'malware', activos.some((x) => /^(JavaScript|JS|Launch)$/u.test(x)) ? 'HIGH' : 'MEDIUM', a.ruta, 0, `PDF con contenido activo: ${activos.join(', ')}`));
  return [{ nombre: 'texto-pdf.txt', bytes: Buffer.from(cadenas(Buffer.from(todo, 'latin1'))) }];
}

// Devuelve los miembros legibles de un archivo y lo que se aprendió al abrirlo.
// Un programa compilado nombra las funciones que usa. Dos nombres juntos dicen qué podría
// hacer, no que lo haga: por eso pesa como indicio y nunca como certeza.
const COMPILADO = [
  ['BINARIO_INYECTA', 'HIGH', 'escribir y correr código dentro de otro programa', [/\b(?:WriteProcessMemory|NtWriteVirtualMemory|process_vm_writev)\b/u, /\b(?:CreateRemoteThread(?:Ex)?|NtCreateThreadEx|QueueUserAPC|SetThreadContext|VirtualAllocEx|ptrace)\b/u]],
  ['BINARIO_BAJA_Y_EJECUTA', 'HIGH', 'bajar algo de internet y ejecutarlo', [/\b(?:URLDownloadToFile[AW]?|InternetReadFile|WinHttpReadData|urlopen|urlretrieve|curl_easy_perform)\b|^requests$/mu, /\b(?:WinExec|ShellExecute(?:Ex)?[AW]?|CreateProcess[AW]?|execve|popen|posix_spawn)\b|^(?:system|subprocess|exec|eval)$/mu]],
  ['BINARIO_ESPIA', 'HIGH', 'registrar el teclado o la pantalla', [/\b(?:SetWindowsHookEx[AW]?|GetAsyncKeyState|CGEventTapCreate|pynput|keylogger)\b/u, /./u]],
  ['BINARIO_CREDENCIALES', 'HIGH', 'leer claves guardadas', [/\b(?:CryptUnprotectData|CredEnumerate[AW]?|SecKeychainFindGenericPassword|MiniDumpWriteDump)\b|\bLogin Data\b|\.ssh[\\/]id_|\.aws[\\/]credentials/u, /./u]],
  ['BINARIO_ARRANCA_SOLO', 'MEDIUM', 'quedar instalado para arrancar solo', [/CurrentVersion\\Run\b|\/etc\/cron|LaunchAgents|\bschtasks\b/u, /./u]],
  ['BINARIO_EMPAQUETADO', 'MEDIUM', 'esconder su contenido con un empaquetador', [/\bUPX[0-9!]|\.themida|\.vmp0|\.aspack/u, /./u]],
];
function capacidades(ruta, texto) {
  return COMPILADO.filter(([, , , partes]) => partes.every((re) => re.test(texto))).map(([regla, sev, que]) => hallazgo(regla, 'malware', sev, ruta, 0, `El programa compilado nombra funciones para ${que}`));
}

export function abrir(a, magia) {
  const h = [];
  const noAbierto = (motivo) => h.push(hallazgo('NO_INSPECCIONABLE', 'cobertura', 'MEDIUM', a.ruta, 0, `No se pudo revisar por dentro: ${motivo}`, { incompleto: true }));
  let miembros = [];
  try {
    if (magia?.clase === 'zip') miembros = leerZip(a.bytes);
    else if (magia?.clase === 'tar') miembros = leerTar(a.bytes);
    else if (magia?.clase === '7z') miembros = leer7z(a.bytes, LIMITE_MIEMBRO * 4);
    else if (magia?.clase in SUELTOS) miembros = [{ nombre: a.ruta.split('/').pop().replace(/\.(?:t?gz|t?bz2?|tbz|t?xz|zst|tzst)$/iu, '') || 'contenido', bytes: SUELTOS[magia.clase](a.bytes, LIMITE_MIEMBRO * 4) }];
    else if (magia?.clase === 'ejecutable') miembros = [{ nombre: 'cadenas.txt', bytes: Buffer.from(cadenasEjecutable(a.bytes)) }];
    else if (magia?.clase === 'cerrado') noAbierto(`formato ${magia.nombre}, sin descompresor propio`);
    else if (magia?.clase === 'pdf') miembros = revisarPdf(a, h);
    else if (/\.py[co]$/iu.test(a.ruta)) miembros = [{ nombre: 'cadenas.txt', bytes: Buffer.from(cadenas(a.bytes, 4)) }];
  } catch (e) { noAbierto(e.message); }
  if (miembros[0]?.nombre === 'cadenas.txt') h.push(...capacidades(a.ruta, miembros[0].bytes.toString()));
  if (magia?.clase === 'ole' || /vbaProject\.bin$/iu.test(a.ruta)) {
    const codigo = macros(a.bytes);
    if (codigo.length || /vbaProject\.bin$/iu.test(a.ruta)) {
      const auto = /\b(Auto_?Open|Document_Open|Workbook_Open|AutoExec|Document_Close)\b/iu.test(codigo.join('\n'));
      h.push(hallazgo('MACRO_OFFICE', 'malware', auto ? 'CRITICAL' : 'HIGH', a.ruta, 0, auto ? 'Macro de Office que se ejecuta sola al abrir' : 'Documento de Office con macros'));
    }
    miembros.push(...codigo.map((c, i) => ({ nombre: `macro-${i + 1}.vba.txt`, bytes: Buffer.from(c) })));
  }
  if (/\.(pkl|pickle|pt|pth|joblib|ckpt)$/iu.test(a.ruta) || (a.bytes[0] === 0x80 && a.bytes[1] >= 2 && a.bytes[1] <= 5 && a.bytes.at(-1) === 0x2e)) {
    const m = PICKLE_PELIGROSO.exec(a.bytes.toString('latin1'));
    h.push(m ? hallazgo('PICKLE_EJECUTA', 'command_injection', 'CRITICAL', a.ruta, 0, `Al cargar el pickle se ejecuta ${m[1]}.${m[2]}`) : hallazgo('PICKLE', 'supply_chain_attack', 'MEDIUM', a.ruta, 0, 'Los pickle pueden ejecutar código al cargarse'));
  }
  if (miembros.length > MAX_MIEMBROS) { noAbierto(`más de ${MAX_MIEMBROS} archivos adentro`); miembros = miembros.slice(0, MAX_MIEMBROS); }
  const legibles = [];
  for (const m of miembros) {
    if (nombrePeligroso(m.nombre)) h.push(hallazgo('RUTA_ESCAPA', 'command_injection', 'HIGH', a.ruta, 0, `Un miembro se extrae fuera de la carpeta: ${m.nombre}`));
    if (m.nombreLocal !== undefined && m.nombreLocal !== m.nombre) h.push(hallazgo('ZIP_AMBIGUO', 'obfuscation', 'HIGH', a.ruta, 0, `El ZIP declara dos nombres para el mismo archivo: ${m.nombre} y ${m.nombreLocal}`));
    if (m.enlace) h.push(hallazgo('ENLACE_EN_CONTENEDOR', 'command_injection', 'HIGH', a.ruta, 0, `Contiene un enlace: ${m.nombre}`));
    else if (m.error) noAbierto(`${m.nombre}: ${m.error}`);
    else legibles.push(m);
    if (/\.rels$/u.test(m.nombre) && m.bytes && /(attachedTemplate|oleObject|frame)"[^>]*TargetMode="External"/iu.test(m.bytes.toString('utf8'))) h.push(hallazgo('OFFICE_REMOTO', 'malware', 'HIGH', a.ruta, 0, `Office carga contenido remoto desde ${m.nombre}`));
  }
  return { miembros: legibles, hallazgos: h };
}
