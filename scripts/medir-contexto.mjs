#!/usr/bin/env node
// medir-contexto.mjs — estima cuántos tokens ocupan los archivos que una sesión nueva de Claude Code lee
// antes del primer mensaje, y avisa si hay conectores MCP prendidos que el proyecto no declaró.
// Sólo lee: no borra ni cambia nada.
//
// Usage: node scripts/medir-contexto.mjs [--home DIR] [--proyecto DIR] [--check]
//
// Qué mide (cada archivo o carpeta es un «bloque»; tokens ≈ bytes / 4):
//   ~/.claude/CLAUDE.md · CLAUDE.md, .claude/CLAUDE.md, CLAUDE.local.md y AGENTS.md del proyecto ·
//   los archivos que CLAUDE.md importa con @ruta (un nivel) · .claude/rules/*.md · .ia-stack/ESTADO.md ·
//   la memoria automática (~/.claude/projects/<carpeta del proyecto con guiones>/memory/*.md) ·
//   .claude/memory/*.md del proyecto.
//
// Conectores: un conector es un servidor MCP declarado en `.mcp.json`. El contrato del proyecto es
// `.ia-stack/conectores.json` con {"permitidos": ["nombre", ...]}.
//
// Exit: 0 ok o sólo avisos · 1 opción desconocida o falta un valor · con --check, también 1 si hay conectores
//   fuera del contrato, si un JSON está mal escrito o si «permitidos» no es una lista. Sin --check esos
//   casos se avisan y sale 0.
//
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

const OPCIONES = new Set(['--home', '--proyecto', '--check']);
const leer = (ruta) => (existsSync(ruta) && statSync(ruta).isFile() ? readFileSync(ruta, 'utf8') : null);

// Devuelve null si no existe; { invalido: ruta } si no es JSON válido (no se disfraza de «sin contrato»).
function leerJson(ruta) {
  const t = leer(ruta);
  if (t === null) return null;
  try { return JSON.parse(t); } catch { return { invalido: ruta }; }
}

function carpeta(ruta) {
  if (!existsSync(ruta) || !statSync(ruta).isDirectory()) return null;
  return readdirSync(ruta).filter((n) => n.endsWith('.md') && statSync(join(ruta, n)).isFile())
    .map((n) => readFileSync(join(ruta, n), 'utf8')).join('');
}

function imports(texto, base) {
  if (!texto) return null;
  return [...texto.matchAll(/(?:^|\s)@([^\s]+)/g)].map((m) => leer(resolve(base, m[1])) ?? '').join('');
}

export function medir({ home = homedir(), proyecto = process.cwd() } = {}) {
  const claudeMd = leer(join(proyecto, 'CLAUDE.md'));
  const fuentes = [
    ['CLAUDE.md global', leer(join(home, '.claude', 'CLAUDE.md'))],
    ['CLAUDE.md proyecto', claudeMd],
    ['imports @ de CLAUDE.md', imports(claudeMd, proyecto)],
    ['.claude/CLAUDE.md proyecto', leer(join(proyecto, '.claude', 'CLAUDE.md'))],
    ['CLAUDE.local.md', leer(join(proyecto, 'CLAUDE.local.md'))],
    ['AGENTS.md proyecto', leer(join(proyecto, 'AGENTS.md'))],
    ['.claude/rules', carpeta(join(proyecto, '.claude', 'rules'))],
    ['ESTADO.md', leer(join(proyecto, '.ia-stack', 'ESTADO.md'))],
    ['memoria automática', carpeta(join(home, '.claude', 'projects', slug(resolve(proyecto)), 'memory'))],
    ['memoria del proyecto', carpeta(join(proyecto, '.claude', 'memory'))],
  ];
  const bloques = fuentes
    .filter(([, t]) => t !== null && t !== '')
    .map(([nombre, t]) => ({ nombre, tokens: tokens(t) }))
    .sort((a, b) => b.tokens - a.tokens);
  return { bloques, total: bloques.reduce((s, b) => s + b.tokens, 0) };
}

export const conectoresFuera = (prendidos, permitidos) =>
  prendidos.filter((c) => !permitidos.includes(c)).sort();

function main(argv) {
  const desconocida = argv.find((a, i) => a.startsWith('--') && !OPCIONES.has(a) && !['--home', '--proyecto'].includes(argv[i - 1]));
  if (desconocida) { console.error(`opción desconocida: ${desconocida}`); return 1; }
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

  const mcp = leerJson(join(proyecto, '.mcp.json'));
  const contrato = leerJson(join(proyecto, '.ia-stack', 'conectores.json'));
  const roto = [mcp, contrato].find((j) => j?.invalido);
  if (roto) { console.log(`JSON inválido: ${roto.invalido}`); return check ? 1 : 0; }
  if (!mcp) { console.log('conectores: sin conectores declarados (no hay .mcp.json)'); return 0; }
  if (!contrato) { console.log('conectores: sin contrato (.ia-stack/conectores.json)'); return 0; }
  const permitidos = contrato.permitidos ?? [];
  if (!Array.isArray(permitidos)) { console.log('conectores: contrato inválido («permitidos» debe ser una lista)'); return check ? 1 : 0; }
  const fuera = conectoresFuera(Object.keys(mcp.mcpServers ?? {}), permitidos);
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
