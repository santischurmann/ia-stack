#!/usr/bin/env node
// arranque.mjs — fase 0: resumen de arranque en 5 líneas como máximo (IA Stack 3.5.0).
//
// Usage:
//   node scripts/arranque.mjs --sesion-activa remote|keep-awake|ninguna [--proyecto <dir>] [--ventana <pct>] [--semana <pct>] [--sesiones <json>]
//   --ventana = % usado del límite de uso de 5 h, no la ventana de contexto.
//
// `--sesion-activa` es obligatorio: la IA lo lee de la configuración de la app (Remote Control prendido →
// `remote`; «mantener la PC activa» → `keep-awake`; ninguno → `ninguna`). Sin él o con `ninguna`, sale 1 antes de leer el proyecto
// (el script se frena y avisa), también en un proyecto nuevo, porque la sesión se corta si la PC duerme.
//
// Lee `.ia-stack/ESTADO.md`, `docs/tasks.json` (la lista de tareas, no el plan de Claude: esquema `{tasks:[{status}]}`, `status: "done"` = hecha;
// opcional; lo escribe quien use una lista de tareas en JSON; si falta o es inválido, respaldo `.ia-stack/plan.json` y después `docs/plan.json`) y `LECCIONES.md` (opcional). Imprime fase y tamaño,
// tareas en curso y pendientes, cupo, avisos (ventana ≥85 % = frenar lo no crítico; causas de lecciones
// repetidas en 30 días; ventana de contexto u hooks sin aplicar, según `ventana.mjs`) y sesiones huérfanas. `--sesiones` recibe `[{id, tarea}]`.
// Exit 0 ok (también sin ESTADO.md, o con la plantilla sin llenar: proyecto nuevo), 1 si falta la sesión activa
// o si ESTADO.md pasa de 60 líneas, 2 uso incorrecto. Los errores de uso (exit 2) tienen prioridad: se informan antes que el 1.
// Si ESTADO.md tiene más de 60 líneas: archivá las tareas hechas en .ia-stack/historial.md y resumí el resto hasta bajar de 60, y volvé a correrlo.
// LÍMITE HONESTO: el cupo es el que le pasan por argumento; sin argumento dice «desconocido», nunca
// lo estima. Una sesión huérfana sólo se detecta si quien invoca la lista en `--sesiones`.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { MAX_LINEAS, parseEstado } from './estado.mjs';
import { causasRepetidas } from './leccion.mjs';
import { comandoAplicar, planDeProyecto } from './ventana.mjs';

export const UMBRAL_VENTANA = 85;
export const SESIONES_ACTIVAS = ['remote', 'keep-awake', 'ninguna'];
export const AVISO_SESION = 'Prendé Remote Control o "mantener la PC activa" antes de seguir (la sesión se corta si la PC duerme)';

const norm = (t) => String(t ?? '').trim().toLowerCase();

/** Sesiones cuya tarea está `hecha` o no figura en la cola. Las de tareas `en pausa` no lo son. */
export function huerfanas(cola, sesiones) {
  return sesiones.filter((s) => {
    const propias = cola.filter((t) => norm(t.tarea) === norm(s.tarea));
    return propias.length === 0 || propias.every((t) => t.estado === 'hecha');
  });
}

const lista = (items, max = 3) => (items.length > max ? `${items.slice(0, max).join('; ')}; +${items.length - max}` : items.join('; '));
const pct = (v) => (v === null || v === undefined ? 'desconocido' : `${v}%`);

export function resumenArranque({ estado, ventana, semana, repetidas, huerfanas: huer, plan = null, compactacion = null }) {
  const enCurso = estado.cola.filter((t) => t.estado === 'en curso');
  const pendientes = estado.cola.filter((t) => t.estado === 'pendiente');
  const lineas = [];
  lineas.push(`Fase ${estado.fase ?? 'desconocida'} · tamaño ${estado.tamano ?? 'desconocido'}${plan ? ` · plan ${plan.hechas}/${plan.total}` : ''}`);
  lineas.push(`En curso (${enCurso.length}): ${enCurso.length ? lista(enCurso.map((t) => `${t.tarea}${t.dueno ? ` [${t.dueno}]` : ''}`)) : 'ninguna'} · pendientes (${pendientes.length}): ${pendientes.length ? lista(pendientes.map((t) => t.tarea)) : 'ninguna'}`);
  lineas.push(`Cupo: límite de 5 h ${pct(ventana)} usado · semana ${pct(semana)}`);
  const avisos = [];
  if (typeof ventana === 'number' && ventana >= UMBRAL_VENTANA) avisos.push(`límite de 5 h al ${ventana}% (no es la ventana de contexto): frenar todo lo no crítico hasta el reinicio`);
  if (repetidas.length > 0) avisos.push(`lecciones repetidas: ${lista(repetidas.map((r) => `${r.causa} (${r.veces})`), 2)}`);
  if (compactacion) avisos.push(compactacion);
  if (estado.invalidas.length > 0) avisos.push(`${estado.invalidas.length} líneas de la cola con estado desconocido`);
  if (avisos.length > 0) lineas.push(`AVISO: ${avisos.join(' · ')}`);
  if (huer.length > 0) lineas.push(`Huérfanas (${huer.length}): ${lista(huer.map((h) => `${h.id} → ${h.tarea}`))}`);
  return lineas;
}

