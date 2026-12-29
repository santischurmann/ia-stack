// Dependencias del candidato: qué instalaría, si está fijado y de dónde sale.
// La lista de archivos de bloqueo y el uso de OSV siguen deps/scan-deps.cjs de
// cloudflare/security-audit-skill (MIT, © 2025-2026 Cloudflare, Inc.). Reescrito.
import { evidencia, hallazgo } from './comun.mjs';

const POPULARES = {
  npm: ['react', 'lodash', 'express', 'axios', 'chalk', 'commander', 'typescript', 'webpack', 'eslint', 'prettier', 'next', 'vue', 'dotenv', 'moment', 'uuid', 'puppeteer', 'playwright', 'cross-env', 'electron', 'mongoose', 'jsonwebtoken', 'discord.js', 'ethers', 'web3', 'zod', 'openai'],
  PyPI: ['requests', 'numpy', 'pandas', 'flask', 'django', 'urllib3', 'boto3', 'setuptools', 'cryptography', 'colorama', 'tensorflow', 'torch', 'scipy', 'pillow', 'matplotlib', 'selenium', 'beautifulsoup4', 'pyyaml', 'openai', 'anthropic', 'langchain', 'fastapi', 'pydantic', 'httpx', 'playwright', 'python-dotenv'],
};

export function distancia(a, b) { // Damerau-Levenshtein, cortado en 2
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) return 0;
  const [x, y] = [a.slice(i), b.slice(i)];
  const uno = x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  return uno ? 1 : 2;
}

