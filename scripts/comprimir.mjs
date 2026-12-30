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
// Exit: 0 · 1 se perdió algo, no quedó más corto o no se pudo leer · 2 uso.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PRIVADO, leerTexto } from './mapa.mjs';
import { tapar } from './salida-corta.mjs';

const NEGACION = /(?<![\p{L}\p{N}])(?:no|nunca|jamás|ni|sin|ning[uú]n[ao]?s?|nadie|nada|tampoco|evit(?:ar|as|ás|a|á|es|en|e|ando)|salvo|excepto|sólo|solo|proh[ií]b\p{L}*|not|never|only|except|without|avoid|cannot|\w+n['’]t)(?![\p{L}\p{N}])/giu;
const CERCA = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gmu;
const PROTEGIDO = /^.*simplify-ignore-start[\s\S]*?simplify-ignore-end.*$/gmu;
const PARTES = [
  ['título', /^#{1,6} .+?(?=[ \t]*$)/gmu],
  ['código', /`[^`\n]+`/gu],
  ['enlace', /https?:\/\/[^\s)>\]]*[^\s)>\].,;:*"'`]/gu],
  ['ruta', /(?<![\p{L}\p{N}_/:.\\])(?!(?:y\/o|and\/or)(?![\p{L}\p{N}_/]))(?:[A-Za-z]:[\\/](?![\\/])|~?\/)?(?:[\p{L}\p{N}_.@~-]+[\\/])+(?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_])?/gu],
  ['archivo', /(?<![\p{L}\p{N}_./\\-]|[\p{L}\p{N}_]@)@?[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*\.(?:docx?|pptx?|xlsx?|pdf|xml|ini|conf|cs|cpp|hpp|kts?|swift|vue|svelte|scss|svg|png|jpe?g|webp|zip|bat|mdx?|jsonl?|ya?ml|toml|[cm]?[jt]sx?|py|sh|ps1|sql|html|css|txt|csv|env|lock|go|rs|java|rb|php)(?![\w/])|(?<![\w./\\])\.(?:env|[a-z]+(?:rc|ignore))(?:\.\w+)*(?![\w/])/gu],
  ['opción', /(?<![\w-])(?:--[a-z][\w-]*|-(?:[a-zA-Z]{1,5}|[A-Z][a-z]\w+)(?![\w-]))/gu],
  ['número', /\d+(?:[.,]\d+)*/gu],
];
/** El número de un paso es orden, no dato: unir dos pasos no pierde nada. */
const PASO = /^[ \t]*\d+[.)](?=[ \t])/gmu;
const todas = (t, re) => [...t.matchAll(re)].map((m) => m[0]);

/** Lo que tiene que seguir igual, por tipo. Las dos versiones pasan por acá, así se comparan cosas enteras y no pedazos. */
function extraer(texto) {
  const prosa = texto.replace(CERCA, '');
  return new Map([['bloque protegido', todas(texto, PROTEGIDO)], ['bloque de código', todas(texto, CERCA)], ...PARTES.map(([que, re]) => [que, todas(que === 'número' ? prosa.replace(PASO, '') : prosa, re)])]);
}

/** Cada cosa del original que falta en el comprimido, en una línea. */
export function perdidas(original, comprimido) {
  const [o, c] = [original, comprimido].map((t) => t.replace(/\r\n/gu, '\n'));
  if (c.trim() === '') return ['el comprimido está vacío'];
  const nuevo = extraer(c);
  const [antes, ahora] = [o, c].map((t) => todas(t, NEGACION).length);
  return [
    ...(todas(o, /simplify-ignore-start/gu).length === todas(o, PROTEGIDO).length && todas(o, /simplify-ignore-start/gu).length === todas(o, /simplify-ignore-end/gu).length ? [] : ['marcas simplify-ignore sin su par: no se sabe qué está protegido']),
    ...[...extraer(o)].flatMap(([que, lista]) => [...new Set(lista)].filter((x) => !nuevo.get(que).includes(x)).map((x) => `${que}: ${x.split('\n').slice(0, 2).join(' ').replace(/^`|`$/gu, '')}`)),
    ...(ahora < antes ? [`negaciones: ${antes} → ${ahora}`] : []),
    ...(c.length < o.length ? [] : ['no es más corto que el original']),
  ];
}

