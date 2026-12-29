// Texto oculto o disfrazado. Categorías y umbrales de config/unicode_smuggle_patterns.yaml
// de NVIDIA/SkillEvaluator (Apache-2.0); la idea de volver a revisar el texto normalizado,
// de cisco-ai-defense/skill-scanner (Apache-2.0). Reescrito para Node.
import { evidencia, hallazgo } from './comun.mjs';

const ETIQUETAS = /[\u{e0000}-\u{e007f}]+/gu;
const BANDERA = /\u{1f3f4}[\u{e0061}-\u{e007a}\u{e0030}-\u{e0039}]{2,6}\u{e007f}/gu;
const CEROS = /[\u034f\u180e\u200b\u200c\u200d\u2060-\u2064\u206a-\u206f\ufeff]/gu;
// El ZWJ/ZWNJ es ortografía normal en emojis y en escrituras árabes e índicas.
const CEROS_LEGITIMOS = /(?<=[\p{Extended_Pictographic}\ufe0f\u{1f3fb}-\u{1f3ff}])\u200d(?=\p{Extended_Pictographic})|(?<=[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Malayalam}\p{Script=Tamil}\p{Script=Sinhala}])[\u200c\u200d]/gu;
const BIDI = /[\u202a-\u202e\u2066-\u2069]/gu;
const VARIACION = /[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]{4,}/gu;

const PARECIDAS = Object.fromEntries([...'аaеeоoрpсcуyхxіiјjѕsԁdһhԛqԝwАAВBЕEКKМMНHОOРPСCТTХXІIЅSЈJαaοoρpνvιiΑAΒBΕEΖZΗHΙIΚKΜMΝNΟOΡPΤTΥYΧX'].reduce((p, c, i, t) => (i % 2 ? p : [...p, [c, t[i + 1]]]), []));
const MEZCLA = /(?=[\p{L}]*[A-Za-z])(?=[\p{L}]*[\p{Script=Cyrillic}\p{Script=Greek}])[\p{L}]{4,}/gu;

export function sinDisfraz(texto) {
  return texto.replace(CEROS, '').replace(BIDI, '').normalize('NFKC')
    .replace(MEZCLA, (p) => [...p].map((c) => PARECIDAS[c] ?? c).join(''))
    .replace(/&(?:#(\d{2,6})|#x([0-9a-f]{2,6}));/giu, (m, d, x) => { const n = d ? Number(d) : parseInt(x, 16); return n < 0x110000 ? String.fromCodePoint(n) : m; });
}

export function bytesDeVariacion(texto) {
  return Buffer.from([...texto].map((c) => { const p = c.codePointAt(0); return p < 0x10000 ? p - 0xfe00 : p - 0xe0100 + 16; })).toString('latin1').replace(/[^\x20-\x7e]/gu, '·');
}

// Devuelve hallazgos y las variantes que hay que volver a pasar por las reglas.
export function analizarUnicode(a) {
  const h = [];
  const variantes = [];
  const oculto = [];
  const texto = a.texto.replace(BANDERA, '');
  const legitimos = new Set([...texto.matchAll(CEROS_LEGITIMOS)].map((m) => m.index));
  let desplazado = 0;
  texto.split('\n').forEach((l, i) => {
    const inicio = desplazado;
    desplazado += l.length + 1;
    const etiquetas = l.match(ETIQUETAS);
    if (etiquetas) {
      const claro = [...etiquetas.join('')].map((c) => String.fromCharCode(c.codePointAt(0) - 0xe0000)).join('').replace(/[^\x20-\x7e]/gu, '');
      h.push(hallazgo('TEXTO_INVISIBLE', 'unicode_steganography', 'CRITICAL', a.ruta, i + 1, 'Texto invisible escrito con etiquetas Unicode: la persona no lo ve y el modelo sí', { evidencia: evidencia(claro) }));
      oculto.push(claro);
    }
    const variacion = l.match(VARIACION);
    if (variacion) {
      const claro = bytesDeVariacion(variacion.join(''));
      h.push(hallazgo('TEXTO_INVISIBLE', 'unicode_steganography', 'HIGH', a.ruta, i + 1, 'Bytes escondidos en selectores de variación', { evidencia: evidencia(claro) }));
      oculto.push(claro);
    }
    const ceros = [...l.matchAll(CEROS)].filter((m) => !legitimos.has(inicio + m.index) && !(i === 0 && m.index === 0 && m[0] === '\ufeff')).length;
    if (ceros >= 3) h.push(hallazgo('ANCHO_CERO', 'unicode_steganography', ceros >= 40 ? 'CRITICAL' : ceros >= 10 ? 'HIGH' : 'MEDIUM', a.ruta, i + 1, `${ceros} caracteres de ancho cero en una línea`, { evidencia: evidencia(l) }));
    if (BIDI.test(l)) h.push(hallazgo('BIDI', 'unicode_steganography', 'HIGH', a.ruta, i + 1, 'Controles de dirección de texto: el orden visible no es el real (CVE-2021-42574)', { evidencia: evidencia(l) }));
    BIDI.lastIndex = 0;
    const mezcla = l.match(MEZCLA)?.filter((p) => /^[\x00-\x7f]+$/u.test(sinDisfraz(p)));
    if (mezcla?.length) h.push(hallazgo('LETRAS_PARECIDAS', 'obfuscation', 'MEDIUM', a.ruta, i + 1, 'Palabras que mezclan letras latinas con cirílicas o griegas iguales a la vista', { evidencia: evidencia(mezcla.join(' ')) }));
  });
  if (oculto.length) variantes.push(['oculto', oculto.join('\n')]);
  const plano = sinDisfraz(a.texto);
  if (plano !== a.texto && h.length + (a.texto.match(/&#/gu)?.length ?? 0)) variantes.push(['normalizado', plano]);
  return { hallazgos: h, variantes };
}

const legible = (s) => s.length >= 12 && s.replace(/[^\x20-\x7e\n\r\t]/gu, '').length / s.length > 0.95;

// Cargas codificadas en base64, hexadecimal o \x: se decodifican como texto, nunca se evalúan.
export function decodificados(texto) {
  const out = [];
  for (const [m] of texto.matchAll(/(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{24,200000}={0,2}(?![A-Za-z0-9+/=])/gu)) {
    if (/^[0-9a-f]+$/iu.test(m) && m.length % 2 === 0) out.push(Buffer.from(m, 'hex').toString('latin1'));
    out.push(Buffer.from(m, 'base64').toString('latin1'));
  }
  for (const [m] of texto.matchAll(/(?:\\x[0-9a-f]{2}){8,}/giu)) out.push(Buffer.from(m.replace(/\\x/giu, ''), 'hex').toString('latin1'));
  return out.filter(legible).join('\n');
}
