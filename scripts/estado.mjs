// estado.mjs — lectura de `.ia-stack/ESTADO.md` y fechas argentinas, compartidas por los scripts del
// protocolo (arranque, tamano, aprobar, metricas, leccion). Sin dependencias. Leen ESTADO.md: arranque, inicio, pretooluse-red
// (el slug), tamano, y por el slug aprobar, metricas, verify-aprobacion-humana y verify-egm-convergencia.
//
// Formato de ESTADO.md (≤60 líneas): `## Fase`, `## Tamaño`, `## Recorrido`, `## Plan de Claude`, `## Cola` con líneas
// `- [estado] tarea — dueño`, `## Pruebas`, `## Preview`, `## Cómo retomar`. Lo viejo se mueve a `historial.md`.

export const MAX_LINEAS = 60;
export const ESTADOS_TAREA = ['pendiente', 'en curso', 'en pausa', 'hecha'];
export const TAMANOS = ['chico', 'medio', 'grande'];

const TAREA = /^-\s*\[([^\]]+)\]\s*(.+?)(?:\s+[—–]\s+(.*))?$/u;

function seccionesDe(texto) {
  const secciones = new Map();
  let actual = null;
  for (const linea of texto.split(/\r?\n/u)) {
    const h = /^##\s+(.+?)\s*$/u.exec(linea);
    if (h) {
      actual = h[1];
      secciones.set(actual, []);
    } else if (actual !== null) secciones.get(actual).push(linea);
  }
  return secciones;
}

// Saltea vacías, el slug y los comentarios `<!-- … -->`, también los de varias líneas.
function util(lineas) {
  const utiles = [];
  let enComentario = false;
  for (const cruda of lineas) {
    const l = cruda.trim();
    if (enComentario) enComentario = !l.includes('-->');
    else if (l.startsWith('<!--')) enComentario = !l.includes('-->');
    else if (l !== '' && !l.startsWith('**Feature slug:**')) utiles.push(l);
  }
  return utiles;
}

// El slug del pedido activo (`**Feature slug:** login-google`). Ata aprobaciones (aprobar.mjs) y rondas EGM
// (metricas.mjs) al pedido: lo leen también los gates y pretooluse-red. null = sin slug (modo viejo): falta la
// línea, está vacía o sigue el marcador `<…>` de la plantilla. Falla CERRADO (lanza) si hay 2+ líneas
// `**Feature slug:**`, si el valor está pero no es minúsculas, dígitos y guiones, o si una línea nombra «feature slug»
// con otro formato (sangría, viñeta, otra mayúscula, `**Feature slug**:`): nunca cae en el modo viejo.
// Se lee línea por línea y se recortan sólo `[ \t]` (no `\s*`, que cruzaba saltos): un slug vacío no toma la línea siguiente.
const LINEA_SLUG = /^\*\*Feature slug:\*\*(.*)$/u;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
export function slugDe(texto) {
  const lineas = String(texto ?? '').split(/\r?\n/u).filter((l) => /feature slug/iu.test(l));
  const rara = lineas.find((l) => !LINEA_SLUG.test(l));
  if (rara !== undefined) throw new Error(`línea de slug con otro formato en ESTADO.md: «${rara.trim()}»; dejá una sola línea **Feature slug:** al principio de la línea, sin viñeta ni sangría, en minúsculas con guiones`);
  const valores = lineas.map((l) => LINEA_SLUG.exec(l)[1]);
  if (valores.length > 1) throw new Error(`ESTADO.md tiene ${valores.length} líneas **Feature slug:** y debe haber una sola: dejá la del pedido activo`);
  const valor = (valores[0] ?? '').replace(/^[ \t]+|[ \t]+$/gu, '');
  if (valor === '' || /^<.*>$/u.test(valor)) return null;
  if (!SLUG.test(valor)) throw new Error(`**Feature slug:** inválido «${valor}» en ESTADO.md: minúsculas, dígitos y guiones (ej.: login-google)`);
  return valor;
}

export function parseEstado(texto) {
  const lineas = texto.split(/\r?\n/u);
  const total = texto.endsWith('\n') ? lineas.length - 1 : lineas.length;
  const secciones = seccionesDe(texto);
  const fase = util(secciones.get('Fase') ?? [])[0] ?? null;
  const tam = (util(secciones.get('Tamaño') ?? [])[0] ?? '').toLowerCase();
  const cola = [];
  const invalidas = [];
  for (const l of util(secciones.get('Cola') ?? [])) {
    const m = TAREA.exec(l);
    if (m && ESTADOS_TAREA.includes(m[1].trim().toLowerCase())) {
      cola.push({ estado: m[1].trim().toLowerCase(), tarea: m[2].trim(), dueno: (m[3] ?? '').trim() });
    } else invalidas.push(l);
  }
  return {
    lineas: total,
    fase,
    tamano: TAMANOS.includes(tam) ? tam : null,
    cola,
    invalidas,
    retomar: util(secciones.get('Cómo retomar') ?? []).join(' '),
  };
}

const ZONA = 'America/Argentina/Buenos_Aires';

/** `DD-MM-AAAA HH:MM`, 24 h, hora argentina. */
export function fechaAR(fecha = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hourCycle: 'h23', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .formatToParts(fecha).map((x) => [x.type, x.value]),
  );
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}
