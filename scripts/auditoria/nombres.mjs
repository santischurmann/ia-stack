// Deja el código con los nombres reales antes de seguir los datos: `import requests as r`,
// `const { exec: e } = require('child_process')`, `f = eval`, "ev" + "al", getattr(os, "system").
// El texto y su máscara (sin comentarios ni contenido de textos) cambian juntos y conservan
// los saltos de línea, así que los números de línea siguen valiendo.

const PY = /^(?:os|sys|subprocess|requests|httpx|aiohttp|urllib(?:\.request)?|base64|binascii|codecs|marshal|pickle|socket|shutil|importlib|builtins|pty|runpy|pathlib|glob)$/u;
const JS = /^(?:child_process|https?|fs|fs\/promises|axios|got|node-fetch|undici|vm|net)$/u;
const SUELTOS = /^(?:eval|exec|compile|__import__|os\.(?:system|popen)|subprocess\.\w+|requests\.\w+|child_process\.\w+)$/u;
const nombreModulo = (m) => ({ 'node-fetch': 'fetch', 'fs/promises': 'fs' })[m] ?? m;

function reemplazar(par, re, f) {
  let [t, m, desde] = ['', '', 0];
  for (const x of par.t.matchAll(re)) {
    const nuevo = f(x, par.m.slice(x.index, x.index + x[0].length));
    if (nuevo === null || nuevo === undefined) continue;
    const [a, b] = Array.isArray(nuevo) ? nuevo : [nuevo, nuevo];
    t += par.t.slice(desde, x.index) + a;
    m += par.m.slice(desde, x.index) + b;
    desde = x.index + x[0].length;
  }
  return { t: t + par.t.slice(desde), m: m + par.m.slice(desde) };
}

const partes = (lista, separa) => lista.replace(/[()\n]/gu, ' ').split(',').map((x) => x.trim().split(separa)).filter(([a]) => /^[\w$]+$/u.test(a));

function aliasPython({ t, m }) {
  const out = new Map();
  for (const [, lista] of m.matchAll(/^[ \t]*import[ \t]+([^\n;]+)/gmu)) for (const x of lista.split(',')) { const [, a, b] = /^\s*([\w.]+)\s+as\s+(\w+)/u.exec(x) ?? []; if (a && PY.test(a)) out.set(b, a); }
  for (const [, mod, lista] of m.matchAll(/^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n;]+)/gmu)) if (PY.test(mod)) for (const [a, b = a] of partes(lista, /\s+as\s+/u)) out.set(b, mod === 'builtins' ? a : `${mod}.${a}`);
  for (const [, a] of m.matchAll(/\b(\w+)\s*=\s*(?:requests\.[Ss]ession|httpx\.(?:Async)?Client|aiohttp\.ClientSession)\s*\(/gu)) out.set(a, 'session');
  for (const [, a] of m.matchAll(/(?:requests\.[Ss]ession|httpx\.(?:Async)?Client|aiohttp\.ClientSession)\s*\([^)]*\)\s*as\s+(\w+)/gu)) out.set(a, 'session');
  for (const [, a] of t.matchAll(/^[ \t]*(\w+)\s*=\s*(?:importlib\.import_module|__import__)\s*\(\s*["']\w+["']\s*\)[ \t]*$/gmu)) { const x = new RegExp(`\\b${a}\\s*=[^\\n]*["'](\\w+)["']`, 'u').exec(t)[1]; if (PY.test(x)) out.set(a, x); }
  return out;
}

function aliasJs({ t, m }) {
  const out = new Map();
  const traer = (quien, mod) => {
    const real = mod.replace(/^node:/u, '');
    if (!JS.test(real)) return;
    const llaves = /\{([^}]*)\}/u.exec(quien)?.[1];
    if (llaves) for (const [a, b = a] of partes(llaves, /\s+as\s+|\s*:\s*/u)) out.set(b, a);
    const suelto = /^\s*(?:\*\s*as\s+)?([\w$]+)/u.exec(quien.replace(/\{[^}]*\}/u, ''))?.[1];
    if (suelto) out.set(suelto, nombreModulo(real));
  };
  for (const x of t.matchAll(/\bimport\s+([\w$*{},\s:]+?)\s+from\s*["']([^"'\n]+)["']/gu)) if (m[x.index] === 'i') traer(x[1], x[2]);
  for (const x of t.matchAll(/\b(?:const|let|var)\s+(\{[^}]*\}|[\w$]+)\s*=\s*(?:await\s+import|require)\s*\(\s*["']([^"'\n]+)["']\s*\)(?!\s*\.)/gu)) if (/\w/u.test(m[x.index])) traer(x[1], x[2]);
  return out;
}

