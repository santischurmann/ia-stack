#!/usr/bin/env node
// Ideas adaptadas de Hainrixz/cyber-neo (MIT), mukul975/Anthropic-Cybersecurity-Skills (Apache-2.0), cloudflare/security-audit-skill (MIT) y msitarzewski/agency-agents (MIT); código propio.
// Self-contained security floor for fase 8 (publicar). It scans the actual release surface: merge-base
// delta plus staged, unstaged, and untracked files. It deliberately redacts secret values.
//
// With `--baseline` it also reads a list of reviewed, accepted findings and stops blocking on
// those, while still blocking on any acceptance that no longer matches a real finding. Honest
// limit of that second half: the scanner only reads files in the delta, so an acceptance whose
// file was never scanned is left alone instead of reported stale — the gate cannot prove or
// disprove a finding it never had the chance to see.
//
// Usage: verify-security-baseline.mjs check [--base <rev>] [--baseline <file>] [--history <rev>]
//   --history <rev> also scans the lines ADDED by every commit in <rev>..HEAD, one commit at a
//   time: a secret committed and deleted later in the same range still travels in the push.
// Exit: 0 no blocking finding (Medium ones are printed as AVISO) · 1 Critical/High, stale
//   acceptance or unreadable surface · 2 invalid usage.
//
// LO QUE NO CUBRE: dependencias con CVE (eso es verify-deps.mjs), flujo de datos entre archivos,
// autenticación, lógica de negocio, el historial fuera de <rev>..HEAD, archivos nuevos vacíos o
// binarios en el historial, RLS de tablas creadas en otro archivo, y lockfiles de gestores que no
// son npm, pnpm, yarn ni bun. Un `_KEY` público a secas se calla (las claves de mapas son públicas a
// propósito); un `_TOKEN` público, como el de un mapa, sale HIGH y se acepta con `--baseline`. Un valor de relleno real-pero-desafortunado (con `xxx`, `example` o `changeme`
// adentro) se calla: es el costo de no gritar sobre cada `.env.example`.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, posix as posixPath, relative, resolve, sep } from 'node:path';
import { mismoSchema } from './schema-compat.mjs';

