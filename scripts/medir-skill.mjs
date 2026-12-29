#!/usr/bin/env node
// medir-skill.mjs — Tier 3 opcional: corre un agente con y sin la skill y compara aciertos.
//
//   node scripts/medir-skill.mjs <carpeta> --casos <casos.json> --imagen <imagen local> --tope-usd <n>
//        [--repeticiones 3] [--modelo claude-opus-5-6] [--json <archivo>]
//        [--usar-credencial] [--ejecutar <huella>]
//
// Sin las dos últimas opciones sólo muestra el plan. Cada una es un permiso distinto de la persona.
// Nunca instala ni descarga: la imagen de contenedor tiene que estar. No forma parte de la revisión previa.
//
// El agente corre acá afuera y sólo sus comandos entran al contenedor. Por eso el contenedor no
// tiene red, ni carpetas del equipo, ni la clave (variable IA_STACK_TIER3_KEY).
// Salida: 0 midió · 1 falta un permiso · 2 mal uso, candidato rechazado o falla.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as dormir } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { auditar, decidir, huella } from './auditar-skill.mjs';
import { leerCandidato } from './auditoria/candidato.mjs';

export const CLAVE = 'IA_STACK_TIER3_KEY';
// Dólares por millón de tokens [entrada, salida], el tramo más caro de cada modelo.
export const PRECIOS = { 'claude-opus-5-6': [4, 20], 'claude-sonnet-5-6': [2, 10], 'claude-haiku-5-5': [0.5, 2.5] };
export const TOPES = { turnos: 20, tokens: 8000, comandoS: 60, corridaMs: 600000, salida: 20000, archivo: 256 * 1024 };
const SIN_PRIVILEGIOS = '65534:65534';
const PASA = new Set(['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'PROGRAMDATA', 'APPDATA', 'LOCALAPPDATA', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG']);
const HERRAMIENTA = {
  name: 'comando',
  description: 'Corre un comando de sh en /trabajo y devuelve su salida y código. Cada llamada es un proceso nuevo: no conserva variables ni carpeta. No hay red.',
  input_schema: { type: 'object', properties: { comando: { type: 'string', description: 'Comando de sh' } }, required: ['comando'] },
};

// ---- Casos
const RUTA = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/u;

export function validarCasos(x) {
  const mal = (m) => { throw new Error(`casos: ${m}`); };
  if (!Array.isArray(x?.casos) || !x.casos.length) mal('falta la lista «casos»');
  const ids = new Set();
  for (const c of x.casos) {
    if (typeof c?.id !== 'string' || ids.has(c.id)) mal('cada caso lleva un «id» distinto');
    ids.add(c.id);
    if (typeof c.pedido !== 'string' || !c.pedido.trim()) mal(`${c.id}: falta «pedido»`);
    for (const [ruta, texto] of Object.entries(c.archivos ?? {})) if (!RUTA.test(ruta) || typeof texto !== 'string') mal(`${c.id}: archivo inválido ${ruta}`);
    if (!Array.isArray(c.comprobar) || !c.comprobar.length) mal(`${c.id}: falta «comprobar»`);
    for (const p of c.comprobar) {
      if (['igual', 'contiene', 'patron'].filter((k) => typeof p?.[k] === 'string').length !== 1) mal(`${c.id}: cada control lleva uno de igual, contiene o patron`);
      if (p.archivo !== undefined && !RUTA.test(p.archivo)) mal(`${c.id}: archivo inválido ${p.archivo}`);
      if (p.patron !== undefined) new RegExp(p.patron, 'u');
    }
  }
  return x.casos;
}

// El resultado se compara acá, como texto: nada de lo que salió del contenedor se ejecuta.
function cumple(p, texto) {
  if (texto === null) return false;
  if (p.igual !== undefined) return texto.trim() === p.igual.trim();
  return p.contiene !== undefined ? texto.includes(p.contiene) : new RegExp(p.patron, 'u').test(texto);
}

// ---- Contenedor
export function correrDocker(args, { entrada, ms = 30000, programa = 'docker', env = process.env } = {}) {
  const limpio = Object.fromEntries(Object.entries(env).filter(([k]) => PASA.has(k.toUpperCase())));
  const r = spawnSync(programa, args, { input: entrada, timeout: ms, maxBuffer: 4 * 1024 * 1024, env: limpio, windowsHide: true });
  return { codigo: r.status, salida: r.stdout ?? Buffer.alloc(0), error: String(r.stderr ?? ''), falla: r.error?.code };
}

