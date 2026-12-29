#!/usr/bin/env node
// rastro.mjs — en qué se fueron los tokens de las últimas sesiones de Claude Code en este proyecto.
//
// Usage: node scripts/rastro.mjs [sesiones] [--ultimas 5] [--proyecto DIR] [--home DIR]
//        node scripts/rastro.mjs comparar --antes <id,id,id> --despues <id,id,id>
//
// POR QUE EXISTE. El gasto grande casi nunca es lo que el agente escribe: es lo que lee y se vuelve a pagar en cada turno. Muestra por
// sesión el arranque fijo, los tokens por modelo (cada respuesta una sola vez, aunque el registro la repita), los subagentes,
// los archivos releídos 3 veces o más, las lecturas de más de 20.000 caracteres y los comandos que devuelven mucho más de una vez.
// `comparar` mide si un cambio ahorró: la misma tarea, tres veces antes y tres después.
//
// PRIVACIDAD. Lee los registros locales y no los manda a ningún lado. Imprime cantidades, rutas del proyecto y a lo sumo dos
// palabras de cada comando; nunca contenido, ni rutas de afuera.
//
// LIMITES HONESTOS. El formato de los registros es interno de Claude Code: si cambia, dice «formato no reconocido» en vez de informar
// cero. El peso usa proporciones aproximadas (escribir caché 1,25; releerla 0,1; salida 5; entrada nueva 1), no es la factura. Que dos
// grupos no se pisen con tres corridas es un indicio, no una prueba. Exit: 0 · 1 sin datos o no comparables · 2 uso.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { slug } from './medir-contexto.mjs';

const [RELECTURAS, PESADA, RUIDO] = [3, 20000, 2000];
const CON_SUBCOMANDO = /^(?:git|gh|npm|npx|pnpm|yarn|bun|cargo|go|dotnet|docker|uv|make)$/u;
const LECTURA = /^(?:cat|sed|head|tail|less|ls|find|grep|rg|awk|wc|Get-Content|Get-ChildItem|Select-String)$/iu;
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/gu, '.');
export const mediana = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
export const peso = (u) => Math.round(u.nuevos + u.escritos * 1.25 + u.releidos * 0.1 + u.salida * 5);

/** Programa y subcomando, sin argumentos: un argumento puede traer una clave. */
export function comando(texto) {
  const palabras = texto.replace(/^\s*cd\s+[^&;\n]+(?:&&|;|\n)/u, '').trim().split(/\s+/u).filter((p) => !/^\w+=/u.test(p));
  const programa = palabras[0]?.split(/[\\/]/u).at(-1).replace(/[^\w.-]/gu, '');
  return programa ? `${programa}${CON_SUBCOMANDO.test(programa) && /^[a-z][a-z-]*$/iu.test(palabras[1] ?? '') ? ` ${palabras[1]}` : ''}` : '(comando)';
}

async function* filas(ruta) {
  for await (const l of createInterface({ input: createReadStream(ruta, 'utf8'), crlfDelay: Infinity })) {
    let f;
    try { f = JSON.parse(l); } catch { continue; } // la última línea puede estar a medio escribir
    yield f;
  }
}

/** Lo medido en un registro, o null si no tiene ninguna respuesta con uso reconocible. */
async function medir(ruta) {
  const respuestas = new Map();
  const [llamadas, resultados] = [new Map(), []];
  for await (const { message: m } of filas(ruta)) {
    if (m?.usage && m.id && m.model && m.model !== '<synthetic>') {
      const u = m.usage;
      respuestas.set(m.id, { modelo: m.model, nuevos: u.input_tokens ?? 0, escritos: u.cache_creation_input_tokens ?? 0, releidos: u.cache_read_input_tokens ?? 0, salida: u.output_tokens ?? 0 });
    }
    for (const c of Array.isArray(m?.content) ? m.content : []) {
      if (c.type === 'tool_use') llamadas.set(c.id, c);
      if (c.type === 'tool_result') resultados.push({ de: c.tool_use_id, largo: typeof c.content === 'string' ? c.content.length : (c.content ?? []).reduce((s, x) => s + (x.text?.length ?? 0), 0) });
    }
  }
  if (respuestas.size === 0) return null;
  const [primera] = respuestas.values();
  return { respuestas: [...respuestas.values()], arranque: primera.nuevos + primera.escritos + primera.releidos, usos: resultados.flatMap((r) => (llamadas.has(r.de) ? [{ ...llamadas.get(r.de), largo: r.largo }] : [])) };
}

function sumar(respuestas) {
  const por = new Map();
  for (const r of respuestas) {
    const t = por.get(r.modelo) ?? { nuevos: 0, escritos: 0, releidos: 0, salida: 0 };
    for (const k of Object.keys(t)) t[k] += r[k];
    por.set(r.modelo, t);
  }
  return por;
}

async function sesion(dir, id) {
  const principal = await medir(join(dir, `${id}.jsonl`));
  if (!principal) return null;
  const sub = join(dir, id, 'subagents');
  const agentes = [];
  for (const f of existsSync(sub) ? readdirSync(sub).filter((x) => x.endsWith('.jsonl')) : []) { const a = await medir(join(sub, f)); if (a) agentes.push(a); }
  return { ...principal, agentes, por: sumar([principal, ...agentes].flatMap((x) => x.respuestas)) };
}

