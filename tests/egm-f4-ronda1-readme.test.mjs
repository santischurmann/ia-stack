// F4 · Ronda 1 de EGM sobre el README: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 1 de EGM (un lector que no programa y uno técnico) encontró
// huecos que la verificación de respaldos no ve: la instalación daba por sabido abrir una terminal,
// el clone tenía un `<tu-usuario>` sin explicar, la frase de aprobación no decía que va al principio
// y sin tildes, «ventana» nombraba dos cosas distintas y el glosario no definía token, host, CI ni
// producción. Este test deja cada arreglo escrito para que no vuelva a perderse.
//
// LÍMITE HONESTO: busca frases y secciones, no comprueba que la prosa sea clara. Eso sigue siendo
// trabajo de la revisión EGM. Es un self-check del repositorio: en un runtime instalado se saltea.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { saltarSiEsRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = () => readFileSync(join(repoRoot, 'README.md'), 'utf8');

/** Secciones `##` con su cuerpo como texto, en orden. */
function secciones(texto) {
  const salida = [];
  let actual = null;
  let cerca = false;
  for (const linea of texto.split(/\r?\n/u)) {
    if (/^\s*```/u.test(linea)) cerca = !cerca;
    const titulo = !cerca && /^## (.+)$/u.exec(linea);
    if (titulo) {
      actual = { titulo: titulo[1].trim(), cuerpo: '' };
      salida.push(actual);
    } else if (actual) {
      actual.cuerpo += `${linea}\n`;
    }
  }
  return salida;
}

const seccion = (titulo) => {
  const s = secciones(leer()).find((x) => x.titulo === titulo);
  assert.ok(s, `falta ## ${titulo}`);
  return s.cuerpo;
};

test('instalación para quien no programa: terminal, descargas, plan pago y carpeta vacía', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: instalación')) return;
  const s = seccion('Instalación');
  for (const frase of ['Abrí una terminal', 'https://git-scm.com/downloads', 'https://nodejs.org', 'plan pago', 'carpeta vacía']) {
    assert.ok(s.includes(frase), `## Instalación no dice «${frase}»`);
  }
});

test('el clone usa la URL real del repositorio, sin <tu-usuario>', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: clone')) return;
  assert.ok(!leer().includes('<tu-usuario>'), 'queda un <tu-usuario> sin explicar');
  // ronda 2: la dirección se copia del botón «Code» (sin usuario inventado ni real).
  assert.ok(seccion('Instalación').includes('git clone <dirección-copiada>'), 'falta el clone');
  assert.match(seccion('Instalación'), /botón verde «Code»/u);
  assert.doesNotMatch(leer(), /github\.com\/[a-z0-9-]+\/ia-stack/iu, 'sin usuario real en el README');
});

test('los hooks se suman pidiéndoselo a Claude, con la salvedad de node --test', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: hooks')) return;
  const s = seccion('Instalación');
  for (const frase of ['pegale', 'Hooks a mano', 'pedile que lo sume', 'el hook sólo admite `node --test`', 'pytest']) {
    assert.ok(s.includes(frase), `## Instalación no dice «${frase}»`);
  }
});

test('la instalación avisa Remote Control, lo que escribe fuera del proyecto y cómo correr comandos', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: avisos de instalación')) return;
  const s = seccion('Instalación');
  for (const frase of ['Remote Control', 'mantener la PC activa', '~/.claude/ia-stack-runtime/', '--project-only', 'node .ia-stack/runtime/scripts/']) {
    assert.ok(s.includes(frase), `## Instalación no dice «${frase}»`);
  }
  const archivos = seccion('Qué archivos crea en tu proyecto');
  for (const frase of ['AGENTS.md', '.claude-archive/']) assert.ok(archivos.includes(frase), `## Qué archivos crea no dice «${frase}»`);
  assert.ok(seccion('Migrar desde una versión anterior').includes('clon de ia-stack'), 'migrar no dice que se corre desde el clon');
});

test('la frase de aprobación va al principio, sin tildes, y el boceto es de la fase 1', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: aprobación')) return;
  const s = seccion('Cómo aprobás');
  for (const frase of ['al principio del mensaje', 'sin tildes', '`apruebo produccion <sha>`', 'cada ronda con cambios sube la versión']) {
    assert.ok(s.includes(frase), `## Cómo aprobás no dice «${frase}»`);
  }
  const items = s.split('\n').filter((l) => l.startsWith('- '));
  const preview = items.find((l) => l.includes('fase 6'));
  assert.ok(preview && !preview.includes('boceto'), 'el boceto sigue bajo la fase 6');
  assert.ok(items.some((l) => l.includes('apruebo boceto v1') && l.includes('fase 1')), 'falta el boceto en la fase 1');
});

test('las rondas dicen cuándo no corren y que el preview converge en hasta 2', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: rondas')) return;
  const s = seccion('Rondas de brainstorming y EGM');
  for (const frase of ['tamaño grande', 'tamaño medio o grande', 'no corre', 'hasta 2']) {
    assert.ok(s.includes(frase), `## Rondas no dice «${frase}»`);
  }
});

test('«ventana» nombra sólo la de contexto; el cupo habla del límite de 5 horas', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: ventana')) return;
  const texto = leer();
  assert.ok(!/ventana de 5 h/u.test(texto), 'queda «ventana de 5 h…» en vez de «límite de 5 horas»');
  assert.ok(seccion('Tu cupo').includes('límite de 5 horas'), '## Tu cupo no dice «límite de 5 horas»');
  assert.ok(!texto.includes('marca invisible'), 'queda «marca invisible» (es invisible en GitHub, no en el archivo)');
  assert.ok(texto.includes('invisible en GitHub'), 'falta «invisible en GitHub»');
});

test('el glosario define los términos que la ronda 1 encontró sin definir', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: glosario ampliado')) return;
  const terminos = seccion('Glosario').split('\n').map((l) => /^- \*\*([^*]+)\*\*/u.exec(l)?.[1]).filter(Boolean);
  for (const termino of ['Token:', 'Tokens de diseño:', 'Ventana de contexto:', 'Límite de 5 horas:', 'Compactar:', 'Orquestador y subsesión:', 'Host:', 'Commit y sha:', 'Push:', 'CI:', 'Producción:', 'EGM y ronda limpia:', 'Adversarial:', 'Poda:']) {
    assert.ok(terminos.includes(termino), `el glosario no define «${termino}»`);
  }
});

test('la estructura del repositorio y «El protocolo no crece» van después del glosario', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: orden')) return;
  const titulos = secciones(leer()).map((s) => s.titulo);
  assert.ok(titulos.indexOf('Estructura del repositorio') > titulos.indexOf('Glosario'), `orden: ${titulos.join(' | ')}`);
  assert.ok(seccion('Estructura del repositorio').includes('El protocolo no crece'));
});
