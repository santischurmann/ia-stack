#!/usr/bin/env node
// verificar-readme.mjs — cada afirmación del README nombra un respaldo versionado con la misma ancla.
//
// EL PROBLEMA QUE RESUELVE. Un README que promete comportamientos sin nada que los respalde se
// desincroniza en silencio: la frase queda cuando el comportamiento ya cambió. Acá cada bloque de
// prosa (párrafo, ítem de lista, fila del cuerpo de una tabla con o sin `|` inicial, título con una cifra) lleva una marca
// invisible en cualquier lugar del bloque (por convención al final):
//
//   <!-- respaldo: tests/ruteo.test.mjs "medium" -->
//   <!-- respaldo: tests/ventana.test.mjs "300.000" "300000"; contracts/gates.json "protegido" -->
//   <!-- sin-respaldo: es una descripción del público, no un comportamiento -->
//
// El ancla tiene que aparecer EN LOS DOS LADOS: en el texto de la afirmación y en el archivo de
// respaldo (en un test, adentro de los argumentos de una llamada `assert(` o `assert.<algo>(`). Así
// la marca queda atada a lo que dice la oración, y una oración que cambia sin su respaldo frena el
// check.
//
// LÍMITE HONESTO. Comprueba que cada afirmación NOMBRE un respaldo versionado, sin cambios sin
// commitear, que contiene la misma ancla adentro de una aserción. NO comprueba:
//   - que ese test pase (eso lo hacen las suites), ni que la aserción pruebe lo que dice la oración
//     (un `assert` puede contener el ancla y afirmar otra cosa), ni que el respaldo sea el mejor;
//   - la prosa: la unidad es el BLOQUE (párrafo, ítem, fila, título). Un ancla respalda el bloque
//     entero, así que quien escribe tiene que partir en bloques separados las afirmaciones distintas;
//     un párrafo con tres promesas y una sola ancla pasa con una sola respaldada;
//   - los títulos sin dígitos y la fila de cabecera de una tabla quedan exentos sin marca: un
//     «## Funciona sin internet» pasa verde aunque prometa algo;
//   - el código: los bloques de código cercados y los bloques que empiezan con una etiqueta HTML real
//     (`<tag` seguido de blanco, `>` o `/`, o `</`) están exentos; un autolink `<https://…>` o un
//     placeholder `<dirección>` al principio del párrafo es una afirmación;
//   - el parseo es una aproximación de CommonMark (citas, setext, cercas, comentarios), no un parser
//     completo, y la búsqueda de `assert(` saltea comentarios y reconoce regex literales por el
//     carácter anterior (`return /x/` se lee como división);
//   - en un respaldo que no es test el ancla se busca sin comentarios: en .mjs y .js (scripts/,
//     archivos de tests/ que no son test como tests/_entorno.mjs, y cualquier otro) solo en código
//     ejecutable, con los strings adentro (un mensaje de error es comportamiento); en .sh y .ps1 sin
//     comentarios `#` (y `<# #>` en .ps1), con una aproximación: `#` empieza comentario al inicio de línea o después de un blanco, fuera de comillas
//     simples o dobles y sin escapar (`\` en .sh, backtick en .ps1); un heredoc o un `#` raro puede
//     engañarla; en .md sin `<!-- … -->` (multilínea; uno sin cerrar llega al final); en .json en todo el
//     archivo, porque .json no tiene comentarios; solo valen respaldos .mjs, .js, .sh, .ps1, .md, .json
//     y los archivos sin extensión de la raíz (LICENSE): cualquier otra extensión (.cjs, .ts, .yml,
//     .toml, .py…) o un archivo sin extensión adentro de una carpeta se rechaza, porque sus
//     comentarios no se saben quitar;
//   - un ancla sin dígitos se busca como palabra: no puede estar pegada a una letra o dígito Unicode
//     (`medio` no está en `intermedio`), ni en la afirmación ni en el respaldo;
//   - la forma doble (`"120.000" "120000"`) vale solo si las dos anclas son puramente numéricas
//     (dígitos, espacios, `.`, `,` y corchetes) y tienen los mismos dígitos;
//   - un respaldo `scripts/**/*.mjs` tiene que parsear (`node --check`) y ningún respaldo puede ser
//     un enlace simbólico; un test o script que copie frases del README dentro de código válido sigue
//     pasando y lo revisa el EGM;
//   - falsos rojos conocidos: una continuación de párrafo que empieza con «N. » se lee como ítem y
//     parte el bloque, y el código indentado con 4 espacios no queda exento (usá cercas).
// CIRCULARIDAD Y CATÁLOGOS. Solo valen respaldos de la lista blanca (RESPALDOS_ARCHIVOS y
// RESPALDOS_CARPETAS). Fuera de tests/ y scripts/, un respaldo que mencione «readme» en cualquier
// capitalización se rechaza: así no se puede armar un archivo-catálogo que copie las frases del README
// y diga de dónde salen. En tests/ y scripts/ se rechaza solo el literal `README.md`, porque hay
// tests legítimos que hablan del README sin copiarlo; ahí un catálogo disfrazado (por ejemplo un
// `assert.ok(true, 'frase')`) no lo detecta este check: lo detecta la revisión EGM del diff de marcas.
// Por eso en tests/ solo respaldan .mjs y .js, y en scripts/ solo .mjs, .js, .sh y .ps1: un .md o un
// .json ahí podría copiar el README sin el literal. Igual con la prosa: un archivo de prosa de la lista
// blanca (INSTALL.md, SKILL.md, SECURITY.md, CHANGELOG.md, LICENSE, phases/, skills/, templates/)
// editado en el mismo commit respalda cualquier cosa si no dice «readme»; lo revisa el EGM. Lo mismo
// vale para contracts/, que también es prosa: un .json ahí respalda con cualquier string.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const USAGE = 'usage: verificar-readme.mjs check [README]';
export const EMPTY = 'VACÍO';
/** Tope de BLOQUES declarados sin respaldo: la única puerta de salida, angosta a propósito. */
export const MAX_SIN_RESPALDO = 6;
/** Largo mínimo de un ancla sin dígitos: con menos, cualquier palabra suelta la satisface. */
export const MIN_ANCLA = 4;
/** Largo mínimo de un ancla con dígitos: una cifra sola aparece en cualquier parte. */
export const MIN_ANCLA_NUMERICA = 2;
/** Archivos de la raíz que pueden respaldar una afirmación. */
export const RESPALDOS_ARCHIVOS = Object.freeze(['SKILL.md', 'INSTALL.md', 'SECURITY.md', 'LICENSE', 'CHANGELOG.md']);
/** Carpetas cuyos archivos pueden respaldar una afirmación. */
export const RESPALDOS_CARPETAS = Object.freeze(['contracts', 'phases', 'skills', 'templates', 'scripts', 'tests']);
/** Extensiones de respaldo cuyo tratamiento de comentarios conoce `sinComentarios` (.json no tiene). */
export const EXTENSIONES_RESPALDO = Object.freeze(['.mjs', '.js', '.sh', '.ps1', '.md', '.json']);
/**
 * Carpetas de código: la circularidad se mide por el literal README.md y no por cualquier «readme»,
 * así que solo respaldan las extensiones de código (un .md o .json ahí copiaría el README sin el literal).
 */