/**
 * Avance de la lista de tareas: el primer archivo válido entre `docs/tasks.json` y los respaldos
 * `.ia-stack/plan.json` y `docs/plan.json` (compatibilidad), o null. JSON inválido sigue con el siguiente.
 */
export function leerPlan(proyecto) {
  for (const ruta of [join(proyecto, 'docs', 'tasks.json'), join(proyecto, '.ia-stack', 'plan.json'), join(proyecto, 'docs', 'plan.json')]) {
    if (!existsSync(ruta)) continue;
    try {
      const tareas = JSON.parse(readFileSync(ruta, 'utf8')).tasks;
      if (Array.isArray(tareas)) return { total: tareas.length, hechas: tareas.filter((t) => t.status === 'done').length };
    } catch {
      // JSON inválido: se sigue con el siguiente
    }
  }
  return null;
}

/** Aviso si falta la ventana de contexto o un hook en el proyecto; null si está todo. Nunca corta el arranque. */
export function avisoVentana(proyecto) {
  try {
    const plan = planDeProyecto(proyecto);
    if (plan.accion === 'invalido') return 'ventana: settings.local.json inválido';
    return plan.faltan.length > 0 ? `ventana: falta ${plan.faltan.join(', ')} (${comandoAplicar(proyecto)})` : null;
  } catch {
    return null;
  }
}

function usage() {
  console.error('usage: arranque.mjs --sesion-activa remote|keep-awake|ninguna [--proyecto <dir>] [--ventana <pct>] [--semana <pct>] [--sesiones <json>]');
  process.exit(2);
}

function pctArg(valor) {
  if (valor === undefined) return null;
  if (!/^\d+(\.\d+)?$/u.test(valor) || Number(valor) > 100) usage();
  return Number(valor);
}

function main() {
  let v;
  try {
    ({ values: v } = parseArgs({
      args: process.argv.slice(2),
      options: { 'sesion-activa': { type: 'string' }, proyecto: { type: 'string' }, ventana: { type: 'string' }, semana: { type: 'string' }, sesiones: { type: 'string' } },
      strict: true,
    }));
  } catch {
    usage();
  }
  const sesionActiva = v['sesion-activa'];
  if (sesionActiva !== undefined && !SESIONES_ACTIVAS.includes(sesionActiva)) usage();
  const ventana = pctArg(v.ventana);
  const semana = pctArg(v.semana);
  let sesiones = [];
  if (v.sesiones !== undefined) {
    try {
      sesiones = JSON.parse(v.sesiones);
    } catch {
      usage();
    }
    if (!Array.isArray(sesiones)) usage();
  }
  if (sesionActiva === undefined || sesionActiva === 'ninguna') {
    console.error(`REJECTED: ${AVISO_SESION}`);
    process.exit(1);
  }
  const proyecto = v.proyecto ?? process.cwd();
  const rutaEstado = join(proyecto, '.ia-stack', 'ESTADO.md');
  const textoEstado = existsSync(rutaEstado) ? readFileSync(rutaEstado, 'utf8') : null;
  // Sin ESTADO.md, o con la plantilla del instalador todavía sin llenar (conserva sus <marcadores>):
  // no hay nada que retomar.
  if (textoEstado === null || textoEstado.includes('**Feature slug:** <nombre corto de la función')) {
    console.log('proyecto nuevo: empezá por la fase 1');
    return;
  }
  const estado = parseEstado(textoEstado);
  if (estado.lineas > MAX_LINEAS) {
    console.error(`REJECTED: ESTADO.md tiene ${estado.lineas} líneas, tope ${MAX_LINEAS}: archivá las tareas hechas en .ia-stack/historial.md y resumí el resto hasta bajar de 60`);
    process.exit(1);
  }
  const rutaLecciones = join(proyecto, '.ia-stack', 'LECCIONES.md');
  const repetidas = existsSync(rutaLecciones) ? causasRepetidas(readFileSync(rutaLecciones, 'utf8'), { dias: 30 }) : [];
  const lineas = resumenArranque({ estado, ventana, semana, repetidas, huerfanas: huerfanas(estado.cola, sesiones), plan: leerPlan(proyecto), compactacion: avisoVentana(proyecto) });
  console.log(lineas.join('\n'));
}

if (process.argv[1] && process.argv[1].endsWith('arranque.mjs')) main();
