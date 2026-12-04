// Gate F2: cada fase lleva el bloque «## Preguntas» con las decisiones que se le hacen a la persona
// (AskUserQuestion): ≥2 opciones por pregunta y la primera marcada «(recomendada)». Sin decisión: «ninguna».
// Formato de cada pregunta: `- ¿Pregunta? — opción (recomendada) | opción | …`.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const fases = readdirSync(join(raiz, 'phases')).filter((f) => f.endsWith('.md')).sort();

export function bloquePreguntas(texto) {
  const lineas = texto.split(/\r?\n/u);
  const i = lineas.findIndex((l) => l.trim() === '## Preguntas');
  if (i === -1) return null;
  const fin = lineas.findIndex((l, j) => j > i && l.startsWith('## '));
  return lineas.slice(i + 1, fin === -1 ? undefined : fin).map((l) => l.trim()).filter(Boolean);
}

for (const fase of fases) {
  test(`phases/${fase}: bloque «## Preguntas» válido`, () => {
    const bloque = bloquePreguntas(readFileSync(join(raiz, 'phases', fase), 'utf8'));
    assert.ok(bloque, `${fase} no tiene «## Preguntas»`);
    assert.ok(bloque.length > 0, `${fase}: bloque vacío`);
    const preguntas = bloque.filter((l) => l.startsWith('- '));
    if (preguntas.length === 0) {
      assert.ok(bloque.some((l) => l.toLowerCase() === 'ninguna.'), `${fase}: sin preguntas ni «Ninguna.»`);
      return;
    }
    for (const linea of preguntas) {
      assert.match(linea, /^- ¿[^?]+\?.* — /u, `${fase}: pregunta mal formada: ${linea}`);
      const opciones = linea.split(' — ').slice(1).join(' — ').split(' | ').map((o) => o.trim());
      assert.ok(opciones.length >= 2, `${fase}: menos de 2 opciones: ${linea}`);
      assert.ok(opciones[0].endsWith('(recomendada)'), `${fase}: la primera no es la recomendada: ${linea}`);
      assert.equal(opciones.filter((o) => o.includes('(recomendada)')).length, 1, `${fase}: más de una recomendada: ${linea}`);
    }
  });
}

test('el gate rechaza bloques mal armados', () => {
  assert.equal(bloquePreguntas('## Pasos\nx\n'), null);
  assert.deepEqual(bloquePreguntas('## Preguntas\n- ¿A? — b (recomendada) | c\n## Modelo\n'), ['- ¿A? — b (recomendada) | c']);
});
