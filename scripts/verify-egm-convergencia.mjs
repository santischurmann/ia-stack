#!/usr/bin/env node
// verify-egm-convergencia.mjs — la revisión EGM (lectores sin contexto) de una pieza convergió.
//
// Usage:
//   node scripts/verify-egm-convergencia.mjs check --pieza <nombre> --tamano chico|medio|grande [--proyecto <dir>]
//
// Lee las líneas `egm` de `.ia-stack/metricas.jsonl` (las escribe `scripts/metricas.mjs egm`).
// La pieza decide el régimen; las listas viven en `contracts/model-routing.json`, `rondas.egm`.
// Una pieza fuera de las dos listas falla: un nombre mal escrito nunca cae en el régimen simple.
//
// RÉGIMEN RONDA (`piezas`: spec, plan-<id>, publicar, protocolo, pedido-<id>).
// - `spec` en chico, sin registro, pasa (en chico no hay spec); con registro se comprueba como las demás.
// - Rondas 1, 2, …, n contiguas; cada una con el mínimo de lectores (chico 2, medio 2, grande 4)
//   y con `lectores`, `altos`, `medios` y `bajos` enteros no negativos (si no, `registro inválido`).
//   Primero se mira `ronda` en toda la serie; después esos cuatro campos, registro por registro.
// - `minimo` (5) rondas o más; el contrato sin ese entero falla.
//
// RÉGIMEN SIMPLE (`piezas_simples`: preview).
// - chico y medio pasan sin registro (las guías lo piden sólo en grande). Con registro, exigen 2 lectores
//   por ronda; grande, 4; y rondas contiguas. Sin mínimo de rondas.
//
// EN LOS DOS: mira sólo la última serie, los registros desde el último con `ronda: 1`, y converge sólo si la última ronda es limpia: 0 altos, 0 medios y 0 bajos. No hay máximo de
// rondas ni forma de aceptar una sucia (un `decide_persona` de un registro viejo se ignora).
//
// POR PEDIDO: si `.ia-stack/ESTADO.md` trae `**Feature slug:**`, sólo cuentan las rondas con ese `slug`
// (`metricas.mjs egm` lo anota solo). Así la serie convergida de un pedido viejo no aprueba el `spec`, el
// `plan-<id>`, el `publicar` ni el `preview` del nuevo.
// Dos líneas `**Feature slug:**` o un slug inválido (`Login-Google`, `login_google`): REJECTED, nunca «sin slug».
// LÍMITE: sin slug cuenta todo, como antes; y dos pedidos con el mismo slug comparten rondas.
// Sin `ESTADO.md` junto al metricas.jsonl (en `.ia-stack` del `--proyecto`) no hay slug: el filtro por pedido se apaga, cuenta todo y el OK avisa de qué fecha es la última ronda.
//
// Exit 0 converge, 1 no converge o archivo ilegible, 2 uso incorrecto (incluye un `--tamano` que no
// es chico, medio ni grande: el CLI lo corta antes; `tamaño inválido` lo devuelve sólo la función).
// LÍMITE HONESTO: verifica el REGISTRO de las rondas, no que los lectores hayan leído el documento
// ni qué modelo eran, ni que haya habido uno por grupo de archivos y rol: sólo exige el mínimo del tamaño.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { slugDe } from './estado.mjs';

const contrato = JSON.parse(readFileSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'contracts', 'model-routing.json'), 'utf8'));

export const LECTORES_MINIMOS = Object.freeze({ chico: 2, medio: 2, grande: 4 });

/** Objetos de un `metricas.jsonl`. Ausente → []. Quita un BOM inicial y saltea líneas vacías; una línea rota lanza con su número. */
export function leerMetricas(ruta) {
  if (!existsSync(ruta)) return [];
  const lineas = [];
  readFileSync(ruta, 'utf8').replace(/^﻿/u, '').split(/\r?\n/u).forEach((l, i) => {
    if (l.trim() === '') return;
    try {
      lineas.push(JSON.parse(l));
    } catch {
      throw new Error(`metricas inválidas: línea ${i + 1}`);
    }
  });
  return lineas;
}

