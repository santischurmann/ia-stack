#!/usr/bin/env node
// rastro.mjs — en qué se fueron los tokens de las últimas sesiones de Claude Code en este proyecto.
//
// Usage: node scripts/rastro.mjs [sesiones] [--ultimas 5] [--proyecto DIR] [--home DIR]
//        node scripts/rastro.mjs comparar --antes <id,id,id> --despues <id,id,id>
//
// POR QUE EXISTE. El gasto grande casi nunca es lo que el agente escribe: es lo que lee y se vuelve a pagar en cada turno. Muestra por
// sesión el arranque (la entrada de la primera respuesta: lo fijo más el primer mensaje), los tokens por modelo (cada respuesta una sola vez, aunque el registro la repita), los subagentes,
// el mismo rango de un archivo releído 3 veces o más sin un Edit o Write en ese mismo contexto, las salidas de más de 20.000 caracteres y los comandos que devuelven mucho más de una vez.
// `comparar` mide si un cambio ahorró: la misma tarea, tres veces antes y tres después.
//
// PRIVACIDAD. Lee los registros locales y no los manda a ningún lado. Imprime cantidades, rutas del proyecto y, de cada comando,
// sólo el programa si es uno conocido y su subcomando; nunca contenido, argumentos ni rutas de afuera.
//
// LIMITES HONESTOS. El formato de los registros es interno de Claude Code: si cambia, dice «formato no reconocido» en vez de informar
// cero. No mide imágenes. El peso usa las proporciones de contracts/precio-relativo.json: no es la factura. Que dos
// grupos no se pisen con tres corridas es un indicio, no una prueba. Exit: 0 · 1 sin datos o no comparables · 2 uso.
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { slug } from './medir-contexto.mjs';

const PRECIO = JSON.parse(readFileSync(new URL('../contracts/precio-relativo.json', import.meta.url), 'utf8'));
const [RELECTURAS, PESADA, RUIDO, AVISOS] = [3, 20000, 2000, 8];
const ASIGNACION = /^\s*(?:\$env:)?\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s;]*)\s*;?/u;
const CON_SUBCOMANDO = /^(?:git|gh|npm|npx|pnpm|yarn|bun|cargo|go|dotnet|docker|uv|make)$/u;
const CONOCIDO = /^(?:node|python3?|py|pip|pytest|jest|vitest|eslint|tsc|deno|curl|java|mvn|gradle|php|composer|ruby|bundle|rails|terraform|kubectl|psql|playwright|claude|graphify)$/iu;
const LECTURA = /^(?:cat|sed|head|tail|less|ls|find|grep|rg|awk|wc|Get-Content|Get-ChildItem|Select-String)$/iu;
const CAMPOS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/gu, '.');
export function mediana(l) {
  const o = [...l].sort((a, b) => a - b);
  return Math.round((o[Math.floor((o.length - 1) / 2)] + o[Math.floor(o.length / 2)]) / 2);
}
/** Peso en «entrada nueva de Opus», o null si no se conoce el precio relativo del modelo. */
export function peso(u, modelo) {
  const familia = /(?:fable|opus|sonnet|haiku)/u.exec(modelo)?.[0];
  const t = PRECIO.tokens;
  return familia ? Math.round((u.nuevos * t.nuevos + (u.escritos - u.hora) * t.escritos + u.hora * t.escritos_una_hora + u.releidos * t.releidos + u.salida * t.salida) * PRECIO.modelos[familia]) : null;
}

