#!/usr/bin/env node
// salida-corta.mjs — corre un comando ruidoso y le devuelve al agente sólo lo que decide.
//
// Usage: node scripts/salida-corta.mjs [--tope <500-20000>] -- <comando> [args...]
//
// POR QUE EXISTE. Todo lo que imprime un comando entra al contexto y se vuelve a pagar en cada turno. La
// salida completa va a `.ia-stack/salidas/` (git la ignora; quedan las últimas 20) y se imprimen los errores con
// su traza, las últimas 6 líneas y la ruta. Si la salida ya era corta, va entera y no se guarda nada.
//
// Sin shell: no hay tuberías, `&&`, comodines ni variables. `npm` y `npx` corren por node, porque en Windows
// son `.cmd`; otro `.cmd` da 127. Exit: el del comando · 1 si lo cortó una señal · 2 uso · 127 no se pudo correr.
//
// LIMITES HONESTOS. Decide por la forma de la línea: un error que no diga «error», «fail» ni parecido, y no esté
// al final, sólo queda en el archivo; por eso siempre dice cuántas líneas omitió. Tapa claves con forma
// conocida, no cualquier secreto. La salida se ve al terminar: no sirve para procesos que no terminan.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const USAGE = 'uso: salida-corta.mjs [--tope <500-20000>] -- <comando> [args...]';
const DIR = '.ia-stack/salidas';
const [FINAL, TRAZA, ANCHO, CORTA, QUEDAN] = [6, 30, 300, 30, 20];
const T = '[clave tapada]';
/** Clave privada: hasta su cierre o, si no lo tiene, sólo las líneas que parecen parte de ella. */
export const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:(?:(?!-----BEGIN)[\s\S]){0,20000}?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|(?:(?:\s|\\n)*[A-Za-z0-9+/=]{20,})*)/gu;
// `(?<=\\[nrt])`: en un registro JSON la clave viene pegada a un `\n` escrito, y ahí no hay borde de palabra.
const CLAVES = [
  [PEM, T],
  [/(?:\b|(?<=\\[nrt]))(?:gh[pousr]_|github_pat_|sk-|sk_live_|sk_test_|rk_live_|whsec_|sb_secret_|xox[abprs]-|glpat-|npm_(?=[A-Za-z0-9]{36})|AIza|AKIA|ASIA)[A-Za-z0-9_-]{12,}/gu, T],
  [/(?:\b|(?<=\\[nrt]))eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/gu, T],
  // Base de datos: la contraseña puede traer una barra o una arroba sin codificar.
  [/((?:\b|(?<=\\[nrt]))(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:/@]*:)[^\s"'<>]+(?=@)/giu, `$1${T}`],
  [/(:\/\/[^\s:/@]*:)[^\s/"'<>]+(?=@)/gu, `$1${T}`],
  // XML: <password>…</password> y <add key="ApiKey" value="…"/>.
  [/(<[\w.-]{0,40}(?:password|passphrase|secret|token|api-?key)>)(?![<[$])[^<\n]{6,}(?=<\/)/giu, `$1${T}`],
  [/(\bkey="[^"\n]{0,60}(?:password|secret|token|api-?key)[^"\n]{0,60}"\s+value=")(?![[$])[^"\n]{6,}/giu, `$1${T}`],
  // Azure: la firma de un enlace compartido.
  [/([?&]sig=)[\w%+/=-]{16,}/gu, `$1${T}`],
  [/((?:\b|(?<=\\[nrt]))Bearer\s+)[\w.~+/-]{12,}=*/giu, `$1${T}`],
  // Opciones: --password X, y -Password X de PowerShell.
  [/((?:^|[\s"'])--?(?:[\w-]{1,30}-)?(?:password|passphrase|pass|token|secret|api-key)(?:["']\s*,\s*|["']?\s+|=)(["']))(?![<[$]|--[a-z])(?:(?!\2)[^\n]){6,}/gimu, `$1${T}`],
  [/((?:^|[\s"'])--(?:[\w-]{1,30}-)?(?:password|passphrase|pass|token|secret|api-key)(?:["']\s*,\s*|["']?\s+|=)["']?)(?![-<[$])[^\s"'`]{6,}/gimu, `$1${T}`],
  [/((?:^|\s)-(?:password|passphrase|pass|token|secret|api-?key)[ \t]+)(?![-<[$(])(?=[^\s"'`]{0,80}\d)[^\s"'`]{6,}/gimu, `$1${T}`],
  // Llamadas: define('DB_PASSWORD', '…'), headers.set('x-api-key', '…').
  [/((?:define|set|append|add|header|\w{1,20}Item|\w{1,20}Header)\(\s*["'][^"'\n]{0,60}(?:password|passwd|passphrase|secret|token|api[_-]?key)[^"'\n]{0,40}["']\s*,\s*["'])(?![[$<])[^"'\n]{6,}/giu, `$1${T}`],
  // Directivas: #define API_KEY "…", ENV API_KEY …, setx API_KEY ….
  [/((?:^|\s)(?:#define|ENV|ARG|setx)[ \t]+\w{0,40}(?:password|passwd|passphrase|secret|token|api[_-]?key)\w{0,40}[ \t]+["']?)(?![\d.,_]+(?:\s|$)|[[$<(])[^\s"'][^"'\n]{4,}[^\s"']/gimu, `$1${T}`],
  // Pares: {"name": "API_KEY", "value": "…"}, también en YAML.
  [/(\b(?:name|key)["']?\s*[:=]\s*["']?[\w.-]{0,40}(?:password|passwd|passphrase|secret|token|api[_-]?key)[\w.-]{0,40}["']?\s*,?\s*["']?value["']?\s*[:=]\s*["']?)(?![[$<{])[^\s"',}]{6,}/giu, `$1${T}`],
  // SQL: PASSWORD '…' e IDENTIFIED BY '…'.
  [/((?:\b|(?<=\\[nrt]))(?:password|identified\s+by(?:\s+password)?)\s+')(?![[$<])[^'\n]{6,}/giu, `$1${T}`],
  // El valor por defecto de una variable de entorno que guarda una clave.
  [/((?:\b|(?<=\\[nrt]))(?:process\.env|environ|getenv)\b[^\n,|?]{0,40}?(?:key|secret|token|pass|pwd)[^\n,|?]{0,20}(?:\|\||\?\?|,)\s*["'])[^"'\n]{6,}/giu, `$1${T}`],
  // El mismo caso sin variable de entorno: `config.token ?? "…"`, o el `or` de Python.
  [/((?:key|secret|token|password|pass|pwd)[\w$.]{0,40}["'\])!]{0,4}\s{0,9}(?:\|\||\?\?|\bor\b)\s{0,9}["'])[^"'\n]{6,}/giu, `$1${T}`],
  [/((?:\b|(?<=\\[nrt]))Authorization["']?\s*[:=]\s*["']?Basic\s+)[\w+/=-]{6,}/giu, `$1${T}`],
];
// Clave con nombre: `clave = valor`, con tipo en el medio (sin cifras, para no tomar una clave por un tipo), `:=`, `=>` o comparada con un texto; el nombre puede venir entre corchetes. Entre comillas se tapa hasta el cierre; suelta, hasta el espacio (acá sólo se toma el comienzo: leerla entera en cada intento es lentísimo en un JSON de una sola línea).
const CON_NOMBRE = /((?:api[ _-]?key|secret(?:[ _-]access)?[ _-]key|secret|passw(?:or)?d|contrase[ñn]a|passphrase|_pass(?![a-z])|(?:db|sql|smtp|mail|ftp|ssh|proxy|user|admin|root|login|client|server|app|api|my)(?:pass|pwd)(?![a-z])|(?:\b|(?<=\\[nrt]))pass(?=\\?["']?\]?\s*(?:[!=]==?|:=|=>|[:=])\s*(?:\\?["']|(?!\d[\d.,]*[a-z]{0,3}(?![^\s,;]))(?=[^\s"'\\]{0,80}[a-z])(?=[^\s"'\\]{0,80}\d)[^\s"'\\]{6}))|(?:\b|_|(?<=\\[nrt]))pwd(?=\\?["']?\]?\s*(?:[!=]==?|:=|=>|[:=])\s*\\?["']?[^\s/~"'$\\=])|token|(?:private|encryption|signing|access|account|master)[ _-]?key)([\w-]{0,40})(?:\\?["'][ \t]*\]|\\?["']?)(?:[ \t]*:[ \t]*(?:&(?:'\w+[ \t]+)?(?:mut[ \t]+)?)?[A-Za-z_][A-Za-z_<>[\].?!]*(?:[ \t]*\|[ \t]*[A-Za-z_<>[\].?!]+)*(?=[ \t]*=)|\[\d*\](?=[ \t]*=)|[ \t]+\*?[A-Za-z_][\w.]*(?=[ \t]*=[ \t]*["']))?[ \t]*(?:[!=]==?(?=[ \t]*["'])|:=|=>|[:=])[ \t]*)(?:(\\?(?:(?:"""|''')\s*|["']))((?:(?!\3)(?:\\[^\n]|[^\n\\]))+)|([^\s"'\\]\S{5}))/giu;
/** Lo que parece clave y no es: ya tapado, una llamada, un tipo, una variable de entorno o una cantidad de tokens. */
const INOCENTE = /^(?:\[clave|[A-Za-z_$][\w$.]*\([^\n]*\)|(?:string|number|boolean|object|function|null|undefined|true|false)(?=[\s,;)|\]?]|$)|process\.env|os\.environ|(?:Promise|Array|Record|Map|Set)<|[A-Za-z_$][\w$.]*\.length(?!\w)|(?:env|credentials|response|res|results?|options|opts|settings|usage|input|args|req|request|body|user|session|form|data|config|ctx|this|props|params|import\.meta)\.[A-Za-z_$][\w$.]*(?=[\s,;)}|\]?&]|$)|[a-z][A-Za-z_$.]*(?:Token|Key|Secret|Password|\.value)(?=[;,)]))/u;
/** Entre comillas no es una llamada: es texto, y puede ser la clave. */
const LLAMADA = /^[A-Za-z_$][\w$.]*\([^\n]*\)/u;
// «Unexpected token: archivo.js»: habla de un token, salvo que lo que sigue tenga forma de clave.
const HABLA = /(?:unexpected|invalid|missing) $/iu;
const FORMA = /^(?=\D*\d)(?!.*\.[a-z]{1,4}$)[\w.+/=-]{10,}$/u;
/** Si es una clave con nombre, lo que va en su lugar; si es inocente, null. */
function reemplazo(t, { 1: antes, 2: cola, 3: comilla, 4: dentro, index: pos }) {
  const valor = dentro ?? /^\S*/u.exec(t.slice(pos + antes.length, pos + antes.length + 300))[0];
  if (valor.length < 6 || (/^token/iu.test(antes) && HABLA.test(t.slice(Math.max(0, pos - 12), pos)) && !FORMA.test(valor)) || /(?:Error|Exception)$/u.test(cola) || (/tokens\W*$/iu.test(antes) && /^[\p{L}.,;]+$/u.test(valor)) || (INOCENTE.test(dentro ?? t.slice(pos + antes.length, pos + antes.length + 300)) && !LLAMADA.test(dentro ?? '')) || (/^(?:s|_?count|_?limit)$/iu.test(cola) && /^[\d.,_]+$/u.test(valor)) || (/^token/iu.test(antes) && /^(?:s|_?count|_?limit)$/iu.test(cola) && /^\d[\d._]*[,;)}\]]/u.test(valor))) return null;
  return `${antes}${comilla ?? ''}${T}`;
}
const ESPACIO = /\s/gu;
function taparConNombre(t) {
  let [s, hecho] = ['', 0];
  CON_NOMBRE.lastIndex = 0;
  for (let m = CON_NOMBRE.exec(t); m; m = CON_NOMBRE.exec(t)) {
    const r = reemplazo(t, m);
    // Un valor suelto llega hasta el espacio: si es inocente, lo que trae pegado (`null,"password":"…"`) se mira igual.
    if (r === null) { if (m[5] !== undefined) CON_NOMBRE.lastIndex = m.index + m[1].length; continue; }
    if (m[5] !== undefined) { ESPACIO.lastIndex = CON_NOMBRE.lastIndex; CON_NOMBRE.lastIndex = ESPACIO.exec(t)?.index ?? t.length; }
    s += t.slice(hecho, m.index) + r;
    hecho = CON_NOMBRE.lastIndex;
  }
  return s + t.slice(hecho);
}
const ERROR = /^\s*(?:not ok\b|[✖✗×●]\s|E\s{2,}|--- FAIL|\(?FAIL(?:ED)?\b|[1-9]\d* fail\b)|npm ERR!|(?<![\p{L}\p{N}_/\\-])(?:errors?|exceptions?|errores|fatal|panic(?:ked)?|traceback|failed|failing|failures?|segmentation fault|fallas?|falló)(?![\p{L}\p{N}_]|[./\\-]\w)/iu;
// Con mayúsculas exactas, para no confundir `src/error.test.ts` con un error.
const TIPO = /(?<![\w/\\-])(?:\w*(?:Error|Exception)|[A-Z\d_]+_(?:ERROR|EXCEPTION))\b(?![./\\-]\w)/u;
const COMPILADOR = /^\S+\.\w+:\d+(?::\d+)?: (?!warning|note|aviso)\S/iu;
const EN_CERO = /\b(?:0|no|sin) (?:errors?|errores|failed|failing|failures?|fallas)\b|\b(?:fail(?:ed|ing|ures?)?|errors?|errores|fallas?)[ :=]+0(?=\s*(?:$|[,;|)·]))/giu;
const PASA = /^\s*(?:[✔✓√]\s|ok \d+\b|PASS\b|--- PASS|\(pass\)\s)/u;
const esError = (l, fallo) => { if (PASA.test(l)) return false; const t = l.replace(EN_CERO, ''); return ERROR.test(t) || TIPO.test(t) || (fallo && COMPILADOR.test(t)); };
const SIGUE = /^(?:\s+\S|\d+\s+\||goroutine \d|Caused by|\^)/u;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'gu');

// Al final, lo que ninguna regla reconoció: un nombre de clave y, muy cerca, un texto entero con forma de clave (letras y cifras, sin espacios ni extensión de archivo).
const CERCA = /((?:password|passwd|passphrase|secret|token(?!s|_?count|_?limit)|api[_-]?key)[\w-]{0,40}\\?["'\]]{0,2}[ \t,:=&*?!<>)[\]\w.|\\]{0,40}?["'])(?=[^"'\s]{0,200}\d)(?=[^"'\s]{0,200}[a-z])(?![[./~<$]|[^"'\s]{0,200}\.[a-z]{1,4}["'])[^"'\s]{8,}(?=["'])/giu;
export const tapar = (texto) => taparConNombre(CLAVES.reduce((t, [re, por]) => t.replace(re, por), texto.replace(ANSI, ''))).replace(CERCA, `$1${T}`);

/** Lo que hay que mostrar de una salida. `recortado`: un error, o parte de su traza, no entró en el tope. */
export function resumir(texto, tope = 2000, fallo = false) {
  const lineas = texto.replace(/\r\n?/gu, '\n').trimEnd().split('\n');
  if (lineas.length <= CORTA && texto.length <= tope) return { texto: lineas.join('\n'), total: lineas.length, recortado: false };
  let recortado = false;
  const corta = (i) => {
    if (lineas[i].length <= ANCHO) return lineas[i];
    const visto = lineas[i].slice(0, ANCHO);
    if (!esError(visto, fallo) && esError(lineas[i], fallo)) recortado = true; // el error quedó en lo que no se muestra
    return `${visto}…`;
  };
  const elegidas = new Map();
  let usado = 0;
  // Falló y nada dice «error»: la causa suele estar en la cola, así que se muestra más.
  const final = fallo && !lineas.some((l) => esError(l, true)) ? TRAZA : FINAL;
  // La mitad del tope es para el final, desde la última línea hacia arriba y sin partirlas.
  let inicioFinal = lineas.length;
  while (inicioFinal > Math.max(0, lineas.length - final) && (inicioFinal === lineas.length || usado + corta(inicioFinal - 1).length < tope / 2)) {
    inicioFinal--;
    elegidas.set(inicioFinal, corta(inicioFinal));
    usado += corta(inicioFinal).length + 1;
  }
  // Lo que sigue a un error: su traza, aunque haya líneas vacías en el medio, salvo que ya empiece otro error.
  const sigue = (i) => {
    let j = i + 1;
    while (j < inicioFinal && lineas[j].trim() === '') j++;
    return j < inicioFinal && SIGUE.test(lineas[j]) && (j === i + 1 || !esError(lineas[j], fallo)) ? j : 0;
  };
  // ESLint pone el archivo arriba, sin sangría, y debajo los errores.
  const archivoDe = (i) => { let j = i; if (/^\s+\d+:\d+\s/u.test(lineas[i])) while (j > 0 && /^(?:\s|$)/u.test(lineas[j])) j--; return j; };
  const vistas = new Map();
  for (let i = 0; i < inicioFinal; i++) {
    if (!esError(lineas[i], fallo)) continue;
    const archivo = archivoDe(i);
    const mensaje = i;
    const bloque = [i];
    for (let j = sigue(i); j > 0 && bloque.length < TRAZA; j = sigue(i)) { while (i < j) bloque.push(++i); }
    // Python cierra la traza con la causa, sin sangría («subprocess.TimeoutExpired: …»): va segunda, para que entre aunque la traza no.
    if (lineas[mensaje].startsWith('Traceback (most recent call last)')) {
      let fin = i;
      for (let j = sigue(fin); j > 0; j = sigue(fin)) fin = j;
      if (fin > i) recortado = true;
      if (fin + 1 < inicioFinal && lineas[fin + 1].trim() !== '') { bloque.splice(1, 0, fin + 1); i = fin + 1; }
    }
    // Repetido es el mismo error con la misma traza: dos `Traceback` empiezan igual y son fallas distintas.
    const clave = [lineas[archivo], ...bloque.map((j) => lineas[j].trim())].join('\n');
    if (vistas.has(clave)) { vistas.get(clave).n += 1; continue; }
    vistas.set(clave, { i: mensaje, n: 1 });
    if (sigue(i) > 0) recortado = true; // la traza siguió después de TRAZA líneas
    if (archivo !== mensaje && !elegidas.has(archivo)) bloque.unshift(archivo);
    // Si la traza no entra, entra al menos el mensaje.
    for (const j of bloque) {
      if (usado + corta(j).length + 1 > tope) { recortado = true; break; }
      usado += corta(j).length + 1;
      elegidas.set(j, corta(j));
    }
  }
  for (const { i, n } of vistas.values()) if (n > 1 && elegidas.has(i)) elegidas.set(i, `${elegidas.get(i)}  ×${n}`);
  const partes = [];
  let previa = -1;
  for (const i of [...elegidas.keys()].sort((a, b) => a - b)) {
    if (i > previa + 1) partes.push(`… ${i - previa - 1} líneas`);
    partes.push(elegidas.get(i));
    previa = i;
  }
  return { texto: partes.join('\n'), total: lineas.length, recortado };
}

/** npm y npx son `.cmd` en Windows y sin shell no arrancan: se corre su script con node. */
export function ejecutable(comando, args, { existe = existsSync, node = process.execPath } = {}) {
  if (comando !== 'npm' && comando !== 'npx') return [comando, args];
  const base = dirname(node);
  const cli = [join(base, 'node_modules'), join(base, '..', 'lib', 'node_modules')].map((d) => join(d, 'npm', 'bin', `${comando}-cli.js`)).find(existe);
  return cli ? [node, [cli, ...args]] : [comando, args];
}

function guardar(texto, comando) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, '.gitignore'), '*\n');
  const nombre = `${new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 23)}-${process.pid}-${basename(comando).replace(/[^\w-]+/gu, '_')}.txt`;
  writeFileSync(join(DIR, nombre), texto);
  const propias = readdirSync(DIR).filter((f) => /^\d{4}-\d\d-\d\dT[\d-]+-[\w-]+\.txt$/u.test(f)).sort();
  // En Windows una salida vieja puede estar abierta en otro programa: se borra la próxima vez.
  for (const f of propias.slice(0, -QUEDAN)) try { rmSync(join(DIR, f), { force: true }); } catch { /* sigue */ }
  return `${DIR}/${nombre}`;
}

export function main(argv, { lanzar = spawnSync, escribir = (s) => process.stdout.write(s), avisar = (s) => process.stderr.write(s) } = {}) {
  const corte = argv.indexOf('--');
  const antes = argv.slice(0, Math.max(corte, 0));
  const [comando, ...args] = corte < 0 ? [] : argv.slice(corte + 1);
  const tope = antes.length === 0 ? 2000 : Number(antes[1]);
  if (!comando || (antes.length > 0 && (antes.length !== 2 || antes[0] !== '--tope')) || !(tope >= 500 && tope <= 20000)) { avisar(`${USAGE}\n`); return 2; }
  const r = lanzar(...ejecutable(comando, args), { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.error && r.status === null && !r.stdout && r.error.code !== 'ENOBUFS') { avisar(`no se pudo correr ${comando}: ${r.error.code}. ${/^np[mx]$/u.test(comando) ? 'No está su script junto a node' : 'Sin shell sólo arranca un programa real; npm y npx sí andan'}\n`); return 127; }
  // Al final va lo que decide: el resumen de stdout si salió bien, stderr si falló.
  const [a, b] = r.status === 0 ? [r.stderr, r.stdout] : [r.stdout, r.stderr];
  const texto = tapar(`${a}${a && !a.endsWith('\n') ? '\n' : ''}${b}`);
  const s = resumir(texto, tope, r.status !== 0);
  const donde = () => { try { return `${r.error?.code === 'ENOBUFS' ? 'incompleta, pasó los 256 MB,' : 'completa'} en ${guardar(texto, comando)}`; } catch (e) { return `no se pudo guardar la completa (${e.code})`; } };
  const cabeza = `${r.status === null ? `cortado por ${r.signal}` : `salida ${r.status}`} · ${texto.trim() === '' ? 'sin salida' : `${s.total} ${s.total === 1 ? 'línea' : 'líneas'}`}`;
  const entera = s.total <= CORTA && texto.length <= tope;
  escribir(`${cabeza}${entera ? '' : ` · ${donde()}${s.recortado ? ' · hay errores o trazas que no entraron: leelo por rango' : ''}`}\n${s.texto && `${s.texto}\n`}`);
  return r.status ?? 1;
}

if (process.argv[1]?.endsWith('salida-corta.mjs')) process.exitCode = main(process.argv.slice(2));