const EXTENSIONES_DE_CODIGO = Object.freeze({ tests: Object.freeze(['.mjs', '.js']), scripts: Object.freeze(['.mjs', '.js', '.sh', '.ps1']) });
const MIN_MOTIVO = 15;
const LIMITE = 'LIMITE: comprueba que cada afirmación NOMBRE un respaldo versionado, sin cambios sin commitear y de la lista blanca, que contiene la misma ancla adentro de una aserción. NO comprueba que ese test pase, ni que la aserción pruebe lo que dice la oración, ni que el respaldo sea el mejor: no entiende prosa. Un ancla respalda el bloque entero; los títulos sin dígitos y la fila de cabecera de una tabla quedan exentos sin marca (un título sin dígitos que promete algo pasa verde); el código y los bloques que empiezan con una etiqueta HTML real están exentos (un autolink o un placeholder con < es afirmación). Un ancla sin dígitos se busca como palabra. En los respaldos que no son test se quitan los comentarios (.mjs/.js, # en .sh/.ps1 por aproximación, <!-- --> en .md); solo valen respaldos .mjs, .js, .sh, .ps1, .md, .json y los archivos sin extensión de la raíz (LICENSE), cualquier otra extensión se rechaza. En tests/ solo valen .mjs y .js, y en scripts/ solo .mjs, .js, .sh y .ps1. Un archivo de prosa de la lista blanca (INSTALL.md, SKILL.md, SECURITY.md, CHANGELOG.md, LICENSE, phases/, skills/, templates/) editado en el mismo commit respalda cualquier cosa si no dice «readme»; lo revisa el EGM. Lo mismo vale para contracts/, que también es prosa: un .json ahí respalda con cualquier string. Un respaldo scripts/**/*.mjs tiene que parsear y ningún respaldo puede ser symlink, pero un test o script que copie frases del README dentro de código válido sigue pasando y lo revisa el EGM. El parseo es una aproximación de CommonMark: un <!-- sin cerrar absorbe el resto del archivo, y un heredoc engaña la limpieza de comentarios en .sh. La búsqueda de `assert(` distingue un regex literal por el carácter anterior: `return /x/` se lee como división. Falsos rojos conocidos: una continuación de párrafo que empieza con «N. » parte el bloque, y el código indentado con 4 espacios no queda exento (usá cercas).';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/u;
const TITULO = /^\s{0,3}#{1,6}(?=\s|$)(.*)$/u;
const SETEXT = /^\s{0,3}(?:=+|-+)\s*$/u;
const TEMATICO = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/u;
const HTML = /^\s{0,3}<(?:[A-Za-z][\w-]*[\s>/]|\/)/u;
const CITA = /^\s{0,3}>\s?/u;
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/u;
const SEPARADOR = /^\|[\s|:-]*-[\s|:-]*$/u;
/** Separador GFM sin `|` inicial (`---|:---:`, `-|-`): al menos un `|` entre dos celdas de guiones. */
const SEPARADOR_SIN_PIPE = /^:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?$/u;
const MARCA = /^(?:sin-)?respaldo\b/u;
const ENTRADA = /\s*([^\s";]+)\s+"([^"]*)"(?:\s+"([^"]*)")?\s*(;|$)/uy;
const ES_TEST = /^tests\/(?:[^/]+\/)*[^/]+\.test\.(?:mjs|js)$/u;
const ES_SCRIPT = /^scripts\/(?:[^/]+\/)*[^/]+\.mjs$/u;
const ES_JS = /\.(?:mjs|js)$/u;
const NUMERICA = /^[\d\s.,[\]]+$/u;
const ANTES_DE_REGEX = '(,=:[!&|?{};';
const PEGADO = /[\p{L}\p{N}]/u;

/** Colapsa espacios y normaliza a NFC: la comparación de anclas no depende del formato. */
const colapsar = (texto) => texto.normalize('NFC').replace(/\s+/gu, ' ').trim();

/** Prosa sin markup: texto de los enlaces, sin `*` ni `_` de énfasis, sin `\` de escape. */
function limpiarProsa(texto) {
  return texto
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/gu, '$1')
    .replace(/!?\[([^\]]*)\]\[[^\]]*\]/gu, '$1')
    .replace(/(?<!\\)\*/gu, '')
    .replace(/(?<![\\\p{L}\p{N}])_+|(?<!\\)_+(?![\p{L}\p{N}])/gu, '')
    .replace(/\\([!-/:-@[-`{-~])/gu, '$1');
}

/**
 * Recorre un bloque crudo: separa los comentarios HTML, deja el contenido literal de los code spans
 * (una marca adentro de backticks no es marca) y limpia el markup de la prosa. `abierto` dice si el
 * bloque terminó adentro de un comentario sin cerrar.
 */
function escanearInline(crudo) {
  const comentarios = [];
  let salida = '';
  let prosa = '';
  let abierto = false;
  let i = 0;
  const volcar = () => { salida += limpiarProsa(prosa); prosa = ''; };
  while (i < crudo.length) {
    if (crudo.startsWith('<!--', i)) {
      const fin = crudo.indexOf('-->', i + 4);
      if (fin === -1) { abierto = true; break; }
      comentarios.push(crudo.slice(i + 4, fin));
      i = fin + 3;
    } else if (crudo[i] === '`') {
      const largo = /^`+/u.exec(crudo.slice(i))[0].length;
      const cierre = new RegExp(`(?<!\`)\`{${largo}}(?!\`)`, 'gu');
      cierre.lastIndex = i + largo;
      const m = cierre.exec(crudo);
      if (m) {
        volcar();
        salida += crudo.slice(i + largo, m.index);
        i = m.index + largo;
      } else {
        prosa += crudo.slice(i, i + largo);
        i += largo;
      }
    } else if (crudo[i] === '\\') {
      prosa += crudo.slice(i, i + 2);
      i += 2;
    } else {
      prosa += crudo[i];
      i += 1;
    }
  }
  volcar();
  return { texto: colapsar(salida), comentarios, abierto };
}

/** Texto de una afirmación tal como se compara: sin comentarios ni markup, espacios colapsados, NFC. */
export function normalizar(texto) {
  return escanearInline(texto).texto;
}

/** Parte el markdown en afirmaciones: párrafos, ítems, filas del cuerpo de tablas y títulos con cifras. */
export function bloques(markdown) {
  const lineas = markdown.split(/\r?\n/u);
  const salida = [];
  let actual = null;
  let cerca = null;
  let html = false;
  let tabla = false;

  const cerrar = () => {
    if (actual) {
      const { texto, comentarios } = escanearInline(actual.lineas.join('\n'));
      const marcas = comentarios.map((c) => c.trim()).filter((c) => MARCA.test(c));
      if (texto !== '' && (actual.tipo !== 'titulo' || /\d/u.test(texto))) {
        salida.push({ linea: actual.linea, tipo: actual.tipo, texto, marcas, sinRespaldo: marcas.some((c) => c.startsWith('sin-respaldo')) });
      }
    }
    actual = null;
  };
  const abrir = (i, tipo, linea) => { actual = { linea: i + 1, tipo, lineas: [linea] }; };

  for (let i = 0; i < lineas.length; i += 1) {
    let linea = lineas[i];
    while (CITA.test(linea)) linea = linea.replace(CITA, '');
    if (actual && escanearInline(actual.lineas.join('\n')).abierto) {
      actual.lineas.push(linea);
      continue;
    }
    const fence = FENCE.exec(linea);
    if (cerca) {
      if (fence && fence[1][0] === cerca.caracter && fence[1].length >= cerca.largo && fence[2].trim() === '') cerca = null;
      continue;
    }
    const enTabla = tabla;
    tabla = false;
    const recortada = linea.trim();
    if (html) {
      if (recortada === '') html = false;
      continue;
    }
    if (fence) {
      cerrar();
      cerca = { caracter: fence[1][0], largo: fence[1].length };
      continue;
    }
    if (recortada === '') {
      cerrar();
      continue;
    }
    if (actual?.tipo === 'parrafo' && SETEXT.test(linea)) {
      actual.tipo = 'titulo';
      cerrar();
      continue;
    }
    if (TEMATICO.test(linea)) {
      cerrar();
      continue;
    }
    const titulo = TITULO.exec(linea);
    if (titulo) {
      cerrar();
      abrir(i, 'titulo', titulo[1].replace(/\s+#+\s*$/u, ''));
      cerrar();
      continue;
    }
    if (!actual && HTML.test(linea)) {
      html = true;
      continue;
    }
    const siguiente = (lineas[i + 1] ?? '').trim();
    const separador = SEPARADOR.test(siguiente) || SEPARADOR_SIN_PIPE.test(siguiente);
    const conPipe = recortada.includes('|') && !ITEM.test(linea);
    if (recortada.startsWith('|') || (conPipe && (enTabla || separador))) {
      // Tabla GFM, con o sin `|` inicial: cabecera y separador exentos, y cada fila del cuerpo es
      // su propio bloque hasta una línea en blanco, otro bloque o una línea sin `|`.
      cerrar();
      tabla = true;
      if (separador) {
        i += 1;
        continue;
      }
      abrir(i, 'fila', linea);
      cerrar();
      continue;
    }
    if (ITEM.test(linea)) {
      cerrar();
      abrir(i, 'item', linea);
      continue;
    }
    if (actual) actual.lineas.push(linea);
    else abrir(i, 'parrafo', linea);
  }
  cerrar();
  return salida;
}

/** Interpreta una marca. Devuelve respaldo con sus entradas, sin-respaldo con su motivo, o mal. */
export function parsearMarca(comentario) {
  const cuerpo = comentario.replace(/^\s*<!--/u, '').replace(/-->\s*$/u, '').trim();
  const sin = /^sin-respaldo:\s*(.*)$/su.exec(cuerpo);
  if (sin) return { tipo: 'sin-respaldo', motivo: sin[1].trim() };
  const con = /^respaldo:(.*)$/su.exec(cuerpo);
  if (!con || con[1].trim() === '') return { tipo: 'mal' };
  const resto = con[1];
  const entradas = [];
  ENTRADA.lastIndex = 0;
  while (ENTRADA.lastIndex < resto.length) {
    const m = ENTRADA.exec(resto);
    if (!m) return { tipo: 'mal' };
    entradas.push({ ruta: m[1], anclaReadme: m[2], anclaArchivo: m[3] ?? m[2] });
    if (m[4] === ';' && ENTRADA.lastIndex >= resto.length) return { tipo: 'mal' };
  }
  return { tipo: 'respaldo', entradas };
}

/**
 * Clasifica cada carácter de un fuente JS: `c` código, `s` string o regex literal, `x` comentario.
 * Un `/` es regex si el último carácter de código no blanco es uno de ANTES_DE_REGEX o no hay
 * ninguno; si no, es división.
 */
function clasificar(fuente) {
  const marca = new Array(fuente.length);
  let estado = 'codigo';
  let ultimo = '';
  let clase = false;
  for (let i = 0; i < fuente.length; i += 1) {
    const c = fuente[i];
    const sig = fuente[i + 1];
    if (estado === 'linea') {
      if (c === '\n') { estado = 'codigo'; marca[i] = 'c'; } else marca[i] = 'x';
    } else if (estado === 'bloque') {
      marca[i] = 'x';
      if (c === '*' && sig === '/') { marca[i + 1] = 'x'; i += 1; estado = 'codigo'; }
    } else if (estado === 'codigo') {
      if (c === '/' && sig === '/') { estado = 'linea'; marca[i] = 'x'; } else if (c === '/' && sig === '*') {
        estado = 'bloque'; marca[i] = 'x'; marca[i + 1] = 'x'; i += 1;
      } else if (c === '/' && (ultimo === '' || ANTES_DE_REGEX.includes(ultimo))) {
        estado = 'regex'; clase = false; marca[i] = 's';
      } else {
        marca[i] = c === '"' || c === "'" || c === '`' ? 's' : 'c';
        if (marca[i] === 's') estado = c;
        if (!/\s/u.test(c)) ultimo = c;
      }
    } else {
      marca[i] = 's';
      if (c === '\\') {
        if (i + 1 < fuente.length) marca[i + 1] = 's';
        i += 1;
      } else if (estado === 'regex') {
        if (c === '\n') { estado = 'codigo'; marca[i] = 'c'; ultimo = ''; } else if (c === '[') clase = true;
        else if (c === ']') clase = false;
        else if (c === '/' && !clase) { estado = 'codigo'; ultimo = 'r'; }
      } else if (c === estado) {
        estado = 'codigo';
        ultimo = c;
      }
    }
  }
  return marca;
}

/** Líneas de un fuente JS sin comentarios `//` ni `/* *\/`; respeta strings y regex, conserva el conteo. */
export function lineasEjecutables(fuente) {
  const marca = clasificar(fuente);
  let salida = '';
  for (let i = 0; i < fuente.length; i += 1) if (marca[i] !== 'x' || fuente[i] === '\n') salida += fuente[i];
  return salida.split('\n');
}

const ASSERT = /(?<![\w$.])assert(?:\s*\.\s*[A-Za-z_$][\w$]*)*\s*\(/uy;

/** Argumentos de cada llamada `assert(` o `assert.<algo>(` en código, sin comentarios. Sin `)` llega al final. */
export function argumentosDeAssert(fuente) {
  const marca = clasificar(fuente);
  const salida = [];
  for (let i = fuente.indexOf('assert'); i !== -1; i = fuente.indexOf('assert', i + 1)) {
    if (marca[i] !== 'c') continue;
    ASSERT.lastIndex = i;
    const m = ASSERT.exec(fuente);
    if (!m) continue;
    let profundidad = 1;
    let args = '';
    for (let j = i + m[0].length; j < fuente.length; j += 1) {
      if (marca[j] === 'x') continue;
      if (marca[j] === 'c' && fuente[j] === '(') profundidad += 1;
      if (marca[j] === 'c' && fuente[j] === ')') {
        profundidad -= 1;
        if (profundidad === 0) break;
      }
      args += fuente[j];
    }
    salida.push(args);
  }
  return salida;
}

/**
 * ¿Aparece `token` en `texto` sin estar pegado a una letra o dígito, ni a un `.` o `,` que siga el
 * número (así «12» no está en «120» ni «300.000» en «1.300.000»)?
 */
export function contieneToken(texto, token) {
  for (let i = texto.indexOf(token); i !== -1; i = texto.indexOf(token, i + 1)) {
    const fin = i + token.length;
    const pegadoAntes = PEGADO.test(texto[i - 1] ?? '') || (/[.,]/u.test(texto[i - 1] ?? '') && /\d/u.test(texto[i - 2] ?? ''));
    const pegadoDespues = PEGADO.test(texto[fin] ?? '') || (/[.,]/u.test(texto[fin] ?? '') && /\d/u.test(texto[fin + 1] ?? ''));
    if (!pegadoAntes && !pegadoDespues) return true;
  }
  return false;
}

/** ¿Aparece `palabra` en `texto` sin estar pegada a una letra o dígito Unicode? */
export function contienePalabra(texto, palabra) {
  for (let i = texto.indexOf(palabra); i !== -1; i = texto.indexOf(palabra, i + 1)) {
    if (!PEGADO.test(texto[i - 1] ?? '') && !PEGADO.test(texto[i + palabra.length] ?? '')) return true;
  }
  return false;
}

/** Busca el ancla: como token numérico si tiene un dígito, como palabra si no. */
const contiene = (texto, ancla) => (/\d/u.test(ancla) ? contieneToken(texto, ancla) : contienePalabra(texto, ancla));

/**
 * Quita comentarios `#` de un .sh o .ps1 (y `<# #>` en .ps1). Aproximación: `#` abre comentario al
 * inicio o después de un blanco, fuera de comillas y sin escapar (`\` en .sh, backtick en .ps1).
 */
function sinNumeral(fuente, ps1) {
  const escape = ps1 ? '`' : '\\';
  let salida = '';
  let comilla = '';
  for (let i = 0; i < fuente.length; i += 1) {
    const c = fuente[i];
    if (c === escape && comilla !== "'") {
      salida += fuente.slice(i, i + 2);
      i += 1;
    } else if (comilla) {
      salida += c;
      if (c === comilla) comilla = '';
    } else if (c === '"' || c === "'") {
      salida += c;
      comilla = c;
    } else if (ps1 && c === '<' && fuente[i + 1] === '#') {
      const fin = fuente.indexOf('#>', i + 2);
      if (fin === -1) break;
      i = fin + 1;
    } else if (c === '#' && (i === 0 || /\s/u.test(fuente[i - 1]))) {
      const fin = fuente.indexOf('\n', i);
      if (fin === -1) break;
      salida += '\n';
      i = fin;
    } else {
      salida += c;
    }
  }
  return salida;
}

/** Contenido de un respaldo sin comentarios, según la extensión de `ruta`; .json y el resto, tal cual. */
export function sinComentarios(fuente, ruta) {
  if (ES_JS.test(ruta)) return lineasEjecutables(fuente).join('\n');
  if (/\.sh$/u.test(ruta)) return sinNumeral(fuente, false);
  if (/\.ps1$/u.test(ruta)) return sinNumeral(fuente, true);
  if (/\.md$/u.test(ruta)) return fuente.replace(/<!--[\s\S]*?(?:-->|$)/gu, '');
  return fuente;
}

/** ¿Es un test? `tests/**\/*.test.{mjs,js}` sobre la ruta canónica. */
export const esRutaDeTest = (ruta) => ES_TEST.test(ruta);

/** ¿Es un script? `scripts/**\/*.mjs` sobre la ruta canónica. */
export const esRutaDeScript = (ruta) => ES_SCRIPT.test(ruta);

/**
 * ¿Está el ancla en el respaldo? En un test, solo adentro de los argumentos de un `assert`; en un
 * script, solo en código ejecutable (strings sí, comentarios no); en el resto, sin los comentarios
 * que corresponden a la extensión de `ruta` (sin ruta, en cualquier parte).
 */
export function anclaEnRespaldo(fuente, ancla, esTest, esScript = false, ruta = '') {
  const buscada = colapsar(ancla);
  if (esScript) return contiene(colapsar(lineasEjecutables(fuente).join(' ')), buscada);
  if (!esTest) return contiene(colapsar(sinComentarios(fuente, ruta)), buscada);
  return argumentosDeAssert(fuente).some((args) => contiene(colapsar(args), buscada));
}

/** ¿Es un ancla puramente numérica? Dígitos, espacios, `.`, `,` y corchetes; ni una letra. */
export const anclaNumerica = (ancla) => NUMERICA.test(ancla);

/** Dos anclas valen como la misma cifra solo si sus dígitos coinciden y no están vacíos. */
export function digitosIguales(a, b) {
  const da = a.replace(/\D/gu, '');
  return da !== '' && da === b.replace(/\D/gu, '');
}

const anclaValida = (ancla) => colapsar(ancla).length >= (/\d/u.test(ancla) ? MIN_ANCLA_NUMERICA : MIN_ANCLA);
const canonica = (ruta) => ruta.replace(/\\/gu, '/').split('/').filter((p) => p !== '' && p !== '.').join('/');
/** ¿Sabe `sinComentarios` tratar esta ruta? Extensión conocida, o un archivo sin extensión de la raíz (ya pasó por la lista blanca). */
const extensionTratada = (ruta) => {
  const nombre = ruta.split('/').pop();
  const punto = nombre.lastIndexOf('.');
  if (punto <= 0) return !ruta.includes('/');
  return EXTENSIONES_RESPALDO.includes(nombre.slice(punto));
};
const enListaBlanca = (ruta) => RESPALDOS_ARCHIVOS.includes(ruta) || (ruta.includes('/') && RESPALDOS_CARPETAS.includes(ruta.split('/')[0]));

/**
 * Valida el README. `read`, `exists`, `tracked`, `limpio`, `sintaxisOk` y `symlink` son
 * inyectables; las rutas se resuelven contra `root`. Sin `sintaxisOk` ni `symlink` esos dos chequeos
 * no se hacen: `main` siempre pasa los reales (`node --check` y `lstat`).
 */
export function checkReadme(texto, { root, read, exists, tracked, limpio, sintaxisOk = () => true, symlink = () => false }) {
  const violaciones = [];
  const sinRespaldo = [];
  const archivos = new Set();
  const cache = new Map();
  const lista = bloques(texto);
  /** git corre una vez por ruta: el README cita el mismo respaldo muchas veces. */
  const memo = (fn) => {
    const hechos = new Map();
    return (ruta) => {
      if (!hechos.has(ruta)) hechos.set(ruta, fn(ruta, root));
      return hechos.get(ruta);
    };
  };
  const versionado = memo(tracked);
  const sinCambios = memo(limpio);
  const parsea = memo(sintaxisOk);

  const leer = (ruta) => {
    if (!cache.has(ruta)) {
      try {
        cache.set(ruta, { contenido: read(resolve(root, ruta)) });
      } catch (error) {
        cache.set(ruta, { error: error.message });
      }
    }
    return cache.get(ruta);
  };

  /** Devuelve el motivo del rechazo de una entrada, o null si está respaldada. */
  const validarEntrada = (bloque, { ruta, anclaReadme, anclaArchivo }) => {
    if (/^(?:[A-Za-z]:|[\\/])/u.test(ruta)) return `la ruta ${ruta} es absoluta: tiene que ser relativa al README`;
    if (ruta.split(/[\\/]/u).includes('..')) return `la ruta ${ruta} usa ..: tiene que quedar dentro de la raíz`;
    if (canonica(ruta) !== ruta) return `la ruta ${ruta} no es canónica: relativa, con /, sin ./ ni barras dobles (${canonica(ruta)})`;
    if (!enListaBlanca(ruta)) return `el respaldo ${ruta} está fuera de la lista blanca: ${RESPALDOS_ARCHIVOS.join(', ')} o adentro de ${RESPALDOS_CARPETAS.map((c) => `${c}/`).join(', ')}`;
    if (!extensionTratada(ruta)) return `respaldo con extensión sin tratamiento de comentarios: ${ruta}; solo valen ${EXTENSIONES_RESPALDO.join(', ')} o un archivo sin extensión de la raíz (${RESPALDOS_ARCHIVOS.filter((a) => !a.includes('.')).join(', ')})`;
    const deCodigo = EXTENSIONES_DE_CODIGO[ruta.split('/')[0]];
    if (deCodigo !== undefined && !deCodigo.some((ext) => ruta.endsWith(ext))) return `respaldo con extensión no permitida en ${ruta.split('/')[0]}/: ${ruta}; ahí solo valen ${deCodigo.join(', ')}`;
    if (!exists(resolve(root, ruta))) return `el respaldo ${ruta} no existe`;
    if (symlink(resolve(root, ruta))) return `respaldo symlink: ${ruta} es un enlace simbólico: tiene que ser un archivo común versionado`;
    if (!versionado(ruta)) return `el respaldo ${ruta} no está versionado en git`;
    if (!sinCambios(ruta)) return `respaldo con cambios sin commitear: ${ruta} difiere de HEAD`;
    if (esRutaDeScript(ruta) && !parsea(ruta)) return `respaldo .mjs que no parsea: ${ruta} falla node --check`;
    const leido = leer(ruta);
    if (leido.error !== undefined) return `no se pudo leer el respaldo ${ruta}: ${leido.error}`;
    if (deCodigo !== undefined) {
      if (leido.contenido.includes('README.md')) return `respaldo circular: ${ruta} contiene el literal README.md`;
    } else if (/readme/iu.test(leido.contenido)) {
      return `respaldo circular: ${ruta} menciona el README (fuera de tests/ y scripts/ cualquier «readme» lo descalifica)`;
    }
    for (const ancla of [anclaReadme, anclaArchivo]) {
      if (!anclaValida(ancla)) return `ancla demasiado corta «${ancla}»: mínimo ${MIN_ANCLA} caracteres, o ${MIN_ANCLA_NUMERICA} si tiene un dígito`;
    }
    if (anclaReadme !== anclaArchivo) {
      const conLetras = [anclaReadme, anclaArchivo].find((a) => !anclaNumerica(a));
      if (conLetras !== undefined) return `las anclas «${anclaReadme}» y «${anclaArchivo}» no valen como forma doble: la forma doble es solo para números y «${conLetras}» tiene letras u otros signos`;
    }
    if (anclaReadme !== anclaArchivo && !digitosIguales(anclaReadme, anclaArchivo)) return `las anclas «${anclaReadme}» y «${anclaArchivo}» no tienen los mismos dígitos: la forma doble es solo para números`;
    if (!contiene(bloque.texto, normalizar(anclaReadme))) return `el ancla «${anclaReadme}» no aparece en la afirmación`;
    if (!anclaEnRespaldo(leido.contenido, anclaArchivo, esRutaDeTest(ruta), esRutaDeScript(ruta), ruta)) return `el ancla «${anclaArchivo}» no aparece en ${ruta}`;
    archivos.add(ruta);
    return null;
  };

  for (const bloque of lista) {
    const rechazar = (motivo) => violaciones.push({ linea: bloque.linea, motivo, extracto: bloque.texto.slice(0, 60) });
    let contado = false;
    if (bloque.marcas.length === 0) rechazar('afirmación sin marca de respaldo');
    for (const comentario of bloque.marcas) {
      const marca = parsearMarca(comentario);
      if (marca.tipo === 'mal') {
        rechazar(`marca mal formada: ${comentario}`);
      } else if (marca.tipo === 'sin-respaldo') {
        if (marca.motivo.length < MIN_MOTIVO) rechazar(`sin-respaldo exige un motivo de ${MIN_MOTIVO} caracteres o más`);
        else if (contado) continue;
        else if (sinRespaldo.length >= MAX_SIN_RESPALDO) { rechazar(`se superó el tope de ${MAX_SIN_RESPALDO} bloques sin respaldo`); contado = true; } else { sinRespaldo.push({ linea: bloque.linea, motivo: marca.motivo }); contado = true; }
      } else {
        for (const entrada of marca.entradas) {
          const motivo = validarEntrada(bloque, entrada);
          if (motivo) rechazar(motivo);
        }
      }
    }
  }

  if (lista.length === 0) violaciones.push({ linea: 1, motivo: 'el README no tiene ninguna afirmación: vacío o solo títulos y código nunca aprueba', extracto: '' });
  return { ok: violaciones.length === 0, violaciones, afirmaciones: lista.length, archivos: archivos.size, sinRespaldo };
}

/** Versionado con la ruta EXACTA (mayúsculas incluidas): ls-files devuelve lo que git tiene. */
const trackedPorGit = (ruta, root) => {
  const r = spawnSync('git', ['--literal-pathspecs', 'ls-files', '-z', '--', ruta], { cwd: root, encoding: 'utf8' });
  return r.status === 0 && r.stdout.split('\0').includes(ruta);
};
/** Sin cambios contra HEAD, ni en el índice ni en el árbol. Sin HEAD (repo sin commits) no es limpio. */
const limpioPorGit = (ruta, root) => spawnSync('git', ['--literal-pathspecs', 'diff', '--quiet', 'HEAD', '--', ruta], { cwd: root, stdio: 'ignore' }).status === 0;

/** El respaldo .mjs parsea: `node --check` termina con 0. */
const sintaxisPorNode = (ruta, root) => spawnSync(process.execPath, ['--check', resolve(root, ruta)], { stdio: 'ignore' }).status === 0;
/** ¿Es un enlace simbólico? lstat no lo sigue; si no se puede leer, el chequeo de existencia ya habló. */
const symlinkPorLstat = (abs) => {
  try {
    return lstatSync(abs).isSymbolicLink();
  } catch {
    return false;
  }
};

/** Runtime instalado: tiene el sello INSTALADO.json o la ruta termina en `.ia-stack/runtime`. */
function esRuntimeInstalado(root, exists) {
  if (exists(join(root, 'INSTALADO.json'))) return true;
  return resolve(root).split(/[\\/]/u).filter(Boolean).slice(-2).join('/') === '.ia-stack/runtime';
}

export function main(args = process.argv.slice(2), options = {}) {
  const write = options.write ?? console.log;
  const writeError = options.writeError ?? console.error;
  const read = options.read ?? ((ruta) => readFileSync(ruta, 'utf8'));
  const exists = options.exists ?? existsSync;
  const tracked = options.tracked ?? trackedPorGit;
  const limpio = options.limpio ?? limpioPorGit;
  const sintaxisOk = options.sintaxisOk ?? sintaxisPorNode;
  const symlink = options.symlink ?? symlinkPorLstat;
  const root = options.root ?? RAIZ;
  const cwd = options.cwd ?? process.cwd();

  if (args.length < 1 || args.length > 2 || args[0] !== 'check' || args[1] === '') {
    writeError(USAGE);
    return 2;
  }

  const explicita = args.length === 2;
  const ruta = explicita ? resolve(cwd, args[1]) : join(root, 'README.md');
  const nombre = basename(ruta);
  let texto;
  try {
    texto = read(ruta);
  } catch (error) {
    if (error.code === 'ENOENT' && !explicita && esRuntimeInstalado(root, exists)) {
      write(`${EMPTY}: no hay README en ${root}; esto no verificó nada. Es el runtime instalado, donde el instalador no copia el README.`);
      return 0;
    }
    if (error.code === 'ENOENT' && !explicita) writeError(`REJECTED: no hay README en ${root} y no es un runtime instalado (sin INSTALADO.json ni ruta .ia-stack/runtime): en el repo fuente el README es obligatorio`);
    else if (error.code === 'ENOENT') writeError(`REJECTED: no existe el README ${ruta}`);
    else writeError(`REJECTED: no se pudo leer el README ${ruta}: ${error.message}`);
    return 1;
  }

  const r = checkReadme(texto, { root: dirname(ruta), read, exists, tracked, limpio, sintaxisOk, symlink });
  if (!r.ok) {
    for (const v of r.violaciones) writeError(`REJECTED: ${nombre}:${v.linea}: ${v.motivo} «${v.extracto}»`);
    return 1;
  }
  write(`OK: ${r.afirmaciones - r.sinRespaldo.length} afirmación(es) con respaldo en ${r.archivos} archivo(s); ${r.sinRespaldo.length} sin respaldo declarada(s).`);
  for (const s of r.sinRespaldo) write(`LIMITE: ${nombre}:${s.linea}: sin respaldo: ${s.motivo}`);
  write(LIMITE);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('verificar-readme.mjs')) {
  process.exitCode = main();
}
