// F4 · Ronda 8 de EGM sobre verificar-readme: cada hallazgo deja una prueba que antes fallaba.
//
// EL PROBLEMA QUE RESUELVE. El LIMITE enumeraba como prosa de la lista blanca sólo INSTALL.md,
// SKILL.md, phases/, skills/ y templates/, pero LICENSE, SECURITY.md y CHANGELOG.md también son
// prosa de la lista blanca: editados en el mismo commit respaldan cualquier cosa si no dicen «readme».
// Ahora el LIMITE (y el comentario de cabecera) los nombran.
//
// LÍMITE HONESTO: estas pruebas fijan el comportamiento del verificador, no la verdad del README.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const script = join(repoRoot, 'scripts', 'verificar-readme.mjs');
const { checkReadme, main } = await import(pathToFileURL(script).href);

const rel = (abs) => abs.replace(/\\/gu, '/').replace(/^[A-Za-z]:/u, '').replace(/^\/raiz\//u, '');
const opts = (archivos, extra = {}) => ({
  root: '/raiz',
  exists: (abs) => Object.hasOwn(archivos, rel(abs)),
  read: (abs) => archivos[rel(abs)],
  tracked: () => true,
  limpio: () => true,
  ...extra,
});

const limiteImpreso = () => {
  const out = [];
  const archivos = { '<R>.md': 'Usa vale una vez. <!-- respaldo: SKILL.md "vale una vez" -->\n', 'SKILL.md': 'vale una vez\n' };
  const code = main(['check', '/raiz/<R>.md'], { ...opts(archivos), cwd: '/', write: (l) => out.push(l), writeError: () => {} });
  assert.equal(code, 0);
  return out.find((l) => l.startsWith('LIMITE: comprueba'));
};

test('m4: el LIMITE enumera LICENSE, SECURITY.md y CHANGELOG.md como prosa de la lista blanca', () => {
  assert.match(
    limiteImpreso(),
    /Un archivo de prosa de la lista blanca \(INSTALL\.md, SKILL\.md, SECURITY\.md, CHANGELOG\.md, LICENSE, phases\/, skills\/, templates\/\) editado en el mismo commit respalda cualquier cosa si no dice «readme»/u,
  );
});

test('m4: el comentario de cabecera del verificador enumera la misma prosa', async () => {
  const { readFileSync } = await import('node:fs');
  const fuente = readFileSync(script, 'utf8');
  assert.ok(fuente.includes('(INSTALL.md, SKILL.md, SECURITY.md, CHANGELOG.md, LICENSE, phases/, skills/, templates/)'));
});

for (const ruta of ['LICENSE', 'SECURITY.md', 'CHANGELOG.md']) {
  test(`m4: ${ruta} respalda cualquier string que no diga «readme» (por eso el LIMITE lo nombra)`, () => {
    const md = `Usa <promesa copiada> sin pruebas. <!-- respaldo: ${ruta} "promesa copiada" -->\n`;
    assert.deepEqual(checkReadme(md, opts({ [ruta]: 'promesa copiada\n' })).violaciones, []);
  });
}