/** Programa y subcomando, sin argumentos: un argumento puede traer una clave. */
export function comando(texto) {
  let resto = texto.replace(/^\s*(?:cd|Set-Location)\s+[^&;\n]+(?:&&|;|\n)/iu, '').replace(/^\s*&\s*/u, '');
  while (ASIGNACION.test(resto)) resto = resto.replace(ASIGNACION, '');
  const palabras = resto.trim().split(/\s+/u);
  const programa = palabras[0].replace(/["']/gu, '').split(/[\\/]/u).at(-1).replace(/\.(?:exe|cmd)$/iu, '');
  if (CON_SUBCOMANDO.test(programa)) return /^[a-z][a-z-]*$/iu.test(palabras[1] ?? '') ? `${programa} ${palabras[1]}` : programa;
  return CONOCIDO.test(programa) || LECTURA.test(programa) ? programa : '(comando)';
}

/** La fila de una línea, o nada: la última puede estar a medio escribir. */
const fila = (l) => { try { return [JSON.parse(l)]; } catch { return []; } };
async function* filas(ruta) {
  // Se corta sólo en \n: `readline` corta también en U+2028 y U+2029, que JSON deja sin escapar dentro de un texto.
  let resto = '';
  for await (const trozo of createReadStream(ruta, 'utf8')) {
    const lineas = (resto + trozo).split('\n');
    resto = lineas.pop();
    yield* lineas.flatMap(fila);
  }
  yield* fila(resto);
}

/** Lo medido en un registro, o por qué no se pudo medir: «sin respuestas» o «formato no reconocido». */
async function medir(ruta) {
  const respuestas = new Map();
  const [llamadas, resultados] = [new Map(), []];
  let [raras, ajenas] = [0, 0];
  for await (const { type, message: m } of filas(ruta)) {
    if (type !== 'assistant' && m?.role === 'assistant') ajenas++;
    if (type === 'assistant' && m?.model !== '<synthetic>') {
      const u = m?.usage;
      if (!m?.id || !m.model || !CAMPOS.every((k) => Number.isFinite(u?.[k]))) { raras++; continue; }
      respuestas.set(m.id, { modelo: m.model, nuevos: u.input_tokens, hora: u.cache_creation?.ephemeral_1h_input_tokens ?? 0, escritos: u.cache_creation_input_tokens, releidos: u.cache_read_input_tokens, salida: u.output_tokens });
    }
    for (const c of Array.isArray(m?.content) ? m.content : []) {
      if (c.type === 'tool_use') llamadas.set(c.id, c);
      if (c.type === 'tool_result') resultados.push({ de: c.tool_use_id, largo: typeof c.content === 'string' ? c.content.length : (c.content ?? []).reduce((s, x) => s + (x.text?.length ?? 0), 0) });
    }
  }
  // Hay filas auxiliares con ese rol en un registro sano: sólo delatan un cambio de formato si no apareció ninguna respuesta.
  if (raras > 0 || (respuestas.size === 0 && ajenas > 0)) return 'formato no reconocido';
  if (respuestas.size === 0) return 'sin respuestas';
  const [primera] = respuestas.values();
  return { respuestas: [...respuestas.values()], arranque: primera.nuevos + primera.escritos + primera.releidos, usos: resultados.flatMap((r) => (llamadas.has(r.de) ? [{ ...llamadas.get(r.de), largo: r.largo }] : [])) };
}

function sumar(respuestas) {
  const por = new Map();
  for (const r of respuestas) {
    const t = por.get(r.modelo) ?? { nuevos: 0, escritos: 0, hora: 0, releidos: 0, salida: 0 };
    for (const k of Object.keys(t)) t[k] += r[k];
    por.set(r.modelo, t);
  }
  return por;
}

async function sesion(dir, id) {
  const principal = await medir(join(dir, `${id}.jsonl`));
  if (typeof principal === 'string') return principal;
  const sub = join(dir, id, 'subagents');
  const agentes = [];
  let raros = 0;
  // Los agentes de un workflow quedan más adentro: subagents/workflows/<corrida>/agent-*.jsonl.
  for (const f of existsSync(sub) ? readdirSync(sub, { recursive: true }).filter((x) => /(?:^|[\\/])agent-[^\\/]*\.jsonl$/u.test(x)) : []) {
    const a = await medir(join(sub, f));
    if (typeof a !== 'string') agentes.push(a); else if (a !== 'sin respuestas') raros++;
  }
  return { ...principal, agentes, raros, por: sumar([principal, ...agentes].flatMap((x) => x.respuestas)) };
}

/** Una sola clave por archivo: Windows no distingue mayúsculas en las rutas. */
export const claveDe = (ruta, plataforma = process.platform) => (plataforma === 'win32' ? ruta.toLowerCase() : ruta);

/** `contextos`: las llamadas de la sesión y de cada subagente por separado; releer sólo cuenta dentro del mismo contexto. */
function fugas(contextos, proyecto) {
  const donde = (ruta) => { const r = relative(proyecto, resolve(proyecto, ruta)); return r.startsWith('..') || isAbsolute(r) ? '(fuera del proyecto)' : r.replaceAll('\\', '/'); };
  const [leidos, ediciones, comandos, nombres, s] = [new Map(), new Map(), new Map(), new Map(), []];
  const sumarA = (m, c, largo) => { const t = m.get(c) ?? { n: 0, largo: 0 }; m.set(c, { n: t.n + 1, largo: t.largo + largo }); };
  for (const [k, usos] of contextos.entries()) for (const u of usos) {
    const ruta = u.input?.file_path ?? u.input?.notebook_path;
    const real = ruta ? `${k} ${claveDe(resolve(proyecto, ruta))}` : null;
    if (real && /^(?:Edit|Write|NotebookEdit)$/u.test(u.name)) ediciones.set(real, (ediciones.get(real) ?? 0) + 1);
    else if (u.name === 'Read' && real) {
      const r = donde(u.input.file_path);
      if (!nombres.has(real)) nombres.set(real, r);
      sumarA(leidos, JSON.stringify([real, ediciones.get(real), u.input.offset, u.input.limit, u.input.pages]), u.largo);
      if (u.largo > PESADA) s.push([u.largo, `lectura de ${num(u.largo)} caracteres: ${r} → pedila por rango o usá mapa.mjs esquema`]);
    } else if (/^(?:Bash|PowerShell)$/u.test(u.name)) {
      if (u.largo > RUIDO) sumarA(comandos, comando(u.input?.command ?? ''), u.largo);
    } else if (u.largo > PESADA) s.push([u.largo, `ruidoso (${num(u.largo)} caracteres): ${/^[A-Z][A-Za-z]+$/u.test(u.name) ? u.name : '(herramienta externa)'} → pedí menos por vez`]);
  }
  for (const [clave, { n, largo }] of leidos) if (n >= RELECTURAS) s.push([largo, `releído ×${n}: ${nombres.get(JSON.parse(clave)[0])} → puede que ya estuviera en el contexto (salvo que lo haya cambiado un subagente o un comando, o que la conversación se haya compactado)`]);
  for (const [c, t] of comandos) if (t.n >= 2 || t.largo > PESADA) s.push([t.largo, `ruidoso ×${t.n} (${num(t.largo)} caracteres): ${c === '(comando)' ? '(varios no reconocidos)' : c} → ${c === '(comando)' ? 'mirá cuáles fueron' : LECTURA.test(c) ? 'buscá con mapa.mjs y leé por rango' : 'corrélo con salida-corta.mjs'}`]);
  return [...s.sort((a, b) => b[0] - a[0]).slice(0, AVISOS).map((x) => `  ${x[1]}`), ...(s.length > AVISOS ? [`  … ${s.length - AVISOS} más`] : [])];
}

export function comparar(antes, despues) {
  if (antes.length < 3 || despues.length < 3) return 'no concluyente: hacen falta 3 corridas o más de cada lado';
  const [a, d] = [mediana(antes), mediana(despues)];
  const cambio = Math.round((d / a - 1) * 100);
  const veredicto = Math.max(...despues) < Math.min(...antes) ? 'indicio de ahorro' : Math.min(...despues) > Math.max(...antes) ? 'indicio de gasto mayor' : 'no concluyente, los rangos se pisan';
  return `peso mediano ${num(a)} → ${num(d)} (equivale a entrada nueva de Opus; no son tokens ni factura) (${cambio > 0 ? '+' : ''}${cambio} %): ${veredicto}`;
}

const USO = 'uso: rastro.mjs [sesiones] [--ultimas N] | comparar --antes <id,id,id> --despues <id,id,id> [--proyecto DIR] [--home DIR]';

export async function main(argv) {
  const orden = argv[0]?.startsWith('--') === false ? argv[0] : 'sesiones';
  const resto = argv[0] === orden ? argv.slice(1) : argv;
  const o = { home: homedir(), proyecto: process.cwd(), ultimas: '5' };
  for (let i = 0; i < resto.length;) {
    const k = resto[i].slice(2);
    const valores = [];
    for (i++; i < resto.length && !resto[i].startsWith('--'); i++) valores.push(resto[i]);
    // Con espacios después de las comas, la consola parte la lista en varios argumentos.
    const lista = k === 'antes' || k === 'despues';
    if (!['home', 'proyecto', ...(orden === 'comparar' ? ['antes', 'despues'] : ['ultimas'])].includes(k) || valores.length === 0 || (valores.length > 1 && !lista)) { console.error(USO); return 2; }
    o[k] = valores.join(',');
  }
  const ids = [o.antes, o.despues].map((x) => x?.split(/,+/u) ?? []);
  const vale = orden === 'sesiones' ? /^[1-9]\d*$/u.test(o.ultimas) : orden === 'comparar' && ids.every((l) => l.length > 0 && l.every((x) => /^[\w-]+$/u.test(x)));
  if (!vale) { console.error(USO); return 2; }
  const dir = join(o.home, '.claude', 'projects', slug(resolve(o.proyecto)));
  const todas = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(0, -6)) : [];
  if (todas.length === 0) { console.error(`sin registros de Claude Code para ${resolve(o.proyecto)}: corrélo desde la carpeta donde abriste la sesión o pasá --proyecto DIR`); return 1; }
  if (orden === 'comparar') {
    if (new Set(ids.flat()).size !== ids.flat().length) { console.error('hay una sesión repetida: cada corrida cuenta una vez'); return 1; }
    const falta = ids.flat().find((id) => !todas.includes(id));
    if (falta) { console.error(`no existe la sesión ${falta}`); return 1; }
    const grupos = [];
    for (const l of ids) { const g = []; for (const id of l) g.push(await sesion(dir, id)); grupos.push(g); }
    const malas = grupos.flat().flatMap((s, i) => (typeof s === 'string' ? [`${ids.flat()[i]}: ${s}`] : s.raros > 0 ? [`${ids.flat()[i]}: un subagente con formato no reconocido`] : []));
    if (malas.length > 0) { console.error(`no se compara. ${malas.join(' · ')}`); return 1; }
    const nuevo = grupos.flat().flatMap((s) => [...s.por.keys()]).find((m) => peso({}, m) === null);
    if (nuevo) { console.error(`no conozco el precio relativo de ${nuevo}: no se compara`); return 1; }
    console.log(comparar(...grupos.map((g) => g.map((s) => [...s.por].reduce((t, [m, u]) => t + peso(u, m), 0)))));
    if (ids.some((l) => l.length < 3)) return 1;
    console.log('Vale sólo si las dos series hicieron la misma tarea y terminaron bien: eso lo comprueba quien compara.');
    return 0;
  }
  const recientes = todas.map((id) => ({ id, t: statSync(join(dir, `${id}.jsonl`)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, Number(o.ultimas));
  let medidas = 0;
  for (const { id } of recientes) {
    const s = await sesion(dir, id);
    if (typeof s === 'string') { console.log(`SESIÓN ${id}: ${s}`); continue; }
    medidas++;
    console.log(`SESIÓN ${id} · arranque ${num(s.arranque)} (incluye el primer mensaje) · ${s.respuestas.length} respuestas propias${s.agentes.length > 0 ? '; abajo, tokens con subagentes' : ''}`);
    for (const [m, u] of s.por) console.log(`  ${m}: nuevos ${num(u.nuevos)} · escritos ${num(u.escritos)} · releídos ${num(u.releidos)} · salida ${num(u.salida)}`);
    if (s.agentes.length > 0) console.log(`  ${s.agentes.length} ${s.agentes.length === 1 ? 'subagente' : 'subagentes'}, arranque mediano ${num(mediana(s.agentes.map((a) => a.arranque)))}`);
    if (s.raros > 0) console.log(`  ${s.raros} subagente(s) sin medir: formato no reconocido, el total queda corto`);
    const f = fugas([s, ...s.agentes].map((x) => x.usos), resolve(o.proyecto));
    if (f.length > 0) console.log(f.join('\n'));
  }
  return medidas > 0 ? 0 : 1;
}

if (process.argv[1]?.endsWith('rastro.mjs')) process.exitCode = await main(process.argv.slice(2));
