#!/usr/bin/env node
// migrar.mjs — pasa la carpeta de estado del nombre anterior (`.vibe/`) a `.ia-stack/`.
//
// Uso: node scripts/migrar.mjs <proyecto>
//
// Qué hace, en este orden, y no hace nada más:
//   1. Si <proyecto>/.vibe no existe: dice «nada que migrar» y sale 0. Por eso correrlo dos veces
//      no cambia nada la segunda.
//   2. Si <proyecto>/.ia-stack ya existe: no pisa nada, sale 1.
//   3. Copia de respaldo entera: <proyecto>/.vibe.respaldo-DD-MM-AAAA (con -HHMM si ese día ya hay uno).
//   4. Renombra .vibe a .ia-stack y adentro `ia-stack-archive` a `archivo`. El runtime anterior
//      (`ia-stack-runtime`) se mueve a `archivo/runtime-anterior-DD-MM-AAAA`: `runtime/` queda libre
//      para el instalador, que hay que correr después.
//   5. Arma .ia-stack/ESTADO.md (≤60 líneas, con las secciones de la plantilla) con lo útil de
//      SESSION.md: la cola en formato `- [pendiente] X` / `- [hecha] X`. El resto de SESSION.md va a
//      .ia-stack/historial.md. SESSION.md queda como archivo viejo: los gates leen el slug de `.ia-stack/ESTADO.md`.
//      Si SESSION.md no tenía `**Feature slug:**`, la salida lo avisa. Sin fase, se rellena con `0 · Arranque (...)`.
//   APROBACIONES.md no se toca: viaja con la carpeta, byte a byte.
//
// Este archivo y tests/migrar.test.mjs son los únicos del repositorio que nombran la carpeta anterior.

import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CARPETA_ANTERIOR = '.vibe';
export const CARPETA_NUEVA = '.ia-stack';
export const MAX_LINEAS_ESTADO = 60;

const dos = (n) => String(n).padStart(2, '0');
const fechaDDMMAAAA = (d) => `${dos(d.getDate())}-${dos(d.getMonth() + 1)}-${d.getFullYear()}`;
const horaHHMM = (d) => `${dos(d.getHours())}${dos(d.getMinutes())}`;

/**
 * Separa SESSION.md en lo que entra en ESTADO.md y el resto. Devuelve índices de línea usados, así
 * que el historial es exactamente lo que ESTADO.md no muestra.
 */
