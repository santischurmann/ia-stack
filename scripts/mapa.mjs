#!/usr/bin/env node
// mapa.mjs — encontrar algo en el proyecto sin abrir archivos: contesta con `archivo:línea` y nada más.
//
// Usage: node scripts/mapa.mjs [zonas]                 # carpetas, lo más tocado en 90 días y qué no abrir (≤3.000 caracteres)
//        node scripts/mapa.mjs donde <términos...>     # por nombre, definición y texto; lo mejor arriba
//        node scripts/mapa.mjs simbolo <nombre>        # dónde se define y quién lo usa
//        node scripts/mapa.mjs texto <literal>         # texto exacto, sin expresiones regulares
//        node scripts/mapa.mjs esquema <archivo>       # funciones, títulos o claves; Word, PowerPoint, Excel y PDF
//        node scripts/mapa.mjs leer <docx|pptx> <a-b>  # sólo esos párrafos o diapositivas
//
// POR QUE EXISTE. Lo más caro de una sesión es lo que se lee y se vuelve a pagar en cada turno. Las búsquedas dan 8
// resultados de 160 caracteres como máximo y dicen cuántos quedaron afuera (`donde`: la mejor línea de cada archivo). Todo se calcula en el momento sobre lo que
// git sigue o seguiría: no hay índice que mantener ni que pueda quedar viejo.
//
// LIMITES HONESTOS. Reconoce definiciones por la forma de la línea (JS, TS, Python, Go, Rust, Java, C#, Kotlin y SQL), no compila: una
// definición rara puede salir como uso o faltar en `esquema`. No
// busca en generados, de terceros, registros, binarios ni archivos de claves; en los de más de 100 KB sí. De un PDF sólo cuenta páginas; de Word y PowerPoint no muestra encabezados, imágenes, notas, comentarios, SmartArt ni gráficos (de los cuatro últimos, avisa). Exit: 0 · 1 no se pudo · 2 uso.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { leerZip } from './auditoria/contenedores.mjs';
import { PEM, tapar } from './salida-corta.mjs';

