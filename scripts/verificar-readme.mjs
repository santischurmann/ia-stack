#!/usr/bin/env node
// verificar-readme.mjs — cada afirmación del README nombra un respaldo versionado con la misma ancla.
//
// EL PROBLEMA QUE RESUELVE. Un README que promete comportamientos sin nada que los respalde se
// desincroniza en silencio: la frase queda cuando el comportamiento ya cambió. Acá cada bloque de
// prosa (párrafo, ítem de lista, fila del cuerpo de una tabla) lleva al final una marca invisible:
//
//   <!-- respaldo: tests/ruteo.test.mjs "medium" -->
//   <!-- respaldo: tests/ventana.test.mjs "300.000" "300000"; contracts/gates.json "protegido" -->
//   <!-- sin-respaldo: es una descripción del público, no un comportamiento -->
//
// El ancla tiene que aparecer EN LOS DOS LADOS: en el texto de la afirmación y en el archivo de
// respaldo (en un test, en una línea ejecutable con `assert` o `test(`). Así la marca queda atada a
// lo que dice la oración, y una oración que cambia sin su respaldo frena el check.
//
// LÍMITE HONESTO. Comprueba que cada afirmación NOMBRE un respaldo versionado que contiene la misma
// ancla en una línea de aserción. NO comprueba que ese test pase (eso lo hacen las suites), ni que la
// aserción pruebe lo que dice la oración (un `assert` puede contener el ancla y afirmar otra cosa),
// ni que el respaldo sea el mejor. No entiende prosa. Contra el relleno queda la revisión EGM del
// README y del diff de marcas.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const USAGE = 'usage: verificar-readme.mjs check [README]';
export const EMPTY = 'VACÍO';
/** Tope de bloques declarados sin respaldo: la única puerta de salida, angosta a propósito. */
export const MAX_SIN_RESPALDO = 6;
/** Largo mínimo de un ancla sin dígitos: con menos, cualquier palabra suelta la satisface. */
export const MIN_ANCLA = 4;
const MIN_MOTIVO = 15;
const LIMITE = 'LIMITE: comprueba que cada afirmación NOMBRE un respaldo versionado que contiene la misma ancla en una línea de aserción. NO comprueba que ese test pase, ni que la aserción pruebe lo que dice la oración, ni que el respaldo sea el mejor: no entiende prosa.';

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));

