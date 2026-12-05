// EGM ronda 10 sobre F3 (docs de seguridad y publicación): con rama de trabajo distinta de `main`
// el push no dispara CI (verify-ci-push sólo admite push a la principal), así que el CI que cuenta
// es el del PR o el de `main` tras el merge; verify-ci-push VACÍO = proyecto sin CI; alta del remoto
// con `git fetch` y `git ls-remote --heads`, repo vacío y la opción «sin remoto por decisión de la
// persona»; los archivos del instalador en el commit del recibo y en el de cierre (y
// `.claude/settings.local.json`, que no se versiona); la base del `secret-in-history` con rama de
// trabajo; y los documentos de las fases nombrados uno por uno en el `git add` del cierre.
//
// LO QUE NO CUBRE: que la redacción se entienda; sólo que diga lo que la ronda pidió. Que
// verify-ci-push rechace el push a otra rama lo cubren sus propios tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const fase9 = () => plano(leer('phases/09-cierre.md'));
const seguridad = () => plano(leer('SECURITY.md'));
const pasoDe = (texto, n) => {
  const t = texto.split('## Pasos')[1].split('## Entrega')[0];
  return t.split(new RegExp(` ${n}\\. `, 'u'))[1].split(new RegExp(` ${n + 1}\\. `, 'u'))[0];
};
const paso = (n) => pasoDe(fase8(), n);
const INSTALADOR = 'los archivos del instalador (`.gitignore`, `.agents/`, `.claude/skills/`, `AGENTS.md`) si cambiaron (reinstalación)';
const LOCAL = /`\.claude\/settings\.local\.json` no se versiona: si `git status` lo muestra, va a `\.gitignore`/u;

test('hallazgo 1: con rama de trabajo distinta de main, el CI que cuenta es el del PR o el de main tras el merge', () => {
  const p7 = paso(7);
  assert.match(p7, /si no es la principal, el merge a la principal \(y el PR, si lo hay\) lo decide y lo hace la persona: Claude le avisa y espera su PR \(o su merge\); el push de esa rama no dispara CI \(gate 8\); el CI que cuenta es el del PR o el de la principal tras el merge; después, `git fetch origin`/u);
  assert.match(paso(8), /Si el CI que cuenta \(paso 7\) falla/u);
  assert.match(paso(9), /el commit donde salió verde el CI que cuenta \(el subido o, con rama distinta de la principal, el commit de la principal tras el merge, haya CI o no\)/u);
});

test('hallazgo 1: verify-ci-push VACÍO es proyecto sin CI y el sha de producción es el del push', () => {
  assert.match(paso(7), /`VACÍO` \(sin `\.github\/workflows`\) = proyecto sin CI: los pasos 8 y 9 no esperan CI y el sha del paso 9 es el del push/u);
});

test('hallazgo 2: alta del remoto con repo vacío, fetch y ls-remote; historia ajena frena', () => {
  const p2 = paso(2);
  assert.match(p2, /la persona crea el repo remoto VACÍO \(sin README, licencia ni `\.gitignore`\) y te da la URL; `git remote add origin <url>`, `git fetch origin` y `git ls-remote --heads origin`: sin salida, es primer push; con ramas e historia ajena, frená y decide la persona/u);
  assert.match(p2, /[Ss]in remoto por decisión de la persona \(p\. ej\. un script personal\): se saltean el push, el CI y el gate 8, `--base` es el árbol vacío y va anotado en `limits`/u);
});

test('hallazgo 2: SECURITY.md dice lo mismo del alta del remoto', SOLO_FUENTE, () => {
  const s = seguridad();
  assert.match(s, /repo remoto VACÍO \(sin README, licencia ni `\.gitignore`\)/u);
  assert.match(s, /`git remote add origin <url>`, `git fetch origin` y `git ls-remote --heads origin`: sin salida, es primer push; con ramas e historia ajena, frená y decide la persona/u);
  assert.match(s, /[Ss]in remoto por decisión de la persona/u);
});

test('hallazgo 2: la fase 8 pregunta si se crea el remoto o se sigue sin él', () => {
  const preguntas = fase8().split('## Preguntas')[1];
  assert.match(preguntas, /sin repo remoto/u);
  assert.match(preguntas, /seguir sin remoto/u);
});

test('hallazgo 3: los archivos del instalador entran al árbol limpio, al git add del paso 5 y al cierre', () => {
  const entra = fase8().split('## Entra')[1].split('## Pasos')[0];
  assert.ok(entra.includes(INSTALADOR), 'la excepción del árbol limpio no nombra los archivos del instalador');
  assert.ok(paso(5).includes(INSTALADOR), 'el git add del paso 5 no nombra los archivos del instalador');
  assert.match(paso(5), LOCAL);
  assert.ok(pasoDe(fase9(), 10).includes(INSTALADOR), 'el commit de cierre no nombra los archivos del instalador');
});

test('hallazgo 4: con rama de trabajo, la base del secret-in-history es origin/<rama de trabajo> tras el push', () => {
  const BASE = /`<base>`: `origin\/<rama de trabajo>` tras el push \(ese push ya subió el secreto\)/u;
  assert.match(paso(9), BASE);
  assert.match(skill(), BASE);
});

test('hallazgo 4: SECURITY.md usa la misma base', SOLO_FUENTE, () => {
  assert.match(seguridad(), /`<base>`: `origin\/<rama de trabajo>` tras el push \(ese push ya subió el secreto\)/u);
});

test('hallazgo 5: el commit de cierre nombra los documentos de las fases, sin `git add docs` a secas', () => {
  const p10 = pasoDe(fase9(), 10);
  assert.doesNotMatch(p10, /git add \.ia-stack docs`/u);
  assert.match(p10, /`git add \.ia-stack` y, de `docs\/`, sólo los de las fases que existan y cambiaron: `pedido\.md`, `caio\.md`, `research\.md`, `marca\.md`, `spec\.md`, `plan\.md`, `tasks\.json` y `phase-decisions\.json`/u);
});
