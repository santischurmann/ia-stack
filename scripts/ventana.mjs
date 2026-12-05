#!/usr/bin/env node
// ventana.mjs — deja la ventana de contexto, el esfuerzo y los tres hooks de relevo y arranque en el proyecto, sin tocar nada a mano.
//
// Usage:
//   node scripts/ventana.mjs check   [--proyecto <dir>]   # 0 = está todo · 1 · 2 = uso
//   node scripts/ventana.mjs aplicar [--proyecto <dir>]   # 0 = quedó aplicado (o ya estaba) · 1 · 2
//   Exit 1 = falta algo (sólo `check`), settings inválido, contrato sin ventana_max o sin esfuerzo válido, o no se pudo escribir.
//
// Escribe `<dir>/.claude/settings.local.json` (el local, no el compartido) con cinco cosas:
//   1. env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = contexto.ventana_max del contrato: el host compacta ahí;
//   2. hook UserPromptSubmit que corre context-guard.mjs (avisa el relevo y ordena el handoff);
//   3. hook SessionStart con matcher `compact` que corre `handoff.mjs mostrar` (devuelve el handoff
//      al contexto justo después de compactar). Sólo cuenta como presente con el matcher `compact`
//      exacto: con otro (`compact|startup`) se agrega el propio y el ajeno se conserva.
//   4. hook SessionStart con matcher `startup|clear` que corre `inicio.mjs` (en cada sesión nueva ordena leer `SKILL.md` e inyecta `ESTADO.md` y la
//      fase en curso). Mismo criterio: sólo cuenta con el matcher `startup|clear` exacto.
//   5. effortLevel = `esfuerzo` del contrato (setting, no la variable: `/effort` sigue mandando en la sesión). Uno distinto
//      se reemplaza. Si CLAUDE_CODE_EFFORT_LEVEL existe y difiere, avisa por stderr tras aplicar o respetar: esa variable pisa todo.
// Cada hook se registra sólo si su propio archivo (context-guard.mjs, handoff.mjs, inicio.mjs) está en el runtime
// del proyecto: nunca apunta a un archivo que no está; sin ninguno de los tres, toda salida OK (de `check` o de `aplicar`) agrega la línea
// `hooks: sin runtime instalado, no se registran`. Una variable válida y menor que la ventana se respeta (gasta menos); los
// hooks ajenos, las demás claves, su orden y el fin de línea del archivo se conservan. «Válida» = entero entre el piso
// (`leerPiso()`: ≥ tope_orquestador del contrato, el mismo que exige a ventana_max) y la ventana; una menor se reemplaza.
//
// Lee la copia del contrato que tiene el runtime (`contracts/model-routing.json` junto al script); se actualiza al reinstalar.
//
// LÍMITES HONESTOS: no comprueba que el host lea el archivo ni que compacte. Un settings.local.json
// con comentarios no es JSON estricto: se informa y no se toca; igual si existe y no se puede leer. No escribe en `settings.json`
// compartido ni en la configuración global: eso impondría la ventana a otras personas o proyectos.
// Los comandos de los hooks dependen de que el host los corra con bash (también en Windows). No limpia los hooks
// huérfanos: si un archivo del runtime desaparece, su hook queda registrado apuntando a la nada.

import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTRATO = join(dirname(fileURLToPath(import.meta.url)), '..', 'contracts', 'model-routing.json');
export const VARIABLE = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW';
export const VARIABLE_ESFUERZO = 'CLAUDE_CODE_EFFORT_LEVEL';
export const NIVELES_DEL_HOST = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
export const CMD_CONTEXTO = 'node "$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/context-guard.mjs"';
export const CMD_INICIO = 'node "$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/inicio.mjs"';
export const CMD_HANDOFF = 'node "$CLAUDE_PROJECT_DIR/.ia-stack/runtime/scripts/handoff.mjs" mostrar --proyecto "$CLAUDE_PROJECT_DIR"';
/** El comando que deja la ventana y los hooks en ese proyecto (la ruta va entre comillas). */
export const comandoAplicar = (proyecto) => `node "${proyecto}/.ia-stack/runtime/scripts/ventana.mjs" aplicar --proyecto "${proyecto}"`;
const MINIMO_DEL_HOST = 100000;
const MAXIMO_DEL_HOST = 1000000;
const INTENTOS = 3;
const INVALIDO = Object.freeze({ accion: 'invalido', texto: null, faltan: [] });

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tiene = (entrada, comando) => esObjeto(entrada) && Array.isArray(entrada.hooks) && entrada.hooks.some((h) => h?.type === 'command' && h.command === comando);
const entrada = (comando, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: comando }] });

/**
 * Decide qué hacer con el settings.local.json. `texto` es su contenido o null; `conRuntime` dice qué
 * hooks aplican (booleano para los tres, u objeto { contexto, handoff, inicio }); `esfuerzo` (o null) es el del contrato;
 * `piso` es el mínimo que se respeta en la variable (el de `leerPiso()`: una menor deja mudo al guard). Devuelve { accion: 'crear'|'fijar'|'respetar'|'invalido', texto, faltan }.
 */
