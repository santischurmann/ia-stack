// Puntaje de calidad (0 a 100) con los pesos y términos de quality-default.yaml y el
// algoritmo de validators/quality_score.py de NVIDIA/SkillEvaluator (Apache-2.0), más
// parecido léxico contra las skills ya instaladas. Es calidad de escritura: NO mide si
// la skill mejora los resultados (eso es el Tier 3, que exige ejecutarla).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerCabecera } from './manifiesto.mjs';

const PESOS = { correccion: 0.35, descubrimiento: 0.25, confiabilidad: 0.25, eficiencia: 0.15 };
const SIN_ESPACIOS = /[\u2e80-\u2fdf\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;
// Términos propios en español: la fuente trae inglés, ruso y chino.
const EN_ESPANOL = {
  mencion: ['error', 'errores', 'falla', 'fallas', 'inválido', 'validar', 'valida'], disparador: ['usá', 'usalo', 'usar', 'cuando', 'para', 'al pedir'],
  verbos: ['usá', 'corré', 'ejecutá', 'leé', 'agregá', 'seguí', 'escribí', 'guardá', 'usar', 'ejecutar', 'correr'],
  titulos: { '## Prerequisites': ['## Requisitos'], '## Limitations': ['## Límites', '## Limitaciones'], '## Troubleshooting': ['## Problemas frecuentes', '## Si algo falla'] },
};

export function contiene(texto, terminos) {
  return terminos.some((t) => {
    const e = t.trim().replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
    const borde = SIN_ESPACIOS.test(t) ? ['', ''] : ['(?<![\\p{L}\\p{N}_])', '(?![\\p{L}\\p{N}_])'];
    return new RegExp(borde[0] + e + borde[1], 'iu').test(texto);
  });
}

const tieneTitulo = (texto, titulos) => titulos.some((t) => new RegExp(`^#{2,6}\\s+${t.replace(/^#+\s*/u, '').replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*#*\\s*$`, 'imu').test(texto));

export function puntuar(archivos, principal, cabecera, q) {
  const texto = principal.texto;
  const cuerpo = cabecera?.cuerpo ?? texto;
  const { name = '', description = '' } = cabecera?.datos ?? {};
  const [nombre, desc] = [String(name), String(description).trim()];
  const quitas = { correccion: [], descubrimiento: [], confiabilidad: [], eficiencia: [] };
  const quitar = (dim, puntos, motivo) => { if (puntos) quitas[dim].push([puntos, motivo]); };
  const regla = (dim, cond, r) => cond && quitar(dim, r.points, r.message);
  const scripts = archivos.filter((a) => /^(?:scripts|tools)\/.*\.(?:py|sh|mjs|cjs|js)$/iu.test(a.ruta));

  const c = q.correctness;
  if (nombre && !/^[a-z0-9-]+$/u.test(nombre)) quitar('correccion', 15, 'Invalid name format');
  regla('correccion', contiene(nombre.replace(/-/gu, ' '), c.reserved_name.terms), c.reserved_name);
  regla('correccion', !texto.includes('```') && !c.examples.markers.some((m) => texto.includes(m)) && !tieneTitulo(texto, c.examples.headings), c.examples);
  if (/(?:scripts|references|assets)\\\w+/u.test(texto)) quitar('correccion', 10, 'Windows-style paths detected');
  if (scripts.length) regla('correccion', !c.script_docs.markers.some((m) => texto.includes(m)) && !tieneTitulo(texto, c.script_docs.headings) && !scripts.every((s) => texto.includes(s.ruta.split('/').pop())), c.script_docs);
  else if (cuerpo.split('\n').filter((l) => l.trim()).length < 20) quitar('correccion', 15, 'Guide-only skill has very little content');

  const d = q.discoverability;
  if (desc) {
    regla('descubrimiento', desc.length < d.description_too_short.min_chars, d.description_too_short);
    regla('descubrimiento', desc.length > d.description_too_long.max_chars, d.description_too_long);
    regla('descubrimiento', !contiene(desc, [...d.trigger_words.terms, ...EN_ESPANOL.disparador]), d.trigger_words);
    regla('descubrimiento', contiene(desc, d.vague_words.terms), d.vague_words);
    regla('descubrimiento', contiene(desc, d.person_phrases.terms), d.person_phrases);
    regla('descubrimiento', desc.length > d.broad_description.longer_than && contiene(desc, d.broad_description.terms) && !contiene(desc, d.broad_description.negatives), d.broad_description);
  }
  regla('descubrimiento', !tieneTitulo(texto, d.purpose_heading.headings), d.purpose_heading);
  regla('descubrimiento', nombre.length < d.name_too_short.min_chars, d.name_too_short);

  const e = q.error_handling;
  regla('confiabilidad', !contiene(texto, [...e.mentioned.terms, ...EN_ESPANOL.mencion]), e.mentioned);
  regla('confiabilidad', scripts.some((s) => /\.py$/iu.test(s.ruta) && s.texto !== null && !/try:[^]*except/u.test(s.texto) && !e.scripts.markers.some((m) => s.texto.includes(m))), e.scripts);
  for (const x of q.expected_headers) regla('confiabilidad', !tieneTitulo(texto, [x.heading, ...x.alternatives, ...EN_ESPANOL.titulos[x.heading]]), x);

  const f = q.efficiency;
  const tokens = Math.floor(texto.length / 4);
  regla('eficiencia', tokens > f.token_budget.max_tokens, f.token_budget);
  const llenas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
  if (new Set(llenas).size < llenas.length * 0.7) quitar('eficiencia', 10, 'High line repetition detected');
  regla('eficiencia', !contiene(cuerpo, [...f.action_verbs.terms, ...EN_ESPANOL.verbos]), f.action_verbs);
  regla('eficiencia', contiene(texto, f.buzzwords.terms), f.buzzwords);

  const dimensiones = Object.fromEntries(Object.entries(quitas).map(([k, v]) => [k, Math.max(0, 100 - v.reduce((n, [p]) => n + p, 0))]));
  const puntaje = Math.round(Object.entries(PESOS).reduce((n, [k, w]) => n + dimensiones[k] * w, 0));
  const nota = ['A', 'B', 'C', 'D'].find((_, i) => puntaje >= 90 - i * 10) ?? 'F';
  const referencias = archivos.filter((a) => a !== principal && a.tipo === 'markdown' && !a.nivel).reduce((n, a) => n + Math.floor(a.texto.length / 4), 0);
  return { puntaje, nota, dimensiones, motivos: Object.values(quitas).flat().map(([, m]) => m), tokens: { alListar: Math.ceil((nombre.length + desc.length) / 4), alInvocar: tokens, referencias } };
}

const palabras = (t) => t.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{3,}/gu) ?? [];
function tejas(t) { const p = palabras(t); return new Set(p.length < 3 ? p : p.slice(2).map((_, i) => p.slice(i, i + 3).join(' '))); }
function parecido(a, b) { let n = 0; for (const x of a) if (b.has(x)) n++; return a.size + b.size ? n / (a.size + b.size - n) : 0; }

