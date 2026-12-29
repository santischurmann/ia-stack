#!/usr/bin/env node
// medir-contexto.mjs — estima cuántos tokens (la unidad que limita cuánto puede leer la IA) ocupan los archivos que una sesión nueva de Claude Code lee
// antes del primer mensaje, y avisa si `.mcp.json` declara conectores MCP que el contrato del proyecto no permite.
// Sólo lee: no borra ni cambia nada.
//
// Usage: node scripts/medir-contexto.mjs [--home DIR] [--proyecto DIR] [--check]
//   --home: carpeta personal donde está .claude (por defecto, la del usuario actual).
//   --proyecto: carpeta del proyecto a medir (por defecto, la carpeta actual).
//   --check: con problemas en los conectores sale 1 (útil en automatizaciones); sin esto sólo avisa.
//
// Qué mide (cada archivo o carpeta es un «bloque»; tokens ≈ bytes / 4):
//   ~/.claude/CLAUDE.md · CLAUDE.md, .claude/CLAUDE.md, CLAUDE.local.md y AGENTS.md del proyecto ·
//   los archivos que el CLAUDE.md raíz del proyecto importa con @ruta o @~/ruta (un nivel) · .claude/rules/*.md · .ia-stack/ESTADO.md ·
//   la memoria automática (sólo el índice ~/.claude/projects/<ruta del proyecto con guiones>/memory/MEMORY.md; ej. C:\\x\\y → C--x-y) ·
//   .claude/memory/*.md del proyecto.
//
// Conectores: un conector es un servidor MCP (un programa que le suma herramientas a la IA) declarado en
// `.mcp.json`. El contrato del proyecto es
// `.ia-stack/conectores.json` con {"permitidos": ["nombre", ...]}.
//
// También avisa instrucciones de más de 200 líneas, con caracteres invisibles, y skills repetidas en el proyecto y la global.
//
// Exit: 0 ok o sólo avisos · 1 opción desconocida, argumento suelto o falta un valor · con --check, también 1 si hay conectores
//   fuera del contrato, si un JSON está mal escrito, si el contrato no es un objeto con «permitidos» como lista
//   o si «mcpServers» no es un objeto. Sin --check esos
//   casos se avisan y sale 0.
//
// Con --check, que falte `.mcp.json` o el contrato no es error: sale 0 con aviso.
// DECISION. Sin contrato de conectores no falla: avisa «sin contrato». Un proyecto recién instalado todavía
// no lo tiene, y fallar ahí bloquearía el arranque por una omisión que el aviso ya hace visible.
// LIMITACIÓN. Las herramientas que trae la propia app (el «host») y los conectores de la cuenta de claude.ai
// no viven en archivos: el script no los ve. Para esos, mirar el panel de contexto de la app.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const tokens = (texto) => Math.ceil(Buffer.byteLength(texto, 'utf8') / 4);
export const slug = (ruta) => ruta.replace(/[^A-Za-z0-9]/g, '-');

const MAX_LINEAS = 200;
const INVISIBLES = /[\u200b\u200c\u2060\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/u;
const OPCIONES = new Set(['--home', '--proyecto', '--check']);
const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Lo que no se puede leer (no existe, symlink roto, sin permiso) se salta en vez de romper.
const leer = (ruta) => {
  try { return statSync(ruta).isFile() ? readFileSync(ruta, 'utf8') : null; } catch { return null; }
};

// Devuelve undefined si no existe (un JSON `null` es otra cosa: contrato inválido); { invalido: ruta } si no es JSON válido (no se disfraza de «sin contrato»).
function leerJson(ruta) {
  const t = leer(ruta);
  if (t === null) return undefined;
  // El Bloc de notas de Windows puede guardar un BOM al principio: no es un error de sintaxis.
  try { return JSON.parse(t.replace(/^﻿/, '')); } catch { return { invalido: ruta }; }
}

function carpeta(ruta) {
  let nombres;
  try { nombres = readdirSync(ruta); } catch { return null; }
  return nombres.filter((n) => /\.md$/i.test(n)).map((n) => leer(join(ruta, n)) ?? '').join('');
}

// `yaContados`: rutas que ya son un bloque propio; importarlas no las suma dos veces.
function imports(texto, base, home, yaContados) {
  if (!texto) return null;
  const ruta = (r) => (/^~[\\/]/.test(r) ? join(home, r.slice(2)) : resolve(base, r));
  // Lo que está en bloques de código o entre comillas invertidas es ejemplo, no import.
  const limpio = texto.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const rutas = [...limpio.matchAll(/(?:^|\s)@([^\s]+)/g)].map((m) => ruta(m[1].replace(/[,;:.)]+$/, '')));
  return [...new Set(rutas)].filter((r) => !yaContados.includes(r)).map((r) => leer(r) ?? '').join('');
}