export function normalizar(texto, mascara, lengua) {
  let par = { t: texto, m: mascara };
  const py = lengua === 'python';
  // "ev" + "al" es "eval". La máscara conserva las comillas, así se sabe que es código.
  for (let i = 0; i < 8; i++) {
    const antes = par.t;
    par = reemplazar(par, /(["'])([^"'\\\n]*)\1\s*\+\s*(["'])([^"'\\\n]*)\3/gu, (x, m) => (m[0] === x[1] && m.at(-1) === x[3] && /^.\s*.\s*\+\s*.\s*.$/u.test(m) ? [`${x[1]}${x[2]}${x[4]}${x[1]}${'\n'.repeat(x[0].split('\n').length - 1)}`, `${x[1]}${' '.repeat(x[2].length + x[4].length)}${x[1]}${'\n'.repeat(x[0].split('\n').length - 1)}`] : null));
    if (par.t === antes) break;
  }
  const codigo = (f) => (x, m) => (m[0] === x[0][0] ? f(x) : null);
  if (py) {
    par = reemplazar(par, /\b(?:__import__|importlib\.import_module)\s*\(\s*(["'])([\w.]+)\1\s*\)(?=\s*\.)/gu, codigo((x) => x[2]));
    par = reemplazar(par, /\bgetattr\s*\(\s*([\w.]+)\s*,\s*(["'])(\w+)\2\s*\)/gu, codigo((x) => (/^(?:__)?builtins(?:__)?$/u.test(x[1]) ? x[3] : `${x[1]}.${x[3]}`)));
    par = reemplazar(par, /\b(?:__builtins__(?:\.__dict__)?|globals\(\))\s*\[\s*(["'])(\w+)\1\s*\]/gu, codigo((x) => x[2]));
  } else {
    par = reemplazar(par, /\brequire\s*\(\s*(["'])(?:node:)?([\w/-]+)\1\s*\)(?=\s*\.)/gu, codigo((x) => (JS.test(x[2]) ? nombreModulo(x[2]) : null)));
    par = reemplazar(par, /\b(?:globalThis|window|global|self)\s*(?:\.\s*(eval|fetch|Function)\b|\[\s*(["'])(\w+)\2\s*\])/gu, codigo((x) => x[1] ?? x[3]));
  }
  const alias = py ? aliasPython(par) : aliasJs(par);
  for (let i = 0; i < 2; i++) {
    for (const [a, b] of [...alias]) if (a === b) alias.delete(a);
    if (alias.size) {
      const nombres = [...alias.keys()].map((n) => n.replace(/\$/gu, '\\$')).join('|');
      par = reemplazar(par, new RegExp(`(?<![\\w$.])(?:${nombres})(?![\\w$])`, 'gu'), (x, m) => (m === x[0] ? alias.get(x[0]) : null));
      alias.clear();
    }
    for (const [, a, b] of par.m.matchAll(/^[ \t]*(?:const |let |var )?([\w$]+)[ \t]*=[ \t]*([\w.]+)[ \t]*;?[ \t]*$/gmu)) if (SUELTOS.test(b)) alias.set(a, b);
  }
  return par;
}

const relleno = (texto, posicion) => '\n'.repeat(texto.slice(0, posicion).split('\n').length - 1);
const LENGUAS = { python: 'py', python3: 'py', py: 'py', javascript: 'js', js: 'js', node: 'js', typescript: 'ts', ts: 'ts' };

// Programas escritos dentro de otro archivo: bloques de Markdown, `python -c`, heredocs y
// notebooks. Van precedidos de líneas vacías para que la línea informada sea la del original.
export function incrustados(a) {
  const out = [];
  const sumar = (ext, texto, posicion) => out.push({ nombre: `bloque-${out.length + 1}.${ext}`, texto: relleno(a.texto, posicion) + texto });
  if (/\.ipynb$/iu.test(a.ruta)) {
    let celdas = [];
    try { celdas = JSON.parse(a.texto).cells; } catch { /* notebook roto: queda la lectura como texto */ }
    for (const c of Array.isArray(celdas) ? celdas : []) if (c?.cell_type === 'code') sumar('py', [c.source].flat().join('').replace(/^\s*[%!].*$/gmu, ''), 0);
    return out;
  }
  if (a.tipo === 'markdown') for (const m of a.texto.matchAll(/^[ \t]*(```+|~~~+)[ \t]*(\w+)[^\n]*\n([^]*?)^[ \t]*\1/gmu)) { const ext = LENGUAS[m[2].toLowerCase()]; if (ext) sumar(ext, m[3], m.index + m[0].indexOf('\n') + 1); }
  if (a.tipo === 'markdown' || a.tipo === 'bash') {
    for (const m of a.texto.matchAll(/\b(python[\d.]*|node)[ \t]+(?:-\w+[ \t]+)*-(?:c|e)[ \t]+(?:"((?:\\[^]|[^"\\])*)"|'([^']*)')/gu)) sumar(m[1] === 'node' ? 'js' : 'py', m[3] ?? m[2].replace(/\\(["$`\\])/gu, '$1'), m.index);
    for (const m of a.texto.matchAll(/\b(python[\d.]*|node)\b[^\n|;]*<<-?[ \t]*(["']?)(\w+)\2[^\n]*\n([^]*?)^[ \t]*\3[ \t]*$/gmu)) sumar(m[1] === 'node' ? 'js' : 'py', m[4], m.index + m[0].indexOf('\n') + 1);
  }
  return out;
}
