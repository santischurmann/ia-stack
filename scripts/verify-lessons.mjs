#!/usr/bin/env node
// verify-lessons.mjs — el archivo de lecciones (`.ia-stack/LECCIONES.md`) tiene el formato corto, y el
// de reglas (`.ia-stack/REGLAS.md`) también.
//
// Usage:
//   node scripts/verify-lessons.mjs check <LECCIONES.md>
//   node scripts/verify-lessons.mjs check-reglas <REGLAS.md>
//
// Formato: una lección por bloque, con encabezado anclado `## DD-MM-AAAA · escalada|retrabajo` y los
// campos `Síntoma:`, `Causa:`, `Archivo:`, `Cómo evitarlo:`, una sola vez cada uno. El bloque lo
// delimita el encabezado `## `, nunca una línea en blanco ni `---`. El valor de un campo termina en el
// próximo campo o encabezado, así que un campo vacío no se llena con el texto del siguiente.
// Exit 0 ok (o VACÍO si no hay archivo), 1 rechazado, 2 uso incorrecto.
//
// Reglas: un bloque `## R-NNN · DD-MM-AAAA` por regla, con `Herida:`, `Texto:`, `Detector:` y
// `Sabotaje:`. Los IDs no se repiten. Si el Detector no es «manual» y nombra un archivo que no existe
// (o no nombra ninguno), sale un AVISO: no bloquea, pero queda dicho.
//
// LÍMITE HONESTO: verifica forma, fecha real y no futura, y que cada campo tenga contenido. NO verifica
// que la causa declarada sea la causa real ni que la lección sirva, ni que el detector de una regla se
// ponga rojo con su sabotaje. Eso es revisión humana.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fechaAR } from './estado.mjs';
import { safeProjectFile } from './ratchet.mjs';

export const USAGE = 'usage: verify-lessons.mjs check <LECCIONES.md> | check-reglas <REGLAS.md>';
export const EMPTY = 'VACÍO';
export const LIMITS = 'LÍMITES DECLARADOS';
export const LIMITS_TEXT = `${LIMITS}: verifica forma, fecha real y que cada campo tenga contenido. NO verifica que la causa declarada sea la causa real ni que la lección sirva.`;
export const LIMITS_REGLAS_TEXT = `${LIMITS}: verifica forma, fecha real, IDs únicos, campos con contenido, y avisa (no bloquea) si el Detector no nombra un archivo o nombra uno que no existe. NO verifica que el detector se ponga rojo con el sabotaje.`;

export const FIELDS = Object.freeze(['Síntoma', 'Causa', 'Archivo', 'Cómo evitarlo']);
export const TIPOS = Object.freeze(['escalada', 'retrabajo']);
export const CAMPOS_REGLA = Object.freeze(['Herida', 'Texto', 'Detector', 'Sabotaje']);
const MIN = 12;
const FILLER = new Set(['tbd', 'n/a', 'na', '-', '—', '?', 'pendiente', 'none', 'ver arriba', 'idem', 'ninguno']);
const HEADING = /^## (\d{2})-(\d{2})-(\d{4}) · (escalada|retrabajo)$/u;
const HEADING_REGLA = /^## (R-\d{3,}) · (\d{2})-(\d{2})-(\d{4})$/u;
const lineaDeCampo = (nombres) => new RegExp(`^(${nombres.join('|')}):(.*)$`, 'u');

// Los invisibles (formato, espacios raros) cuentan como contenido si no se sacan antes de medir.
const normalize = (raw) => raw.replace(/\p{Cf}/gu, '').replace(/\p{Zs}/gu, ' ').trim();
const hasSubstance = (v) => /[\p{Ll}\p{Lu}\p{Lt}\p{N}]/u.test(v);

/** DD-MM-AAAA a milisegundos UTC, o null si no es una fecha real. */
export function realDate(dd, mm, aaaa) {
  const t = Date.UTC(Number(aaaa), Number(mm) - 1, Number(dd));
  const d = new Date(t);
  return d.getUTCDate() === Number(dd) && d.getUTCMonth() === Number(mm) - 1 && d.getUTCFullYear() === Number(aaaa) ? t : null;
}