export const USAGE = 'usage: verify-security-baseline.mjs check [--base <git-revision>] [--baseline <file>] [--history <git-revision>]';
const CODE_OR_MANIFEST = /\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|rb|php|cs|kt|swift|sql|ya?ml|json)$/iu;
// `.env` y cualquier `.env.<entorno>`: la versión anterior sólo agarraba `.env` exacto.
const SENSITIVE_ARTIFACT = /(?:^|\/)(?:\.env(?:\.[^/]+)?|id_rsa|[^/]+\.(?:pem|key))$/iu;
// Plantillas que se versionan a propósito para documentar qué variables hacen falta: no son el .env.
const ENV_TEMPLATE = /(?:^|\/)\.env\.(?:example|sample|template)$/iu;
const ENV_FILE = /(?:^|\/)\.env(?:\.[^/]*)?$/iu;
// Backtick included alongside `'`/`"`: a credential-shaped value assigned via a template
// literal (with or without `${}` interpolation mixed into literal text) is just as much a
// hardcoded secret as one in a plain string — found evading this exact detector during the
// adversarial audit.
// La comilla opcional antes del separador es lo que hace visible el caso JSON: `{ "api_key": "..." }`
// tenia una comilla de cierre entre el nombre y los dos puntos, y el detector exigia que estuvieran
// pegados. La MISMA credencial en .js, .env y .yaml si disparaba, asi que el archivo se escaneaba y
// el patron fallaba. Medido sobre los 210 archivos rastreados de codigo y manifiesto:
// el parche no agrega un solo hallazgo nuevo -- cero falsos positivos sobre el arbol real -- y cierra
// el hueco. Los benignos siguen callados: valor vacio, referencia a process.env, nulo, y por debajo
// del largo minimo.
const SECRET_ASSIGNMENT = /(?:api[_-]?key|secret|password|token|private[_-]?key)["']?\s*[:=]\s*(['"`])(?=.{8,})/giu;
// Sin comillas: la forma de un archivo .env, que es donde mas viven las credenciales de verdad.
// Un `.env.production` con `DATABASE_PASSWORD=supersecreto` pasaba en verde porque el detector de
// arriba exige una comilla despues del `=`. Reproducido atacando este mismo gate.
// Se exige un valor sin comillas de al menos 12 caracteres del alfabeto que usan las credenciales,
// para no disparar sobre una asignacion vacia, sobre un valor nulo, ni sobre una referencia a otra
// variable. El ejemplo no se escribe literal aca a proposito: este gate se escanea a si mismo, y
// una comilla pegada al signo igual dispara el detector de arriba (convencion del repo).
const UNQUOTED_SECRET = /(?:[A-Za-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key|secret[_-]?key|secret|password|passwd|token|private[_-]?key)\s*[:=]\s*([A-Za-z0-9_+\/.=-]{12,})\s*$/gimu;
const AWS_KEY = /AKIA[0-9A-Z]{16}/gu;
const PRIVATE_KEY = /-----BEGIN(?: [A-Z0-9]+)? PRIVATE KEY-----/u;
// A bare BEGIN header quoted in prose (documentation describing what a redactor looks for,
// a code comment, a security writeup) is not real key material — a real PEM block always has a
// base64-encoded body immediately after BEGIN and/or a matching END marker. Requiring one of
// those nearby is a general, demonstrable distinction (not a file/path exclusion): it still
// blocks any real key committed anywhere, while no longer flagging a prose mention of the
// header text alone. Closes a confirmed false positive on a research note in prose, which
// quotes the header as an example without ever including key material.
// A single 20+ char alphanumeric line — the previous version of this rule — is exactly what a
// SHA-1/SHA-256 hash, a git commit id, or a UUID-without-dashes looks like, so a doc that quotes
// the header text next to an unrelated hash mention was still a confirmed false positive (found
// during the  adversarial audit). Real PEM body lines are base64: they routinely mix
// uppercase letters, lowercase letters, digits and `+`/`/`/`=` in a way pure lowercase hex never
// does (hex is only `0-9a-f`). Requiring at least one character outside the hex alphabet keeps
// this a general, content-shape distinction — never a file/path/content allowlist — and it still
// accepts genuine base64 (which, being derived from arbitrary binary, essentially always
// contains a non-hex character across any real line of 20+ chars).
// Tested per-line (no `m` flag needed — each candidate is passed in as a standalone string).
const PRIVATE_KEY_BODY_LINE = /^(?=[A-Za-z0-9+/=]{20,}$)(?=[\s\S]*[G-Zg-z+/=])[A-Za-z0-9+/=]{20,}$/u;
const PRIVATE_KEY_END = /-----END(?: [A-Z0-9]+)? PRIVATE KEY-----/u;
const PRIVATE_KEY_CONTEXT_WINDOW = 2000;
// Relleno de documentación: no es un secreto. `xxx` va en minúscula o mayúscula, no mezclado, para
// que una clave real al azar casi nunca lo contenga.
const PLACEHOLDER = /change[_-]?me|example|placeholder|^<[^<>]*>$/iu;
const FILLER_X = /xxx|XXX/u;
// En una URL de base de datos, además, una referencia a variable o la palabra de ejemplo.
const DB_FILLER = /^(?:\$|\{\{|%\()|^(?:pass(?:word)?|secret)$/iu;
// El valor ENTERO es una plantilla (`${X}`, `{{ x }}`, `%(x)s`) o una referencia a la config: no hay
// secreto escrito. Entero, no «empieza con»: una plantilla seguida de texto real sigue contando.
const TEMPLATE_VALUE = /^(?:\$\{[^}]*\}|\{\{[^}]*\}\}|%\([^)]*\)s?)$/u;
const CONFIG_REFERENCE = /^(?:process\.env|import\.meta\.env|settings|config|env)\.[A-Za-z_][\w.]*$/u;
const whole = (match) => match[0];
const KNOWN_SECRET_SHAPES = [
  ['github-token', /gh(?:p|o|u|s|r)_[A-Za-z0-9_]{20,}/gu, whole],
  ['github-fine-grained-token', /github_pat_[A-Za-z0-9_]{20,}/gu, whole],
  ['anthropic-api-key', /sk-ant-[A-Za-z0-9_-]{20,}/gu, whole],
  ['openai-project-key', /sk-proj-[A-Za-z0-9_-]{20,}/gu, whole],
  ['stripe-live-secret', /sk_live_[A-Za-z0-9]{20,}/gu, whole],
  ['stripe-live-restricted', /rk_live_[A-Za-z0-9]{20,}/gu, whole],
  ['slack-token', /xox[abposr]-[A-Za-z0-9-]{10,}/gu, whole],
  ['google-api-key', /AIza[0-9A-Za-z_-]{35}/gu, whole],
  ['gitlab-token', /glpat-[A-Za-z0-9_-]{20,}/gu, whole],
  ['npm-token', /npm_[A-Za-z0-9]{36}/gu, whole],
  ['sendgrid-api-key', /SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/gu, whole],
  ['database-url-password', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver):\/\/[^:/\s@]+:([^@/\s]+)@/giu,
    (match) => (DB_FILLER.test(match[1]) ? '' : match[1])],
];
// Lo que el historial informa: sólo secretos. La inyección agregada y borrada ya no viaja como código.
const SECRET_CATEGORIES = new Set(['committed-sensitive-artifact', 'hardcoded-secret', 'aws-access-key', 'private-key-content', ...KNOWN_SECRET_SHAPES.map(([category]) => category)]);
// Expuesto al cliente: un prefijo que el bundler publica, con un nombre que dice secreto.
const PUBLIC_SECRET_NAME = /\b(?:NEXT_PUBLIC|VITE|EXPO_PUBLIC)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|TOKEN)[A-Z0-9_]*/u;
const SERVICE_ROLE = /service_role/iu;
const FRONTEND_FILE = /(?:^|\/)(?:app|pages|components|hooks|public)\/(?:[^/]+\/)*[^/]+\.(?:tsx?|jsx?|mjs|vue|svelte)$/u;
const SERVER_FILE = /(?:^|\/)api\/|\.server\.[^/]+$|(?:^|\/)route\.[jt]sx?$/u;
// `'use server'` como primera sentencia (después de comentarios): el archivo corre en el servidor.
const USE_SERVER = /^(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*(['"])use server\1/u;
// Cadena de suministro.
const PACKAGE_JSON = /(?:^|\/)package\.json$/u;
const INSTALL_HOOKS = ['preinstall', 'install', 'postinstall'];
const DEPENDENCY_SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
// Además de git y URLs: los atajos de hosting (`github:`, `u/r`) también bajan de un repo, no del registro.
const RISKY_SPEC = /^(?:git\+|git:|git@|github:|gitlab:|bitbucket:|https?:|file:|\*$|latest$|[\w.-]+\/[\w.-]+(?:#.*)?$)/iu;
const LOCKFILES = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const CI_INSTALL = /^[^#\n]*\b(?:(?:npm|pnpm)\s+(?:install|i)\b|yarn(?:\s+install)?(?=\s*(?:$|&&|;|\|)))[^\n]*$/gmu;
const CI_INSTALL_OK = /--frozen-lockfile|--immutable|\s-g\b|--global/u;
// RLS de Postgres/Supabase.
const SQL_FILE = /\.sql$/iu;
const OPEN_POLICY = /\busing\s*\(\s*true\s*\)/iu;
const OPEN_CHECK = /\bwith\s+check\s*\(\s*true\s*\)/iu;
const CREATE_TABLE = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/giu;
const ENABLE_RLS = /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+enable\s+row\s+level\s+security/giu;
const WORKFLOW = /(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/iu;
const SHA_PIN = /^[0-9a-f]{40}$/iu;
export const MAX_SCANNABLE_BYTES = 1024 * 1024;
const FILESYSTEM = { lstatSync, readFileSync, realpathSync };
// Split fixture-sensitive terms so this checker can scan its own release surface without hiding
// the final detection pattern behind an exclusion.
const DYNAMIC_TERMS = ['ev' + 'al', 'ex' + 'ec', 'child_' + 'process\\.ex' + 'ec', 'os\\.sys' + 'tem', 'Funct' + 'ion'];
const SQL_TERMS = ['SEL' + 'ECT', 'INS' + 'ERT', 'UPD' + 'ATE', 'DEL' + 'ETE'].join('|');
// `(?!-)` after the SQL keyword excludes hyphenated CLI/API verb-noun compounds — a `git
// <verb>-index` style subcommand followed later on the line by an unrelated `+` inside a
// different quoted flag used to match with no lookahead. Real string-built SQL never continues a
// keyword straight into a hyphen; it's followed by a space and more query text instead. See
// tests/verify-security-baseline.test.mjs for the regression this closes.
// `(?<!\.)` delante del segundo término: `x.<término>(` es un método (RegExp, drivers de base), no
// lanzar un comando. Medido sobre este repositorio: 10 de 10 aciertos eran `PATRON.<término>(texto)`.
// La forma del módulo de procesos sigue cubierta por el tercer término, y la llamada suelta también.
const INJECTION = new RegExp(`(?:\\b${DYNAMIC_TERMS[0]}\\s*\\(|(?<!\\.)\\b${DYNAMIC_TERMS[1]}\\s*\\(|${DYNAMIC_TERMS[2]}\\s*\\(|\\b${DYNAMIC_TERMS[3]}\\s*\\(|\\b(?:new\\s+)?${DYNAMIC_TERMS[4]}\\s*\\(|(?:${SQL_TERMS})\\b(?!-)[^\\n]*\\+)`, 'iu');
const TEMPLATE_SQL = new RegExp(`(?:${SQL_TERMS})\\b[^\\n\\x60]*\\$\\{`, 'iu');
// Locates the START of the assigned value after an HTML sink; the value itself is then read by
// extractAssignmentValue below with a quote-aware scanner, not by regex capture — a regex
// alternative that prefers matching a whole quoted string first would stop at the closing quote
// and silently drop everything after it (e.g. the ` + userInput` half of `'x' + userInput`),
// turning a genuinely dynamic concatenation into a false "static" read.
const HTML_SINK_START = /(?:innerHTML|outerHTML|dangerouslySetInnerHTML)\s*(?:=|:)\s*\{{0,2}\s*(?:__html\s*:\s*)?/giu;
const STATIC_DOUBLE_QUOTED = /^"(?:[^"\\\n]|\\.)*"$/u;
const STATIC_SINGLE_QUOTED = /^'(?:[^'\\\n]|\\.)*'$/u;
const STATIC_TEMPLATE_NO_INTERPOLATION = /^`(?:[^`$\n]|\\.|\$(?!\{))*`$/u;

/**
 * Reads the RHS text starting at `start`, tracking quote state so a comma/brace *inside* a
 * string doesn't end the value early, and stopping at the first unquoted line break, `;`, `,`,
 * or `}` — the same terminators a real JS/JSX statement or object literal would use.
 */
function extractAssignmentValue(content, start) {
  let index = start;
  let quote = null;
  let value = '';
  while (index < content.length) {
    const char = content[index];
    if (quote) {
      value += char;
      if (char === '\\') {
        value += content[index + 1] ?? '';
        index += 2;
        continue;
      }
      if (char === quote) quote = null;
      index += 1;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      value += char;
      index += 1;
      continue;
    }
    if (char === '\n' || char === ';' || char === ',' || char === '}') break;
    value += char;
    index += 1;
  }
  return value;
}

// Sin esto Node corta la salida de git en 1 MB y un push grande no se puede revisar.
const MAX_GIT_OUTPUT_BYTES = 256 * 1024 * 1024;

function git(args, cwd = '.') {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: MAX_GIT_OUTPUT_BYTES, stdio: ['ignore', 'pipe', 'pipe'] });
}

function nulPaths(text) {
  return text.split('\0').filter(Boolean).map((path) => path.replaceAll('\\', '/'));
}

// Primer push, sin rama remota: la base es el árbol vacío, que no es un commit y no admite `...`.
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

export function changedFiles({ cwd = '.', base = 'HEAD', gitRun = git } = {}) {
  const commands = [
    base === EMPTY_TREE ? ['diff', '--name-only', '-z', base, 'HEAD'] : ['diff', '--name-only', '-z', `${base}...HEAD`],
    ['diff', '--name-only', '-z', '--cached'],
    ['diff', '--name-only', '-z'],
    ['ls-files', '--others', '--exclude-standard', '-z'],
  ];
  const files = new Set();
  for (const args of commands) {
    for (const path of nulPaths(gitRun(args, cwd))) files.add(path);
  }
  return [...files].sort();
}

function location(path, content, index) {
  return `${path}:${content.slice(0, index).split(/\r?\n/u).length}`;
}

function finding(severity, category, path, content, index, evidence) {
  return { severity, category, location: location(path, content, index), evidence };
}

const RUN_STEP_LINE = /^(\s*)(?:-\s*)?run:\s*([|>][-+]?\d?)?\s*(.*)$/u;
const GITHUB_EVENT_EXPRESSION = /\$\{\{\s*github\.event\b/u;
const LEADING_WHITESPACE = /^(\s*)/u;

/**
 * Finds untrusted `github.event.*` interpolation inside a `run:` step, whether inline
 * (`run: echo ${{ github.event... }}`) or inside a YAML block scalar body (`run: |` / `run: >`,
 * with optional chomping indicator). Block-scalar detection is indentation-aware: only lines
 * indented strictly more than the `run:` line itself belong to the block; the first line at or
 * below that indentation ends it, so a sibling key (e.g. the next step's `- uses:`) is never
 * scanned as if it were still inside the script body. Closes a confirmed gap where the
 * inline-only regex missed the standard, idiomatic multi-line `run: |` form — the canonical
 * shape of the real-world GitHub Actions script-injection vulnerability class.
 */
function expressionRunIndex(content) {
  const lines = content.split(/\r?\n/u);
  let offset = 0;
  const lineOffsets = lines.map((line) => {
    const start = offset;
    offset += line.length + 1;
    return start;
  });
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(RUN_STEP_LINE);
    if (!match) continue;
    const [, indent, blockMarker, inline] = match;
    if (!blockMarker) {
      if (GITHUB_EVENT_EXPRESSION.test(inline)) return lineOffsets[i];
      continue;
    }
    const baseIndent = indent.length;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (lines[j].trim() === '') continue;
      const lineIndent = lines[j].match(LEADING_WHITESPACE)[1].length;
      if (lineIndent <= baseIndent) break;
      if (GITHUB_EVENT_EXPRESSION.test(lines[j])) return lineOffsets[j];
    }
  }
  return -1;
}

function workflowFindings(path, content) {
  if (!WORKFLOW.test(path)) return [];
  const findings = [];
  const unsafeTrigger = content.search(/^\s*pull_request_target\s*:/mu);
  if (unsafeTrigger >= 0) findings.push(finding('high', 'ci-untrusted-trigger', path, content, unsafeTrigger, 'pull_request_target can execute privileged workflow code from an untrusted pull request'));
  for (const match of content.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)@([^\s#]+)/gmu)) {
    const [, action, ref] = match;
    if (!action.startsWith('./') && !action.startsWith('docker://') && !SHA_PIN.test(ref)) {
      // The action reference is part of the evidence on purpose: this is the ONLY detector that
      // reports more than one finding per file, so a category+path-only identity gave every
      // unpinned action in a workflow the same finding_id — accepting one reviewed action then
      // silently accepted every action added to that file afterwards, including a brand-new
      // attacker-controlled one (reproduced end to end during TRIANGULATE). Unlike the redacted
      // secret categories, an action reference is public metadata already printed in the report,
      // so naming it discriminates the findings without leaking anything.
      findings.push(finding('high', 'ci-unpinned-action', path, content, match.index, `GitHub Action ${action}@${ref} is not pinned to an immutable full commit SHA`));
    }
  }
  const expressionRun = expressionRunIndex(content);
  if (expressionRun >= 0) findings.push(finding('high', 'ci-expression-in-run', path, content, expressionRun, 'untrusted github.event data is interpolated directly into a shell run step'));
  // Una instalación que puede reescribir el lockfile instala en CI algo distinto de lo revisado.
  const install = [...content.matchAll(CI_INSTALL)].find((match) => !CI_INSTALL_OK.test(match[0]));
  if (install) findings.push(finding('medium', 'supply-chain-ci-install', path, content, install.index, 'dependency install in CI does not use npm ci or --frozen-lockfile'));
  return findings;
}

function isStaticHtmlValue(value) {
  const trimmed = value.trim();
  return STATIC_DOUBLE_QUOTED.test(trimmed) || STATIC_SINGLE_QUOTED.test(trimmed) || STATIC_TEMPLATE_NO_INTERPOLATION.test(trimmed);
}

/** First HTML-sink assignment whose value is not a static, interpolation-free literal. */
function htmlSinkIndex(content) {
  for (const match of content.matchAll(HTML_SINK_START)) {
    const value = extractAssignmentValue(content, match.index + match[0].length);
    if (!isStaticHtmlValue(value)) return match.index;
  }
  return -1;
}

/**
 * Two structurally distinct real private-key encodings, both native to Node's Buffer — no
 * external ASN.1/DER library. PKCS#1/PKCS#8/EC keys are always an outer ASN.1 SEQUENCE (tag
 * byte 0x30); OpenSSH's own format starts with the literal 15-byte magic `openssh-key-v1\0`.
 * Evaluated (per the  adversarial audit) against replacing the line-shape heuristic
 * outright with a DER-only check: that regresses OpenSSH-format keys to a false negative (their
 * body never starts with 0x30), so this is used as an ADDITIONAL requirement alongside the
 * existing two-consecutive-lines structural check, never as a replacement — an isolated random
 * 44-char string only satisfies the DER check in an empirically measured ~0.2% of cases
 * (2000-sample fixture check), so requiring it on the first candidate line closes the residual
 * false positive where two unrelated non-hex identifiers sit next to each other undetected by
 * the line-shape check alone.
 */
function looksLikeRealKeyFirstLine(line) {
  // Buffer.from(str, 'base64') never throws for a string input — Node's decoder is lenient by
  // design (invalid characters are simply skipped) — so there is no error path to guard here.
  // No length guard before the magic-byte comparison either: the only caller only ever passes a
  // line that already matched PRIVATE_KEY_BODY_LINE (20+ base64 chars => at least 15 decoded
  // bytes), and subarray/toString on a shorter buffer simply yields a shorter string that fails
  // the equality check on its own.
  const bytes = Buffer.from(line.trim(), 'base64');
  if (bytes.subarray(0, 15).toString('latin1') === 'openssh-key-v1\0') return true;
  if (bytes.length < 4 || bytes[0] !== 0x30) return false;
  const lengthByte = bytes[1];
  if (lengthByte < 0x80) return true;
  const lengthByteCount = lengthByte & 0x7f;
  return lengthByteCount >= 1 && lengthByteCount <= 4 && bytes.length > 2 + lengthByteCount;
}

/**
 * A single isolated line matching the base64 shape is exactly what an adjacent hash/UUID/commit
 * id mention looks like — real PEM bodies are always wrapped across multiple lines (base64 of
 * arbitrary binary, conventionally 64 chars/line), so requiring two in a row is a structural
 * property genuine keys have and isolated identifiers never do, without hardcoding a specific
 * line length or any file/path exclusion. The first line of that streak is additionally required
 * to decode to a real key encoding (see looksLikeRealKeyFirstLine) — two consecutive unrelated
 * tokens that both happen to be non-hex are not enough on their own.
 */
function hasConsecutiveBase64BodyLines(window) {
  let streak = 0;
  let streakStart = null;
  for (const line of window.split(/\r?\n/u)) {
    if (PRIVATE_KEY_BODY_LINE.test(line)) {
      if (streak === 0) streakStart = line;
      streak += 1;
      if (streak >= 2) return looksLikeRealKeyFirstLine(streakStart);
    } else {
      // Any non-candidate line resets the streak, blank included: two unrelated base64-shaped
      // tokens separated by a paragraph break are not a contiguous PEM body — confirmed false
      // positive when the blank line was previously exempted from resetting the count.
      streak = 0;
      streakStart = null;
    }
  }
  return false;
}

/** A bare BEGIN header only counts as real key material with real PEM structure nearby (see const doc). */
function privateKeyIndex(content) {
  const start = content.search(PRIVATE_KEY);
  if (start < 0) return -1;
  const window = content.slice(start, start + PRIVATE_KEY_CONTEXT_WINDOW);
  return PRIVATE_KEY_END.test(window) || hasConsecutiveBase64BodyLines(window) ? start : -1;
}

function isPlaceholder(value) {
  return value.trim() === '' || PLACEHOLDER.test(value) || FILLER_X.test(value) || TEMPLATE_VALUE.test(value.trim());
}

/** Index of the first match whose value is not documentation filler, or -1. */
function firstRealSecret(content, pattern, valueOf) {
  const match = [...content.matchAll(pattern)].find((candidate) => !isPlaceholder(valueOf(candidate, content)));
  return match ? match.index : -1;
}

/** The quoted value after a SECRET_ASSIGNMENT match: up to its closing quote or the end of the line. */
function quotedValue(match, content) {
  const rest = /^[^\n]*/u.exec(content.slice(match.index + match[0].length))[0];
  const close = rest.indexOf(match[1]);
  return close < 0 ? rest : rest.slice(0, close);
}

const isObject = (value) => Object.prototype.toString.call(value) === '[object Object]';

function parseJsonObject(content) {
  try {
    const parsed = JSON.parse(content);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Lo que entra al build sin revisión ni versión inmutable: hooks de instalación y specs sueltas. */
function manifestFindings(path, content) {
  const manifest = PACKAGE_JSON.test(path) ? parseJsonObject(content) : null;
  if (!manifest) return [];
  const findings = [];
  const at = (name) => Math.max(0, content.indexOf(`"${name}"`));
  const scripts = isObject(manifest.scripts) ? manifest.scripts : {};
  for (const hook of INSTALL_HOOKS.filter((name) => typeof scripts[name] === 'string')) {
    findings.push(finding('medium', 'supply-chain-manifest', path, content, at(hook), `package.json runs a ${hook} script at install time`));
  }
  for (const section of DEPENDENCY_SECTIONS.filter((name) => isObject(manifest[name]))) {
    for (const [name, spec] of Object.entries(manifest[section])) {
      if (RISKY_SPEC.test(String(spec).trim())) {
        findings.push(finding('medium', 'supply-chain-manifest', path, content, at(name), `dependency ${name}@${spec} is not pinned to a registry version`));
      }
    }
  }
  return findings;
}

const tableName = (raw) => raw.replaceAll('"', '').toLowerCase().replace(/^public\./u, '');

function rlsFindings(path, content) {
  if (!SQL_FILE.test(path)) return [];
  const findings = [];
  const open = content.search(OPEN_POLICY);
  if (open >= 0) findings.push(finding('high', 'rls-open-policy', path, content, open, 'row level security policy USING (true) lets every row through'));
  const openCheck = content.search(OPEN_CHECK);
  if (openCheck >= 0) findings.push(finding('high', 'rls-open-policy', path, content, openCheck, 'row level security policy WITH CHECK (true) lets every write through'));
  const enabled = new Set([...content.matchAll(ENABLE_RLS)].map((match) => tableName(match[1])));
  for (const match of content.matchAll(CREATE_TABLE)) {
    if (!enabled.has(tableName(match[1]))) {
      findings.push(finding('medium', 'rls-not-enabled', path, content, match.index, `table ${tableName(match[1])} is created without ENABLE ROW LEVEL SECURITY in the same file`));
    }
  }
  return findings;
}

function clientExposureFindings(path, content) {
  const findings = [];
  const publicName = CODE_OR_MANIFEST.test(path) || ENV_FILE.test(path) ? content.search(PUBLIC_SECRET_NAME) : -1;
  if (publicName >= 0) findings.push(finding('high', 'client-exposed-secret', path, content, publicName, 'a secret-named variable carries a prefix the bundler publishes to the browser'));
  const serviceRole = FRONTEND_FILE.test(path) && !SERVER_FILE.test(path) && !USE_SERVER.test(content) ? content.search(SERVICE_ROLE) : -1;
  if (serviceRole >= 0) findings.push(finding('high', 'client-exposed-secret', path, content, serviceRole, 'service_role key referenced from frontend code'));
  return findings;
}

export function scanFile(path, content) {
  const findings = [];
  if (SENSITIVE_ARTIFACT.test(path) && !ENV_TEMPLATE.test(path)) {
    findings.push(finding('critical', 'committed-sensitive-artifact', path, content, 0, 'sensitive artifact path (value redacted)'));
  }
  // Credentials and private keys leak through prose as often as source code (README, release
  // notes, copied logs). Scan every regular release file for those shapes; keep executable
  // injection patterns scoped to code/manifests to avoid treating ordinary prose as code.
  // A leaked credential is already burned: rotate it at the provider, deleting it is not enough.
  const secret = firstRealSecret(content, SECRET_ASSIGNMENT, quotedValue);
  if (secret >= 0) findings.push(finding('critical', 'hardcoded-secret', path, content, secret, 'credential-like assignment (value redacted)'));
  const unquoted = firstRealSecret(content, UNQUOTED_SECRET, (match) => (CONFIG_REFERENCE.test(match[1]) ? '' : match[1]));
  if (unquoted >= 0) findings.push(finding('critical', 'hardcoded-secret', path, content, unquoted, 'credential-like assignment (value redacted)'));
  const aws = firstRealSecret(content, AWS_KEY, whole);
  if (aws >= 0) findings.push(finding('critical', 'aws-access-key', path, content, aws, 'AWS access-key shape (value redacted)'));
  const privateKey = privateKeyIndex(content);
  if (privateKey >= 0) findings.push(finding('critical', 'private-key-content', path, content, privateKey, 'private-key material (value redacted)'));
  for (const [category, pattern, valueOf] of KNOWN_SECRET_SHAPES) {
    const index = firstRealSecret(content, pattern, valueOf);
    if (index >= 0) findings.push(finding('critical', category, path, content, index, 'provider credential shape (value redacted)'));
  }
  findings.push(...clientExposureFindings(path, content));
  if (!CODE_OR_MANIFEST.test(path)) return findings;
  // En un .sql, `price + tax` es aritmética y una plantilla es texto: no hay código armando la consulta.
  const sql = SQL_FILE.test(path);
  const injection = sql ? -1 : content.search(INJECTION);
  if (injection >= 0) findings.push(finding('high', 'injection-surface', path, content, injection, 'dynamic execution or string-built SQL'));
  const templateSql = sql ? -1 : content.search(TEMPLATE_SQL);
  if (templateSql >= 0) findings.push(finding('high', 'template-sql-injection-surface', path, content, templateSql, 'template-literal SQL interpolation'));
  const htmlSink = htmlSinkIndex(content);
  if (htmlSink >= 0) findings.push(finding('high', 'html-injection-surface', path, content, htmlSink, 'dynamic data reaches an HTML sink'));
  findings.push(...workflowFindings(path, content));
  findings.push(...manifestFindings(path, content));
  findings.push(...rlsFindings(path, content));
  return findings;
}

function gitIgnored(cwd, path) {
  try {
    execFileSync('git', ['-C', cwd, 'check-ignore', '-q', path], { stdio: 'ignore' });
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

function ancestors(dir) {
  const out = [dir];
  let current = dir;
  while (current !== '.') {
    current = posixPath.dirname(current);
    out.push(current);
  }
  return out;
}

const dependencyCount = (value) => (isObject(value) ? Object.keys(value).length : 0);

/**
 * Un package.json con dependencias y sin lockfile (en su carpeta o en una superior, por los
 * workspaces), o con el lockfile ignorado por git, instala lo que el registro diga ese día.
 */
export function lockfileFindings({ cwd = '.', files, exists = (path) => existsSync(resolve(cwd, path)), read = (path) => readFileSync(resolve(cwd, path), 'utf8'), isIgnored = (path) => gitIgnored(cwd, path) }) {
  const touched = files.filter((path) => PACKAGE_JSON.test(path) || LOCKFILES.includes(posixPath.basename(path)));
  const findings = [];
  for (const dir of [...new Set(touched.map((path) => posixPath.dirname(path)))]) {
    const manifestPath = posixPath.join(dir, 'package.json');
    const manifest = exists(manifestPath) ? parseJsonObject(read(manifestPath)) : null;
    if (!manifest || DEPENDENCY_SECTIONS.every((section) => dependencyCount(manifest[section]) === 0)) continue;
    const lockfile = ancestors(dir).flatMap((base) => LOCKFILES.map((name) => posixPath.join(base, name))).find((path) => exists(path));
    if (!lockfile) {
      findings.push(finding('high', 'supply-chain-lockfile', manifestPath, '', 0, 'package.json declares dependencies but no lockfile pins them'));
    } else if (isIgnored(lockfile)) {
      findings.push(finding('high', 'supply-chain-lockfile', manifestPath, '', 0, `lockfile ${lockfile} is ignored by git, so the pinned versions never ship`));
    }
  }
  return findings;
}

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/u;

/** Added lines per path, placed at their real line numbers so locations stay true. */
function addedLinesByPath(lines) {
  const added = new Map();
  let path = null;
  let line = 0;
  let header = false;
  for (const text of lines) {
    if (text.startsWith('diff --git ')) {
      header = true;
      path = null;
    } else if (header && text.startsWith('+++ ')) {
      path = text === '+++ /dev/null' ? null : text.slice('+++ b/'.length).replace(/\t$/u, '');
    } else if (HUNK.test(text)) {
      header = false;
      line = Number(HUNK.exec(text)[1]);
    } else if (!header && path !== null && text.startsWith('+')) {
      if (!added.has(path)) added.set(path, []);
      added.get(path)[line - 1] = text.slice(1);
      line += 1;
    }
  }
  return added;
}

/**
 * Escanea lo que cada commit de <base>..HEAD AGREGÓ, de a un commit. El estado final no alcanza: un
 * secreto commiteado y borrado después viaja igual en el push. Sólo se informan secretos. Un merge
 * se lee contra su primer padre (git ≥2.31): lo metido al resolver un conflicto no está en ningún
 * otro commit. Un git más viejo no conoce la opción y el gate falla cerrado.
 */
export function historyFindings({ cwd = '.', base, gitRun = git }) {
  const log = gitRun(['-c', 'core.quotePath=false', 'log', '-p', '--diff-merges=first-parent', '--reverse', '--no-color', '--no-ext-diff', '--no-renames', '--unified=0', '--format=%x00commit %H', `${base}..HEAD`], cwd);
  const chunks = log.split('\0commit ').slice(1);
  const findings = [];
  for (const chunk of chunks) {
    const [sha, ...lines] = chunk.split('\n');
    for (const [path, added] of addedLinesByPath(lines)) {
      const content = Array.from(added, (text) => text ?? '').join('\n');
      for (const item of scanFile(path, content).filter((candidate) => SECRET_CATEGORIES.has(candidate.category))) {
        findings.push({ severity: 'critical', category: 'secret-in-history', location: item.location, evidence: `${item.category} added in commit ${sha.slice(0, 12)} (value redacted)` });
      }
    }
  }
  return { commits: chunks.length, findings };
}

export function isProjectRelativePath(path, cwd = '.') {
  if (typeof path !== 'string' || path === '' || isAbsolute(path)) return false;
  const root = resolve(cwd);
  const target = resolve(root, path);
  const remainder = relative(root, target);
  return remainder !== '' && remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder);
}

function isPhysicallyContained(root, path) {
  const remainder = relative(root, path);
  return remainder !== '' && remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder);
}

export function scanChangedFiles({ cwd = '.', base = 'HEAD', files = changedFiles({ cwd, base }), filesystem = FILESYSTEM } = {}) {
  const findings = [];
  const scanned = [];
  const skipped = [];
  for (const path of files) {
    if (!isProjectRelativePath(path, cwd)) {
      findings.push(finding('high', 'unsafe-scan-path', path, '', 0, 'release-surface path resolves outside the project'));
      continue;
    }
    const fullPath = resolve(cwd, path);
    let stat;
    let content;
    try {
      stat = filesystem.lstatSync(fullPath);
    } catch {
      skipped.push({ path, reason: 'missing' });
      continue; // deleted paths have no live source to inspect.
    }
    if (stat.isSymbolicLink()) {
      findings.push(finding('high', 'unsafe-scan-input', path, '', 0, 'symbolic link is not scanned because it may escape the project'));
      continue;
    }
    if (!stat.isFile()) {
      skipped.push({ path, reason: 'not-regular-file' });
      continue;
    }
    try {
      if (!isPhysicallyContained(filesystem.realpathSync(resolve(cwd)), filesystem.realpathSync(fullPath))) {
        findings.push(finding('high', 'unsafe-scan-input', path, '', 0, 'release-surface path resolves outside the project through a link'));
        continue;
      }
    } catch {
      findings.push(finding('high', 'unscannable-source', path, '', 0, 'regular release-surface file could not be resolved safely'));
      continue;
    }
    if (stat.size > MAX_SCANNABLE_BYTES) {
      findings.push(finding('high', 'unscanned-large-source', path, '', 0, `regular source exceeds ${MAX_SCANNABLE_BYTES} byte scanner limit`));
      continue;
    }
    try {
      content = filesystem.readFileSync(fullPath, 'utf8');
    } catch {
      findings.push(finding('high', 'unscannable-source', path, '', 0, 'regular release-surface file could not be read'));
      continue;
    }
    scanned.push(path);
    findings.push(...scanFile(path, content));
  }
  return { files, scanned, skipped, findings };
}

// --- Accepted-debt baseline --------------------------------------------------------------------
export const SECURITY_BASELINE_SCHEMA = 'ia.security-baseline/1';
const ACCEPTED_KEYS = ['finding_id', 'category', 'path', 'evidence', 'reason', 'accepted_by', 'accepted_at'];
const NON_EMPTY_KEYS = ['category', 'path', 'evidence', 'accepted_by'];
// The three fields the identity hash joins with `\n`. `reason` is deliberately absent: it is prose,
// it never reaches the hash, and a reviewer may legitimately write it across several lines.
const HASHED_KEYS = ['category', 'path', 'evidence'];
const SEPARATOR_IN_FIELD = /[\r\n]/u;
const FINDING_ID_SHAPE = /^[0-9a-f]{64}$/u;
// Shape only, on purpose: 2026-13-45 is accepted. A calendar check would reject a typo but not a
// backdated acceptance, so it buys no review integrity the reviewer's name does not already carry.
const ACCEPTED_AT_SHAPE = /^\d{4}-\d{2}-\d{2}$/u;
const LOCATION_LINE_SUFFIX = /:\d+$/u;
const MIN_REASON_LENGTH = 8;
// The gate's own tamper detectors: they fire when the release surface escapes the tree.
const UNWAIVABLE_CATEGORIES = new Set(['unsafe-scan-input', 'unsafe-scan-path']);

/** Git reports POSIX separators, so `/` is the canonical form a hand-written entry normalizes to. */
function posix(value) {
  return value.split('\\').join('/');
}

/**
 * Identity of a finding: category, file and evidence — never the line number. A finding that only
 * moved is still the same reviewed finding, so adding a line above it must not silently retire its
 * acceptance. Different content, on the other hand, is a different finding that has to be reviewed
 * again, which is why every other dimension does participate.
 */
function identityHash(category, path, evidence) {
  return createHash('sha256').update(`${category}\n${posix(path)}\n${evidence}`).digest('hex');
}

export function findingId(item) {
  return identityHash(item.category, item.location.replace(LOCATION_LINE_SUFFIX, ''), item.evidence);
}

export function readSecurityBaseline(read) {
  let raw;
  try {
    raw = read();
  } catch (error) {
    // Absence is NOT "zero accepted findings": --baseline named this file on purpose, so degrading
    // to a baseline-less scan would turn a configuration mistake into a way past the gate. The
    // original cause survives verbatim — a denied permission is not the same as a mistyped path.
    throw new Error(`the security baseline could not be read: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`the security baseline is not valid JSON: ${error.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !mismoSchema(parsed.schema, SECURITY_BASELINE_SCHEMA)) {
    throw new Error(`the security baseline must declare schema ${SECURITY_BASELINE_SCHEMA}`);
  }
  if (!Array.isArray(parsed.accepted)) throw new Error('the security baseline must contain an accepted array');
  const seen = new Set();
  return parsed.accepted.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
      || Object.keys(entry).length !== ACCEPTED_KEYS.length
      || ACCEPTED_KEYS.some((key) => typeof entry[key] !== 'string')) {
      throw new Error(`every accepted entry needs exactly these ${ACCEPTED_KEYS.length} string keys: ${ACCEPTED_KEYS.join(', ')}`);
    }
    // An id in uppercase or of another length is not "the same finding written oddly": it can never
    // match a real finding, so it would be dead weight hiding accepted debt from day one.
    if (!FINDING_ID_SHAPE.test(entry.finding_id)) throw new Error(`finding_id must be 64 lowercase hex characters: ${entry.finding_id}`);
    for (const key of NON_EMPTY_KEYS) {
      if (entry[key].trim() === '') throw new Error(`${key} must not be empty in the security baseline`);
    }
    // A length floor is the whole placeholder defence: every stock filler (tbd, todo, n/a, none,
    // unknown, -) is shorter than this, so an explicit list of them would add no rejection power.
    if (entry.reason.trim().length < MIN_REASON_LENGTH) throw new Error(`the reason for ${entry.finding_id} needs at least ${MIN_REASON_LENGTH} characters of real review`);
    if (!ACCEPTED_AT_SHAPE.test(entry.accepted_at)) throw new Error(`accepted_at must be a YYYY-MM-DD date: ${entry.accepted_at}`);
    // A path outside the project can never be reviewed debt OF this project, and it is exactly the
    // shape that is never scanned — so the staleness check could never judge it and the entry would
    // live forever.
    if (!isProjectRelativePath(entry.path)) throw new Error(`the accepted path must stay inside the project: ${entry.path}`);
    // The tamper findings (unsafe-scan-input, unsafe-scan-path) are unwaivable by CATEGORY, not by
    // path: a symlink in the surface carries a project-relative path, so the containment rule above
    // let its acceptance through, and since that file never reaches `scanned` the entry could never
    // go stale either (EGM F3 round 3). Accepting one would let the surface escape the tree for good.
    if (UNWAIVABLE_CATEGORIES.has(entry.category)) throw new Error(`${entry.category} can never be accepted in the security baseline: it is the gate's own tamper detector`);
    // The identity hash joins these three with `\n`, so a field that CONTAINS `\n` moves the field
    // boundary: on a filesystem where a filename may hold a newline (POSIX does), the entry
    // {category, path: 'a', evidence: 'priv.js\n<evidence>'} hashes identically to the real finding
    // in 'a\npriv.js' — self-consistent, yet it displays a different path than the one it covers,
    // which also puts it outside the staleness check forever. Verified as a hash collision during
    // TRIANGULATE. Refusing the separator makes the split unambiguous on every platform; a finding
    // on such a path then simply has no expressible acceptance and always blocks.
    for (const key of HASHED_KEYS) {
      if (SEPARATOR_IN_FIELD.test(entry[key])) throw new Error(`${key} must not contain a line break in the security baseline: ${JSON.stringify(entry[key])}`);
    }
    // The id must be the hash of THIS entry's own category, path and evidence. Without this, the
    // four human-readable fields were decorative: an entry could carry the real id of a live
    // CRITICAL finding while describing itself as an old CI chore in a different, never-scanned
    // file. That silenced the finding AND dodged the dead-entry check (which judges by the declared
    // path), so the acceptance never expired and nothing in the file or the output revealed what
    // was actually covered — reproduced end to end during TRIANGULATE. Binding the id to the
    // declared triple costs no extra evidence: it is computable from the entry alone.
    const declared = identityHash(entry.category, entry.path, entry.evidence);
    if (declared !== entry.finding_id) {
      throw new Error(`finding_id ${entry.finding_id} does not match its own category/path/evidence (expected ${declared})`);
    }
    if (seen.has(entry.finding_id)) throw new Error(`duplicated finding_id in the security baseline: ${entry.finding_id}`);
    seen.add(entry.finding_id);
    return { ...entry, path: posix(entry.path) };
  });
}

