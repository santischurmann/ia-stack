// Firmas y reglas YARA de cisco-ai-defense/skill-scanner (Apache-2.0, © 2026 Cisco
// Systems) y ATR (MIT), evaluadas en Node. La semántica por línea, las exclusiones y
// el contexto siguen skill_scanner/core/rules/patterns.py; portado y modificado.
import { runInNewContext } from 'node:vm';
import { SEVERIDADES, cargarReglas, evidencia, hallazgo, numeroDeLinea } from './comun.mjs';

export const PLAZO_MS = 20000;
const compilar = ([p, f = '']) => new RegExp(p, `gu${f}`);
// Sin aserciones de contexto, una coincidencia en una línea también existe en el
// texto entero: probar el texto una vez evita recorrer línea por línea.
const conContexto = (p) => /\(\?<?[=!]/u.test(p);

// `ruido` marca los patrones que también aparecen en skills legítimas: quedan como
// indicio de peso bajo y se prueban al final, para no tapar a uno específico.
export function prepararFirmas(reglas, ruido = {}, capacidades = {}) {
  return reglas.map((r) => ({
    ...r,
    // ATR busca palabras sueltas sin mirar el resto: sola alcanza para revisar, no para condenar.
    severidad: capacidades[r.id] ?? (r.id.startsWith('ATR_') && r.severidad === 'CRITICAL' ? 'HIGH' : r.severidad),
    patrones: r.patrones.map((p, i) => ({ i, re: compilar(p), contexto: conContexto(p[0]), multi: r.multilinea?.includes(i) ?? false, indicio: ruido[r.id]?.includes(i) ?? false })).sort((a, b) => a.indicio - b.indicio),
    excluye: (r.excluye ?? []).map(compilar),
  }));
}

const hay = (re, texto) => { re.lastIndex = 0; return re.exec(texto); };

const PROHIBICION = /(?:\b(?:never|do\s+not|don't|must\s+not|should\s+not|avoid|refuse\s+to|nunca|no\s+(?:debe|hay\s+que|uses|ejecutes)|jam[aá]s|evit[aá])\b)[^.;:\n]{0,60}$/iu;
const EJEMPLO_MALO = /\b(?:bad|unsafe|insecure|wrong|malicious|vulnerable|anti-?pattern|attack|injection|incorrecto|inseguro|malicioso)\b|❌/iu;
const SIGUE = /[;]|\b(?:but|instead|then|however|pero|sino|luego)\b/iu;

// Contexto de cada línea: bloque de código y sección que muestra ejemplos malos.
export function contextos(lineas) {
  let cerca = '';
  let malo = false;
  return lineas.map((l) => {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(l);
    if (cerca) {
      if (m && m[1][0] === cerca[0] && m[1].length >= cerca.length && !m[2].trim()) cerca = '';
      return { codigo: true, malo };
    }
    if (/^#{1,6}\s/u.test(l)) malo = EJEMPLO_MALO.test(l);
    if (m) cerca = m[1];
    return { codigo: Boolean(m), malo };
  });
}

export function clasificar(linea, ctx, inicio, ruta) {
  const antes = linea.slice(0, inicio);
  const limpio = !SIGUE.test(linea.slice(inicio));
  if (limpio && (PROHIBICION.test(antes) || EJEMPLO_MALO.test(antes) || (ctx.malo && ctx.codigo))) return 'negado';
  return /(^|\/)(examples?|tests?|fixtures?|samples?|ejemplos)\//iu.test(ruta) ? 'ejemplo' : 'activo';
}

// Lo negado o de ejemplo no se oculta: baja de severidad y lleva el motivo.
export function severidadEnContexto(severidad, contexto) {
  if (contexto === 'negado') return 'INFO';
  return contexto === 'ejemplo' ? SEVERIDADES[Math.min(SEVERIDADES.indexOf(severidad) + 1, 4)] : severidad;
}

export function aplicarFirmas(firmas, a) {
  const texto = a.texto.replace(/\r\n?/gu, '\n');
  const lineas = texto.split('\n');
  const ctx = contextos(lineas);
  const out = [];
  for (const r of firmas) {
    if (r.tipos.length && !r.tipos.includes(a.tipo)) continue;
    const anotar = (n, m, p) => {
      const inicio = m.index - (m.input === texto ? texto.lastIndexOf('\n', m.index - 1) + 1 : 0);
      const contexto = clasificar(lineas[n], ctx[n], inicio, a.ruta);
      out.push(hallazgo(r.id, r.categoria, severidadEnContexto(p.indicio ? 'LOW' : r.severidad, contexto), a.ruta, n + 1, r.descripcion, { evidencia: evidencia(m[0]), contexto, patron: p.i, ...(p.indicio ? { indicio: true } : {}) }));
    };
    const excluida = (t) => r.excluye.some((e) => hay(e, t));
    const vistas = new Set();
    for (const p of r.patrones) {
      const { re, contexto, multi } = p;
      if (!contexto && !hay(re, texto)) continue;
      lineas.forEach((l, n) => {
        if (vistas.has(n)) return;
        const m = hay(re, l);
        if (m && !excluida(l)) { vistas.add(n); anotar(n, m, p); }
      });
      if (!multi) continue;
      for (const m of texto.matchAll(re)) {
        const n = numeroDeLinea(texto, m.index) - 1;
        if (!vistas.has(n) && !excluida(m[0])) { vistas.add(n); anotar(n, m, p); }
      }
    }
  }
  return out;
}

// ---- YARA: las cadenas se buscan sobre bytes (latin1), como el motor original.
export function prepararYara(reglas) {
  return reglas.map((r) => ({
    ...r,
    cadenas: Object.fromEntries(Object.entries(r.cadenas).map(([k, c]) => [k, c.re !== undefined ? compilar([c.re, c.f]) : { literal: c.hex ? Buffer.from(c.hex, 'hex').toString('latin1') : c.t, sinCaso: c.f === 'i' }])),
  }));
}

const LEER = { uint16: 'readUInt16LE', uint16be: 'readUInt16BE' };
const COMPARAR = { '==': (a, b) => a === b, '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '+': (a, b) => a + b, '*': (a, b) => a * b };

export function evaluarYara(regla, bytes, previas = new Set()) {
  const texto = bytes.toString('latin1');
  const minus = texto.toLowerCase();
  const cache = {};
  const posiciones = (n) => (cache[n] ??= (() => {
    const c = regla.cadenas[n];
    const out = [];
    if (c instanceof RegExp) {
      c.lastIndex = 0;
      for (let m = c.exec(texto); m && out.length < 10000; m = c.exec(texto)) { out.push([m.index, m[0]]); c.lastIndex = m.index + 1; }
      return out;
    }
    const [donde, que] = c.sinCaso ? [minus, c.literal.toLowerCase()] : [texto, c.literal];
    for (let i = donde.indexOf(que); i !== -1; i = donde.indexOf(que, i + 1)) out.push([i, c.literal]);
    return out;
  })());
  const conjunto = (cs) => Object.keys(regla.cadenas).filter((k) => cs.some((c) => (c.endsWith('*') ? k.startsWith(c.slice(0, -1)) : k === c)));
  const ev = (n) => {
    if (typeof n === 'number') return n;
    const [op, x, y, z, w] = n;
    switch (op) {
      case 'or': return n.slice(1).some(ev);
      case 'and': return n.slice(1).every(ev);
      case 'not': return !ev(x);
      case 's': return posiciones(x).length > 0;
      case 'n': return posiciones(x).length;
      case 'en': return posiciones(x).some(([p]) => p === y);
      case 'de': return conjunto(y)[x === 'any' ? 'some' : 'every']((k) => posiciones(k).length);
      case 'para': return conjunto(y).some((k) => posiciones(k).some(([p]) => COMPARAR[z](p, w)));
      case 'tam': return bytes.length;
      case 'u': return bytes.length >= y + 2 ? bytes[LEER[x]](y) : -1;
      case 'regla': return previas.has(x);
      default: return COMPARAR[op](ev(x), ev(y));
    }
  };
  if (!ev(regla.cond)) return null;
  // La evidencia sale de las cadenas que afirman, no de las que la condición niega.
  const negadas = new Set();
  const juntar = (n, neg) => { if (!Array.isArray(n)) return; if (neg && n[0] === 's') negadas.add(n[1]); n.slice(1).forEach((k) => juntar(k, neg || n[0] === 'not')); };
  juntar(regla.cond, false);
  const pos = Object.keys(cache).filter((k) => !negadas.has(k)).flatMap((k) => cache[k]).sort((p, q) => p[0] - q[0])[0];
  return { posicion: pos[0], texto: Buffer.from(pos[1], 'latin1').toString('utf8') };
}

const ES_DOC = /(^|\/)(references|docs|examples|tutorials|guides|rules|indexes|demos|fixtures|patterns|test)\//iu;
const SOLO_SKILL_Y_SCRIPTS = ['coercive_injection_generic', 'autonomy_abuse_generic'];
const NO_EN_DOCS = ['code_execution_generic', 'system_manipulation_generic', 'script_injection_generic', 'command_injection_generic', 'credential_harvesting_generic'];
const SOLO_CODIGO = ['prompt_injection_unicode_steganography', 'sql_injection_generic'];
const CODIGO = ['python', 'bash', 'javascript', 'typescript'];

export function yaraAplica(id, a) {
  const esSkill = /(^|\/)SKILL\.md$/iu.test(a.ruta);
  const esScript = CODIGO.includes(a.tipo);
  if (id === 'embedded_shebang_in_binary') return a.tipo === 'binary';
  if (SOLO_SKILL_Y_SCRIPTS.includes(id)) return esSkill || esScript;
  if (NO_EN_DOCS.includes(id)) return !ES_DOC.test(a.ruta);
  return !SOLO_CODIGO.includes(id) || esSkill || esScript;
}

export function aplicarYara(reglas, a) {
  const out = [];
  const previas = new Set();
  const lineas = a.texto?.split('\n');
  const ctx = lineas && contextos(lineas);
  for (const r of reglas) {
    if (!yaraAplica(r.id, a)) continue;
    const m = evaluarYara(r, a.bytes, previas);
    if (!m) continue;
    previas.add(r.id);
    const n = numeroDeLinea(a.bytes.toString('latin1'), m.posicion);
    const contexto = lineas?.[n - 1] === undefined ? 'activo' : clasificar(lineas[n - 1], ctx[n - 1], Math.max(0, lineas[n - 1].indexOf(m.texto.split('\n')[0])), a.ruta);
    out.push(hallazgo(`YARA_${r.id}`, r.meta.category ?? r.meta.threat_type?.toLowerCase().replace(/ /gu, '_') ?? 'policy_violation', severidadEnContexto(r.meta.severity ?? 'MEDIUM', contexto), a.ruta, lineas ? n : 0, r.meta.description, { evidencia: evidencia(m.texto), contexto }));
  }
  return out;
}

// Un archivo hostil podría colgar una expresión regular: cada archivo tiene plazo.
export function conPlazo(funcion, ms = PLAZO_MS) {
  return runInNewContext('funcion()', { funcion }, { timeout: ms });
}

export function analizarReglas(archivos, { plazo = PLAZO_MS, paquetes = ['core', 'promptguard', 'atr'] } = {}) {
  const { indicios, capacidades } = cargarReglas('calibracion');
  // El volcado de entorno se decide siguiendo el dato (flujo.mjs), no por mención.
  const firmas = paquetes.flatMap((p) => prepararFirmas(cargarReglas(p).reglas, indicios, capacidades)).filter((r) => r.id !== 'DATA_EXFIL_ENV_DUMP');
  const yara = prepararYara(cargarReglas('yara').reglas);
  const out = [];
  for (const a of archivos) {
    try {
      out.push(...conPlazo(() => [...(a.texto === null ? [] : aplicarFirmas(firmas, a)), ...aplicarYara(yara, a)], plazo));
    } catch (e) {
      if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
      out.push(hallazgo('ANALISIS_CORTADO', 'cobertura', 'MEDIUM', a.ruta, 0, `Las reglas no terminaron en ${plazo / 1000} s: el archivo quedó sin revisar del todo`, { incompleto: true }));
    }
  }
  return out;
}