/** Bloques por encabezado `## ` anclado: `{ heading, line, lines }`. Lo previo al primero es prosa. */
export function parseBlocks(source) {
  const bloques = [];
  source.replace(/\r\n?/gu, '\n').split('\n').forEach((texto, i) => {
    if (texto.startsWith('## ')) bloques.push({ heading: texto.trimEnd(), line: i + 1, lines: [] });
    else bloques.at(-1)?.lines.push(texto);
  });
  return bloques;
}

/** Campo → lista de valores (uno por aparición); las líneas sueltas continúan el campo anterior. */
export function parseFields(bloque, nombres = FIELDS) {
  const linea = lineaDeCampo(nombres);
  const campos = new Map();
  let actual = null;
  for (const texto of bloque.lines) {
    const m = linea.exec(texto);
    if (m) {
      actual = { value: m[2] };
      if (!campos.has(m[1])) campos.set(m[1], []);
      campos.get(m[1]).push(actual);
    } else if (actual) {
      actual.value += ` ${texto}`;
    }
  }
  for (const lista of campos.values()) for (const c of lista) c.value = normalize(c.value).replace(/\s+/gu, ' ');
  return campos;
}

const topeDe = (today) => {
  if (today === undefined) return null;
  const [td, tm, ta] = today.split('-');
  return realDate(td, tm, ta);
};

function revisarFecha(v, donde, [dd, mm, aaaa], tope) {
  const fecha = realDate(dd, mm, aaaa);
  if (fecha === null) v.push(`${donde}: la fecha ${dd}-${mm}-${aaaa} no existe`);
  else if (tope !== null && fecha > tope) v.push(`${donde}: fecha en el futuro (${dd}-${mm}-${aaaa}): no hay lección aprendida mañana`);
}

/** Cada campo de `nombres` aparece una vez y dice algo; los de `cortos` piden mínimo 1 carácter. */
function revisarCampos(v, donde, campos, nombres, cortos) {
  for (const nombre of nombres) {
    const apariciones = campos.get(nombre) ?? [];
    if (apariciones.length === 0) {
      v.push(`${donde}: falta el campo ${nombre}`);
      continue;
    }
    if (apariciones.length > 1) {
      v.push(`${donde}: el campo ${nombre} aparece más de una vez`);
      continue;
    }
    const valor = apariciones[0].value;
    const minimo = cortos.includes(nombre) ? 1 : MIN;
    if (valor === '') v.push(`${donde}: el campo ${nombre} está vacío`);
    else if (!hasSubstance(valor) || FILLER.has(valor.toLowerCase()) || /^<.+>$/u.test(valor)) v.push(`${donde}: el campo ${nombre} no dice nada («${valor}»)`);
    else if (valor.length < minimo) v.push(`${donde}: el campo ${nombre} es demasiado corto (${valor.length} < ${minimo})`);
  }
}

/** Violaciones (lista de textos, vacía si pasa). Nunca lanza. */
export function validateLessons(source, { today } = {}) {
  const v = [];
  const tope = topeDe(today);
  for (const bloque of parseBlocks(source)) {
    const donde = `línea ${bloque.line}`;
    const h = HEADING.exec(bloque.heading);
    if (!h) {
      v.push(`${donde}: encabezado mal formado «${bloque.heading}» (esperado: ## DD-MM-AAAA · escalada|retrabajo)`);
      continue;
    }
    revisarFecha(v, donde, h.slice(1, 4), tope);
    revisarCampos(v, donde, parseFields(bloque), FIELDS, ['Archivo']);
  }
  return v;
}

/** Violaciones de `REGLAS.md`: encabezado, fecha, ID único y los cuatro campos. Nunca lanza. */
export function validateReglas(source, { today } = {}) {
  const v = [];
  const tope = topeDe(today);
  const vistos = new Set();
  for (const bloque of parseBlocks(source)) {
    const donde = `línea ${bloque.line}`;
    const h = HEADING_REGLA.exec(bloque.heading);
    if (!h) {
      v.push(`${donde}: encabezado mal formado «${bloque.heading}» (esperado: ## R-NNN · DD-MM-AAAA)`);
      continue;
    }
    if (vistos.has(h[1])) v.push(`${donde}: el ID ${h[1]} está repetido`);
    vistos.add(h[1]);
    revisarFecha(v, donde, h.slice(2, 5), tope);
    revisarCampos(v, donde, parseFields(bloque, CAMPOS_REGLA), CAMPOS_REGLA, ['Detector']);
  }
  return v;
}

