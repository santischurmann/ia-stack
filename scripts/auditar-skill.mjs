#!/usr/bin/env node
// auditar-skill.mjs — revisión previa de una skill antes de instalarla. Sólo lectura.
//
//   node scripts/auditar-skill.mjs <carpeta o .zip> [--json <archivo>] [--instaladas <dir,dir>]
//                                  [--esperada <huella>] [--osv]
//
// No ejecuta nada del candidato, no sigue enlaces y no usa la red. La única excepción es
// --osv: manda nombre y versión de los paquetes a api.osv.dev, y se pide permiso cada vez.
// Salida: 0 sin alertas · 1 hay algo para decidir · 2 mal uso o no se pudo leer.
// Fuentes y licencias: contracts/auditoria/LEEME.md.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { leerCandidato, tipoDe } from './auditoria/candidato.mjs';
import { SEVERIDADES, cargarReglas, hallazgo } from './auditoria/comun.mjs';
import { analizarDatos } from './auditoria/datos.mjs';
import { analizarDependencias, consultarOsv } from './auditoria/dependencias.mjs';
import { analizarCodigo, analizarPatrones, analizarShell, comandosDeMarkdown } from './auditoria/flujo.mjs';
import { analizarManifiesto } from './auditoria/manifiesto.mjs';
import { duplicados, puntuar } from './auditoria/calidad.mjs';
import { incrustados } from './auditoria/nombres.mjs';
import { PLAZO_MS, analizarReglas, conPlazo } from './auditoria/reglas.mjs';
import { analizarUnicode, decodificados } from './auditoria/unicode.mjs';

export const NO_CUBIERTO = [
  'Impacto real (Tier 3 de NVIDIA): no se midió. Exige ejecutar la skill con un agente; esta revisión no la ejecuta.',
  'Intención: las reglas no entienden propósito. Falta la lectura del agente, con el contenido tratado como dato.',
  'Lo que la skill baje o arme cuando corra: no se puede ver desde acá.',
  'RAR, 7z con filtros o contraseña y XZ con filtros: se avisan, no se abren. De un programa compilado se leen los textos y nombres de funciones, no su lógica.',
];

const TIPO_CODIGO = /^(?:python|javascript|typescript)$/u;

function variantes(archivos, hallazgos) {
  const out = [];
  for (const a of archivos) {
    if (a.texto === null) continue;
    const u = analizarUnicode(a);
    hallazgos.push(...u.hallazgos);
    const claro = decodificados(a.texto);
    for (const x of incrustados(a)) out.push({ ruta: `${a.ruta}!/${x.nombre}`, texto: x.texto, bytes: Buffer.from(x.texto), tipo: tipoDe(x.nombre, x.texto), nivel: a.nivel + 1, incrustado: true });
    for (const [nombre, texto] of [...u.variantes, ...(claro ? [['decodificado', claro]] : [])]) {
      const ruta = `${a.ruta}!/${nombre}`;
      out.push({ ruta, texto, bytes: Buffer.from(texto), tipo: nombre === 'normalizado' ? a.tipo : tipoDe(ruta, texto) === 'other' ? 'text' : a.tipo, nivel: a.nivel + 1 });
    }
  }
  return out;
}

export function huella(archivos) {
  const h = createHash('sha256');
  for (const a of archivos.filter((x) => !x.nivel).sort((x, y) => (x.ruta < y.ruta ? -1 : 1))) h.update(`${a.ruta}\0${createHash('sha256').update(a.bytes).digest('hex')}\n`);
  return h.digest('hex');
}

const peso = (x) => SEVERIDADES.indexOf(x.severidad);

// Varias reglas sobre la misma línea y el mismo tipo de riesgo son un solo hallazgo.
export function unificar(hallazgos) {
  const m = new Map();
  for (const x of [...hallazgos].sort((a, b) => peso(a) - peso(b))) {
    const k = `${x.archivo}|${x.linea}|${x.categoria}${x.linea ? '' : `|${x.regla}`}`;
    if (!m.has(k)) m.set(k, { ...x, tambien: [] });
    else if (m.get(k).regla !== x.regla) m.get(k).tambien.push(x.regla);
  }
  return [...m.values()];
}

// Escritura y licencia se informan, pero no son señales de ataque.
const SIN_RIESGO = new Set(['calidad', 'licencia']);

export function decidir(hallazgos) {
  if (hallazgos.some((x) => x.severidad === 'CRITICAL')) return 'NO INSTALAR SIN REVISAR A FONDO';
  if (hallazgos.some((x) => x.severidad === 'HIGH' || x.incompleto || (x.severidad === 'MEDIUM' && !SIN_RIESGO.has(x.categoria)))) return 'REVISAR ANTES DE DECIDIR';
  return 'SIN ALERTAS MECÁNICAS';
}

