// F3: docs/fuentes.md es la tabla idea → fuente → licencia → archivo de lo que se tomó de repos
// externos. Cada archivo nombrado existe y cada licencia es una que permite adaptar, o la idea se
// declara «solo idea (sin licencia)»: de un repo sin licencia no entra ni texto ni código.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
// docs/ no viaja con el instalador: en un proyecto ajeno no hay nada que revisar.
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: self-check del repositorio de IA Stack' } : {};
const LICENCIAS = new Set(['MIT', 'Apache-2.0', 'solo idea (sin licencia)']);
const SIN_LICENCIA = ['proyecto privado'];

/** Filas de la tabla: [{ idea, fuente, licencia, archivos }]. Se saltean el encabezado y el separador. */
export function filas(texto) {
  return texto.split(/\r?\n/u)
    .filter((l) => l.startsWith('|') && !/^\|\s*-/u.test(l) && !/^\|\s*Idea\s*\|/u.test(l))
    .map((l) => {
      const [idea, fuente, licencia, archivo] = l.split('|').slice(1, -1).map((c) => c.trim());
      return { idea, fuente, licencia, archivos: [...archivo.matchAll(/`([^`]+)`/gu)].map((m) => m[1]) };
    });
}

test('fuentes · la tabla tiene las ideas de F3 con fuente, licencia válida y archivos que existen', SOLO_FUENTE, () => {
  const t = readFileSync(join(raiz, 'docs', 'fuentes.md'), 'utf8');
  assert.match(t, /^\| Idea \| Fuente \| Licencia \| Archivo de ia-stack \|$/mu);
  const f = filas(t);
  assert.ok(f.length >= 9, `hay ${f.length} filas`);
  for (const { idea, fuente, licencia, archivos } of f) {
    assert.ok(idea.length > 0, 'fila sin idea');
    assert.match(fuente, /^(?:https:\/\/github\.com\/[\w.-]+\/[\w.-]+|proyecto privado$)/u, `${idea}: fuente sin URL`);
    assert.ok(LICENCIAS.has(licencia), `${idea}: licencia «${licencia}»`);
    if (SIN_LICENCIA.some((s) => fuente.includes(s))) assert.equal(licencia, 'solo idea (sin licencia)', idea);
    assert.ok(archivos.length > 0, `${idea}: sin archivo`);
    for (const a of archivos) assert.ok(existsSync(join(raiz, a)), `${idea}: ${a} no existe`);
  }
  for (const a of ['scripts/verify-security-baseline.mjs', 'scripts/verify-deps.mjs', 'scripts/leccion.mjs', 'contracts/sesiones.json']) {
    assert.ok(f.some((x) => x.archivos.includes(a)), `falta una fila para ${a}`);
  }
});

test('FALSIFICACIÓN · fuentes: licencia inventada, URL ausente y archivo con backticks', () => {
  const [mala] = filas('| Idea | Fuente | Licencia | Archivo de ia-stack |\n|---|---|---|---|\n| x | sin url | GPL | `a.mjs`, `b/c.json` |\n');
  assert.equal(LICENCIAS.has(mala.licencia), false);
  assert.doesNotMatch(mala.fuente, /^https:/u);
  assert.deepEqual(mala.archivos, ['a.mjs', 'b/c.json']);
});

test('fuentes · docs/fuentes.md no cita research/ (carpeta local, no versionada)', () => {
  assert.doesNotMatch(readFileSync(join(raiz, 'docs', 'fuentes.md'), 'utf8'), /research\//u);
});
