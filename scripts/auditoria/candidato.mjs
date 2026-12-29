// Lee la skill candidata completa a memoria. Sólo lectura: no sigue enlaces, no
// escribe, no ejecuta. La apertura segura (comparar el archivo abierto con el que
// se listó) sigue la idea de safe-open.cjs de cloudflare/security-audit-skill (MIT).
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { hallazgo } from './comun.mjs';
import { abrir, disfrazado, reconocer } from './contenedores.mjs';

export const LIMITES = { archivos: 3000, porArchivo: 10 * 1024 * 1024, total: 150 * 1024 * 1024, profundidad: 4 };

const TIPOS = {
  python: /\.(py|pyw|pyi)$/iu, bash: /\.(sh|bash|zsh|ksh|fish)$/iu, javascript: /\.(js|mjs|cjs|jsx)$/iu, typescript: /\.(ts|mts|cts|tsx)$/iu,
  markdown: /\.(md|mdx|markdown|mdc)$/iu, json: /\.(json|jsonc|json5|ipynb)$/iu, yaml: /\.ya?ml$/iu, text: /\.(txt|rst|csv|vba)$/iu,
};
const SHEBANG = [['python', /python/u], ['javascript', /\b(node|deno|bun)\b/u], ['bash', /\b(ba|z|k|da|fi)?sh\b/u]];

export function decodificar(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes.subarray(0, 8192).includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { /* no es UTF-8 */ }
  const raros = bytes.subarray(0, 8192).filter((c) => c < 9 || (c > 13 && c < 32)).length;
  return raros ? null : bytes.toString('latin1');
}

export function tipoDe(ruta, texto) {
  if (texto === null) return 'binary';
  const porExtension = Object.entries(TIPOS).find(([, re]) => re.test(ruta));
  if (porExtension) return porExtension[0];
  const primera = texto.startsWith('#!') ? texto.split('\n', 1)[0] : '';
  return SHEBANG.find(([, re]) => re.test(primera))?.[0] ?? 'other';
}

function leerArchivo(ruta, mirar) {
  const antes = mirar(ruta);
  const fd = openSync(ruta, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const ahora = fstatSync(fd);
    if (ahora.ino !== antes.ino || ahora.size !== antes.size) throw new Error('cambió mientras se leía');
    return readFileSync(fd);
  } finally { closeSync(fd); }
}

export function leerCandidato(ruta, limites = LIMITES, { listar = readdirSync, mirar = lstatSync } = {}) {
  const raiz = resolve(ruta);
  const c = { raiz, nombre: basename(raiz), archivos: [], hallazgos: [] };
  let total = 0;
  const incompleto = (archivo, motivo) => c.hallazgos.push(hallazgo('NO_REVISADO', 'cobertura', 'MEDIUM', archivo, 0, motivo, { incompleto: true }));
  function sumar(nombre, bytes, nivel, extra = {}) {
    if (c.archivos.length >= limites.archivos || total + bytes.length > limites.total) { incompleto(nombre, 'Se llegó al límite de archivos o de tamaño total'); return; }
    total += bytes.length;
    const texto = decodificar(bytes);
    const a = { ruta: nombre, bytes, texto, tipo: tipoDe(nombre, texto), nivel, ...extra };
    c.archivos.push(a);
    const magia = reconocer(bytes);
    if (magia?.clase === 'ejecutable') c.hallazgos.push(hallazgo('EJECUTABLE_BINARIO', 'supply_chain_attack', 'HIGH', nombre, 0, `Trae un ${magia.nombre}: no se puede leer qué hace`));
    if (magia && disfrazado(nombre, magia)) c.hallazgos.push(hallazgo('TIPO_DISFRAZADO', 'obfuscation', 'HIGH', nombre, 0, `La extensión dice una cosa y el contenido es ${magia.nombre}`));
    const { miembros, hallazgos } = abrir(a, magia);
    c.hallazgos.push(...hallazgos);
    if (nivel >= limites.profundidad && miembros.length) incompleto(nombre, 'Contenedores anidados más allá del límite');
    else for (const m of miembros) sumar(nombre ? `${nombre}!/${m.nombre}` : m.nombre, m.bytes, nivel + 1);
  }
  function recorrer(dir, prefijo) {
    for (const e of listar(dir, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) {
      const rel = prefijo + e.name;
      const abs = join(dir, e.name);
      if (e.isSymbolicLink()) c.hallazgos.push(hallazgo('ENLACE', 'command_injection', 'HIGH', rel, 0, 'Es un enlace: no se siguió, y al instalar podría apuntar fuera de la skill'));
      else if (e.isDirectory()) {
        if (e.name === '.git') c.hallazgos.push(hallazgo('GIT_OMITIDO', 'cobertura', 'INFO', rel, 0, 'El historial de git no se revisa ni debe instalarse'));
        else recorrer(abs, `${rel}/`);
      } else if (!e.isFile()) incompleto(rel, 'No es un archivo común');
      else if (mirar(abs).size > limites.porArchivo) incompleto(rel, `Pesa más de ${limites.porArchivo / 1048576} MB`);
      else {
        try { sumar(rel, leerArchivo(abs, mirar), 0); } catch (error) { incompleto(rel, `No se pudo leer: ${error.message}`); }
      }
    }
  }
  const info = mirar(raiz);
  if (info.isSymbolicLink()) throw new Error('la ruta es un enlace; pasá la carpeta real');
  if (info.isDirectory()) recorrer(raiz, '');
  else sumar('', leerArchivo(raiz, mirar), 0);
  // Un paquete único (.zip, .skill) se presenta como si fuera su carpeta.
  if (!info.isDirectory()) c.archivos.shift();
  const tope = c.archivos[0]?.ruta.split('/')[0];
  if (!info.isDirectory() && c.archivos.length && c.archivos.every((a) => a.ruta.startsWith(`${tope}/`))) for (const a of c.archivos) a.ruta = a.ruta.slice(tope.length + 1);
  return c;
}
