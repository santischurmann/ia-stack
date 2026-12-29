#!/usr/bin/env node
// atajos.mjs — lista los atajos tomados a propósito, para que «después lo mejoro» no quede para siempre.
//
// Usage: node scripts/atajos.mjs [--check]
//
// Un atajo se escribe en el código así: un comentario con la palabra, dos puntos, el límite, una coma y cuándo mejorarlo.
// También lee `shortcut:` y `ponytail:`. Mira lo que git sigue o seguiría (respeta .gitignore). Sólo lee.
// Exit: 0 · 1 no es un repo git, o con --check hay alguno que no dice cuándo · 2 uso.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const MARCA = /(?:#|\/\/|\/\*|<!--|--|;|%)\s?(?:atajo|shortcut|ponytail):\s*(.+?)\s*(?:\*\/|-->)?\s*$/iu;

export function atajosEn(archivo, texto) {
  return texto.split(/\r?\n/u).flatMap((l, i) => {
    const m = MARCA.exec(l);
    if (!m) return [];
    const coma = m[1].indexOf(',');
    return [{ archivo, linea: i + 1, limite: (coma < 0 ? m[1] : m[1].slice(0, coma)).trim(), cuando: coma < 0 ? null : m[1].slice(coma + 1).trim() || null }];
  });
}

export function main(argv) {
  if (argv.some((a) => a !== '--check')) { console.error('uso: atajos.mjs [--check]'); return 2; }
  const r = spawnSync('git', ['grep', '-lzIiE', '--untracked', '(atajo|shortcut|ponytail):'], { encoding: 'utf8' });
  if (r.status !== 0 && r.status !== 1) { console.error('no es un repo git: no hay dónde buscar'); return 1; }
  const todos = r.stdout.split('\0').filter(Boolean).flatMap((f) => atajosEn(f, readFileSync(f, 'utf8')));
  if (todos.length === 0) { console.log('Sin atajos anotados.'); return 0; }
  for (const a of todos) console.log(`${a.archivo}:${a.linea} · ${a.limite} · ${a.cuando ? `mejorar: ${a.cuando}` : 'SIN CUÁNDO'}`);
  const sin = todos.filter((a) => !a.cuando).length;
  console.log(`${todos.length} atajos, ${sin} sin cuándo`);
  return argv.length > 0 && sin > 0 ? 1 : 0;
}

if (process.argv[1]?.endsWith('atajos.mjs')) process.exitCode = main(process.argv.slice(2));