export function armarEstado(texto) {
  const lineas = texto.split(/\r?\n/u);
  const usadas = new Set();
  const tomar = (indices) => { for (const i of indices) usadas.add(i); return indices.map((i) => lineas[i].trimEnd()); };

  const indicesDe = (re) => lineas.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i >= 0);

  // Fase: el último renglón que habla de una fase, sin viñeta, primero; después el slug (parseEstado
  // lo saltea). Los títulos `#` no cuentan, ni acá ni en Cómo retomar. Goal y Status quedan en el historial.
  const TILDE = /^\s*[-*]\s*\[([ xX])\]\s*(.*)$/u;
  const progreso = indicesDe(/\b(?:fase|phase)\s*:?\s*\d+/iu).filter((i) => !TILDE.test(lineas[i]) && !lineas[i].startsWith('**') && !lineas[i].startsWith('#'));
  const ultimaFase = tomar(progreso.slice(-1)).map((l) => l.replace(/^\s*[-*]\s*/u, ''));
  // El relleno depende sólo de ultimaFase: con slug y sin fase, parseEstado no tendría qué fase leer.
  // Lleva número (`0 · Arranque`) para que inicio.mjs deduzca la fase 0 y no la dé por proyecto nuevo.
  const fase = [...(ultimaFase.length > 0 ? ultimaFase : ['0 · Arranque (sin fase registrada: completala a mano)']), ...tomar(indicesDe(/^\*\*Feature slug:\*\*/u).slice(0, 1))];

  // Cola: los últimos 20 renglones `- [ ]` / `- [x]`, con el estado que entiende parseEstado.
  const cola = tomar(indicesDe(TILDE).slice(-20))
    .map((l) => { const [, t, resto] = TILDE.exec(l); return `- [${t === ' ' ? 'pendiente' : 'hecha'}] ${resto}`; });

  // Cómo retomar: la sección «Interrumpido en» si existe; si no, el final de la sesión. En las dos
  // ramas se saltean los títulos `#`; en «Interrumpido en», también los tildes vacíos `- [ ]`.
  let retomar = [];
  const inicio = lineas.findIndex((l) => /^##\s+Interrumpido en\s*$/u.test(l));
  if (inicio >= 0) {
    const resto = lineas.slice(inicio + 1);
    const fin = resto.findIndex((l) => /^##\s/u.test(l));
    const sobra = (l) => l.trim() === '' || l.startsWith('#') || TILDE.exec(l)?.[2].trim() === '';
    const indices = (fin < 0 ? resto : resto.slice(0, fin))
      .map((l, k) => (sobra(l) || usadas.has(inicio + 1 + k) ? -1 : inicio + 1 + k)).filter((i) => i >= 0);
    retomar = tomar(indices.slice(0, 12));
  } else {
    const ultimas = lineas.map((l, i) => (l.trim() === '' || l.startsWith('#') || usadas.has(i) ? -1 : i)).filter((i) => i >= 0).slice(-8);
    retomar = tomar(ultimas);
  }

  const seccion = (titulo, contenido = [], vacio = null) => [titulo, '', ...(contenido.length > 0 ? contenido : vacio ? [vacio] : []), ''];
  const estado = [
    '# Estado del proyecto', '',
    ...seccion('## Fase', fase),
    ...seccion('## Tamaño'),
    ...seccion('## Recorrido'),
    ...seccion('## Plan de Claude'),
    ...seccion('## Cola', cola, '<!-- sin tareas registradas -->'),
    ...seccion('## Pruebas'),
    ...seccion('## Preview'),
    ...seccion('## Cómo retomar', retomar, '(sin punto de retome registrado)'),
  ];
  while (estado.length > 0 && estado[estado.length - 1] === '') estado.pop();

  const historial = lineas.filter((_, i) => !usadas.has(i));
  return { estado: `${estado.join('\n')}\n`, historial: historial.join('\n') };
}

export function migrar(proyecto, ahora = new Date()) {
  const raiz = resolve(proyecto);
  if (!existsSync(raiz) || !statSync(raiz).isDirectory()) {
    return { codigo: 1, salida: '', error: `la carpeta del proyecto no existe: ${raiz}` };
  }
  const vieja = join(raiz, CARPETA_ANTERIOR);
  const nueva = join(raiz, CARPETA_NUEVA);
  if (!existsSync(vieja)) return { codigo: 0, salida: 'nada que migrar', error: '' };
  if (existsSync(nueva)) {
    return { codigo: 1, salida: '', error: `${CARPETA_NUEVA} ya existe junto a ${CARPETA_ANTERIOR}: no se pisa nada. Resolvelo a mano.` };
  }

  let respaldo = join(raiz, `${CARPETA_ANTERIOR}.respaldo-${fechaDDMMAAAA(ahora)}`);
  if (existsSync(respaldo)) respaldo = `${respaldo}-${horaHHMM(ahora)}`;
  if (existsSync(respaldo)) return { codigo: 1, salida: '', error: `ya existe el respaldo ${respaldo}` };
  cpSync(vieja, respaldo, { recursive: true, errorOnExist: true });

  renameSync(vieja, nueva);
  if (existsSync(join(nueva, 'ia-stack-archive')) && !existsSync(join(nueva, 'archivo'))) {
    renameSync(join(nueva, 'ia-stack-archive'), join(nueva, 'archivo'));
  }
  // El runtime de la versión anterior se aparta, no se deja en runtime/: ahí el instalador tendría que
  // podar más de la mitad, su guarda frena y queda un runtime mezclado de dos versiones (pasó en un
  // proyecto real). runtime/ queda libre y el instalador escribe uno limpio.
  let apartado = '';
  if (existsSync(join(nueva, 'ia-stack-runtime'))) {
    mkdirSync(join(nueva, 'archivo'), { recursive: true });
    apartado = join(nueva, 'archivo', `runtime-anterior-${fechaDDMMAAAA(ahora)}`);
    if (existsSync(apartado)) apartado = `${apartado}-${horaHHMM(ahora)}`;
    renameSync(join(nueva, 'ia-stack-runtime'), apartado);
  }

  const sesion = join(nueva, 'SESSION.md');
  const texto = existsSync(sesion) ? readFileSync(sesion, 'utf8') : '';
  const { estado, historial } = armarEstado(texto);
  writeFileSync(join(nueva, 'ESTADO.md'), estado);
  // Sin slug, los gates del rojo no saben de qué feature son los recibos: se avisa, no se inventa.
  const sinSlug = /^\*\*Feature slug:\*\*/mu.test(estado) ? ''
    : ` Aviso: SESSION.md no tenía \`**Feature slug:**\`: pedile a Claude «anotá el slug del pedido» (queda en ${CARPETA_NUEVA}/ESTADO.md § Fase, una sola línea; los gates lo leen de ahí).`;
  writeFileSync(join(nueva, 'historial.md'), `# Historial\n\nLo que ESTADO.md no muestra, tomado de SESSION.md al migrar.\n\n${historial.replace(/^\n+/u, '')}\n`);

  return {
    codigo: 0,
    salida: `migrado: ${CARPETA_ANTERIOR} -> ${CARPETA_NUEVA}. Respaldo en ${respaldo}. Estado en ${CARPETA_NUEVA}/ESTADO.md, resto en ${CARPETA_NUEVA}/historial.md.`
      + (apartado ? ` Runtime anterior apartado en ${apartado}.` : '')
      + ' Falta correr el instalador sobre el proyecto para escribir el runtime nuevo.'
      + sinSlug,
    error: '',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const proyecto = process.argv[2];
  if (!proyecto) {
    console.error('Uso: node scripts/migrar.mjs <proyecto>');
    process.exit(2);
  }
  const r = migrar(proyecto);
  if (r.salida) console.log(r.salida);
  if (r.error) console.error(r.error);
  process.exit(r.codigo);
}