export function medir({ home = homedir(), proyecto = process.cwd() } = {}) {
  const p = (...r) => resolve(proyecto, ...r);
  const propios = {
    global: join(home, '.claude', 'CLAUDE.md'), claude: p('CLAUDE.md'), dotClaude: p('.claude', 'CLAUDE.md'),
    local: p('CLAUDE.local.md'), agents: p('AGENTS.md'), estado: p('.ia-stack', 'ESTADO.md'),
  };
  const claudeMd = leer(propios.claude);
  const fuentes = [
    ['CLAUDE.md global', leer(propios.global)],
    ['CLAUDE.md proyecto', claudeMd],
    ['imports @ de CLAUDE.md', imports(claudeMd, proyecto, home, Object.values(propios))],
    ['.claude/CLAUDE.md proyecto', leer(propios.dotClaude)],
    ['CLAUDE.local.md', leer(propios.local)],
    ['AGENTS.md proyecto', leer(propios.agents)],
    ['.claude/rules', carpeta(p('.claude', 'rules'))],
    ['ESTADO.md', leer(propios.estado)],
    // Al arrancar se carga sólo el índice MEMORY.md; los demás archivos de memoria se leen bajo demanda.
    ['memoria automática', leer(join(home, '.claude', 'projects', slug(resolve(proyecto)), 'memory', 'MEMORY.md'))],
    ['memoria del proyecto', carpeta(join(proyecto, '.claude', 'memory'))],
  ];
  const bloques = fuentes
    .filter(([, t]) => t !== null && t !== '')
    .map(([nombre, t]) => ({ nombre, tokens: tokens(t) }))
    .sort((a, b) => b.tokens - a.tokens);
  // Se pagan en cada sesión y mandan sobre el agente: ni largas ni con texto que una persona no ve.
  const avisos = fuentes.filter(([, t]) => t).flatMap(([nombre, t]) => {
    const n = t.trimEnd().split('\n').length;
    return [...(n > MAX_LINEAS ? [`${nombre} tiene ${n} líneas (más de ${MAX_LINEAS}): acortalo y comprobalo con comprimir.mjs`] : []),
      ...(INVISIBLES.test(t) ? [`${nombre} tiene caracteres invisibles: revisalo a mano, pueden esconder instrucciones`] : [])];
  });
  const skills = (base) => { try { return readdirSync(join(base, '.claude', 'skills')); } catch { return []; } };
  const globales = resolve(home) === resolve(proyecto) ? [] : skills(home);
  avisos.push(...skills(proyecto).filter((x) => globales.includes(x) && x !== 'ia-stack').map((x) => `la skill «${x}» está en el proyecto y en la global: su descripción puede pagarse dos veces`));
  return { bloques, total: bloques.reduce((s, b) => s + b.tokens, 0), avisos };
}

export const conectoresFuera = (prendidos, permitidos) =>
  prendidos.filter((c) => !permitidos.includes(c)).sort();

function main(argv) {
  const esValor = (i) => ['--home', '--proyecto'].includes(argv[i - 1]);
  const desconocida = argv.find((a, i) => a.startsWith('--') && !OPCIONES.has(a) && !esValor(i));
  if (desconocida) { console.error(`opción desconocida: ${desconocida}`); return 1; }
  const suelto = argv.find((a, i) => !a.startsWith('--') && !esValor(i));
  if (suelto) { console.error(`argumento suelto: ${suelto} (¿faltó --proyecto?)`); return 1; }
  for (const k of ['--home', '--proyecto']) {
    const i = argv.indexOf(k);
    if (i >= 0 && (argv[i + 1] === undefined || argv[i + 1].startsWith('--'))) { console.error(`falta el valor de ${k}`); return 1; }
  }
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const check = argv.includes('--check');
  const proyecto = arg('--proyecto') ?? process.cwd();
  const r = medir({ home: arg('--home') ?? homedir(), proyecto });
  for (const b of r.bloques) console.log(`${String(b.tokens).padStart(7)}  ${b.nombre}`);
  console.log(`${String(r.total).padStart(7)}  TOTAL (sin las herramientas de la app)`);
  for (const a of r.avisos) console.log(`AVISO: ${a}`);

  const mcp = leerJson(join(proyecto, '.mcp.json'));
  const contrato = leerJson(join(proyecto, '.ia-stack', 'conectores.json'));
  const roto = [mcp, contrato].find((j) => j?.invalido);
  if (roto) { console.log(`JSON inválido: ${roto.invalido} (corregir la sintaxis)`); return check ? 1 : 0; }
  // Primero la forma de cada archivo presente; recién después se ve si falta alguno.
  if (mcp !== undefined && (!esObjeto(mcp) || (mcp.mcpServers !== undefined && !esObjeto(mcp.mcpServers)))) {
    console.log('conectores: .mcp.json inválido (debe ser un objeto, y «mcpServers» debe ser un objeto)');
    return check ? 1 : 0;
  }
  if (contrato !== undefined && (!esObjeto(contrato) || !Array.isArray(contrato.permitidos))) {
    console.log('conectores: contrato inválido (debe ser {"permitidos": [ ... ]})');
    return check ? 1 : 0;
  }
  if (mcp === undefined) { console.log('conectores: sin conectores declarados (no hay .mcp.json)'); return 0; }
  if (contrato === undefined) { console.log('conectores: sin contrato (.ia-stack/conectores.json)'); return 0; }
  const fuera = conectoresFuera(Object.keys(mcp.mcpServers ?? {}), contrato.permitidos);
  if (fuera.length === 0) { console.log('conectores: todos dentro del contrato'); return 0; }
  console.log(`conectores fuera del contrato: ${fuera.join(', ')}`);
  return check ? 1 : 0;
}

// realpath en los dos lados: en Windows la letra de unidad puede llegar en minúscula.
const esMain = () => {
  try { return realpathSync(fileURLToPath(import.meta.url)).toLowerCase() === realpathSync(process.argv[1]).toLowerCase(); }
  catch { return false; }
};
if (process.argv[1] && esMain()) process.exit(main(process.argv.slice(2)));
