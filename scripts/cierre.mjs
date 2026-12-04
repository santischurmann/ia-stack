#!/usr/bin/env node
// cierre.mjs — lista worktrees y ramas basura de un repo; con --aplicar borra sólo lo seguro.
//
// Usage: node scripts/cierre.mjs [--repo DIR] [--aplicar]
// Por defecto es dry-run: imprime y no toca nada.
// Borrables: ramas mergeadas en main/master y en HEAD (lo que exige git branch -d) y sus worktrees
// (git worktree remove sin --force, que se niega si hay cambios sin commitear).
// A revisar (nunca se borran solas): ramas sin mergear con el último commit hace más de 7 días.
// Exit: 0 ok · 1 uso o repo inválido · 2 git se negó a borrar algo.
//
// DECISION. Nunca --force ni -D: si git se niega, hay trabajo sin guardar, y eso lo decide una persona.
// Nunca se tocan main, master ni la rama actual.
// DECISION. `git worktree remove` borra sin preguntar todo lo IGNORADO (fuentes .mq5, claves, .env, datos).
// Por eso la regla es al revés de una lista negra: el worktree se conserva si tiene CUALQUIER ignorado que
// no sea junk regenerable, y también si no se lo puede leer. Ante la duda, conservar.
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PROTEGIDAS = new Set(['main', 'master']);
const SIETE_DIAS = 7 * 86400000;
const JUNK = /(^|\/)(node_modules|__pycache__|\.pytest_cache|coverage|dist|\.next|\.turbo|\.cache)(\/|$)|\.pyc$/;

export function protegido(dir) {
  if (!existsSync(dir)) return { motivo: 'no se pudo leer el worktree' };
  const r = spawnSync('git', ['-C', dir, 'status', '--ignored', '--untracked-files=all', '--porcelain=v1', '-z'], { encoding: 'utf8' });
  if (r.status !== 0) return { motivo: 'no se pudo leer el worktree' };
  const ignorados = r.stdout.split('\0').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3));
  const valioso = ignorados.find((p) => !JUNK.test(p));
  return valioso ? { motivo: valioso } : null;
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
  const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' });
  const out = (...a) => git(...a).stdout;
  if (!existsSync(repo) || git('rev-parse', '--git-dir').status !== 0) return null;
  const base = out('rev-parse', '--verify', '--quiet', 'main') ? 'main' : 'master';
  // `git branch -d` exige que la rama esté mergeada en HEAD (o en su upstream), no sólo en la base.
  const lista = (ref) => out('branch', '--format=%(refname:short)', '--merged', ref).split(/\r?\n/).filter(Boolean);
  const enHead = new Set(lista('HEAD'));
  const mergeadas = new Set(lista(base).filter((n) => enHead.has(n)));
  const actual = out('branch', '--show-current').trim();
  const ramas = out('for-each-ref', '--format=%(refname:short)|%(committerdate:unix)', 'refs/heads')
    .split(/\r?\n/).filter(Boolean).map((l) => {
      const [nombre, t] = l.split('|');
      return { nombre, mergeada: mergeadas.has(nombre), ultimo: Number(t) * 1000, actual: nombre === actual };
    });
  return { ramas, worktrees: parseWorktrees(out('worktree', 'list', '--porcelain')), git };
}

function main(argv) {
  const i = argv.indexOf('--repo');
  if (i >= 0 && (argv[i + 1] === undefined || argv[i + 1].startsWith('--'))) {
    console.error('falta el valor de --repo');
    return 1;
  }
  const repo = i >= 0 ? argv[i + 1] : process.cwd();
  const aplicar = argv.includes('--aplicar');
  const leido = leerRepo(repo);
  if (!leido) { console.error(`no es un repo git: ${repo}`); return 1; }
  const { ramas, worktrees, git } = leido;
  const c = candidatos({ ramas, worktrees });
  const conservados = c.worktreesBorrables.map((w) => [w, protegido(w)]).filter(([, p]) => p);
  const rutasConservadas = conservados.map(([w]) => w);
  c.worktreesBorrables = c.worktreesBorrables.filter((w) => !rutasConservadas.includes(w));
  // La rama de un worktree que se conserva tampoco se borra (git se negaría igual).
  const ramaDe = new Map(worktrees.map((w) => [w.ruta, w.rama]));
  c.ramasBorrables = c.ramasBorrables.filter((r) => !rutasConservadas.some((w) => ramaDe.get(w) === r));
  for (const [w, p] of conservados) console.log(`worktrees CONSERVADOS: ${w} (protege: ${p.motivo})`);
  console.log(aplicar ? 'modo: aplicar' : 'modo: dry-run (nada se borra; usar --aplicar)');
  console.log(`worktrees borrables: ${c.worktreesBorrables.join(', ') || '—'}`);
  console.log(`ramas borrables (mergeadas): ${c.ramasBorrables.join(', ') || '—'}`);
  console.log(`ramas a revisar (sin mergear, >7 días): ${c.ramasRevisar.join(', ') || '—'}`);
  if (!aplicar) return 0;
  const negados = [];
  for (const w of c.worktreesBorrables) if (git('worktree', 'remove', w).status !== 0) negados.push(w);
  for (const r of c.ramasBorrables) if (git('branch', '-d', r).status !== 0) negados.push(r);
  git('worktree', 'prune');
  for (const n of negados) console.log(`no borrado: ${n} (git se negó)`);
  return negados.length ? 2 : 0;
}

// realpath en los dos lados: en Windows la letra de unidad puede llegar en minúscula.
const esMain = () => {
  try { return realpathSync(fileURLToPath(import.meta.url)).toLowerCase() === realpathSync(process.argv[1]).toLowerCase(); }
  catch { return false; }
};
if (process.argv[1] && esMain()) process.exit(main(process.argv.slice(2)));
