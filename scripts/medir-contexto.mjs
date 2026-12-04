#!/usr/bin/env node
// medir-contexto.mjs — estima qué carga una sesión nueva antes del primer mensaje, y qué conectores
// MCP están prendidos fuera del contrato del proyecto.
//
// Usage: node scripts/medir-contexto.mjs [--home DIR] [--proyecto DIR] [--check]
// Imprime una tabla por bloque (tokens ≈ bytes / 4). Con --check sale 1 si hay conectores en `.mcp.json`
// que `.ia-stack/conectores.json` ({"permitidos": [...]}) no permite.
//
// DECISION. Sin contrato de conectores no falla: avisa «sin contrato». Un proyecto recién instalado todavía
// no lo tiene, y fallar ahí bloquearía el arranque por una omisión que el aviso ya hace visible.
// LIMITACIÓN. Las herramientas del host y los conectores de cuenta (claude.ai) no viven en archivos del
// proyecto: el script no los ve. Para esos, mirar el panel de contexto de la app.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const tokens = (texto) => Math.ceil(Buffer.byteLength(texto, 'utf8') / 4);

const leer = (ruta) => (existsSync(ruta) && statSync(ruta).isFile() ? readFileSync(ruta, 'utf8') : null);

function leerJson(ruta) {
  const t = leer(ruta);
  return t === null ? null : JSON.parse(t);
}

function carpeta(ruta) {
  if (!existsSync(ruta) || !statSync(ruta).isDirectory()) return null;
  return readdirSync(ruta).filter((n) => n.endsWith('.md')).map((n) => readFileSync(join(ruta, n), 'utf8')).join('');
}

export function medir({ home = homedir(), proyecto = process.cwd() } = {}) {
  const fuentes = [
    ['CLAUDE.md global', leer(join(home, '.claude', 'CLAUDE.md'))],
    ['CLAUDE.md proyecto', leer(join(proyecto, 'CLAUDE.md'))],
    ['AGENTS.md proyecto', leer(join(proyecto, 'AGENTS.md'))],
    ['ESTADO.md', leer(join(proyecto, '.ia-stack', 'ESTADO.md'))],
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
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const proyecto = arg('--proyecto') ?? process.cwd();
  const r = medir({ home: arg('--home') ?? homedir(), proyecto });
  for (const b of r.bloques) console.log(`${String(b.tokens).padStart(7)}  ${b.nombre}`);
  console.log(`${String(r.total).padStart(7)}  TOTAL (sin herramientas del host)`);

  const mcp = leerJson(join(proyecto, '.mcp.json'));
  const prendidos = Object.keys(mcp?.mcpServers ?? {});
  const contrato = leerJson(join(proyecto, '.ia-stack', 'conectores.json'));
  if (!contrato) { console.log('conectores: sin contrato (.ia-stack/conectores.json)'); return 0; }
  const fuera = conectoresFuera(prendidos, contrato.permitidos ?? []);
  if (fuera.length === 0) { console.log('conectores: todos dentro del contrato'); return 0; }
  console.log(`conectores fuera del contrato: ${fuera.join(', ')}`);
  return argv.includes('--check') ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