// Sin «/», una palabra con punto sólo cuenta como archivo si termina en una de estas extensiones (así `process.env` no es una ruta).
const EXTENSIONES = new Set(['md', 'mjs', 'cjs', 'js', 'jsx', 'ts', 'tsx', 'py', 'json', 'sql', 'sh', 'yml', 'yaml', 'toml', 'txt', 'html', 'css', 'ex5']);
const esRuta = (t) => /^[\w./-]*\w\.[A-Za-z][A-Za-z0-9]*$/u.test(t) && !t.startsWith('-') && (t.includes('/') || EXTENSIONES.has(t.slice(t.lastIndexOf('.') + 1).toLowerCase()));

/** Rutas que nombra un Detector: palabras con forma de archivo (`tests/x.test.mjs`, `AGENTS.md`). */
export function archivosDelDetector(detector) {
  return detector
    .split(/\s+/u)
    .map((t) => t.replace(/^[`'"]+|[`'",;:]+$/gu, ''))
    .filter(esRuta);
}

/** Avisos (no bloquean): Detector que no es «manual» y nombra un archivo ausente, o ninguno. */
export function avisosReglas(source, { root = process.cwd(), exists = existsSync } = {}) {
  const avisos = [];
  for (const bloque of parseBlocks(source)) {
    const h = HEADING_REGLA.exec(bloque.heading);
    if (!h) continue;
    const detector = (parseFields(bloque, CAMPOS_REGLA).get('Detector') ?? [{ value: '' }])[0].value;
    if (detector.toLowerCase() === 'manual') continue;
    const rutas = archivosDelDetector(detector);
    if (rutas.length === 0) avisos.push(`${h[1]}: el Detector no nombra ningún archivo (nombrá el archivo que mira el detector, o poné «manual»)`);
    for (const r of rutas) if (!exists(join(root, r))) avisos.push(`${h[1]}: el Detector nombra ${r} y no existe`);
  }
  return avisos;
}

export function main(args = process.argv.slice(2), options = {}) {
  const write = options.write ?? console.log;
  const writeError = options.writeError ?? console.error;
  const read = options.read ?? readFileSync;
  if (args.length !== 2 || !['check', 'check-reglas'].includes(args[0]) || args[1] === '') {
    writeError(USAGE);
    return 2;
  }
  const reglas = args[0] === 'check-reglas';
  const limites = reglas ? LIMITS_REGLAS_TEXT : LIMITS_TEXT;
  const root = options.root ?? process.cwd();
  const path = args[1];
  let archivo;
  try {
    archivo = (options.safePath ?? safeProjectFile)(root, path);
  } catch (error) {
    writeError(`REJECTED: ${error.message}`);
    writeError(limites);
    return 1;
  }
  const vacio = () => {
    // Un proyecto sin lecciones (o sin reglas) no incumple nada; se dice VACÍO y no OK: no se verificó nada.
    write(`${EMPTY}: no hay ningún archivo de ${reglas ? 'reglas' : 'lecciones'} en ${path}. Esto no verificó nada.`);
    write(limites);
    return 0;
  };
  if (archivo === null) return vacio();
  let source;
  try {
    source = read(archivo, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return vacio();
    writeError(`REJECTED: no se pudo leer ${path}: ${error.message}`);
    writeError(limites);
    return 1;
  }
  const violations = (reglas ? validateReglas : validateLessons)(source, { today: options.today ?? hoy() });
  if (violations.length > 0) {
    for (const violation of violations) writeError(`REJECTED: ${path}: ${violation}`);
    writeError(limites);
    return 1;
  }
  const n = parseBlocks(source).length;
  if (reglas) {
    write(`OK: ${path} declara ${n} regla(s) con sus ${CAMPOS_REGLA.length} campos y sin IDs repetidos.`);
    for (const aviso of avisosReglas(source, { root, exists: options.exists })) write(`AVISO: ${aviso}`);
  } else {
    write(`OK: ${path} declara ${n} lección(es) con sus ${FIELDS.length} campos.`);
  }
  write(limites);
  return 0;
}

const hoy = () => fechaAR().split(' ')[0];

if (process.argv[1] && process.argv[1].endsWith('verify-lessons.mjs')) {
  process.exitCode = main();
}