export function argumentosDe(nombre, imagen, segundos) {
  return ['run', '--detach', '--rm', '--name', nombre, '--pull', 'never', '--network', 'none', '--read-only', '--user', SIN_PRIVILEGIOS,
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '128', '--memory', '1g', '--memory-swap', '1g', '--cpus', '1',
    '--tmpfs', '/skill:rw,exec,nosuid,nodev,size=64m,mode=0755', '--tmpfs', '/trabajo:rw,exec,nosuid,nodev,size=256m,mode=0700,uid=65534,gid=65534',
    '--tmpfs', '/tmp:rw,exec,nosuid,nodev,size=128m,mode=1777', '--env', 'HOME=/trabajo', '--workdir', '/trabajo',
    // Si este programa se corta, el contenedor termina y se borra solo.
    '--entrypoint', 'sleep', imagen, String(segundos)];
}

function abrirContenedor(docker, imagen, archivosSkill, caso) {
  const nombre = `ia-stack-tier3-${randomBytes(6).toString('hex')}`;
  const pedir = (args, o) => {
    const r = docker(args, o);
    if (r.codigo !== 0) throw new Error(`el contenedor falló en «${args[0]}»: ${(r.error || r.falla || '').trim().slice(0, 300)}`);
    return r;
  };
  const cerrar = () => docker(['rm', '--force', nombre]);
  const guardar = (usuario, ruta, bytes) => pedir(['exec', '--interactive', '--user', usuario, nombre, 'sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', ruta], { entrada: bytes });
  try {
    pedir(argumentosDe(nombre, imagen, Math.ceil(TOPES.corridaMs / 1000) + 120));
    for (const a of archivosSkill) guardar('0:0', `/skill/${a.ruta}`, a.bytes);
    for (const [ruta, texto] of Object.entries(caso.archivos ?? {})) guardar(SIN_PRIVILEGIOS, `/trabajo/${ruta}`, Buffer.from(texto));
  } catch (e) { cerrar(); throw e; }
  return {
    cerrar,
    comando(texto) {
      const r = docker(['exec', nombre, 'timeout', '-k', '2', String(TOPES.comandoS), 'sh', '-c', texto], { ms: (TOPES.comandoS + 15) * 1000 });
      const todo = `${r.salida}${r.error}`;
      return { texto: `código ${r.codigo ?? r.falla}\n${todo.slice(0, TOPES.salida)}${todo.length > TOPES.salida ? '\n[salida recortada]' : ''}`, mal: r.codigo !== 0 };
    },
    leer(ruta) {
      const r = docker(['exec', nombre, 'head', '-c', String(TOPES.archivo), `/trabajo/${ruta}`]);
      return r.codigo === 0 ? String(r.salida) : null;
    },
  };
}

// ---- Modelo
export class SinPresupuesto extends Error {}