// Parecido por tema: coseno de palabras con más peso a las poco comunes entre las skills
// comparadas. Es una medida de vocabulario, no de significado: no ve sinónimos.
const raiz = (p) => (p.length > 5 ? p.replace(/(?:aciones|ación|mente|ando|iendo|ings?|ed|es|s)$/u, '') : p);
function vector(t) { const v = new Map(); for (const p of palabras(t).map(raiz)) v.set(p, (v.get(p) ?? 0) + 1); return v; }
export function temas(propio, otros) {
  const todos = [propio, ...otros].map(vector);
  const rareza = (p) => Math.log((1 + todos.length) / (1 + todos.filter((v) => v.has(p)).length)) + 1;
  const pesos = todos.map((v) => new Map([...v].map(([p, n]) => [p, (1 + Math.log(n)) * rareza(p)])));
  const norma = (v) => Math.hypot(...v.values()) || 1;
  return pesos.slice(1).map((v) => [...v].reduce((n, [p, x]) => n + x * (pesos[0].get(p) ?? 0), 0) / norma(v) / norma(pesos[0]));
}

// Compara contra carpetas de skills instaladas: sólo lee cada SKILL.md.
export function duplicados(principal, cabecera, carpetas) {
  const [cuerpo, desc] = [tejas(principal.texto), new Set(palabras(String(cabecera?.datos.description ?? '')))];
  const leidas = [];
  for (const base of carpetas) {
    let nombres = [];
    try { nombres = readdirSync(base); } catch { continue; }
    for (const n of nombres) {
      let t;
      try { t = readFileSync(join(base, n, 'SKILL.md'), 'utf8'); } catch { continue; }
      leidas.push({ n, t, d: leerCabecera(t)?.datos ?? {} });
    }
  }
  const resumen = (t, d) => `${d?.name ?? ''} ${d?.description ?? ''} ${d?.description ?? ''} ${t}`;
  const tema = temas(resumen(principal.texto, cabecera?.datos), leidas.map(({ t, d }) => resumen(t, d)));
  return leidas.map(({ n, t, d }, i) => ({ skill: n, mismoNombre: Boolean(d.name) && d.name === cabecera?.datos.name, texto: parecido(cuerpo, tejas(t)), descripcion: parecido(desc, new Set(palabras(String(d.description ?? '')))), tema: tema[i] }))
    .filter((x) => x.mismoNombre || x.texto > 0.3 || x.descripcion > 0.5 || x.tema > 0.45)
    .sort((a, b) => b.texto - a.texto || b.tema - a.tema);
}
