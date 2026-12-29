#!/usr/bin/env node
// cierre.mjs — limpia ramas y carpetas de trabajo de git que ya no hacen falta, sin perder archivos.
//
// Usage: node scripts/cierre.mjs [--repo DIR] [--aplicar]
//   --repo: carpeta del repo a limpiar (por defecto, la carpeta actual).
//   --aplicar: borra de verdad; sin esto sólo muestra la lista.
//
// Glosario corto:
//   rama mergeada  = sus cambios ya están dentro de main (si no existe, master) y de la rama actual.
//   worktree       = una carpeta extra donde git tiene otra rama abierta a la vez.
//   dry-run        = modo por defecto: sólo muestra la lista, no borra nada.
//
// Qué hace:
//   - Sin --aplicar: lista lo que se podría borrar y lo que conviene revisar. No toca nada.
//   - Con --aplicar: borra SÓLO ramas locales mergeadas (git branch -d) y sus worktrees
//     (git worktree remove, sin --force). Nunca toca ramas del remoto (origin), ni main, master o la actual.
//   - «Ramas a revisar»: sin mergear y con su último cambio guardado hace más de 7 días. Nunca se borran solas; si ya no
//     sirven, las borra una persona a mano.
//
// Qué NUNCA borra:
//   `git worktree remove` borra sin preguntar los archivos que git ignora (.gitignore). Por eso un worktree
//   se conserva si tiene CUALQUIER archivo ignorado, salvo basura que se regenera sola: lo que está dentro de
//   node_modules, __pycache__, .pytest_cache, coverage, dist, .next, .turbo o .cache, y los .pyc. Aun dentro
//   de esas carpetas, .env*, .key, .pem, .ini y lo que declare contracts/irreplaceable-sources.json siempre protegen;
//   cada persona suma sus extensiones en .claude/irreplaceable-sources.local.json, del repo o de su carpeta personal
//   (si ese archivo está roto, no se borra nada). También protege un repo git metido adentro (son código fuente que no
//   está en git, claves o configuración: si se pierden, no se recuperan). Si el worktree no se puede
//   leer, también se conserva. La carpeta principal del repo nunca se borra. Ante la duda, conservar.
//
// Exit: 0 ok · 1 opción desconocida, argumento suelto, --repo repetido, falta un valor, lista local rota, no es repo git o no tiene main/master · 2 git se negó
//   a borrar algo (queda listado como «no borrado»; el resto se borró igual y no se perdió nada).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTRATO_INTOCABLES, OVERLAY_INTOCABLES, intocablesDe } from './limpiar-temporales.mjs';

const PROTEGIDAS = new Set(['main', 'master']);
const SIETE_DIAS = 7 * 86400000;
const JUNK = /(^|\/)(node_modules|__pycache__|\.pytest_cache|coverage|dist|\.next|\.turbo|\.cache)(\/|$)|\.pyc$/i;
const SIEMPRE_PROTEGE = /\.(key|pem|ini)$|(^|\/)\.env[^/]*$/i;
const OPCIONES = new Set(['--repo', '--aplicar']);

// Los universales viajan con el protocolo; las extensiones propias, en un archivo local que no se versiona.
export function intocablesLocales(raices) {
  const leer = (ruta) => {
    try { return JSON.parse(readFileSync(ruta, 'utf8')); } catch (e) { throw new Error(`no se pudo leer ${ruta}: ${e.message}. Sin esa lista no se borra nada`); }
  };
  const contrato = leer(join(dirname(dirname(fileURLToPath(import.meta.url))), CONTRATO_INTOCABLES));
  const propios = raices.map((r) => join(r, OVERLAY_INTOCABLES)).filter(existsSync).map((ruta) => {
    const x = leer(ruta);
    if (!Array.isArray(x?.del_proyecto)) throw new Error(`${ruta}: falta la lista «del_proyecto». Sin esa lista no se borra nada`);
    return x;
  });
  return [contrato, ...propios].map((x, i) => intocablesDe(contrato, i ? x : null));
}

export function protegido(dir, intocables = intocablesLocales([homedir()])) {
  if (!existsSync(dir)) return { motivo: 'no se pudo leer el worktree' };
  const r = spawnSync('git', ['-C', dir, 'status', '--ignored', '--untracked-files=all', '--porcelain=v1', '-z'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return { motivo: 'no se pudo leer el worktree' };
  const ignorados = r.stdout.split('\0').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3));
  // Con --untracked-files=all git lista archivo por archivo; una entrada que termina en / es un repo
  // anidado, cuyo contenido git no muestra: se conserva siempre.
  const valioso = ignorados.find((p) => p.endsWith('/') || SIEMPRE_PROTEGE.test(p) || intocables.some((re) => re.test(p)) || !JUNK.test(p));
  return valioso ? { motivo: `contiene el archivo ignorado ${valioso}` } : null;
}

export function parseWorktrees(salida) {
  return salida.split(/\r?\n\r?\n/).map((b) => {
    const ruta = b.match(/^worktree (.+)$/m)?.[1];
    const rama = b.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? null;
    return ruta ? { ruta, rama } : null;
  }).filter(Boolean);
}

export function candidatos({ ramas, worktrees, hoy = Date.now() }) {
  const principal = worktrees[0]?.rama;
  const libre = (r) => !PROTEGIDAS.has(r.nombre) && !r.actual && r.nombre !== principal;
  const ramasBorrables = ramas.filter((r) => libre(r) && r.mergeada).map((r) => r.nombre);
  const ramasRevisar = ramas.filter((r) => libre(r) && !r.mergeada && hoy - r.ultimo > SIETE_DIAS).map((r) => r.nombre);
  const worktreesBorrables = worktrees.slice(1).filter((w) => ramasBorrables.includes(w.rama));
  return { ramasBorrables, ramasRevisar, worktreesBorrables };
}

