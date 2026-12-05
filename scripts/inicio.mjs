#!/usr/bin/env node
// inicio.mjs — hook SessionStart (matcher `startup|clear`): en cada sesión nueva ordena leer `SKILL.md` e inyecta `ESTADO.md` y la fase en curso.
//
// Usage:
//   node scripts/inicio.mjs [--proyecto <dir>]   # sin --proyecto: $CLAUDE_PROJECT_DIR o la carpeta actual
//   Exit 0 siempre: un hook de arranque nunca tumba la sesión.
//
// Imprime en stdout (el host lo suma al contexto): la orden de seguir el protocolo IA Stack y leer
// `.ia-stack/runtime/SKILL.md` (con la regla de que las rutas de las fases están en `.ia-stack/runtime/`), el contenido de `.ia-stack/ESTADO.md` y el archivo de la fase en curso
// (`.ia-stack/runtime/phases/NN-*.md`, con NN deducido de `## Fase` de ESTADO.md vía parseEstado).
// Tope total: 9.500 caracteres. Claude Code corta en 10.000 caracteres lo que un hook suma al contexto; el margen
// evita ese corte. Si se pasa, se recorta la fase (si ESTADO.md solo ya no entra, se recorta ESTADO.md y el aviso lo dice) y el aviso va en la primera línea,
// también cuando la fase no se pudo deducir.
// Sin ESTADO.md o sin fase deducible suma «proyecto nuevo: seguí phases/00-arranque.md». Sin `.ia-stack/` no imprime nada.
//
// LÍMITES HONESTOS: cuenta unidades UTF-16 (String.length); el límite de 10.000 es del host y puede cambiar. Deduce la fase por el primer
// número de la línea de `## Fase`; si no hay número o no existe el archivo, lo dice y sigue.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEstado } from './estado.mjs';

export const TOPE_CARACTERES = 9500;
const AVISO_FASE = '[inicio: fase recortada por el tope de 9.500 caracteres; leé el archivo completo]\n\n';
const AVISO_ESTADO = '[inicio: falta parte de ESTADO.md por el tope de 9.500 caracteres; leé ESTADO.md completo]\n\n';
const AVISO_SIN_FASE = '[inicio: recortado por el tope de 9.500 caracteres; fase en curso: no se pudo deducir; leé ESTADO.md completo]\n\n';
const recortar = (s, max) => s.slice(0, Math.max(0, max)).replace(/[\uD800-\uDBFF]$/u, '');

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
  let cabeza = 'OBLIGATORIO: este proyecto sigue el protocolo IA Stack. Antes de actuar, leé `.ia-stack/runtime/SKILL.md` y seguilo. En este proyecto, las rutas `scripts/`, `templates/`, `contracts/`, `skills/` y `phases/` de las fases están en `.ia-stack/runtime/`.\n\n';
  cabeza += estado === null ? '## ESTADO.md\n\n(sin ESTADO.md)\n\n' : `## ESTADO.md\n\n${estado.trimEnd()}\n\n`;
  if (ruta === null) {
    const texto = `${cabeza}## Fase en curso: no se pudo deducir\n\nproyecto nuevo: seguí phases/00-arranque.md\n`;
    return texto.length <= TOPE_CARACTERES ? texto : AVISO_SIN_FASE + recortar(texto, TOPE_CARACTERES - AVISO_SIN_FASE.length);
  }
  cabeza += '## Fase en curso\n\n';
  const fase = readFileSync(ruta, 'utf8');
  if (cabeza.length + fase.length <= TOPE_CARACTERES) return cabeza + fase;
  if (cabeza.length > TOPE_CARACTERES - AVISO_FASE.length) return AVISO_ESTADO + recortar(cabeza, TOPE_CARACTERES - AVISO_ESTADO.length);
  return AVISO_FASE + cabeza + recortar(fase, TOPE_CARACTERES - AVISO_FASE.length - cabeza.length);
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