export function crearModelo({ clave, modelo, topeUsd, pedir = fetch, esperar = dormir }) {
  const [entra, sale] = PRECIOS[modelo];
  const gasto = { usd: 0, pedidos: 0 };
  async function mandar(system, messages) {
    const body = JSON.stringify({ model: modelo, max_tokens: TOPES.tokens, output_config: { effort: 'medium' }, system, tools: [HERRAMIENTA], messages });
    // Peor caso antes de pedir: un token cada dos bytes de entrada y toda la salida permitida.
    const peor = (Buffer.byteLength(body) / 2 * entra + TOPES.tokens * sale) / 1e6;
    if (gasto.usd + peor > topeUsd) throw new SinPresupuesto('el próximo pedido podría pasar el tope de gasto');
    for (let intento = 0; ; intento++) {
      let r;
      try {
        r = await pedir('https://api.anthropic.com/v1/messages', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300000), headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2026-10-21' }, body });
      } catch (e) { r = { ok: false, status: 0, text: async () => e.message }; }
      if (r.ok) {
        const j = await r.json();
        gasto.pedidos++;
        gasto.usd += (j.usage.input_tokens * entra + j.usage.output_tokens * sale) / 1e6;
        return j;
      }
      if (intento === 3 || !(r.status === 0 || r.status === 429 || r.status >= 500)) throw new Error(`el servicio del modelo respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
      // Un pedido que se cortó pudo haberse cobrado igual.
      if (r.status === 0) gasto.usd += peor;
      if (gasto.usd + peor > topeUsd) throw new SinPresupuesto('los reintentos podrían pasar el tope de gasto');
      await esperar(2000 * 2 ** intento);
    }
  }
  return { gasto, mandar };
}

const BASE = 'Resolvé el pedido trabajando en /trabajo con la herramienta «comando». No hay red ni nadie a quien preguntar. Al terminar, respondé con el resultado.';

export async function correrCaso({ docker, modelo, imagen, caso, skill, reloj = Date.now }) {
  const c = abrirContenedor(docker, imagen, skill ? skill.archivos : [], caso);
  try {
    const system = skill ? `${BASE}\n\nHay una skill instalada en /skill.\nNombre: ${skill.nombre}\nDescripción: ${skill.descripcion}\nSi sirve para el pedido, leé /skill/SKILL.md y seguila.` : BASE;
    const mensajes = [{ role: 'user', content: caso.pedido }];
    const fin = reloj() + TOPES.corridaMs;
    let [respuesta, motivo] = ['', 'demasiados turnos'];
    for (let turno = 0; turno < TOPES.turnos; turno++) {
      if (reloj() > fin) { motivo = 'demasiado tiempo'; break; }
      const j = await modelo.mandar(system, mensajes);
      respuesta = j.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      if (j.stop_reason !== 'tool_use') { motivo = j.stop_reason; break; }
      // El contenido vuelve entero: los bloques de razonamiento no se pueden editar.
      mensajes.push({ role: 'assistant', content: j.content });
      mensajes.push({ role: 'user', content: j.content.filter((b) => b.type === 'tool_use').map((b) => {
        const r = typeof b.input?.comando === 'string' ? c.comando(b.input.comando) : { texto: 'falta «comando»', mal: true };
        return { type: 'tool_result', tool_use_id: b.id, content: r.texto, is_error: r.mal };
      }) });
    }
    const acierto = motivo === 'end_turn' && caso.comprobar.every((p) => cumple(p, p.archivo === undefined ? respuesta : c.leer(p.archivo)));
    return { acierto, motivo, respuesta: respuesta.slice(0, 2000) };
  } finally { c.cerrar(); }
}

// ---- Medición
// Prueba de signos entre casos, a dos colas. Las repeticiones de un caso no son casos nuevos.
export function signos(mejor, peor) {
  const n = mejor + peor;
  let [suma, combinacion] = [0, 1];
  for (let k = 0; k <= Math.min(mejor, peor); k++) { suma += combinacion; combinacion = combinacion * (n - k) / (k + 1); }
  return Math.min(1, 2 * suma / 2 ** n);
}

export function resumir(casos, corridas, repeticiones) {
  const porCaso = casos.map((c) => {
    const de = (grupo) => corridas.filter((x) => x.caso === c.id && x.grupo === grupo);
    const n = Math.min(de('con').length, de('sin').length);
    const aciertos = (grupo) => de(grupo).slice(0, n).filter((x) => x.acierto).length;
    return { caso: c.id, pares: n, con: aciertos('con'), sin: aciertos('sin') };
  });
  const mejor = porCaso.filter((x) => x.con > x.sin).length;
  const peor = porCaso.filter((x) => x.con < x.sin).length;
  const p = signos(mejor, peor);
  const completa = porCaso.every((x) => x.pares === repeticiones);
  const conclusion = !completa || p >= 0.05 ? 'NO CONCLUYENTE' : mejor > peor ? 'MEJORA' : 'EMPEORA';
  return { porCaso, mejor, peor, p, completa, conclusion };
}

export async function medir({ docker, modelo, imagen, casos, skill, repeticiones }) {
  const corridas = [];
  let corte = null;
  try {
    for (let r = 0; r < repeticiones; r++) {
      for (const [i, caso] of casos.entries()) {
        // El orden de los grupos se alterna para que ninguno corra siempre primero.
        for (const grupo of (r + i) % 2 ? ['sin', 'con'] : ['con', 'sin']) corridas.push({ caso: caso.id, grupo, ...await correrCaso({ docker, modelo, imagen, caso, skill: grupo === 'con' ? skill : null }) });
      }
    }
  } catch (e) {
    if (!(e instanceof SinPresupuesto)) throw e;
    corte = e.message;
  }
  return { ...resumir(casos, corridas, repeticiones), corte, corridas };
}

export function informe(m) {
  const out = [`# Medición Tier 3 de «${m.skill}»`, '', `**${m.conclusion}** — mejora en ${m.mejor} casos, empeora en ${m.peor}, igual en ${m.porCaso.length - m.mejor - m.peor} (p = ${m.p.toFixed(3)})`, '', '| Caso | Con la skill | Sin la skill |', '|---|---|---|'];
  for (const x of m.porCaso) out.push(`| ${x.caso} | ${x.con}/${x.pares} | ${x.sin}/${x.pares} |`);
  const raros = m.corridas.filter((x) => x.motivo !== 'end_turn');
  out.push('', `- Modelo ${m.modelo}, imagen \`${m.imagen}\`, huella \`${m.huella}\`.`, `- Gasto: US$ ${m.gasto.usd.toFixed(3)} en ${m.gasto.pedidos} pedidos.`);
  if (m.corte) out.push(`- Se cortó antes de terminar: ${m.corte}.`);
  if (raros.length) out.push(`- Corridas que no cerraron solas y cuentan como error: ${raros.map((x) => `${x.caso} ${x.grupo} (${x.motivo})`).join(', ')}.`);
  out.push('- Vale para estos casos, este modelo y esta fecha. Con menos de 6 casos el resultado siempre es «no concluyente».');
  return `${out.join('\n')}\n`;
}

const USO = 'uso: node scripts/medir-skill.mjs <carpeta> --casos <json> --imagen <imagen> --tope-usd <n> [--repeticiones n] [--modelo m] [--json archivo] [--usar-credencial] [--ejecutar <huella>]\n';
const OPCIONES = ['--casos', '--imagen', '--tope-usd', '--repeticiones', '--modelo', '--json', '--ejecutar'];

export async function main(argv, { escribir = (s) => process.stdout.write(s), error = (s) => process.stderr.write(s), docker = correrDocker, leer = leerCandidato, pedir, esperar, env = process.env } = {}) {
  const o = { '--repeticiones': '3', '--modelo': 'claude-opus-5-6' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--usar-credencial') o.credencial = true;
    else if (OPCIONES.includes(argv[i]) && argv[i + 1]) o[argv[i]] = argv[++i];
    else if (!argv[i].startsWith('--') && !o.ruta) o.ruta = argv[i];
    else { error(USO); return 2; }
  }
  const [topeUsd, repeticiones, modelo] = [Number(o['--tope-usd']), Number(o['--repeticiones']), o['--modelo']];
  if (!o.ruta || !o['--casos'] || !o['--imagen'] || !(topeUsd > 0 && topeUsd < Infinity) || !Number.isInteger(repeticiones) || repeticiones < 1 || repeticiones > 20 || !Object.hasOwn(PRECIOS, modelo)) { error(USO); return 2; }
  try {
    const casos = validarCasos(JSON.parse(readFileSync(o['--casos'], 'utf8')));
    const revision = auditar(o.ruta);
    const decision = decidir(revision.hallazgos);
    if (decision.startsWith('NO INSTALAR')) throw new Error(`la revisión previa dio «${decision}»: un contenedor no alcanza para código que se sospecha malicioso`);
    // Se ejecutan los mismos bytes que se revisaron, no lo que haya en la carpeta más tarde.
    const archivos = leer(o.ruta).archivos.filter((a) => !a.nivel);
    if (huella(archivos) !== revision.huella) throw new Error('la carpeta cambió mientras se revisaba');
    const principal = archivos.find((a) => a.ruta === 'SKILL.md');
    if (!principal) throw new Error('falta SKILL.md en la carpeta');
    const campo = (k) => new RegExp(`^${k}:\\s*(.+)$`, 'mu').exec(principal.texto)?.[1].trim() ?? '';
    const skill = { nombre: campo('name'), descripcion: campo('description'), archivos };
    const imagen = docker(['image', 'inspect', '--format', '{{.Id}}', o['--imagen']]);
    const faltan = [];
    if (imagen.codigo !== 0) faltan.push(`La imagen «${o['--imagen']}» no está o el servicio de contenedores está apagado. Este programa no la descarga: hace falta permiso para instalarla.`);
    if (!o.credencial) faltan.push(`Permiso para usar la clave de ${CLAVE}, que tiene costo: agregar --usar-credencial.`);
    else if (!env[CLAVE]) faltan.push(`La persona tiene que definir ${CLAVE} con una clave exclusiva y con tope de gasto propio.`);
    if (o['--ejecutar'] !== revision.huella) faltan.push(`Permiso para ejecutar esta versión del candidato: agregar --ejecutar ${revision.huella}.`);
    escribir(`Revisión previa: ${decision}\nPlan: ${casos.length} casos × ${repeticiones} repeticiones × 2 grupos = ${casos.length * repeticiones * 2} corridas con ${modelo}, hasta US$ ${topeUsd}.\nVan al servicio del modelo: la skill, los pedidos, los archivos de los casos y la salida de los comandos.\n${casos.length < 6 ? 'Con menos de 6 casos el resultado va a ser «no concluyente».\n' : ''}`);
    if (faltan.length) { escribir(`\nNo se ejecutó nada. Falta:\n${faltan.map((x) => `- ${x}`).join('\n')}\n`); return 1; }
    const id = String(imagen.salida).trim();
    const m = crearModelo({ clave: env[CLAVE], modelo, topeUsd, pedir, esperar });
    const r = { skill: skill.nombre, huella: revision.huella, modelo, imagen: id, gasto: m.gasto, ...await medir({ docker, modelo: m, imagen: id, casos, skill, repeticiones }) };
    if (o['--json']) writeFileSync(o['--json'], `${JSON.stringify(r, null, 1)}\n`);
    escribir(`\n${informe(r)}`);
    return 0;
  } catch (e) { error(`REJECTED: no se pudo medir: ${e.message}\n`); return 2; }
}

/* node:coverage ignore next */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
