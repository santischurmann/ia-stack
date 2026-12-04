#!/usr/bin/env node
// inicio.mjs — hook SessionStart (matcher `startup|clear`): carga el protocolo solo en cada sesión nueva.
//
// Usage:
//   node scripts/inicio.mjs [--proyecto <dir>]   # sin --proyecto: $CLAUDE_PROJECT_DIR o la carpeta actual
//   Exit 0 siempre: un hook de arranque nunca tumba la sesión.
//
// Imprime en stdout (el host lo suma al contexto): la orden de seguir el protocolo IA Stack y leer
// `.ia-stack/runtime/SKILL.md`, el contenido de `.ia-stack/ESTADO.md` y el archivo de la fase en curso
// (`.ia-stack/runtime/phases/NN-*.md`, con NN deducido de `## Fase` de ESTADO.md vía parseEstado).
// Tope total: 6K tokens (bytes/4). Si se pasa, se recorta la fase (y, si no alcanza, el final) y se avisa.
// Sin `.ia-stack/` no imprime nada.
//
// LÍMITES HONESTOS: bytes/4 es una estimación, no el tokenizador del modelo. Deduce la fase por el primer
// número de la línea de `## Fase`; si no hay número o no existe el archivo, lo dice y sigue.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEstado } from './estado.mjs';

export const TOPE_TOKENS = 6000;
const TOPE_BYTES = TOPE_TOKENS * 4;
const AVISO = '\n[inicio: fase recortada por el tope de 6K tokens; leé el archivo completo]\n';
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const recortar = (s, max) => Buffer.from(s, 'utf8').subarray(0, Math.max(0, max)).toString('utf8').replace(/�+$/u, '');

/** Ruta del archivo de la fase `NN-*.md` según el texto de la fase, o null. */
export function faseArchivo(proyecto, fase) {
  const m = /\d+/u.exec(fase ?? '');
  if (!m) return null;
  const dir = join(proyecto, '.ia-stack', 'runtime', 'phases');
  if (!existsSync(dir)) return null;
  const prefijo = `${m[0].padStart(2, '0')}-`;
  const archivo = readdirSync(dir).sort().find((f) => f.startsWith(prefijo) && f.endsWith('.md'));
  return archivo ? join(dir, archivo) : null;
}

/** El contexto de arranque del proyecto, ya recortado al tope; '' sin `.ia-stack/`. */
export function contexto(proyecto) {
  const base = join(proyecto, '.ia-stack');
  if (!existsSync(base)) return '';
  const rutaEstado = join(base, 'ESTADO.md');
  const estado = existsSync(rutaEstado) ? readFileSync(rutaEstado, 'utf8') : null;
  const ruta = estado === null ? null : faseArchivo(proyecto, parseEstado(estado).fase);
  let cabeza = 'OBLIGATORIO: este proyecto sigue el protocolo IA Stack. Antes de actuar, leé `.ia-stack/runtime/SKILL.md` y seguilo.\n\n';
  cabeza += estado === null ? '## ESTADO.md\n\n(sin ESTADO.md)\n\n' : `## ESTADO.md\n\n${estado.trimEnd()}\n\n`;
  if (ruta === null) return recortar(`${cabeza}## Fase en curso: no se pudo deducir\n`, TOPE_BYTES);
  cabeza += '## Fase en curso\n\n';
  const fase = readFileSync(ruta, 'utf8');
  if (bytes(cabeza) + bytes(fase) <= TOPE_BYTES) return cabeza + fase;
  const cuerpo = recortar(fase, TOPE_BYTES - bytes(cabeza) - bytes(AVISO));
  return recortar(cabeza, TOPE_BYTES - bytes(AVISO)) + cuerpo + AVISO;
}

/** El CLI sin tocar el proceso: siempre devuelve 0. */
export function main(argv, { env = process.env, cwd = process.cwd(), escribir = (s) => process.stdout.write(s) } = {}) {
  try {
    const i = argv.indexOf('--proyecto');
    const proyecto = resolve(cwd, (i >= 0 && argv[i + 1]) || env.CLAUDE_PROJECT_DIR || cwd);
    const texto = contexto(proyecto);
    if (texto !== '') escribir(texto);
  } catch {
    // nunca falla la sesión
  }
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('inicio.mjs')) process.exitCode = main(process.argv.slice(2));