/** Slug del pedido activo leído de `<carpeta>/ESTADO.md` (carpeta = `.ia-stack`), o null. Lanza (slugDe) si hay
 * 2+ líneas `**Feature slug:**` o el slug es inválido. */
export function slugDeCarpeta(carpeta) {
  const ruta = join(carpeta, 'ESTADO.md');
  return existsSync(ruta) ? slugDe(readFileSync(ruta, 'utf8')) : null;
}

const coincide = (patron, pieza) => (patron.endsWith('-*') ? pieza.startsWith(patron.slice(0, -1)) && pieza.length > patron.length - 1 : patron === pieza);

/**
 * `'ronda'`, `'simple'` o `null` (pieza desconocida). Comparación exacta; `plan-*` y `pedido-*` exigen un id.
 * Una pieza que trae `*` es siempre desconocida: el comodín es del contrato, no un nombre de pieza.
 */
export function regimenDe(pieza, egm) {
  if (typeof pieza !== 'string' || pieza.includes('*')) return null;
  if (egm.piezas.some((p) => coincide(p, pieza))) return 'ronda';
  if (egm.piezas_simples.some((p) => coincide(p, pieza))) return 'simple';
  return null;
}

/** Los registros desde el último con `ronda: 1`: una pieza rehecha no arrastra las rondas viejas. */
const ultimaSerie = (todas) => todas.slice(Math.max(0, todas.findLastIndex((r) => r.ronda === 1)));

/** El motivo si algún contador de hallazgos o de lectores no es un entero >= 0, o null. */
function invalido(rondas) {
  for (const r of rondas) {
    for (const campo of ['lectores', 'altos', 'medios', 'bajos']) {
      if (!Number.isInteger(r[campo]) || r[campo] < 0) return { ok: false, reason: `registro inválido: ${campo} «${r[campo]}»` };
    }
  }
  return null;
}

/** Rondas 1, 2, …, n en ese orden: sin esto, la última del archivo podría no ser la última corrida. */
function desordenada(serie) {
  for (const [i, r] of serie.entries()) {
    if (!Number.isInteger(r.ronda) || r.ronda < 1) return { ok: false, reason: `registro inválido: ronda «${r.ronda}»` };
    if (r.ronda !== i + 1) return { ok: false, reason: `rondas no contiguas: se esperaba ${i + 1} y vino ${r.ronda}` };
  }
  return null;
}

/** Converge sólo con la última ronda en cero: altos, medios y bajos. */
function limpia(rondas) {
  const { altos, medios, bajos } = rondas.at(-1);
  if (altos + medios + bajos === 0) return { ok: true, rondas: rondas.length };
  return { ok: false, reason: `la ronda ${rondas.length} no es limpia (${altos} altos, ${medios} medios, ${bajos} bajos): resolvelos y corré la ${rondas.length + 1}` };
}

function checkSimple(todas, pieza, tamano) {
  if (tamano !== 'grande' && todas.length === 0) return { ok: true, rondas: 0 };
  const rondas = ultimaSerie(todas);
  if (rondas.length === 0) return { ok: false, reason: `sin rondas EGM registradas para «${pieza}»` };
  const malo = desordenada(rondas) ?? invalido(rondas);
  if (malo) return malo;
  const minimo = LECTORES_MINIMOS[tamano];
  const pobre = rondas.find((r) => r.lectores < minimo);
  if (pobre) return { ok: false, reason: `ronda ${pobre.ronda}: ${pobre.lectores} lectores y tamaño ${tamano} exige ${minimo}` };
  return limpia(rondas);
}

