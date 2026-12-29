#!/usr/bin/env node
// agentes.mjs — instala los subagentes livianos de IA Stack (`ia-*.md`) en una carpeta `agents` de Claude Code.
//
// Usage: node scripts/agentes.mjs instalar|check <carpeta>      # p. ej. .claude/agents
//
// POR QUE EXISTE. Cada subagente paga primero la lista de herramientas que recibe; con pocas, arranca con una fracción de los
// tokens (medición en contracts/agentes.json). El texto sale de ese contrato y el modelo de contracts/model-routing.json.
//
// No pisa nada ajeno: cada archivo lleva la huella de su texto; si no está o no coincide, lo escribió o lo editó una persona,
// y se avisa sin tocarlo. Limitar herramientas ahorra, pero no es una jaula: `ia-constructor` tiene consola.
// Un agente recién instalado aparece al reiniciar Claude Code. Exit: 0 · 1 check encontró diferencias · 2 uso.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const contrato = (n) => JSON.parse(readFileSync(new URL(`../contracts/${n}.json`, import.meta.url), 'utf8'));
const { niveles } = contrato('model-routing');
export const AGENTES = contrato('agentes').agentes;
const HUELLA = /\n<!-- ia-stack ([0-9a-f]{64}) -->\n$/u;
const sha = (t) => createHash('sha256').update(t).digest('hex');

export function render({ nombre, nivel, tools, description, cuerpo }) {
  const t = `---\nname: ${nombre}\ndescription: ${JSON.stringify(description)}\ntools: ${tools.join(', ')}\nmodel: ${niveles[nivel].modelo}\neffort: ${niveles[nivel].esfuerzo}\n---\n\n${cuerpo.map((l) => `- ${l}`).join('\n')}\n`;
  return `${t}\n<!-- ia-stack ${sha(t)} -->\n`;
}

/** falta · al día · viejo (nuestro, de otra versión) · ajeno (de una persona, o editado). */
export function estadoDe(agente, dir) {
  const ruta = join(dir, `${agente.nombre}.md`);
  if (!existsSync(ruta)) return 'falta';
  const t = readFileSync(ruta, 'utf8').replaceAll('\r\n', '\n');
  if (t === render(agente)) return 'al día';
  return HUELLA.exec(t)?.[1] === sha(t.replace(HUELLA, '')) ? 'viejo' : 'ajeno';
}

export function main([orden, dir, ...resto]) {
  if (!['instalar', 'check'].includes(orden) || !dir || resto.length > 0) { console.error('uso: agentes.mjs instalar|check <carpeta>'); return 2; }
  const estados = AGENTES.map((a) => [a, estadoDe(a, dir)]);
  for (const [a, e] of estados) if (e === 'ajeno') console.log(`AVISO: no se toca ${a.nombre}.md: lo escribió o lo editó una persona`);
  const pendientes = estados.filter(([, e]) => e === 'falta' || e === 'viejo');
  const alDia = estados.filter(([, e]) => e === 'al día').length;
  if (orden === 'check') { console.log(`agentes: ${alDia} de ${AGENTES.length} al día`); return alDia === AGENTES.length ? 0 : 1; }
  mkdirSync(dir, { recursive: true });
  for (const [a] of pendientes) writeFileSync(join(dir, `${a.nombre}.md`), render(a));
  console.log(`OK: agentes livianos: ${pendientes.length} instalado(s), ${alDia} al día -> ${dir}`);
  return 0;
}

if (process.argv[1]?.endsWith('agentes.mjs')) process.exitCode = main(process.argv.slice(2));
