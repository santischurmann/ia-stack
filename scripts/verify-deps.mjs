#!/usr/bin/env node
// Ideas adaptadas de Hainrixz/cyber-neo (MIT), cloudflare/security-audit-skill (MIT) y mukul975/Anthropic-Cybersecurity-Skills (Apache-2.0); código propio.
// verify-deps.mjs — dependencias de producción con vulnerabilidades conocidas (SCA), con el npm que
// ya viene con Node: no suma ninguna dependencia.
//
// Usage:
//   node scripts/verify-deps.mjs check [--dir <carpeta>]
//
// Si en la carpeta (por omisión, la actual) hay `package-lock.json` o `npm-shrinkwrap.json`, corre
// `npm audit --omit=dev --json` y lee el conteo por severidad.
//
// Exit: 0 sin críticas ni altas (las moderadas y bajas salen como AVISO), o sin lockfile de npm
//   (AVISO: no hay qué auditar) · 1 alguna crítica o alta · 2 uso incorrecto (también una `--dir`
//   que no existe o no es carpeta) · 3 needs_validation:
//   npm no corrió, no hubo red o la salida no se pudo leer. «No pude mirar» nunca es verde.
//
// LO QUE NO CUBRE: lockfiles de pnpm, yarn o bun (sin lockfile de npm sale AVISO y 0, nombrando el
// lockfile que no audita); otros
// ecosistemas (pip, cargo, go); dependencias de desarrollo; vulnerabilidades que la base de npm
// todavía no publicó; paquetes maliciosos sin CVE; y si el lockfile está al día con package.json
// (eso lo mira verify-security-baseline.mjs). Necesita red: en una máquina aislada siempre da
// needs_validation.

import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const USAGE = 'usage: verify-deps.mjs check [--dir <carpeta>]';
const NPM_LOCKFILES = ['package-lock.json', 'npm-shrinkwrap.json'];
// Se nombran en el AVISO para que nadie lea «no hay qué auditar» como «auditado y limpio».
const OTHER_LOCKFILES = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const AUDIT_ARGS = ['audit', '--omit=dev', '--json'];
const SEVERE = ['critical', 'high'];

/** Una `--dir` que no existe o es un archivo es un error de uso, no «no hay qué auditar». */
export function defaultIsDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

const isObject = (value) => Object.prototype.toString.call(value) === '[object Object]';

/**
 * npm es `npm.cmd` en Windows, y un .cmd sólo se lanza a través de cmd.exe. Se llama a cmd.exe
 * explícito y sin `shell: true`: con argumentos, Node 24 marca `shell: true` como DEP0190.
 */
export function defaultRunner(args, { cwd, platform = process.platform }) {
  const options = { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };
  if (platform === 'win32') return spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...args], options);
  return spawnSync('npm', args, options);
}

function parseArgs(args) {
  if (args[0] !== 'check') return null;
  const rest = args.slice(1);
  if (rest.length === 0) return { dir: '.' };
  if (rest.length !== 2 || rest[0] !== '--dir' || rest[1].trim() === '') return null;
  return { dir: rest[1] };
}

/** Lee la salida de npm audit. Cualquier cosa que no sea un conteo legible es needs_validation. */
function readAudit(run) {
  let result;
  try {
    result = run();
  } catch (error) {
    return { missing: `npm audit no se pudo correr: ${error.message}` };
  }
  if (result.error) return { missing: `npm audit no se pudo correr: ${result.error.message}` };
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    return { missing: `npm audit no devolvió JSON (exit ${result.status}): ${String(result.stderr).trim().slice(0, 300)}` };
  }
  if (!isObject(data)) return { missing: 'npm audit devolvió algo que no es un objeto JSON' };
  if (isObject(data.error)) return { missing: `npm audit falló (${data.error.code}): ${data.error.summary}` };
  const counts = isObject(data.metadata) ? data.metadata.vulnerabilities : null;
  if (!isObject(counts)) return { missing: 'npm audit no informó metadata.vulnerabilities' };
  return { counts, vulnerabilities: isObject(data.vulnerabilities) ? data.vulnerabilities : {} };
}

export function main(args = process.argv.slice(2), options = {}) {
  const write = options.write ?? console.log;
  const writeError = options.writeError ?? console.error;
  const parsed = parseArgs(args);
  if (!parsed) {
    writeError(USAGE);
    return 2;
  }
  const exists = options.exists ?? existsSync;
  const runner = options.runner ?? defaultRunner;
  const isDirectory = options.isDirectory ?? defaultIsDirectory;
  const dir = resolve(parsed.dir);
  if (!isDirectory(dir)) {
    writeError(`${parsed.dir} no es una carpeta (no existe o es un archivo): revisá --dir.`);
    writeError(USAGE);
    return 2;
  }
  if (!NPM_LOCKFILES.some((name) => exists(join(dir, name)))) {
    const other = OTHER_LOCKFILES.filter((name) => exists(join(dir, name)));
    const unaudited = other.length > 0 ? `; ${other.join(', ')} no se audita` : '';
    write(`AVISO: sin lockfile de npm (${NPM_LOCKFILES.join(' o ')}) en ${parsed.dir}${unaudited}: no hay qué auditar.`);
    return 0;
  }
  const report = readAudit(() => runner(AUDIT_ARGS, { cwd: dir }));
  if (report.missing) {
    writeError(`needs_validation: ${report.missing}. Sin ese dato no hay veredicto.`);
    return 3;
  }
  const count = (severity) => Number(report.counts[severity]) || 0;
  if (count('critical') + count('high') > 0) {
    const names = Object.entries(report.vulnerabilities)
      .filter(([, item]) => SEVERE.includes(Object(item).severity))
      .map(([name, item]) => `${name} (${item.severity})`);
    const list = names.length > 0 ? `: ${names.join(', ')}` : '';
    writeError(`REJECTED: ${count('critical')} crítica(s) y ${count('high')} alta(s) en dependencias de producción${list}.`);
    return 1;
  }
  if (count('moderate') + count('low') > 0) {
    write(`AVISO: npm audit encontró ${count('moderate')} moderada(s) y ${count('low')} baja(s); ninguna crítica ni alta.`);
    return 0;
  }
  write('OK: npm audit sin vulnerabilidades en dependencias de producción.');
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('verify-deps.mjs')) {
  process.exitCode = main();
}