const pares = (texto, re) => [...texto.matchAll(re)].map((m) => [m[1], m[2]]);
const bloques = (texto) => pares(texto, /\[\[package\]\]\s*\nname\s*=\s*"([^"]+)"\s*\nversion\s*=\s*"([^"]+)"/gu);

// Archivos de bloqueo: nombre -> [ecosistema de OSV, lector de [paquete, versión]].
const BLOQUEO = {
  'package-lock.json': ['npm', (t) => { const j = JSON.parse(t); return Object.entries(j.packages ?? {}).filter(([k, v]) => k && v.version && !v.link).map(([k, v]) => [v.name ?? k.split('node_modules/').pop(), v.version]).concat(j.packages ? [] : Object.entries(j.dependencies ?? {}).map(([k, v]) => [k, v.version])); }],
  'yarn.lock': ['npm', (t) => pares(t, /^"?(@?[^@\s"]+)@[^\n]*:\n\s+version:?\s+"?([^"\s]+)/gmu)],
  'pnpm-lock.yaml': ['npm', (t) => pares(t, /^ {2}'?\/?(@?[^@\s'(]+)@(\d[^:'(\s]*)[^:\n]*:/gmu)],
  'poetry.lock': ['PyPI', bloques], 'uv.lock': ['PyPI', bloques], 'Cargo.lock': ['crates.io', bloques],
  'Pipfile.lock': ['PyPI', (t) => { const j = JSON.parse(t); return Object.entries({ ...j.default, ...j.develop }).filter(([, v]) => v.version).map(([k, v]) => [k, v.version.replace(/^==/u, '')]); }],
  'go.sum': ['Go', (t) => pares(t, /^(\S+) v(\S+?) h1:/gmu)],
  'Gemfile.lock': ['RubyGems', (t) => pares(t, /^ {4}([\w.-]+) \(([^)\s]+)\)$/gmu)],
  'composer.lock': ['Packagist', (t) => { const j = JSON.parse(t); return [...(j.packages ?? []), ...(j['packages-dev'] ?? [])].map((p) => [p.name, p.version.replace(/^v/u, '')]); }],
};
BLOQUEO['npm-shrinkwrap.json'] = BLOQUEO['package-lock.json'];

const REGISTRO_PROPIO = /https?:\/\/(?:registry\.npmjs\.org|registry\.yarnpkg\.com|pypi\.org|files\.pythonhosted\.org|test\.pypi\.org)(?=[/\s"']|$)/iu;
const CICLO = ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'preprepare', 'postprepare'];
const requisito = (l) => /^\s*([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*([^;#]*)/u.exec(l);
const fijo = (eco, v) => (eco === 'npm' ? /^\d+\.\d+\.\d+[\w.+-]*$/u : /^===?\s*[\w.!+]+$/u).test(v.trim());

function declaradas(a, base) {
  const t = a.texto;
  if (base === 'package.json') {
    const j = JSON.parse(t);
    return Object.entries({ ...j.dependencies, ...j.devDependencies, ...j.optionalDependencies }).map(([n, v]) => ['npm', n, String(v)]);
  }
  const lineas = /^requirements.*\.(?:txt|in)$/iu.test(base) ? t.split('\n').filter((l) => !/^\s*(?:#|-|$)/u.test(l))
    : base === 'pyproject.toml' ? [...(/^dependencies\s*=\s*\[([^]*?)\]\s*$/mu.exec(t)?.[1] ?? '').matchAll(/["']([^"'\n]+)["']/gu)].map((m) => m[1])
      : [...(/^# \/\/\/ script\n((?:#[^\n]*\n)*?)# \/\/\/$/mu.exec(t)?.[1] ?? '').matchAll(/"([^"\n]+)"/gu)].map((m) => m[1]).filter((x) => !/^[<>=]/u.test(x));
  return lineas.map(requisito).filter(Boolean).map((m) => ['PyPI', m[1], m[2].trim()]);
}

export function analizarDependencias(archivos) {
  const h = [];
  const paquetes = new Map();
  const agregar = (eco, n, v) => paquetes.set(`${eco}|${n}|${v}`, { ecosistema: eco, nombre: n, version: v });
  const sinFijar = (a, linea, que) => h.push(hallazgo('SIN_FIJAR', 'supply_chain_attack', 'LOW', a.ruta, linea, `Dependencias sin versión exacta: ${que}. Mañana podría instalar otra cosa`));
  for (const a of archivos) {
    if (a.texto === null) continue;
    const sueltos = new Map();
    const base = a.ruta.split('/').pop();
    try {
      if (BLOQUEO[base]) { const [eco, leer] = BLOQUEO[base]; for (const [n, v] of leer(a.texto)) agregar(eco, n, v); }
      const ds = declaradas(a, base);
      const flojas = ds.filter(([eco, , v]) => !fijo(eco, v));
      for (const [eco, n, v] of ds) {
        if (fijo(eco, v)) agregar(eco, n, v.replace(/^=+\s*/u, ''));
        if (/^(?:git|https?|file|github:)|@\s*(?:git|https?)/iu.test(v)) h.push(hallazgo('DEPENDENCIA_DIRECTA', 'supply_chain_attack', 'MEDIUM', a.ruta, 0, `${n} se instala desde una dirección y no desde el registro: ${evidencia(v, 80)}`));
        const p = POPULARES[eco].find((x) => x.length > 4 && distancia(n.toLowerCase(), x) === 1);
        if (p && !POPULARES[eco].includes(n.toLowerCase())) h.push(hallazgo('NOMBRE_PARECIDO', 'supply_chain_attack', 'HIGH', a.ruta, 0, `«${n}» se parece demasiado a «${p}»: puede ser una suplantación`));
      }
      if (flojas.length) sinFijar(a, 0, flojas.slice(0, 5).map(([, n]) => n).join(', '));
      if (base === 'package.json') {
        for (const [k, v] of Object.entries(JSON.parse(a.texto).scripts ?? {})) if (CICLO.includes(k)) h.push(hallazgo('SCRIPT_AL_INSTALAR', 'supply_chain_attack', 'HIGH', a.ruta, 0, `npm ejecuta «${k}» al instalar`, { evidencia: evidencia(String(v)) }));
      }
    } catch (e) { h.push(hallazgo('NO_INSPECCIONABLE', 'cobertura', 'LOW', a.ruta, 0, `No se pudieron leer las dependencias: ${e.message}`, { incompleto: true })); }
    if (base === 'setup.py' && /\bcmdclass\b/u.test(a.texto)) h.push(hallazgo('SCRIPT_AL_INSTALAR', 'supply_chain_attack', 'HIGH', a.ruta, 0, 'setup.py cambia los pasos de instalación (cmdclass)'));
    a.texto.split('\n').forEach((l, i) => {
      const reg = /(?:^\s*(?:@[\w-]+:)?registry\s*=|--registry[=\s]|--(?:extra-)?index-url[=\s]|\bpip\d?\s+install\b.*\s-i\s|index-url\s*=|\bconfig\s+set\s+registry\s|UV_INDEX_URL=|PIP_INDEX_URL=)\s*["']?(https?:\/\/[^\s"']+)/iu.exec(l);
      if (reg && !REGISTRO_PROPIO.test(reg[1])) h.push(hallazgo('OTRO_REGISTRO', 'supply_chain_attack', 'HIGH', a.ruta, i + 1, `Instala paquetes desde un registro que no es el oficial: ${evidencia(reg[1], 80)}`, { evidencia: evidencia(l) }));
      const ins = /\b(?:pip3?\s+install|uv\s+(?:pip\s+install|tool\s+install)|pipx\s+(?:install|run)|uvx|npx|bunx|pnpm\s+dlx|npm\s+(?:install|i)\s+(?:-g|--global))\s+((?:-[\w-]+\s+)*)(@?[A-Za-z][\w./-]*)([@=<>~!][^\s`"')]*)?/u.exec(l);
      if (ins && !/^(?:install|requirements|\.)/u.test(ins[2]) && !/\s-r\s/u.test(` ${ins[1]}`) && !/\d/u.test(ins[3] ?? '')) sueltos.set(ins[2], sueltos.get(ins[2]) ?? i + 1);
    });
    if (sueltos.size) sinFijar(a, [...sueltos.values()][0], [...sueltos.keys()].slice(0, 5).join(', '));
  }
  return { hallazgos: h, paquetes: [...paquetes.values()] };
}

// Única función del auditor que usa la red. Manda sólo ecosistema, nombre y versión,
// y se llama nada más que con --osv, después de que la persona dijo que sí.
export async function consultarOsv(paquetes, pedir = fetch) {
  const h = [];
  for (let i = 0; i < paquetes.length; i += 500) {
    const lote = paquetes.slice(i, i + 500);
    const r = await pedir('https://api.osv.dev/v1/querybatch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queries: lote.map((p) => ({ package: { ecosystem: p.ecosistema, name: p.nombre }, version: p.version })) }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`OSV respondió ${r.status}`);
    const { results } = await r.json();
    lote.forEach((p, k) => {
      const ids = (results?.[k]?.vulns ?? []).map((v) => v.id);
      if (ids.length) h.push(hallazgo(ids.some((x) => x.startsWith('MAL-')) ? 'PAQUETE_MALICIOSO' : 'VULNERABILIDAD_CONOCIDA', 'supply_chain_attack', ids.some((x) => x.startsWith('MAL-')) ? 'CRITICAL' : 'HIGH', `${p.nombre}@${p.version}`, 0, `Avisos publicados en OSV: ${ids.slice(0, 5).join(', ')}`));
    });
  }
  return h;
}
