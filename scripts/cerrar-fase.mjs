#!/usr/bin/env node
// cerrar-fase.mjs — commit local al cerrar una fase (1 a 7), sólo con lo que escribió esa fase.
//
// Usage:
//   node scripts/cerrar-fase.mjs --fase <1-7> [--rutas <a,b>] [--mensaje <texto>]
//   Exit 0 ok o VACÍO (nada que commitear), 1 REJECTED, 2 uso incorrecto.
//
// Suma los documentos del método que cambiaron (DOCUMENTOS) y las `--rutas` que se nombren: archivos, nunca
// carpetas ni comodines. Usa `git commit --only`: lo que la persona ya tenía en el índice queda igual.
// Nunca hace push. Las fases 0, 8 y 9 tienen su propio commit (instalador, recibo y cierre).
//
// LÍMITES HONESTOS: no comprueba que el gate de la fase haya pasado (se corre antes) ni distingue, dentro de un
// documento del método, una edición de la persona de una del agente: el archivo entra entero.

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const FASES = { 1: 'pedido', 2: 'diagnóstico', 3: 'research', 4: 'marca', 5: 'spec', 6: 'preview', 7: 'construcción' };
export const DOCUMENTOS = [
  ...['ESTADO.md', 'APROBACIONES.md', 'LECCIONES.md', 'REGLAS.md', 'historial.md', 'metricas.jsonl'].map((f) => `.ia-stack/${f}`),
  ...['pedido.md', 'caio.md', 'research.md', 'marca.md', 'spec.md', 'plan.md', 'tasks.json', 'phase-decisions.json'].map((f) => `docs/${f}`),
];
const USO = 'uso: node scripts/cerrar-fase.mjs --fase <1-7> [--rutas <a,b>] [--mensaje <texto>]';

/** null si la ruta nombra un archivo del proyecto; si no, el motivo. */
export function errorDeRuta(cwd, ruta, seguida) {
  if (/[*?[\]]/u.test(ruta) || ruta.startsWith(':')) return 'es un comodín: nombrá cada archivo';
  const rel = relative(cwd, resolve(cwd, ruta));
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return 'no es un archivo de adentro del proyecto';
  if (!existsSync(join(cwd, rel))) return seguida ? null : 'no existe';
  return lstatSync(join(cwd, rel)).isDirectory() ? 'es una carpeta: nombrá cada archivo' : null;
}

export function main(argv, { cwd = process.cwd(), escribir = (s) => process.stdout.write(s), error = (s) => process.stderr.write(s) } = {}) {
  let op;
  try {
    op = parseArgs({ args: argv, options: { fase: { type: 'string' }, rutas: { type: 'string' }, mensaje: { type: 'string' } } }).values;
  } catch (e) {
    error(`${e.message}\n${USO}\n`);
    return 2;
  }
  if (['0', '8', '9'].includes(op.fase)) {
    error(`la fase ${op.fase} tiene su propio commit (0: instalador, 8: recibo, 9: cierre): seguí sus pasos\n`);
    return 2;
  }
  if (!Object.hasOwn(FASES, op.fase ?? '')) {
    error(`${USO}\n`);
    return 2;
  }
  const git = (...a) => execFileSync('git', ['--literal-pathspecs', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const lista = (...a) => git(...a).split('\0').filter(Boolean);
  try {
    const extra = (op.rutas ?? '').split(',').map((r) => r.trim().replaceAll('\\', '/')).filter(Boolean);
    for (const ruta of extra) {
      const motivo = errorDeRuta(cwd, ruta, !/[*?[\]:]/u.test(ruta) && !ruta.startsWith('..') && lista('ls-files', '-z', '--', ruta).length > 0);
      if (motivo) throw new Error(`${ruta}: ${motivo}`);
    }
    // `--others --exclude-standard` deja afuera lo ignorado: un documento ignorado se saltea, una ruta pedida se rechaza.
    const candidatas = [...new Set([...DOCUMENTOS, ...extra])];
    const conocidas = new Set(lista('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...candidatas));
    const ignorada = extra.find((r) => !conocidas.has(relative(cwd, resolve(cwd, r)).replaceAll('\\', '/')));
    if (ignorada) throw new Error(`${ignorada}: está ignorada por .gitignore`);
    const cambiadas = [...conocidas].filter((r) => git('status', '--porcelain', '--', r) !== '');
    if (cambiadas.length === 0) {
      escribir(`VACÍO: fase ${op.fase}, no hay cambios de la fase para commitear\n`);
      return 0;
    }
    const mensaje = op.mensaje?.trim() || `docs(fase-${op.fase}): cierra ${FASES[op.fase]}`;
    git('add', '--', ...cambiadas);
    git('commit', '-q', '-m', mensaje, '--only', '--', ...cambiadas);
    escribir(`OK: fase ${op.fase} cerrada en ${git('rev-parse', '--short', 'HEAD').trim()} · ${cambiadas.join(', ')}\n`);
    return 0;
  } catch (e) {
    error(`REJECTED: ${String(e.stderr || e.message).trim()}\n`);
    return 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith('cerrar-fase.mjs')) process.exitCode = main(process.argv.slice(2));