function checkRonda(todas, pieza, tamano, egm) {
  if (pieza === 'spec' && tamano === 'chico' && todas.length === 0) return { ok: true, rondas: 0 };
  if (todas.length === 0) return { ok: false, reason: `sin rondas EGM registradas para «${pieza}»` };
  const serie = ultimaSerie(todas);
  const minimo = LECTORES_MINIMOS[tamano];
  const malo = desordenada(serie) ?? invalido(serie);
  if (malo) return malo;
  const pobre = serie.find((r) => r.lectores < minimo);
  if (pobre) return { ok: false, reason: `ronda ${pobre.ronda}: ${pobre.lectores} lectores y se exigen ${minimo}` };
  if (serie.length < egm.minimo) return { ok: false, reason: `${serie.length} rondas: el mínimo es ${egm.minimo}` };
  return limpia(serie);
}

/** `lineas`: objetos ya parseados de metricas.jsonl. `egm` existe para probar un contrato roto.
 * `slug`: el del pedido activo; con slug sólo cuentan las rondas que lo anotan. */
export function checkConvergencia(lineas, pieza, tamano, egm = contrato.rondas?.egm, slug = null) {
  if (!Object.hasOwn(LECTORES_MINIMOS, tamano)) return { ok: false, reason: `tamaño inválido «${tamano}»` };
  if (!egm || typeof egm !== 'object') return { ok: false, reason: 'contrato sin rondas.egm' };
  for (const lista of ['piezas', 'piezas_simples']) {
    if (!Array.isArray(egm[lista]) || !egm[lista].every((p) => typeof p === 'string')) return { ok: false, reason: `contrato sin rondas.egm.${lista}` };
  }
  if (!Number.isInteger(egm.minimo) || egm.minimo < 1) return { ok: false, reason: 'contrato sin rondas.egm.minimo' };
  const regimen = regimenDe(pieza, egm);
  if (regimen === null) return { ok: false, reason: `pieza desconocida «${pieza}»` };
  const rondas = lineas.filter((l) => l?.tipo === 'egm' && l.pieza === pieza && (!slug || l.slug === slug));
  return regimen === 'ronda' ? checkRonda(rondas, pieza, tamano, egm) : checkSimple(rondas, pieza, tamano);
}

function usage() {
  console.error('usage: verify-egm-convergencia.mjs check --pieza <nombre> --tamano chico|medio|grande [--proyecto <dir>]');
  process.exit(2);
}

function main() {
  const [cmd, ...resto] = process.argv.slice(2);
  if (cmd !== 'check') usage();
  let v;
  try {
    ({ values: v } = parseArgs({ args: resto, options: { pieza: { type: 'string' }, tamano: { type: 'string' }, proyecto: { type: 'string' } }, strict: true }));
  } catch {
    usage();
  }
  if (!v.pieza || !Object.hasOwn(LECTORES_MINIMOS, v.tamano ?? '')) usage();
  let r;
  let aviso = '';
  try {
    const carpeta = join(v.proyecto ?? process.cwd(), '.ia-stack');
    const [lineas, slug] = [leerMetricas(join(carpeta, 'metricas.jsonl')), slugDeCarpeta(carpeta)];
    r = checkConvergencia(lineas, v.pieza, v.tamano, undefined, slug);
    if (!slug && r.rondas > 0) {
      const [, a, m, d] = /^(\d{4})-(\d\d)-(\d\d)/u.exec(lineas.findLast((l) => l?.tipo === 'egm' && l.pieza === v.pieza).ts) ?? [];
      aviso = `\nAVISO: sin Feature slug no se sabe de qué cambio son; la última es ${a ? `del ${d}-${m}-${a}` : 'de fecha desconocida'}. Si el cambio es otro, empezá en --ronda 1.`;
    }
  } catch (error) {
    r = { ok: false, reason: error.message };
  }
  if (!r.ok) {
    console.error(`REJECTED: ${r.reason}`);
    process.exit(1);
  }
  console.log(r.rondas === 0 ? `OK: ${v.pieza} (${v.tamano}) no corre EGM` : `OK: ${v.pieza} convergió en ${r.rondas} rondas${aviso}`);
}

if (process.argv[1] && process.argv[1].endsWith('verify-egm-convergencia.mjs')) main();