function leerRepo(repo) {
  const git = (...a) => spawnSync('git', a, { cwd: repo, encoding: 'utf8' });
  const out = (...a) => git(...a).stdout;
  if (!existsSync(repo) || git('rev-parse', '--git-dir').status !== 0) return { error: `no es un repo git: ${repo}` };
  const base = ['main', 'master'].find((b) => out('rev-parse', '--verify', '--quiet', `refs/heads/${b}`));
  if (!base) return { error: `el repo no tiene ni main ni master: ${repo}` };
  // `git branch -d` exige que la rama esté mergeada en HEAD (o en su upstream), no sólo en la base.
  const lista = (ref) => out('branch', '--format=%(refname:lstrip=2)', '--merged', ref).split(/\r?\n/).filter(Boolean);
  const enHead = new Set(lista('HEAD'));
  const mergeadas = new Set(lista(base).filter((n) => enHead.has(n)));
  const actual = out('branch', '--show-current').trim();
  // Tab como separador: git permite | en nombres de rama, pero no tabs.
  const ramas = out('for-each-ref', '--format=%(refname:lstrip=2)%09%(committerdate:unix)', 'refs/heads')
    .split(/\r?\n/).filter(Boolean).map((l) => {
      const [nombre, t] = l.split('\t');
      return { nombre, mergeada: mergeadas.has(nombre), ultimo: Number(t) * 1000, actual: nombre === actual };
    });
  return { ramas, worktrees: parseWorktrees(out('worktree', 'list', '--porcelain')), git };
}

function main(argv) {
  const esValor = (i) => argv[i - 1] === '--repo';
  const desconocida = argv.find((a, i) => a.startsWith('--') && !OPCIONES.has(a) && !esValor(i));
  if (desconocida) { console.error(`opción desconocida: ${desconocida}`); return 1; }
  const suelto = argv.find((a, i) => !a.startsWith('--') && !esValor(i));
  if (suelto) { console.error(`argumento suelto: ${suelto} (¿faltó --repo?)`); return 1; }
  if (argv.filter((a, j) => a === '--repo' && !esValor(j)).length > 1) { console.error('--repo repetido: pasarlo una sola vez'); return 1; }
  const i = argv.indexOf('--repo');
  if (i >= 0 && (argv[i + 1] === undefined || argv[i + 1].startsWith('--'))) { console.error('falta el valor de --repo'); return 1; }
  const repo = i >= 0 ? argv[i + 1] : process.cwd();
  const aplicar = argv.includes('--aplicar');
  const leido = leerRepo(repo);
  if (leido.error) { console.error(leido.error); return 1; }
  const { ramas, worktrees, git } = leido;
  let intocables;
  try { intocables = intocablesLocales([worktrees[0].ruta, homedir()]); } catch (e) { console.error(e.message); return 1; }
  const c = candidatos({ ramas, worktrees });
  console.log(aplicar ? 'modo: aplicar' : 'modo: dry-run (nada se borra; para borrar, agregar --aplicar)');
  const conservados = c.worktreesBorrables.map((w) => ({ ...w, p: protegido(w.ruta, intocables) })).filter((w) => w.p);
  for (const w of conservados) {
    console.log(`se conserva ${w.ruta}: ${w.p.motivo}`);
    console.log(`  la rama ${w.rama} también se conserva (git no borra una rama mientras tenga una carpeta de worktree usándola)`);
  }
  const worktreesBorrables = c.worktreesBorrables.filter((w) => !conservados.some((x) => x.ruta === w.ruta));
  const ramasBorrables = c.ramasBorrables.filter((r) => !conservados.some((w) => w.rama === r));
  console.log(`worktrees borrables: ${worktreesBorrables.map((w) => w.ruta).join(', ') || '—'}`);
  console.log(`ramas locales borrables (mergeadas): ${ramasBorrables.join(', ') || '—'}`);
  console.log(`ramas a revisar a mano (sin mergear, >7 días): ${c.ramasRevisar.join(', ') || '—'}`);
  if (!aplicar) return 0;
  const negados = [];
  // Se vuelve a mirar cada candidato justo antes de borrar (algo pudo aparecer desde el listado). Si ahora
  // está protegido no se toca; su rama, que sigue en uso, la rechaza git y queda como «no borrado».
  for (const w of c.worktreesBorrables) {
    if (protegido(w.ruta, intocables)) continue;
    const r = git('worktree', 'remove', w.ruta);
    if (r.status !== 0) negados.push(`worktree ${w.ruta}: ${r.stderr.trim().split('\n')[0]}`);
  }
  for (const n of ramasBorrables) {
    const r = git('branch', '-d', n);
    if (r.status !== 0) negados.push(`rama ${n}: ${r.stderr.trim().split('\n')[0]}`);
  }
  for (const n of negados) console.log(`no borrado — ${n}`);
  return negados.length ? 2 : 0;
}

// realpath en los dos lados: en Windows la letra de unidad puede llegar en minúscula.
const esMain = () => {
  try { return realpathSync(fileURLToPath(import.meta.url)).toLowerCase() === realpathSync(process.argv[1]).toLowerCase(); }
  catch { return false; }
};
if (process.argv[1] && esMain()) process.exit(main(process.argv.slice(2)));