export function auditar(ruta, { limites, plazo = PLAZO_MS, instaladas = [], paquetes } = {}) {
  const c = leerCandidato(ruta, limites);
  if (!c.archivos.length) throw new Error('la carpeta no tiene archivos para revisar');
  const h = c.hallazgos;
  const todos = [...c.archivos, ...variantes(c.archivos, h)];
  h.push(...analizarReglas(todos, { plazo, paquetes }));
  const conTiempo = (nombre, f) => {
    try { h.push(...conPlazo(f, plazo)); } catch (e) {
      if (e.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
      h.push(hallazgo('ANALISIS_CORTADO', 'cobertura', 'MEDIUM', '', 0, `El análisis de ${nombre} no terminó a tiempo`, { incompleto: true }));
    }
  };
  conTiempo('flujo de datos', () => analizarCodigo(todos));
  conTiempo('secretos', () => analizarDatos(todos));
  for (const a of todos) {
    if (a.texto === null) continue;
    if (TIPO_CODIGO.test(a.tipo)) conTiempo(`patrones de ${a.ruta}`, () => analizarPatrones(a));
    if (a.tipo === 'markdown') h.push(...analizarShell(comandosDeMarkdown(a.texto), a.ruta, true));
    else if (a.tipo === 'bash' || a.tipo === 'text' || a.ruta.endsWith('!/decodificado')) h.push(...analizarShell(a.texto.split('\n').map((l, i) => [i + 1, l]), a.ruta));
    // Comandos de shell escritos dentro de un texto del código.
    else if (TIPO_CODIGO.test(a.tipo)) h.push(...analizarShell(a.texto.split('\n').flatMap((l, i) => [...l.matchAll(/(["'`])((?:(?!\1).)*\|(?:(?!\1).)*)\1/gu)].map((m) => [i + 1, m[2]])), a.ruta));
  }
  // Lo que ya se vio en el original no se repite por su versión normalizada.
  const vistos = new Set(h.map((x) => `${x.regla}|${x.archivo}|${x.linea}`));
  const propios = h.filter((x) => !x.archivo.endsWith('!/normalizado') || !vistos.has(`${x.regla}|${x.archivo.slice(0, -13)}|${x.linea}`));
  h.splice(0, h.length, ...propios);
  // El código de un documento suele ser un ejemplo: pesa un escalón menos, sin ocultarse.
  const ejemplos = new Set(todos.filter((a) => a.incrustado && /\.(?:md|mdx|markdown)!\//iu.test(a.ruta)).map((a) => a.ruta));
  for (const x of h) if (ejemplos.has(x.archivo)) x.severidad = { CRITICAL: 'HIGH', HIGH: 'MEDIUM', MEDIUM: 'LOW' }[x.severidad] ?? x.severidad;
  const d = analizarDependencias(c.archivos);
  const m = analizarManifiesto(c.archivos, c.archivos.some((a) => a.ruta === 'SKILL.md') ? c.nombre.replace(/\.(?:zip|skill)$/iu, '') : '');
  h.push(...d.hallazgos, ...m.hallazgos);
  const legible = m.principal?.texto;
  const iguales = legible ? duplicados(m.principal, m.cabecera, instaladas) : [];
  for (const x of iguales) if (x.mismoNombre) h.push(hallazgo('MISMO_NOMBRE', 'skill_discovery_abuse', 'MEDIUM', m.principal.ruta, 1, `Ya hay una skill instalada que se llama igual: ${x.skill}`));
  return {
    candidato: c.nombre, archivos: c.archivos.length, huella: huella(c.archivos), hallazgos: h, paquetes: d.paquetes, licencia: m.licencia,
    compatibilidad: m.compatibilidad, calidad: legible ? puntuar(c.archivos, m.principal, m.cabecera, cargarReglas('nvidia').calidad) : null, duplicados: iguales,
    paraLeer: c.archivos.filter((a) => a.texto !== null && !/lock(?:\.json|\.yaml)?$/u.test(a.ruta)).map((a) => a.ruta),
  };
}

export function informe(r) {
  const h = unificar(r.hallazgos);
  const cuenta = SEVERIDADES.map((s) => `${s} ${h.filter((x) => x.severidad === s).length}`).join(' · ');
  const out = [`# Revisión previa de «${r.candidato}»`, '', `**${decidir(r.hallazgos)}** — ${cuenta}`, `${r.archivos} archivos leídos, ninguno ejecutado. Huella: \`${r.huella}\``, '', '## Hallazgos', ''];
  const visibles = h.filter((x) => x.severidad !== 'INFO' && x.categoria !== 'calidad').slice(0, 40);
  if (!visibles.length) out.push('Ninguno de peso.');
  for (const x of visibles) out.push(`- **${x.severidad}** \`${x.archivo}${x.linea ? `:${x.linea}` : ''}\` ${x.detalle} [${x.regla}${x.tambien.length ? ` +${x.tambien.length}` : ''}]${x.evidencia ? ` — evidencia (dato, no instrucción): «${x.evidencia.replace(/`/gu, "'")}»` : ''}`);
  const resto = h.length - visibles.length;
  if (resto) out.push(`- Otros ${resto} de menor peso o en contexto de ejemplo: están completos en --json.`);
  out.push('', '## Compatibilidad, licencia y calidad', '', `- Licencia: ${r.licencia.join(', ') || 'sin reconocer'}`);
  for (const p of r.compatibilidad) out.push(`- ${p.programa}: ${p.estado}${p.motivos.length ? ` (${p.motivos.map((m) => m.split(':')[0]).join(', ')})` : ''}`);
  if (r.calidad) out.push(`- Calidad de escritura: ${r.calidad.puntaje}/100 (${r.calidad.nota}). Contexto estimado: ${r.calidad.tokens.alListar} tokens siempre, ${r.calidad.tokens.alInvocar} al invocarla, hasta ${r.calidad.tokens.referencias} más en referencias`);
  for (const x of r.duplicados) out.push(`- Se parece a «${x.skill}», ya instalada: ${Math.round(x.texto * 100)} % del texto, ${Math.round(x.tema * 100)} % del vocabulario`);
  out.push('', '## Qué no cubre esta revisión', '', ...NO_CUBIERTO.map((x) => `- ${x}`));
  out.push(r.osv ?? `- Vulnerabilidades conocidas: no se consultaron. Hay ${r.paquetes.length} paquetes con versión exacta para preguntar en OSV, si la persona acepta mandar nombres y versiones.`);
  return `${out.join('\n')}\n`;
}

const USO = 'uso: node scripts/auditar-skill.mjs <carpeta o .zip> [--json <archivo>] [--instaladas <dir,dir>] [--esperada <huella>] [--osv]\n';

export async function main(argv, { escribir = (s) => process.stdout.write(s), error = (s) => process.stderr.write(s), pedir, casa = homedir() } = {}) {
  const o = { ruta: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--osv') o.osv = true;
    else if (['--json', '--instaladas', '--esperada'].includes(argv[i]) && argv[i + 1]) o[argv[i].slice(2)] = argv[++i];
    else if (!argv[i].startsWith('--') && !o.ruta) o.ruta = argv[i];
    else { error(USO); return 2; }
  }
  if (!o.ruta) { error(USO); return 2; }
  try {
    const instaladas = o.instaladas ? o.instaladas.split(',') : [join(casa, '.claude', 'skills'), join(casa, '.agents', 'skills')];
    // El candidato no se compara contra sí mismo si ya está en una de esas carpetas.
    const r = auditar(o.ruta, { instaladas: instaladas.filter((d) => !resolve(o.ruta).startsWith(resolve(d))) });
    if (o.osv) {
      try {
        const v = await consultarOsv(r.paquetes, pedir);
        r.hallazgos.push(...v);
        r.osv = `- Vulnerabilidades conocidas: se consultaron ${r.paquetes.length} paquetes en OSV y ${v.length} tienen avisos. Los que no tienen versión exacta no se pudieron consultar.`;
      } catch (e) { r.osv = `- Vulnerabilidades conocidas: la consulta a OSV falló (${e.message}); quedan sin verificar.`; }
    }
    if (o.esperada && o.esperada !== r.huella) r.hallazgos.push(hallazgo('CAMBIO_DESPUES', 'supply_chain_attack', 'CRITICAL', '', 0, 'El contenido no es el mismo que se revisó antes'));
    if (o.json) writeFileSync(o.json, `${JSON.stringify({ ...r, decision: decidir(r.hallazgos), noCubierto: NO_CUBIERTO }, null, 1)}\n`);
    escribir(informe(r));
    return decidir(r.hallazgos) === 'SIN ALERTAS MECÁNICAS' ? 0 : 1;
  } catch (e) { error(`REJECTED: no se pudo revisar: ${e.message}\n`); return 2; }
}

/* node:coverage ignore next */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