const FENCE = /^\s*(`{3,}|~{3,})/u;
const TITULO = /^\s{0,3}#{1,6}(\s|$)/u;
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/u;
const SEPARADOR = /^\|[\s|:-]*-[\s|:-]*$/u;
const COMENTARIO = /<!--([\s\S]*?)-->/gu;
const MARCA = /^(?:sin-)?respaldo\b/u;
const ENTRADA = /\s*([^\s";]+)\s+"([^"]*)"(?:\s+"([^"]*)")?\s*(;|$)/uy;

/** Colapsa espacios y normaliza a NFC: la comparación de anclas no depende del formato. */
const colapsar = (texto) => texto.normalize('NFC').replace(/\s+/gu, ' ').trim();

/** Texto de una afirmación tal como se compara: sin `` ` `` ni `**`, espacios colapsados, NFC. */
export function normalizar(texto) {
  return colapsar(texto.replace(/`/gu, '').replace(/\*\*/gu, ''));
}

/** Parte el markdown en afirmaciones: párrafos, ítems de lista y filas del cuerpo de tablas. */
export function bloques(markdown) {
  const lineas = markdown.split(/\r?\n/u);
  const salida = [];
  let actual = null;
  let cerca = null;

  const cerrar = () => {
    if (actual) {
      const crudo = actual.lineas.join('\n');
      const marcas = [...crudo.matchAll(COMENTARIO)].map((m) => m[1].trim()).filter((c) => MARCA.test(c));
      const texto = normalizar(crudo.replace(COMENTARIO, ''));
      if (texto !== '') {
        salida.push({ linea: actual.linea, tipo: actual.tipo, texto, marcas, sinRespaldo: marcas.some((c) => c.startsWith('sin-respaldo')) });
      }
    }
    actual = null;
  };

  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i];
    const fence = FENCE.exec(linea);
    if (cerca) {
      if (fence && fence[1][0] === cerca) cerca = null;
      continue;
    }
    if (fence) {
      cerrar();
      cerca = fence[1][0];
      continue;
    }
    const recortada = linea.trim();
    if (recortada === '' || TITULO.test(linea)) {
      cerrar();
      continue;
    }
    if (recortada.startsWith('|')) {
      cerrar();
      const siguiente = (lineas[i + 1] ?? '').trim();
      if (SEPARADOR.test(siguiente)) {
        i += 1;
        continue;
      }
      actual = { linea: i + 1, tipo: 'fila', lineas: [linea] };
      cerrar();
      continue;
    }
    if (ITEM.test(linea)) {
      cerrar();
      actual = { linea: i + 1, tipo: 'item', lineas: [linea] };
      continue;
    }
    if (actual) actual.lineas.push(linea);
    else actual = { linea: i + 1, tipo: 'parrafo', lineas: [linea] };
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

/** Líneas de un fuente JS sin comentarios `//` ni `/* *\/`; respeta strings y conserva el conteo. */
export function lineasEjecutables(fuente) {
  let salida = '';
  let estado = 'codigo';
  for (let i = 0; i < fuente.length; i += 1) {
    const c = fuente[i];
    const sig = fuente[i + 1];
    if (estado === 'linea') {
      if (c === '\n') { estado = 'codigo'; salida += c; }
    } else if (estado === 'bloque') {
      if (c === '*' && sig === '/') { estado = 'codigo'; i += 1; } else if (c === '\n') salida += c;
    } else if (estado === 'codigo') {
      if (c === '/' && sig === '/') estado = 'linea';
      else if (c === '/' && sig === '*') { estado = 'bloque'; i += 1; } else {
        if (c === '"' || c === "'" || c === '`') estado = c;
        salida += c;
      }
    } else {
      salida += c;
      if (c === '\\') { salida += fuente[i + 1] ?? ''; i += 1; } else if (c === estado) estado = 'codigo';
    }
  }
  return salida.split('\n');
}

/** ¿Está el ancla en el respaldo? En un test, solo en una línea ejecutable con `assert` o `test(`. */
export function anclaEnRespaldo(fuente, ancla, esTest) {
  const buscada = colapsar(ancla);
  if (!esTest) return colapsar(fuente).includes(buscada);
  return lineasEjecutables(fuente).some((l) => /assert|test\(/u.test(l) && colapsar(l).includes(buscada));
}

/** Dos anclas valen como la misma cifra solo si sus dígitos coinciden y no están vacíos. */
export function digitosIguales(a, b) {
  const da = a.replace(/\D/gu, '');
  return da !== '' && da === b.replace(/\D/gu, '');
}

const anclaValida = (ancla) => /\d/u.test(ancla) || ancla.length >= MIN_ANCLA;

/** Valida el README. `read`, `exists` y `tracked` son inyectables; las rutas se resuelven contra `root`. */
export function checkReadme(texto, { root, read, exists, tracked }) {
  const violaciones = [];
  const sinRespaldo = [];
  const archivos = new Set();
  const cache = new Map();
  const lista = bloques(texto);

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
    if (!exists(resolve(root, ruta))) return `el respaldo ${ruta} no existe`;
    if (!tracked(ruta, root)) return `el respaldo ${ruta} no está versionado en git`;
    const leido = leer(ruta);
    if (leido.error !== undefined) return `no se pudo leer el respaldo ${ruta}: ${leido.error}`;
    if (leido.contenido.includes('README.md')) return `respaldo circular: ${ruta} contiene el literal README.md`;
    if (!anclaValida(anclaReadme)) return `ancla demasiado corta «${anclaReadme}»: mínimo ${MIN_ANCLA} caracteres, o 1 si tiene un dígito`;
    if (anclaReadme !== anclaArchivo && !digitosIguales(anclaReadme, anclaArchivo)) return `las anclas «${anclaReadme}» y «${anclaArchivo}» no tienen los mismos dígitos: la forma doble es solo para números`;
    if (!bloque.texto.includes(normalizar(anclaReadme))) return `el ancla «${anclaReadme}» no aparece en la afirmación`;
    if (!anclaEnRespaldo(leido.contenido, anclaArchivo, /^tests\/[^/]+\.test\.mjs$/u.test(ruta))) return `el ancla «${anclaArchivo}» no aparece en ${ruta}`;
    archivos.add(ruta);
    return null;
  };

  for (const bloque of lista) {
    const rechazar = (motivo) => violaciones.push({ linea: bloque.linea, motivo, extracto: bloque.texto.slice(0, 60) });
    if (bloque.marcas.length === 0) rechazar('afirmación sin marca de respaldo');
    for (const comentario of bloque.marcas) {
      const marca = parsearMarca(comentario);
      if (marca.tipo === 'mal') {
        rechazar(`marca mal formada: ${comentario}`);
      } else if (marca.tipo === 'sin-respaldo') {
        if (marca.motivo.length < MIN_MOTIVO) rechazar(`sin-respaldo exige un motivo de ${MIN_MOTIVO} caracteres o más`);
        else if (sinRespaldo.length >= MAX_SIN_RESPALDO) rechazar(`se superó el tope de ${MAX_SIN_RESPALDO} bloques sin respaldo`);
        else sinRespaldo.push({ linea: bloque.linea, motivo: marca.motivo });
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

const trackedPorGit = (ruta, root) => spawnSync('git', ['ls-files', '--error-unmatch', '--', ruta], { cwd: root, stdio: 'ignore' }).status === 0;

export function main(args = process.argv.slice(2), options = {}) {
  const write = options.write ?? console.log;
  const writeError = options.writeError ?? console.error;
  const read = options.read ?? ((ruta) => readFileSync(ruta, 'utf8'));
  const exists = options.exists ?? existsSync;
  const tracked = options.tracked ?? trackedPorGit;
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
    if (error.code === 'ENOENT' && !explicita) {
      write(`${EMPTY}: no hay README en ${root}; esto no verificó nada. Es el runtime instalado, donde el instalador no copia el README.`);
      return 0;
    }
    if (error.code === 'ENOENT') writeError(`REJECTED: no existe el README ${ruta}`);
    else writeError(`REJECTED: no se pudo leer el README ${ruta}: ${error.message}`);
    return 1;
  }

  const r = checkReadme(texto, { root: dirname(ruta), read, exists, tracked });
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