/** Lo que sigue estando pero menos veces: puede ser un repetido que sobraba o una regla que se fue. Lo decide la persona. */
function menosVeces(o, c) {
  const nuevo = extraer(c);
  const veces = (lista, x) => lista.filter((y) => y === x).length;
  return [...extraer(o)].flatMap(([que, lista]) => [...new Set(lista)].flatMap((x) => { const [a, b] = [veces(lista, x), veces(nuevo.get(que), x)]; return b < a ? [`${que}: ${x.split('\n')[0].replace(/^`|`$/gu, '')} (${a} → ${b})`] : []; }));
}

const listar = (l, tope) => [...l.slice(0, tope).map((x) => `- ${tapar(x.trim()).slice(0, 160)}`), ...(l.length > tope ? [`… ${l.length - tope} más`] : [])].join('\n');

/** Líneas del original de las que quedó menos de la mitad de sus palabras: no es un error, es lo que la persona tiene que mirar. */
function casiPerdidas(o, c) {
  const palabras = (t) => t.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const cortas = (t) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const [quedan, quedanCortas] = [new Set(palabras(c)), new Set(cortas(c))];
  // Una línea sólo de palabras cortas («Usá bun») se mira entera: alcanza con que falte una.
  return o.split(/\r?\n/u).filter((l) => { const p = palabras(l); return p.length > 0 ? p.filter((x) => quedan.has(x)).length < p.length / 2 : cortas(l).some((x) => !quedanCortas.has(x)); });
}

export function main([orden, original, comprimido, ...resto]) {
  if (!['check', 'aplicar'].includes(orden) || !comprimido || resto.length > 0) { console.error('uso: comprimir.mjs check|aplicar <original> <comprimido>'); return 2; }
  const privado = [original, comprimido].find((f) => PRIVADO.test(f.replaceAll('\\', '/')));
  if (privado) { console.error(`${privado} parece guardar claves: no se lee`); return 1; }
  let o; let c;
  try { [o, c] = [original, comprimido].map((f) => leerTexto(f)); } catch (e) { console.error(`no se pudo leer: ${e.message}`); return 1; }
  const roto = [o, c].findIndex((t) => t.includes('\uFFFD'));
  if (roto >= 0) { console.error(`${[original, comprimido][roto]} no está bien guardado en UTF-8: tiene letras rotas (�). Guardalo en UTF-8 y repetí`); return 1; }
  const crlf = o.includes('\r\n');
  [o, c] = [o, c].map((t) => t.replaceAll('\r\n', '\n'));
  const faltan = perdidas(o, c);
  if (faltan.length > 0) { console.error(`RECHAZADO, ${faltan.length} problema(s):\n${listar(faltan, 20)}`); return 1; }
  console.log(`OK: ${o.length} → ${c.length} caracteres (-${Math.round((1 - c.length / o.length) * 100)} %)`);
  const dudosas = casiPerdidas(o, c);
  console.log(`No prueba que estén todas las reglas: mirá el diff.${dudosas.length > 0 ? ` De estas ${dudosas.length} líneas quedó poco:\n${listar(dudosas, 15)}` : ''}`);
  const menos = menosVeces(o, c);
  if (menos.length > 0) console.log(`Aparecen menos veces:\n${listar(menos, 15)}`);
  if (orden === 'check') return 0;
  const dir = join('.ia-stack', 'archivo');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.gitignore'), '*\n'); // desde una subcarpeta, el .gitignore de la raíz no la cubre
  const copia = join(dir, `${new Date().toISOString().replace(/[:.]/gu, '-')}-${basename(original)}`);
  copyFileSync(original, copia);
  writeFileSync(original, crlf ? c.replaceAll('\n', '\r\n') : c);
  console.log(`Reemplazado. El original quedó en ${copia}`);
  return 0;
}

if (process.argv[1]?.endsWith('comprimir.mjs')) process.exitCode = main(process.argv.slice(2));
