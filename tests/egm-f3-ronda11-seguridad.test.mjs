// EGM ronda 11 sobre F3 (docs de seguridad y publicación): una sola definición de `<base>` en la
// fase 8, SECURITY.md y la skill del recibo, usada para `--base`, `--history` y el borrado del
// `secret-in-history` (antes el escaneo usaba `origin/main` y el borrado `origin/<rama de trabajo>`:
// con PR sin mergear o squash, el próximo push volvía a frenar); la decisión «sin remoto» anotada en
// ESTADO.md y leída antes de frenar; la espera del PR/merge anotada en la cola; la lista explícita de
// `docs/` en el commit del recibo; `OK: 0 workflow(s)` y «ningún workflow dispara» = sin CI; y
// `--principal` con rama principal que no es main/master.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que
// verify-security-baseline use la base que le pasan lo cubren sus propios tests.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { esRuntimeInstalado } from './_entorno.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (rel) => readFileSync(join(raiz, rel), 'utf8');
const plano = (t) => t.replace(/\s+/gu, ' ');
const SOLO_FUENTE = esRuntimeInstalado(raiz) ? { skip: 'runtime instalado: SECURITY.md no se copia' } : {};
const skill = () => plano(leer('skills/recibo-y-seguridad.md'));
const fase8 = () => plano(leer('phases/08-publicar.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const paso = (n) => {
  const t = fase8().split('## Pasos')[1].split('## Entrega')[0];
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};

// La misma frase, letra por letra, en los tres documentos.
const BASE = '`<base>`, una sola para `--base`, `--history` y el borrado del `secret-in-history`: `origin/<rama de trabajo>` si esa rama ya está en el remoto (`git ls-remote --heads origin <rama de trabajo>` con salida); si no, `origin/<rama principal>` (`main`, `master` o la de `--principal`), también con rama nueva; primer push: `<base>` = árbol vacío `4b825dc642cb6eb9a060e54bf8d69288fbee4904` si el remoto no tiene ninguna rama o si no hay remoto por decisión de la persona (fase 8 paso 2); con el árbol vacío, `--history` mira todos los commits';
const ESTADO_SIN_REMOTO = '«Remoto: ninguno, por decisión de la persona»';

test('hallazgo 1 y 7: la fase 8 (paso 2) y la skill del recibo tienen la misma definición de <base>', () => {
  assert.ok(paso(2).includes(BASE), 'el paso 2 no tiene la definición única de <base>');
  assert.ok(skill().includes(BASE), 'la skill del recibo no tiene la definición única de <base>');
  assert.doesNotMatch(paso(2), /`<base>`: la rama remota, p\. ej\. `origin\/main`/u);
});

test('hallazgo 1: SECURITY.md tiene la misma definición de <base> y el ejemplo remite a ella', SOLO_FUENTE, () => {
  assert.ok(seguridad().includes(BASE), 'SECURITY.md no tiene la definición única de <base>');
  assert.doesNotMatch(seguridad(), /una rama nueva con `origin\/main` existente usa `origin\/main`/u);
});

test('hallazgo 1: el borrado del secret-in-history remite al <base> del paso 2', () => {
  assert.match(paso(9), /`<base>` del paso 2/u);
  assert.match(skill(), /`<base>` de arriba/u);
});

test('hallazgo 2: la decisión «sin remoto» queda en ESTADO.md y el paso 2 la lee antes de frenar', () => {
  const p2 = paso(2);
  const lee = p2.indexOf(`si \`## Cómo retomar\` de ESTADO.md tiene la línea ${ESTADO_SIN_REMOTO}, es el caso sin remoto de abajo y no se frena`);
  const frena = p2.indexOf('sin `git remote` (proyecto sin remoto), frená');
  assert.ok(lee >= 0 && lee < frena, 'el paso 2 no lee ESTADO.md antes de frenar');
  assert.ok(p2.includes(`va anotado en \`limits\` y en \`## Cómo retomar\` de ESTADO.md, en la línea ${ESTADO_SIN_REMOTO}`), 'la decisión no se anota en ESTADO.md');
});

test('hallazgo 3: si la sesión termina esperando el PR o el merge, queda en la cola de ESTADO.md', () => {
  assert.ok(paso(7).includes('si la sesión termina esperando, anotá en `## Cola` de ESTADO.md `- [pendiente] esperando PR/merge de <rama>; retomar en el paso 7 (CI que cuenta) — persona`'));
});

test('hallazgo 4: el git add del paso 5 nombra los docs uno por uno y nunca `git add docs` a secas', () => {
  const p5 = paso(5);
  assert.match(p5, /sólo los de las fases que existan y cambiaron: `pedido\.md`, `caio\.md`, `research\.md`, `marca\.md`, `spec\.md`, `plan\.md`, `tasks\.json` \(con sus status\) y `phase-decisions\.json`/u);
  assert.match(p5, /nunca `git add docs` a secas: sumaría cambios de la persona/u);
});

test('hallazgo 5: OK: 0 workflow(s) y un push que no dispara ningún workflow también son sin CI', () => {
  const p7 = paso(7);
  assert.match(p7, /`OK: 0 workflow\(s\)` \(carpeta vacía o sin `\.yml` ni `\.yaml`\) también es proyecto sin CI/u);
  assert.match(p7, /si ningún workflow dispara para ese push ni para el PR o el merge que cuentan \(p\. ej\. rama = `main` y sólo `pull_request`\), también: el sha del paso 9 es el del push/u);
});

test('hallazgo 5: verify-ci-push imprime de verdad `OK: 0 workflow(s)` con la carpeta vacía', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-vacio-'));
  try {
    const r = spawnSync(process.execPath, [join(raiz, 'scripts', 'verify-ci-push.mjs'), 'check', '--workflows', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^OK: 0 workflow\(s\)/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hallazgo 6: con rama principal que no es main ni master, verify-ci-push lleva --principal', () => {
  assert.match(paso(7), /`node scripts\/verify-ci-push\.mjs check` \(con rama principal que no es `main` ni `master`: `--principal <rama>`\)/u);
});
