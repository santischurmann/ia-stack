#!/usr/bin/env node
// cierre.mjs — lista worktrees y ramas basura de un repo; con --aplicar borra sólo lo seguro.
//
// Usage: node scripts/cierre.mjs [--repo DIR] [--aplicar]
// Por defecto es dry-run: imprime y no toca nada.
// Borrables: ramas ya mergeadas en main (git branch -d, que se niega si no lo están) y sus worktrees
// (git worktree remove sin --force, que se niega si hay cambios sin commitear).
// A revisar (nunca se borran solas): ramas sin mergear con el último commit hace más de 7 días.
//
// DECISION. Nunca --force ni -D: si git se niega, hay trabajo sin guardar, y eso lo decide una persona.
// Nunca se tocan main, master ni la rama actual. Archivos sueltos (.mq5, .env, fuentes) no son asunto
// de este script: sólo opera sobre refs y worktrees de git.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROTEGIDAS = new Set(['main', 'master']);
const SIETE_DIAS = 7 * 86400000;

// `git worktree remove` borra sin preguntar los archivos IGNORADOS. Las fuentes que no viven en git
// (.mq5, .mqh, .env) suelen estar ignoradas a propósito: un worktree que las tenga nunca se borra.
const IRREMPLAZABLES = /\.(mq5|mqh)$|^\.env(\..+)?$/i;
const SALTAR = new Set(['node_modules', '.git']);

export function tieneIrremplazables(dir) {
  if (!existsSync(dir)) return false;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SALTAR.has(e.name) && tieneIrremplazables(join(dir, e.name))) return true; }
    else if (IRREMPLAZABLES.test(e.name)) return true;
  }
  return false;
}

export function parseWorktrees(salida) {
  return salida.split(/\r?\n\r?\n/).filter((b) => b.trim()).map((b) => {
    const ruta = b.match(/^worktree (.+)$/m)[1];
    const rama = b.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? null;
    return { ruta, rama };
  });
}

export function candidatos({ ramas, worktrees, hoy = Date.now() }) {
  const libre = (r) => !PROTEGIDAS.has(r.nombre) && !r.actual;
  const ramasBorrables = ramas.filter((r) => libre(r) && r.mergeada).map((r) => r.nombre);
  const ramasRevisar = ramas.filter((r) => libre(r) && !r.mergeada && hoy - r.ultimo > SIETE_DIAS).map((r) => r.nombre);
  const worktreesBorrables = worktrees.slice(1).filter((w) => ramasBorrables.includes(w.rama)).map((w) => w.ruta);
  return { ramasBorrables, ramasRevisar, worktreesBorrables };
}

function leerRepo(repo) {
  const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' }).stdout;
  const base = git('rev-parse', '--verify', '--quiet', 'main') ? 'main' : 'master';
  // `git branch -d` exige que la rama esté mergeada en HEAD (o en su upstream), no sólo en la base:
  // se cuenta como mergeada sólo si lo está en las dos, para que el dry-run diga lo mismo que hará git.
  const lista = (ref) => git('branch', '--format=%(refname:short)', '--merged', ref).split(/\r?\n/).filter(Boolean);
  const enHead = new Set(lista('HEAD'));
  const mergeadas = new Set(lista(base).filter((n) => enHead.has(n)));
  const actual = git('branch', '--show-current').trim();
  const ramas = git('for-each-ref', '--format=%(refname:short)|%(committerdate:unix)', 'refs/heads')
    .split(/\r?\n/).filter(Boolean).map((l) => {
      const [nombre, t] = l.split('|');
      return { nombre, mergeada: mergeadas.has(nombre), ultimo: Number(t) * 1000, actual: nombre === actual };
    });
  return { ramas, worktrees: parseWorktrees(git('worktree', 'list', '--porcelain')), git };
}

function main(argv) {
  const i = argv.indexOf('--repo');
  const repo = i >= 0 ? argv[i + 1] : process.cwd();
  const aplicar = argv.includes('--aplicar');
  const { ramas, worktrees, git } = leerRepo(repo);
  const c = candidatos({ ramas, worktrees });
  const conFuentes = c.worktreesBorrables.filter(tieneIrremplazables);
  c.worktreesBorrables = c.worktreesBorrables.filter((w) => !conFuentes.includes(w));
  // La rama de un worktree que se conserva tampoco se borra (git se negaría igual).
  const ramaDe = new Map(worktrees.map((w) => [w.ruta, w.rama]));
  c.ramasBorrables = c.ramasBorrables.filter((r) => !conFuentes.some((w) => ramaDe.get(w) === r));
  if (conFuentes.length) console.log(`worktrees CONSERVADOS (tienen .mq5/.mqh/.env): ${conFuentes.join(', ')}`);
  console.log(aplicar ? 'modo: aplicar' : 'modo: dry-run (nada se borra; usar --aplicar)');
  console.log(`worktrees borrables: ${c.worktreesBorrables.join(', ') || '—'}`);
  console.log(`ramas borrables (mergeadas): ${c.ramasBorrables.join(', ') || '—'}`);
  console.log(`ramas a revisar (sin mergear, >7 días): ${c.ramasRevisar.join(', ') || '—'}`);
  if (!aplicar) return 0;
  for (const w of c.worktreesBorrables) spawnSync('git', ['worktree', 'remove', w], { cwd: repo, stdio: 'inherit' });
  for (const r of c.ramasBorrables) spawnSync('git', ['branch', '-d', r], { cwd: repo, stdio: 'inherit' });
  git('worktree', 'prune');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