/**
 * Flags are order-independent and each one owns the argument after it; anything else is invalid
 * usage. A bare `--baseline` must never fall back to a baseline-less scan: silently ignoring a
 * half-typed flag is the same bypass a broken baseline file would be. By that same rule a REPEATED
 * flag is invalid usage rather than last-one-wins: `--baseline strict.json --baseline loose.json`
 * silently discarded the first file, and since `--baseline` is the only flag that can ever loosen
 * the gate, quietly picking one of two contradictory values is the bypass this parser exists to
 * refuse (reproduced end to end during TRIANGULATE).
 */
function parseArgs(args) {
  if (args[0] !== 'check') return null;
  const parsed = { base: 'HEAD', baseline: null, history: null };
  const keys = { '--base': 'base', '--baseline': 'baseline', '--history': 'history' };
  const given = new Set();
  let index = 1;
  while (index < args.length) {
    const flag = args[index];
    const value = args[index + 1];
    if (!Object.hasOwn(keys, flag)) return null;
    if (given.has(flag)) return null;
    given.add(flag);
    if (typeof value !== 'string' || value.trim() === '') return null;
    parsed[keys[flag]] = value;
    index += 2;
  }
  return parsed;
}

export function main(args = process.argv.slice(2), options = {}) {
  const parsed = parseArgs(args);
  const write = options.write ?? console.log;
  const writeError = options.writeError ?? console.error;
  if (!parsed) {
    writeError(USAGE);
    return 2;
  }
  const cwd = options.cwd ?? '.';
  let accepted;
  try {
    // The accepted-debt record has to live inside the audited tree. `--baseline` is the only flag
    // that can loosen this gate, and debt that sits outside the project is debt no reviewer ever
    // sees in a diff: the reason, the reviewer's name and the date exist to be read in code review,
    // which an absolute or `../` path silently removes them from. Both escapes were reachable
    // during TRIANGULATE, so this is a containment rule, not a typo check.
    if (parsed.baseline !== null && !isProjectRelativePath(parsed.baseline, cwd)) {
      throw new Error(`the security baseline must live inside the project: ${parsed.baseline}`);
    }
    accepted = parsed.baseline === null ? [] : readSecurityBaseline(() => readFileSync(resolve(cwd, parsed.baseline), 'utf8'));
  } catch (error) {
    writeError(`REJECTED: ${error.message}`);
    return 1;
  }
  let report;
  let historyCommits = 0;
  try {
    report = scanChangedFiles({ cwd, base: parsed.base });
    report.findings.push(...lockfileFindings({ cwd, files: report.files }));
    if (parsed.history !== null) {
      const history = historyFindings({ cwd, base: parsed.history });
      historyCommits = history.commits;
      report.findings.push(...history.findings);
    }
  } catch (error) {
    writeError(`REJECTED: unable to collect the release surface: ${error.message}`);
    return 1;
  }
  const acceptedIds = new Set(accepted.map((entry) => entry.finding_id));
  const liveIds = new Set(report.findings.map((item) => findingId(item)));
  const scanned = new Set(report.scanned);
  const blocking = report.findings.filter((item) => (item.severity === 'critical' || item.severity === 'high') && !acceptedIds.has(findingId(item)));
  // Only acceptances whose file was actually scanned can be judged: elsewhere there is no evidence.
  const stale = accepted.filter((entry) => scanned.has(entry.path) && !liveIds.has(entry.finding_id));
  for (const item of blocking) {
    // El finding_id es el hash de categoría, ruta y evidencia (ya redactada): no lleva el valor del
    // secreto, y sin él no hay forma de aceptar el hallazgo en --baseline.
    writeError(`${item.severity.toUpperCase()} ${item.category} ${item.location} — ${item.evidence} (finding_id ${findingId(item)})`);
  }
  for (const item of report.findings.filter((candidate) => candidate.severity === 'medium')) {
    write(`AVISO MEDIUM ${item.category} ${item.location} — ${item.evidence}`);
  }
  if (blocking.length > 0) writeError(`REJECTED: ${blocking.length} blocking security finding(s) across ${report.scanned.length} live changed file(s).`);
  if (stale.length > 0) writeError(`REJECTED: ${stale.length} security baseline entry(ies) match no live finding in a scanned file: ${stale.map((entry) => `${entry.path} (${entry.finding_id})`).join(', ')}`);
  if (blocking.length + stale.length > 0) return 1;
  // Escanear cero archivos no es un escaneo. Pasaba con `check` a secas: el --base por omision
  // compara HEAD contra HEAD y el delta queda vacio por construccion, asi que un secreto ya
  // commiteado era invisible y la salida decia OK. Reproducido.
  if (report.scanned.length === 0 && historyCommits === 0) {
    write('VACÍO: no había ningún archivo en la superficie a escanear. Con la base por omisión el delta es vacío por construcción: elegí una con --base para que haya algo que comparar.');
    return 0;
  }
  const history = parsed.history === null ? '' : ` and ${historyCommits} commit(s) of history`;
  write(`OK: security baseline scanned ${report.scanned.length} live changed file(s)${history}; no blocking Critical/High findings, ${accepted.length} accepted.`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('verify-security-baseline.mjs')) {
  process.exitCode = main();
}
