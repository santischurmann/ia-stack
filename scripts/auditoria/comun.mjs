// Piezas compartidas por los analizadores: severidades, hallazgos y carga de reglas.
import { readFileSync } from 'node:fs';

export const SEVERIDADES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];

export function hallazgo(regla, categoria, severidad, archivo, linea, detalle, extra = {}) {
  return { regla, categoria, severidad, archivo, linea, detalle, ...extra };
}

export function cargarReglas(nombre) {
  return JSON.parse(readFileSync(new URL(`../../contracts/auditoria/${nombre}.json`, import.meta.url), 'utf8'));
}

export function numeroDeLinea(texto, posicion) {
  let n = 1;
  for (let i = texto.indexOf('\n'); i !== -1 && i < posicion; i = texto.indexOf('\n', i + 1)) n++;
  return n;
}

// La evidencia viaja a la conversación del agente: se acorta y se le sacan los
// caracteres de control e invisibles para que no pueda disfrazarse de otra cosa.
export function evidencia(texto, largo = 160) {
  const limpio = texto.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u{fe00}-\u{fe0f}\u{e0100}-\u{e01ef}]/gu, '·').trim();
  return limpio.length > largo ? `${limpio.slice(0, largo)}…` : limpio;
}