const [MAXIMO, ANCHO, TOPE_ZONAS, CLAVES_JSON] = [8, 160, 3000, 40];
export const PRIVADO = /(?:^|\/)(?:\.env(?!\.(?:example|sample|template)$)[^/]*|[^/]*\.(?:pem|key|p12|pfx|env)|\.(?:npmrc|netrc|pgpass)|secrets?\.(?:ya?ml|json|toml|txt)|credentials?(?:\.(?:json|ya?ml|toml|ini|txt|csv|xml|properties))?|id_(?:rsa|ed25519|ecdsa))$/iu;
const DEFINE = String.raw`(?:function\*?|class|interface|type|enum|def|fn|func|fun|struct|trait|module|const|let|var|val|record|object)(?:\s*\((?=[^)]*\)\s*[\p{L}_])[^)]*\))?`; // el paréntesis es el receptor de Go
const ANTES = String.raw`(?:export\s+|default\s+|async\s+|public\s+|private\s+|protected\s+|static\s+|abstract\s+|final\s+|partial\s+|sealed\s+|data\s+|open\s+|internal\s+|suspend\s+|pub(?:\([^)]*\))?\s+)*`;
const SQL = String.raw`^\s*create\s+(?:or\s+replace\s+)?(?:(?:temp|temporary|unique|materialized)\s+)*(?:table|function|view|procedure|trigger|type|index)\s+(?:if\s+not\s+exists\s+)?(?:["[\x60]?[\p{L}\p{N}_$]+["\]\x60]?\.)?["[\x60]?`;
const DEFINICION = new RegExp(`^${ANTES}${DEFINE}\\s+[\\p{L}_$]`, 'u');
const DEFINE_SQL = new RegExp(`${SQL}[\\p{L}_]`, 'iu');
// Métodos y funciones anidadas, sólo para `esquema`: con sangría y sin confundirlos con un `if (…) {`.
const METODO = /^\s+(?:(?:async|static|public|private|protected|pub(?:\([^)]*\))?|get|set|suspend)\s+)*(?:(?:def|function|fn|func|fun)\s+[\p{L}_$]|(?!(?:if|for|while|switch|catch|function|return|with)\b)#?[\p{L}_$][\p{L}\p{N}_$]*(?:<[^>]*>)?\([^()]*\)\s*(?::[^{]+)?\{|(?:const|let|var)\s+[\p{L}_$][\p{L}\p{N}_$]*\s*=\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*(?::[^=]+)?=>|[\p{L}_$][\p{L}\p{N}_$]*\s*=>))/u;
// Java, C# y C++ sin modificador (`void suma() {`), y propiedad de clase con flecha (`alTocar = () => {`).
const TIPO_Y_NOMBRE = /^\s+(?!(?:return|new|await|else|throw|if|for|while|switch|match|case|go|defer|catch|do|try|yield|typeof)\b)[\p{L}_$][\p{L}\p{N}_$<>[\],.?]*\s+[\p{L}_$][\p{L}\p{N}_$]*\s*\([^()]*\)\s*(?:throws\s[^{]+)?\{/u;
const PROPIEDAD = /^\s+(?:(?:static|public|private|protected|readonly)\s+)*#?[\p{L}_$][\p{L}\p{N}_$]*\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^()]*\)\s*(?::[^=]+)?|[\p{L}_$][\p{L}\p{N}_$]*\s*)=>/u;
const TIPO_ADENTRO = new RegExp(`^\\s+${ANTES}(?:class|interface|enum|struct|trait|record)\\s+[\\p{L}_$][\\p{L}\\p{N}_$]*\\s*(?:[<({:]|extends\\b|implements\\b|$)`, 'u');
const ABRE = /^\s+(?:(?:async|static|get|set)\s+)*(?!(?:if|for|while|switch|catch|function|return|with)\b)#?[\p{L}_$][\p{L}\p{N}_$]*(?:<[^>]*>)?(?=\()/u;
const MODIFICADO = String.raw`(?:(?:public|private|protected|internal|static|override|virtual|abstract|final|async|synchronized)\s+)+(?:[\p{L}\p{N}_$<>[\],.?]+\s+){0,4}`;
const CON_TIPO = new RegExp(`^\\s+${MODIFICADO}[\\p{L}_$][\\p{L}\\p{N}_$]*(?:<[^>]*>)?\\s*\\(`, 'u');
/** Un método cuyos parámetros traen paréntesis o siguen en otras líneas: `nombre(…) {`. */
function metodoLargo(l, i) {
  const m = ABRE.exec(l[i]);
  if (!m) return false;
  const t = l.slice(i, i + 30).join('\n').slice(m[0].length);
  let abiertos = 0;
  for (const x of t.matchAll(/[()]/gu)) {
    abiertos += x[0] === '(' ? 1 : -1;
    if (abiertos === 0) return /^\s*(?::[^{;\n]+)?\{/u.test(t.slice(x.index + 1));
  }
  return false;
}
const ENORME = 'más de 100 KB';
const AVISO = Symbol('aviso');
const falla = (texto) => Object.assign(new Error(texto), { [AVISO]: true });
let [privados, ilegibles, anidados] = [0, 0, 0]; // lo que la última búsqueda no abrió
const plural = (n, uno, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`;

/** Por qué no conviene abrir un archivo, o null. */
export function noAbrir(ruta, bytes) {
  if (/(?:^|\/)(?:node_modules|vendor|third_party|\.venv)\//u.test(ruta)) return 'de terceros';
  if (/(?:^|\/)(?:dist|build|out|coverage|\.next|graphify-out)\/|\.min\.\w+$|\.map$|(?:^|\/)(?:package-lock\.json|[\w-]+-lock\.yaml|\w+\.lock)$/u.test(ruta)) return 'generado';
  if (/\.log$/iu.test(ruta)) return 'registro';
  if (/\.(?:png|jpe?g|gif|webp|ico|mp[34]|mov|zip|gz|7z|pdf|docx|pptx|xlsx|exe|dll|woff2?|ttf|sqlite|db)$/iu.test(ruta)) return bytes > 1024 * 1024 ? 'binario' : 'binario chico';
  return bytes > 100 * 1024 ? ENORME : null;
}

function git(...args) {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw falla(`no es un repo git, o git no lo pudo leer: ${(r.error?.message ?? r.stderr).split('\n')[0]}`);
  return r.stdout;
}

/** Lo que git sigue o seguiría, con su motivo para no abrirlo. Un archivo borrado sin commitear se salta. */
export function archivos() {
  process.chdir(git('rev-parse', '--show-toplevel').trim()); // desde una subcarpeta también se busca en todo
  const todos = [...new Set(git('ls-files', '-coz', '--exclude-standard').split('\0'))].filter(Boolean);
  const abiertos = todos.filter((r) => !PRIVADO.test(r));
  privados = todos.length - abiertos.length;
  anidados = 0;
  return abiertos.flatMap((ruta) => {
    const e = statSync(ruta, { throwIfNoEntry: false });
    if (e?.isDirectory()) anidados++; // un submódulo o un repo anidado: git lo da como una sola carpeta
    return e?.isFile() ? [{ ruta, bytes: e.size, motivo: noAbrir(ruta, e.size) }] : [];
  });
}

/** El texto de un archivo, también si PowerShell lo guardó en UTF-16 o en ANSI. */
export function leerTexto(ruta) {
  const b = readFileSync(ruta);
  const t = b.toString(b[0] === 0xff && b[1] === 0xfe ? 'utf16le' : 'utf8').replace(/^\uFEFF/u, '');
  // ANSI: hay bytes que no son UTF-8 y ninguna tilde que sí lo sea. Con las dos cosas, es UTF-8 con un byte roto.
  return t.includes('\uFFFD') && !/[^\0-\x7F\uFFFD]/u.test(t) ? new TextDecoder('windows-1252').decode(b) : t;
}

function* lineas() {
  ilegibles = 0;
  for (const { ruta, motivo, bytes } of archivos()) {
    if (motivo && motivo !== ENORME) continue; // enorme no se abre entero, pero buscar adentro no gasta
    if (bytes > 64 * 1024 * 1024) { ilegibles++; continue; }
    let crudo;
    try { crudo = leerTexto(ruta); } catch { ilegibles++; continue; } // tomado por otro programa o sin permiso
    if (crudo.includes('\0')) { ilegibles++; continue; }
    const t = taparPem(crudo);
    for (const [i, l] of t.split(/\r?\n/u).entries()) yield { ruta, n: i + 1, l };
  }
}

const repos = () => (anidados > 0 ? ` y ${anidados} ${anidados === 1 ? 'repo anidado' : 'repos anidados'} sin mirar` : '');
const sinLeer = () => `${plural(archivos().filter((a) => a.motivo && a.motivo !== ENORME).length + privados + ilegibles, 'archivo')} sin leer (generados, de terceros, registros, binarios o con claves)${repos()}`;

/** Con resultados: lo que pudo quedar afuera. Un lock, un minificado o una imagen no es texto donde falte algo. */
function aviso() {
  const n = archivos().filter((a) => (['generado', 'de terceros', 'registro'].includes(a.motivo) || /\.(?:docx|pptx|xlsx|pdf)$/iu.test(a.ruta)) && !/[.-]lock\b|\.min\.\w+$|\.map$/u.test(a.ruta)).length + privados + ilegibles;
  return n + anidados > 0 ? [`Puede haber más: ${plural(n, 'archivo')} sin leer (generados, de terceros, registros, Office, PDF, ilegibles o con claves)${repos()}.`] : [];
}

/** La línea recortada alrededor de lo que se buscó, con «…» donde se cortó. */
function recorte(l, buscados) {
  const t = tapar(l.trim());
  const en = Math.max(0, ...buscados.map((b) => t.toLowerCase().indexOf(b.toLowerCase())));
  const desde = en + 40 < ANCHO ? 0 : en - 60;
  return `${desde > 0 ? '…' : ''}${t.slice(desde, desde + ANCHO)}${desde + ANCHO < t.length ? '…' : ''}`;
}

const cortar = (t) => (t.length > ANCHO ? `${t.slice(0, ANCHO)}…` : t);

/** Los archivos de lo que no entró, con cuántas veces. */
function restantes(lista) {
  const m = new Map();
  for (const { ruta } of lista) m.set(ruta, (m.get(ruta) ?? 0) + 1);
  const s = [...m].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} (${n})`);
  return `${s.slice(0, 10).join(', ')}${s.length > 10 ? ` y ${plural(s.length - 10, 'archivo')} más` : ''}`;
}

/** porArchivo: true reparte lo que falta por archivo; null dice que cada resultado ya es un archivo. */
function mostrar(lista, buscados, porArchivo = false) {
  if (lista.length === 0) return `Sin resultados. No prueba que no exista: probá otro nombre, o \`texto\` con una parte. Hay ${sinLeer()}.`;
  const s = lista.slice(0, MAXIMO).map((x) => `${x.ruta}${x.n ? `:${x.n}` : ''}${x.que ? ` ${x.que}` : ''} · ${recorte(x.l, buscados)}${x.otras > 0 ? ` (+${x.otras} en este archivo)` : ''}`);
  if (lista.length > MAXIMO) s.push(`… ${porArchivo === null ? plural(lista.length - MAXIMO, 'archivo') : lista.length - MAXIMO} más: ${porArchivo ? restantes(lista.slice(MAXIMO)) : 'afiná la búsqueda'}`);
  return [...s, ...(porArchivo === true ? [] : aviso())].join('\n');
}

function simbolo([nombre]) {
  const n = nombre.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const borde = String.raw`(?![\p{L}\p{N}_$])`;
  const usa = new RegExp(`(?<![\\p{L}\\p{N}_$])${n}${borde}`, 'u');
  const define = new RegExp(`^\\s*${ANTES}${DEFINE}\\s+${n}${borde}|^\\s*${MODIFICADO}${n}(?:<[^>]*>)?\\s*\\(|^\\s*${ANTES}(?:(?!(?:return|new|await|else|throw|if|for|while|switch|match|case|go|defer)\\b)[\\p{L}\\p{N}_$<>[\\],.?]+\\s+)?${n}(?:<[^>]*>)?\\s*\\([^()]*\\)\\s*(?::[^{]+|throws\\s[^{]+)?\\{`, 'u');
  const defineSql = new RegExp(`${SQL}${n}${borde}`, 'iu');
  const todos = [...lineas()].filter((x) => usa.test(x.l)).map((x) => ({ ...x, que: define.test(x.l) || defineSql.test(x.l) ? 'define' : 'usa' }));
  const s = mostrar(todos.sort((a, b) => (a.que === b.que ? 0 : a.que === 'define' ? -1 : 1)), [nombre], true);
  return todos.length > 0 && todos[0].que !== 'define' ? `${s}\nNo vi la definición: puede ser una de las de arriba, o estar en lo que no abrí: ${sinLeer()}` : [s, ...(todos.length > 0 ? aviso() : [])].join('\n');
}

function donde(args) {
  const terminos = args.flatMap((a) => a.split(/\s+/u)).filter(Boolean);
  const buscados = terminos.map((t) => t.toLowerCase());
  const cuantos = (t) => buscados.filter((b) => t.toLowerCase().includes(b)).length;
  const mejor = new Map(archivos().filter((a) => cuantos(a.ruta) > 0).map((a) => [a.ruta, { ruta: a.ruta, l: a.motivo?.startsWith('binario') && /\.(?:docx|pptx|xlsx|pdf)$/iu.test(a.ruta) ? 'no busco adentro: usá `esquema`' : a.motivo && a.motivo !== ENORME ? `no se lee: ${a.motivo}` : 'coincide el nombre', puntos: cuantos(a.ruta) * 4 }]));
  const veces = new Map();
  for (const x of lineas()) {
    const enLinea = cuantos(x.l);
    if (enLinea > 0) veces.set(x.ruta, (veces.get(x.ruta) ?? 0) + 1);
    const enRuta = cuantos(x.ruta);
    if (enLinea + enRuta === 0) continue;
    const puntos = enRuta * 4 + enLinea * (DEFINICION.test(x.l) || DEFINE_SQL.test(x.l) || /^#+ /u.test(x.l) ? 3 : 1);
    if (puntos > (mejor.get(x.ruta)?.puntos ?? 0)) mejor.set(x.ruta, { ...x, puntos });
  }
  for (const m of mejor.values()) m.otras = (veces.get(m.ruta) ?? 0) - (m.n && cuantos(m.l) > 0 ? 1 : 0);
  return mostrar([...mejor.values()].sort((a, b) => b.puntos - a.puntos), terminos, null);
}

function zonas() {
  const todos = archivos();
  const carpetas = new Map();
  for (const { ruta } of todos) { const c = ruta.includes('/') ? `${ruta.split('/')[0]}/` : './'; carpetas.set(c, (carpetas.get(c) ?? 0) + 1); }
  const toques = new Map();
  const vivos = new Set(todos.filter((a) => !a.motivo || a.motivo === ENORME).map((a) => a.ruta));
  const log = spawnSync('git', ['log', '--since=90.days', '--name-only', '--format=', '-z'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).stdout;
  for (const r of log.split(/[\0\n]/u)) if (vivos.has(r)) toques.set(r, (toques.get(r) ?? 0) + 1);
  const mayores = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  const cerrados = todos.filter((a) => a.motivo && a.motivo !== 'binario chico').sort((a, b) => b.bytes - a.bytes);
  const s = ['CARPETAS', ...mayores(carpetas, 20).map(([c, n]) => `${c}  ${plural(n, 'archivo')}`), ...(carpetas.size > 20 ? [`… ${carpetas.size - 20} carpetas más`] : []), ...(anidados > 0 ? [repos().slice(3)] : []),
    'MÁS TOCADO EN 90 DÍAS', ...mayores(toques, 12).map(([r, n]) => `${r} (${n})`),
    'NO ABRIR ENTERO', ...cerrados.slice(0, 12).map((a) => `${a.ruta} · ${a.motivo}`), ...(cerrados.length > 12 ? [`… ${cerrados.length - 12} más`] : [])];
  let [n, largo] = [0, 0];
  while (n < s.length && largo + s[n].length + 1 < TOPE_ZONAS - 30) largo += s[n++].length + 1;
  return [...s.slice(0, n), ...(n < s.length ? [`… ${s.length - n} líneas más`] : [])].join('\n');
}

const entidades = (t) => t.trim().replace(/&#(?:x([\da-f]{1,6})|(\d{1,7}));/giu, (e, x, d) => { const n = x ? parseInt(x, 16) : Number(d); return n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : e; }).replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"').replace(/&apos;/gu, "'").replace(/&amp;/gu, '&').replace(/\s*\n\s*/gu, ' ');
/** Sólo lo que Office guarda como texto: medidas, campos y lo borrado con control de cambios quedan afuera. */
const texto = (xml) => entidades([...xml.matchAll(/<[wam]:t(?: [^>]*)?>([^<]*)<|<w:(?:tab|br|cr)\b[^>]*>|<a:br\b[^>]*>/gu)].map((m) => m[1] ?? ' ').join(''));
/** Una clave privada pegada ocupa varios párrafos: se tapa antes de separarlos, sin cambiar cuántos son. */
const taparPem = (t) => t.replace(PEM, (k) => `[clave tapada]${'\n'.repeat(k.split('\n').length - 1)}`);

/** El XML de cada párrafo de Word. Un cuadro de texto trae párrafos adentro de otro, y Fallback lo repite. */
function parrafos(xml) {
  const [todos, abiertos] = [[], []];
  for (const t of xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/gu, '').replace(/<w:p(?: [^>]*)?\/>/gu, '<w:p></w:p>').split(/(<w:p(?: [^>]*)?>|<\/w:p>)/u)) {
    if (/^<w:p[ >]/u.test(t)) { const p = { x: '' }; todos.push(p); abiertos.push(p); } else if (t === '</w:p>') abiertos.pop();
    else if (abiertos.length > 0) abiertos.at(-1).x += t;
  }
  return todos.map((p) => p.x);
}

const AVISO_NOTAS = '(tiene notas, comentarios, SmartArt o gráficos que no se muestran)';
/** Hay SmartArt, gráficos, o texto en las notas o los comentarios; el número de diapositiva y los separadores no cuentan. */
const conNotas = (m) => [...m].some(([k, x]) => /^(?:word|ppt)\/(?:charts\/chart|diagrams\/data)[^/]*\.xml$/u.test(k) || (/^(?:word\/(?:footnotes|endnotes|comments)|ppt\/(?:notesSlides|comments)\/[^/]+)\.xml$/u.test(k) && /<(?:[aw]:t|p:text)(?: [^>]*)?>[^<]*\S/u.test(x.replace(/<a:fld[\s\S]*?<\/a:fld>/gu, ''))));

function office(ruta, tipo) {
  let m;
  try { m = new Map(leerZip(readFileSync(ruta)).map((x) => [x.nombre, x.bytes?.toString('utf8') ?? ''])); } catch { throw falla(`${ruta}: no se pudo abrir como ${tipo}`); }
  const aviso = conNotas(m) ? [AVISO_NOTAS] : [];
  if (tipo === 'docx' && m.get('word/document.xml')) {
    const xmls = parrafos(m.get('word/document.xml'));
    const textos = taparPem(xmls.map(texto).join('\n')).split('\n');
    return { unidad: 'párrafo', aviso, partes: xmls.map((p, i) => ({ t: textos[i], titulo: /<w:pStyle w:val="(?:Heading|T[ií]?tulo|Title)/iu.test(p) })) };
  }
  if (tipo === 'pptx') {
    const laminas = [...m.keys()].flatMap((k) => /^ppt\/slides\/slide(\d+)\.xml$/u.exec(k)?.[1] ?? []).map(Number).sort((a, b) => a - b);
    // El orden que ve la persona está en presentation.xml; el número del archivo sólo dice cuál se creó antes.
    const destino = new Map((m.get('ppt/_rels/presentation.xml.rels') ?? '').match(/<Relationship [^>]*>/gu)?.map((r) => [/ Id="([^"]*)"/u.exec(r)?.[1], Number(/slides\/slide(\d+)\.xml"/u.exec(r)?.[1])]));
    const orden = [...(m.get('ppt/presentation.xml') ?? '').matchAll(/<p:sldId [^>]*r:id="([^"]*)"/gu)].map((x) => destino.get(x[1]));
    // Una lámina borrada puede seguir dentro del archivo: manda la lista, si se entiende entera.
    if (orden.length > 0 && orden.every((n) => laminas.includes(n))) laminas.splice(0, laminas.length, ...orden);
    if (laminas.length > 0) return { unidad: 'diapositiva', aviso, partes: laminas.map((n) => ({ t: taparPem((m.get(`ppt/slides/slide${n}.xml`).match(/<a:p[ >][\s\S]*?<\/a:p>/gu) ?? []).map(texto).filter(Boolean).join('\n')).split('\n').filter(Boolean).join(' / '), titulo: true })) };
  }
  if (tipo === 'xlsx' && m.get('xl/workbook.xml')) return { unidad: 'hoja', aviso, partes: [...m.get('xl/workbook.xml').matchAll(/<sheet [^>]*?name="([^"]*)"/gu)].map((x) => ({ t: entidades(x[1]), titulo: true })) };
  throw falla(`${ruta}: no tiene la forma de un ${tipo}`);
}

function paginas(ruta) {
  const b = readFileSync(ruta);
  let t = b.toString('latin1');
  let faltan = false;
  for (const x of t.matchAll(/\/ObjStm[\s\S]*?stream\r?\n([\s\S]*?)\r?\nendstream/gu)) {
    try { t += inflateSync(Buffer.from(x[1], 'latin1')).toString('latin1'); } catch { faltan = true; /* cifrado o dañado: no suma páginas */ }
  }
  // Un PDF firmado guarda también versiones viejas de cada página: vale el total que declara, si lo declara.
  const total = Math.max(0, ...[...t.matchAll(/\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^<>]*?\/Type\s*\/Pages/gu)].map((x) => Number(x[1] ?? x[2])));
  const n = total || (t.match(/\/Type\s*\/Page(?![a-z])/gu) ?? []).length;
  if (n === 0) throw falla(`${ruta}: no se pudo contar las páginas (cifrado o dañado)`);
  return `${faltan && !total ? 'al menos ' : ''}${plural(n, 'página')}: pedí sólo las que necesites`;
}

function claves(v, ruta = '', nivel = 0) {
  const que = (x) => (x === null ? 'null' : Array.isArray(x) ? `lista (${x.length})` : typeof x === 'object' ? `objeto (${Object.keys(x).length})` : typeof x);
  if (v === null || typeof v !== 'object' || nivel === 2) return [];
  const todas = Object.entries(v);
  const s = todas.slice(0, Array.isArray(v) ? 1 : CLAVES_JSON).flatMap(([k, x]) => [`${tapar(ruta + k)}: ${que(x)}`, ...(Array.isArray(x) ? [] : claves(x, `${ruta}${k}.`, nivel + 1))]);
  return Array.isArray(v) || todas.length <= CLAVES_JSON ? s : [...s, `${ruta}… ${todas.length - CLAVES_JSON} claves más`];
}

function esquema([ruta]) {
  const tipo = /\.(docx|pptx|xlsx|pdf|json)$/iu.exec(ruta)?.[1].toLowerCase();
  if (tipo === 'pdf') return paginas(ruta);
  if (tipo && tipo !== 'json') {
    const { unidad, partes, aviso } = office(ruta, tipo);
    return [plural(partes.length, unidad), ...(partes.length === 0 || partes.some((p) => p.titulo) ? [] : ['sin títulos con estilo: usá `leer` por rango']), ...partes.flatMap((p, i) => (p.titulo ? [`${i + 1} ${cortar(tapar(tipo === 'pptx' ? p.t.split(' / ')[0] : p.t))}`] : [])), ...aviso].join('\n');
  }
  const t = leerTexto(ruta);
  if (tipo === 'json') {
    try { const v = JSON.parse(t); return [...(Array.isArray(v) ? [`lista (${v.length})`] : []), ...claves(v).map((x) => cortar(x))].join('\n') || 'JSON sin claves'; } catch { /* no es JSON válido: se trata como texto */ }
  }
  const l = t.trimEnd().split(/\r?\n/u);
  const nada = tipo === 'json' ? 'no es JSON válido' : 'no reconocí definiciones en este tipo de archivo';
  const md = /\.(?:md|mdx|markdown)$/iu.test(ruta);
  const es = md ? [/^#{1,6} /u] : [DEFINICION, DEFINE_SQL, METODO, CON_TIPO, TIPO_Y_NOMBRE, PROPIEDAD, TIPO_ADENTRO];
  let cerca = null; // la marca que abrió el bloque de código
  const cuenta = (x, i) => {
    const marca = md && (cerca ? /^\s*(`{3,}|~{3,})\s*$/u : /^\s*(`{3,}(?=[^`]*$)|~{3,})/u).exec(x)?.[1];
    if (marca && !cerca) cerca = marca; else if (marca && marca.startsWith(cerca)) cerca = null;
    return !cerca && (es.some((re) => re.test(x)) || (!md && metodoLargo(l, i))); };
  const s = l.flatMap((x, i) => (cuenta(x, i) ? [`${i + 1} ${cortar(tapar(x))}`] : []));
  return [plural(l.length, 'línea'), ...(s.length > 0 ? s : [nada])].join('\n');
}

function leer([ruta, rango]) {
  const [desde, hasta] = rango.split('-').map(Number);
  const { unidad, partes, aviso } = office(ruta, /\w+$/u.exec(ruta)[0].toLowerCase());
  if (desde > hasta || desde > partes.length) throw falla(`rango ${rango} imposible: tiene ${plural(partes.length, unidad)}`);
  return [...partes.slice(desde - 1, hasta).map((p, i) => `${desde + i} ${tapar(p.t)}`), ...(hasta > partes.length ? [`(termina ahí: tiene ${plural(partes.length, unidad)})`] : []), ...aviso].join('\n');
}

const ORDENES = {
  zonas: [(a) => a.length === 0, zonas],
  donde: [(a) => a.length > 0, donde],
  simbolo: [(a) => a.length === 1, simbolo],
  texto: [(a) => a.length > 0, (a) => mostrar([...lineas()].filter((x) => x.l.includes(a.join(' '))), [a.join(' ')])],
  esquema: [(a) => a.length === 1, esquema],
  leer: [(a) => a.length === 2 && /\.(?:docx|pptx)$/iu.test(a[0]) && /^[1-9]\d*-[1-9]\d*$/u.test(a[1]), leer],
};

export function main([orden = 'zonas', ...args]) {
  const [vale, hacer] = Object.hasOwn(ORDENES, orden) ? ORDENES[orden] : [() => false];
  if (!vale(args)) { console.error('uso: mapa.mjs [zonas | donde <términos> | simbolo <nombre> | texto <literal> | esquema <archivo> | leer <docx|pptx> <a-b>]'); return 2; }
  try {
    if ((orden === 'esquema' || orden === 'leer') && PRIVADO.test(args[0].replaceAll('\\', '/'))) throw falla(`${args[0]} guarda claves: no se lee`);
    // Las búsquedas dan rutas desde la raíz: que sirvan también parado en una subcarpeta.
    if (orden === 'esquema' || orden === 'leer') {
      const raiz = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
      const enRaiz = raiz.status === 0 ? join(raiz.stdout.trim(), args[0]) : args[0];
      if (!existsSync(args[0])) {
        if (!existsSync(enRaiz)) throw falla(`${args[0]}: no existe`);
        process.chdir(raiz.stdout.trim());
      } else if (existsSync(enRaiz) && realpathSync.native(enRaiz) !== realpathSync.native(args[0])) console.error(`abrí el de esta carpeta; hay otro ${args[0]} en la raíz del repo`);
    }
    console.log(hacer(args));
    return 0;
  } catch (e) {
    console.error(e[AVISO] ? e.message : `no se pudo leer: ${e.message}`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('mapa.mjs')) process.exitCode = main(process.argv.slice(2));