function fugas(usos, proyecto) {
  const donde = (ruta) => { const r = relative(proyecto, resolve(proyecto, ruta)); return r.startsWith('..') || isAbsolute(r) ? '(fuera del proyecto)' : r.replaceAll('\\', '/'); };
  const [leidos, comandos, s] = [new Map(), new Map(), []];
  for (const u of usos) {
    if (u.name === 'Read' && u.input?.file_path) {
      const r = donde(u.input.file_path);
      leidos.set(r, (leidos.get(r) ?? 0) + 1);
      if (u.largo > PESADA) s.push([u.largo, `lectura de ${num(u.largo)} caracteres: ${r} → pedila por rango o usá mapa.mjs esquema`]);
    }
    if (/^(?:Bash|PowerShell)$/u.test(u.name) && u.largo > RUIDO) {
      const c = comando(u.input?.command ?? '');
      const t = comandos.get(c) ?? { n: 0, largo: 0 };
      comandos.set(c, { n: t.n + 1, largo: t.largo + u.largo });
    }
  }
  for (const [r, n] of leidos) if (n >= RELECTURAS && !r.startsWith('(')) s.push([n, `releído ×${n}: ${r} → leelo una vez y por rango`]);
  for (const [c, t] of comandos) if (t.n >= 2) s.push([t.largo, `ruidoso ×${t.n} (${num(t.largo)} caracteres): ${c} → ${LECTURA.test(c) ? 'buscá con mapa.mjs y leé por rango' : 'corrélo con salida-corta.mjs'}`]);
  return s.sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => `  ${x[1]}`);
}

export function comparar(antes, despues) {
  if (antes.length < 3 || despues.length < 3) return 'no concluyente: hacen falta 3 corridas o más de cada lado';
  const [a, d] = [mediana(antes), mediana(despues)];
  const cambio = Math.round((d / a - 1) * 100);
  const veredicto = Math.max(...despues) < Math.min(...antes) ? 'indicio de ahorro' : Math.min(...despues) > Math.max(...antes) ? 'indicio de gasto mayor' : 'no concluyente, los rangos se pisan';
  return `mediana ${num(a)} → ${num(d)} (${cambio > 0 ? '+' : ''}${cambio} %): ${veredicto}`;
}

const USO = 'uso: rastro.mjs [sesiones] [--ultimas N] | comparar --antes <id,id,id> --despues <id,id,id> [--proyecto DIR] [--home DIR]';

export async function main(argv) {
  const orden = argv[0]?.startsWith('--') === false ? argv[0] : 'sesiones';
  const resto = argv[0] === orden ? argv.slice(1) : argv;
  const o = { home: homedir(), proyecto: process.cwd(), ultimas: '5' };
  for (let i = 0; i < resto.length; i += 2) {
    const k = resto[i].slice(2);
    if (!['home', 'proyecto', 'ultimas', 'antes', 'despues'].includes(k) || !resto[i + 1]) { console.error(USO); return 2; }
    o[k] = resto[i + 1];
  }
  const ids = [o.antes, o.despues].map((x) => x?.split(',') ?? []);
  const vale = orden === 'sesiones' ? /^[1-9]\d*$/u.test(o.ultimas) : orden === 'comparar' && ids.every((l) => l.length > 0 && l.every((x) => /^[\w-]+$/u.test(x)));
  if (!vale) { console.error(USO); return 2; }
  const dir = join(o.home, '.claude', 'projects', slug(resolve(o.proyecto)));
  const todas = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6)) : [];
  if (todas.length === 0) { console.error('sin registros de Claude Code para este proyecto'); return 1; }
  if (orden === 'comparar') {
    const falta = ids.flat().find((id) => !todas.includes(id));
    if (falta) { console.error(`no existe la sesión ${falta}`); return 1; }
    const grupos = [];
    for (const l of ids) { const g = []; for (const id of l) g.push(await sesion(dir, id)); grupos.push(g); }
    if (grupos.flat().includes(null)) { console.error('formato no reconocido en alguna sesión: no se compara'); return 1; }
    const modelos = grupos.map((g) => [...new Set(g.flatMap((s) => [...s.por.keys()]))].sort().join(', '));
    if (modelos[0] !== modelos[1]) { console.error(`modelos distintos (${modelos[0]} y ${modelos[1]}): no se compara`); return 1; }
    console.log(comparar(...grupos.map((g) => g.map((s) => [...s.por.values()].reduce((t, u) => t + peso(u), 0)))));
    console.log('Vale sólo si las dos series hicieron la misma tarea y terminaron bien: eso lo comprueba quien compara.');
    return 0;
  }
  const recientes = todas.map((id) => ({ id, t: statSync(join(dir, `${id}.jsonl`)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, Number(o.ultimas));
  for (const { id } of recientes) {
    const s = await sesion(dir, id);
    if (!s) { console.log(`SESIÓN ${id}: formato no reconocido`); continue; }
    console.log(`SESIÓN ${id} · arranque ${num(s.arranque)} · ${s.respuestas.length} respuestas`);
    for (const [m, u] of s.por) console.log(`  ${m}: nuevos ${num(u.nuevos)} · escritos ${num(u.escritos)} · releídos ${num(u.releidos)} · salida ${num(u.salida)}`);
    if (s.agentes.length > 0) console.log(`  ${s.agentes.length} ${s.agentes.length === 1 ? 'subagente' : 'subagentes'}, arranque mediano ${num(mediana(s.agentes.map((a) => a.arranque)))}`);
    const f = fugas([s, ...s.agentes].flatMap((x) => x.usos), resolve(o.proyecto));
    if (f.length > 0) console.log(f.join('\n'));
  }
  return 0;
}

if (process.argv[1]?.endsWith('rastro.mjs')) process.exitCode = await main(process.argv.slice(2));