export function planear(texto, ventana, conRuntime, esfuerzo = null, piso = MINIMO_DEL_HOST) {
  let o = {};
  if (texto !== null) {
    try {
      o = JSON.parse(texto.replace(/^﻿/u, ''));
    } catch {
      return INVALIDO;
    }
    if (!esObjeto(o) || (o.env !== undefined && !esObjeto(o.env)) || (o.hooks !== undefined && !esObjeto(o.hooks))) return INVALIDO;
    for (const evento of ['UserPromptSubmit', 'SessionStart']) if (o.hooks?.[evento] !== undefined && !Array.isArray(o.hooks[evento])) return INVALIDO;
  }
  const faltan = [];
  const valor = o.env?.[VARIABLE];
  if (!(typeof valor === 'string' && /^[1-9]\d*$/u.test(valor) && Number(valor) >= piso && Number(valor) <= ventana)) faltan.push('ventana');
  const hay = esObjeto(conRuntime) ? conRuntime : { contexto: conRuntime, handoff: conRuntime, inicio: conRuntime };
  if (hay.contexto && !(o.hooks?.UserPromptSubmit ?? []).some((e) => tiene(e, CMD_CONTEXTO))) faltan.push('hook-contexto');
  if (hay.handoff && !(o.hooks?.SessionStart ?? []).some((e) => e?.matcher === 'compact' && tiene(e, CMD_HANDOFF))) faltan.push('hook-handoff');
  if (hay.inicio && !(o.hooks?.SessionStart ?? []).some((e) => e?.matcher === 'startup|clear' && tiene(e, CMD_INICIO))) faltan.push('hook-inicio');
  if (esfuerzo !== null && o.effortLevel !== esfuerzo) faltan.push('esfuerzo');
  if (texto !== null && faltan.length === 0) return { accion: 'respetar', texto, faltan };
  if (faltan.includes('ventana')) o.env = { ...o.env, [VARIABLE]: String(ventana) };
  if (faltan.some((f) => f.startsWith('hook-'))) o.hooks = { ...o.hooks };
  if (faltan.includes('hook-contexto')) o.hooks.UserPromptSubmit = [...(o.hooks.UserPromptSubmit ?? []), entrada(CMD_CONTEXTO)];
  if (faltan.includes('hook-handoff')) o.hooks.SessionStart = [...(o.hooks.SessionStart ?? []), entrada(CMD_HANDOFF, 'compact')];
  if (faltan.includes('hook-inicio')) o.hooks.SessionStart = [...(o.hooks.SessionStart ?? []), entrada(CMD_INICIO, 'startup|clear')];
  if (faltan.includes('esfuerzo')) o.effortLevel = esfuerzo;
  const lf = `${JSON.stringify(o, null, 2)}\n`;
  const nuevo = texto !== null && texto.includes('\r\n') ? lf.replaceAll('\n', '\r\n') : lf;
  return { accion: texto === null ? 'crear' : 'fijar', texto: nuevo, faltan };
}

const esperar50 = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);

/** Escribe por temporal + renombrado, 3 intentos en total (en Windows el renombrado puede fallar un instante). Lanza si no pudo. */
export function escribirAtomico(ruta, texto, { rename = renameSync, esperar = esperar50 } = {}) {
  const temporal = `${ruta}.${process.pid}.tmp`;
  try {
    writeFileSync(temporal, texto);
    for (let intento = 1; intento < INTENTOS; intento += 1) {
      try {
        rename(temporal, ruta);
        return;
      } catch {
        esperar();
      }
    }
    rename(temporal, ruta); // último intento: si falla, lanza
  } finally {
    rmSync(temporal, { force: true });
  }
}

export const rutaSettings = (proyecto) => join(proyecto, '.claude', 'settings.local.json');
const ARCHIVOS = Object.freeze({ contexto: 'context-guard.mjs', handoff: 'handoff.mjs', inicio: 'inicio.mjs' });
/** Qué hooks tienen su archivo en el runtime del proyecto: cada uno por el suyo. */
export const hooksDisponibles = (proyecto) => Object.fromEntries(Object.entries(ARCHIVOS).map(([k, f]) => [k, existsSync(join(proyecto, '.ia-stack', 'runtime', 'scripts', f))]));
export const hayRuntime = (proyecto) => Object.values(hooksDisponibles(proyecto)).some(Boolean);

/** Piso de la ventana: el mínimo del host o el mayor tope de relevo del contrato (≥ tope_orquestador). Sin contrato legible, el del host. */
export function leerPiso(ruta = CONTRATO) {
  let piso = MINIMO_DEL_HOST;
  try {
    const c = JSON.parse(readFileSync(ruta, 'utf8')).contexto;
    // Mismo piso que context-guard.mjs: una ventana menor que un tope de relevo deja mudo al guard.
    for (const tope of [c?.tope_orquestador, c?.tope_subsesion]) if (Number.isFinite(tope)) piso = Math.max(piso, tope);
  } catch {
    // contrato ausente o que no es JSON: el piso del host; leerVentana igual rechaza
  }
  return piso;
}

