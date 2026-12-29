#!/usr/bin/env node
// comprimir.mjs — comprueba que un archivo de instrucciones acortado no perdió nada que importe, y lo reemplaza.
//
// Usage: node scripts/comprimir.mjs check|aplicar <original> <comprimido>
//
// POR QUE EXISTE. `CLAUDE.md`, `AGENTS.md` y parecidos se pagan en cada sesión. Acortarlos lo hace el agente; que siga
// diciendo lo mismo lo revisa esto, sin IA: títulos, bloques y código en línea, enlaces, rutas, opciones, números, lo que está entre
// `simplify-ignore-start` y `simplify-ignore-end`, y cantidad de negaciones. `aplicar` copia el original a `.ia-stack/archivo/` antes de reemplazarlo.
//
// LIMITE HONESTO. Que no falte ningún dato no prueba que el sentido sea el mismo: la persona mira el diff antes de aplicar.
// Exit: 0 · 1 se perdió algo o no se pudo leer · 2 uso.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const PRIVADO = /(?:^|[\\/])\.env|\.(?:pem|key|p12)$|credential|secret/iu;
const NEGACION = /(?<![\p{L}\p{N}])(?:no|nunca|jamás|ni|sin|salvo|excepto|sólo|solo|prohibido|not|never|only|except|without|don't)(?![\p{L}\p{N}])/giu;
const todas = (t, re) => [...t.matchAll(re)].map((m) => m[1] ?? m[0]);

/** Cada cosa del original que falta en el comprimido, en una línea. */
export function perdidas(original, comprimido) {
  const normal = (t) => t.replace(/\r\n/gu, '\n');
  const [o, c] = [normal(original), normal(comprimido)];
  const bloques = todas(o, /^```[^\n]*\n[\s\S]*?^```/gmu);
  const prosa = bloques.reduce((t, b) => t.replace(b, ''), o);
  const falta = (que, lista) => [...new Set(lista)].filter((x) => !c.includes(x)).map((x) => `${que}: ${x.split('\n').slice(0, 2).join(' ')}`);
  const numeros = new Set(todas(c, /\d+(?:[.,]\d+)*/gu));
  const [antes, ahora] = [o, c].map((t) => todas(t, NEGACION).length);
  return [
    ...falta('bloque protegido', todas(o, /^.*simplify-ignore-start[\s\S]*?simplify-ignore-end.*$/gmu)),
    ...falta('título', todas(prosa, /^#{1,6} .+$/gmu)),
    ...falta('bloque de código', bloques),
    ...falta('código', todas(prosa, /`([^`\n]+)`/gu)),
    ...falta('enlace', todas(prosa, /https?:\/\/[^\s)>\]]*[^\s)>\].,;:]/gu)),
    ...falta('ruta', todas(prosa, /(?<![\w/:.])(?:[\w.@~-]+[\\/])+[\w.-]*\w/gu)),
    ...falta('opción', todas(prosa, /(?<!\S)--[a-z][\w-]*/gu)),
    ...[...new Set(todas(prosa, /\d+(?:[.,]\d+)*/gu))].filter((n) => !numeros.has(n)).map((n) => `número: ${n}`),
    ...(ahora < antes ? [`negaciones: ${antes} → ${ahora}`] : []),
    ...(c.length < o.length ? [] : ['no es más corto que el original']),
  ];
}

export function main([orden, original, comprimido, ...resto]) {
  if (!['check', 'aplicar'].includes(orden) || !comprimido || resto.length > 0) { console.error('uso: comprimir.mjs check|aplicar <original> <comprimido>'); return 2; }
  if (PRIVADO.test(original)) { console.error(`${original} parece guardar claves: no se comprime ni se lee`); return 1; }
  let o; let c;
  try { [o, c] = [original, comprimido].map((f) => readFileSync(f, 'utf8')); } catch (e) { console.error(`no se pudo leer: ${e.message}`); return 1; }
  const faltan = perdidas(o, c);
  if (faltan.length > 0) { console.error(`RECHAZADO, ${faltan.length} pérdida(s):\n${faltan.slice(0, 20).map((f) => `- ${f}`).join('\n')}`); return 1; }
  console.log(`OK: ${o.length} → ${c.length} caracteres (-${Math.round((1 - c.length / o.length) * 100)} %)`);
  if (orden === 'check') return 0;
  const dir = join('.ia-stack', 'archivo');
  mkdirSync(dir, { recursive: true });
  const copia = join(dir, `${new Date().toISOString().replace(/[:.]/gu, '-')}-${basename(original)}`);
  copyFileSync(original, copia);
  writeFileSync(original, o.includes('\r\n') ? c.replace(/\r?\n/gu, '\r\n') : c);
  console.log(`Reemplazado. El original quedó en ${copia}`);
  return 0;
}

if (process.argv[1]?.endsWith('comprimir.mjs')) process.exitCode = main(process.argv.slice(2));