/** `contexto.ventana_max` del contrato: un entero dentro del rango que acepta el host y no menor que los topes de relevo. Lanza si no. */
export function leerVentana(ruta = CONTRATO) {
  let v;
  const piso = leerPiso(ruta);
  try {
    v = JSON.parse(readFileSync(ruta, 'utf8')).contexto?.ventana_max;
  } catch {
    v = undefined; // contrato ausente o que no es JSON: mismo mensaje que sin la clave
  }
  if (!Number.isInteger(v) || v < piso || v > MAXIMO_DEL_HOST) throw new Error('contrato sin contexto.ventana_max');
  return v;
}

/** `esfuerzo` del contrato: uno de los niveles del host. Lanza si falta, si no es JSON o si no está en la lista. */
export function leerEsfuerzo(ruta = CONTRATO) {
  let e;
  try {
    e = JSON.parse(readFileSync(ruta, 'utf8')).esfuerzo;
  } catch {
    e = undefined;
  }
  if (!NIVELES_DEL_HOST.includes(e)) throw new Error('contrato sin esfuerzo');
  return e;
}

/** Plan para un proyecto en disco: lo usan el CLI y arranque.mjs. Un settings que existe y no se puede leer (carpeta, sin permiso) es `invalido`. */
export function planDeProyecto(proyecto) {
  const ruta = rutaSettings(proyecto);
  const ventana = leerVentana();
  const esfuerzo = leerEsfuerzo();
  let texto = null;
  if (existsSync(ruta)) {
    try {
      texto = readFileSync(ruta, 'utf8');
    } catch {
      return INVALIDO;
    }
  }
  return planear(texto, ventana, hooksDisponibles(proyecto), esfuerzo, leerPiso());
}

/** Dos rutas ya resueltas son la misma carpeta: en Windows, sin distinguir mayúsculas. */
export const mismaCarpeta = (a, b, plataforma = process.platform) => (plataforma === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

function esProyecto(dir) {
  let real;
  let casa;
  try {
    real = realpathSync.native(dir);
    casa = realpathSync.native(homedir());
  } catch {
    return false;
  }
  return !mismaCarpeta(real, casa) && (existsSync(join(real, '.git')) || existsSync(join(real, '.ia-stack')));
}

function parsearArgs(argv) {
  const [comando, ...resto] = argv;
  if (comando !== 'check' && comando !== 'aplicar') throw new Error('uso: ventana.mjs check|aplicar [--proyecto <dir>]');
  let proyecto = process.cwd();
  for (let i = 0; i < resto.length; i += 1) {
    if (resto[i] !== '--proyecto') throw new Error(`argumento desconocido: ${resto[i]}`);
    proyecto = resto[(i += 1)];
    if (proyecto === undefined || proyecto === '') throw new Error('falta el valor de --proyecto');
  }
  proyecto = resolve(proyecto);
  if (!esProyecto(proyecto)) throw new Error('--proyecto no es un proyecto');
  return { comando, proyecto };
}

/** Aviso si la variable de entorno pisa el effortLevel del contrato. Sólo tras un éxito. */
function avisarEsfuerzo(env) {
  const valor = env[VARIABLE_ESFUERZO];
  if (valor && valor !== leerEsfuerzo()) console.error(`aviso: ${VARIABLE_ESFUERZO}=${valor} pisa effortLevel y /effort`);
}

/** El CLI sin tocar el proceso: devuelve el código de salida. `escribir` y `planificar` se inyectan para probar la falla. */
export function main(argv, { escribir = escribirAtomico, env = process.env, planificar = planDeProyecto } = {}) {
  let args;
  try {
    args = parsearArgs(argv);
  } catch (error) {
    console.error(`ventana: ${error.message}`);
    return 2;
  }
  let plan;
  try {
    plan = planificar(args.proyecto);
  } catch (error) {
    console.error(`REJECTED: ${error.message}`);
    return 1;
  }
  if (plan.accion === 'invalido') {
    console.error('REJECTED: settings.local.json inválido: no se toca');
    return 1;
  }
  const sinRuntime = hayRuntime(args.proyecto) ? '' : '\nhooks: sin runtime instalado, no se registran';
  if (plan.accion === 'respetar') {
    console.log(`OK: ventana y hooks en su lugar (.claude/settings.local.json)${sinRuntime}`);
    avisarEsfuerzo(env);
    return 0;
  }
  if (args.comando === 'check') {
    console.error(`REJECTED: falta ${plan.faltan.join(', ')} (${comandoAplicar(args.proyecto)})`);
    return 1;
  }
  const ruta = rutaSettings(args.proyecto);
  try {
    mkdirSync(dirname(ruta), { recursive: true });
    escribir(ruta, plan.texto);
  } catch {
    console.error('REJECTED: no se pudo escribir settings.local.json');
    return 1;
  }
  console.log(`OK: aplicado ${plan.faltan.join(', ')} en .claude/settings.local.json${sinRuntime}`);
  avisarEsfuerzo(env);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('ventana.mjs')) process.exitCode = main(process.argv.slice(2));
