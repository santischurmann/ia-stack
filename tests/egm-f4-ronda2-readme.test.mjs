// F4 · Ronda 2 de EGM sobre el README: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 2 de EGM encontró huecos que la verificación de respaldos no
// ve: el clone no decía de dónde sacar la dirección, Windows tenía dos caminos mezclados, no se
// explicaba cómo abrir el proyecto ni qué escribir primero, el hook de aprobaciones se podía duplicar
// en `UserPromptSubmit`, la advertencia del gate 1 llegaba después del paso, y el glosario, las
// rondas, el push y la ventana de contexto decían cosas incompletas. Además, dos respaldos se
// apoyaban en comentarios de un script, que el verificador endurecido ya no acepta.
//
// LÍMITE HONESTO: busca frases y su orden, no comprueba que la prosa sea clara. Eso sigue siendo
// trabajo de la revisión EGM. Es un self-check del repositorio: en un runtime instalado se saltea.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { saltarSiEsRuntimeInstalado } from './_entorno.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const leer = (archivo = 'README.md') => readFileSync(join(repoRoot, archivo), 'utf8');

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

/** Busca cada frase con los espacios colapsados: un salto de línea en la prosa no la parte. */
const contiene = (texto, frases, donde) => {
  const plano = texto.replace(/\s+/gu, ' ');
  for (const frase of frases) assert.ok(plano.includes(frase), `${donde} no dice «${frase}»`);
};

/** Entradas del glosario: término (con los dos puntos) → línea completa. */
const glosario = () => new Map(seccion('Glosario').split('\n')
  .map((l) => [/^- \*\*([^*]+)\*\*/u.exec(l)?.[1], l]).filter(([t]) => t));

test('M1 · el clone sale del botón «Code», sin usuario de GitHub, en README e INSTALL', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: clone ronda 2')) return;
  contiene(seccion('Instalación'), ['botón verde «Code»', 'termina en `.git`', 'git clone <dirección-copiada>'], '## Instalación');
  const install = leer('INSTALL.md');
  assert.ok(!install.includes('<tu-usuario>'), 'INSTALL.md todavía tiene <tu-usuario>');
  assert.equal(install.split('git clone <dirección-del-repo>').length - 1, 2, 'INSTALL.md: los dos clone usan <dirección-del-repo>');
  assert.ok(install.includes('botón verde «Code»'), 'INSTALL.md no dice de dónde sale la dirección');
});

test('M2 · Windows: un solo camino en Git Bash, clone fuera del proyecto, PowerShell sólo en INSTALL.md', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: Windows')) return;
  const s = seccion('Instalación');
  contiene(s, ['`cd ~`', 'fuera de', './scripts/install.sh --project ~/proyectos/mi-tienda',
    'C:\\Users\\<tu-usuario-de-Windows>\\proyectos\\mi-tienda'], '## Instalación');
  // ronda 3: PowerShell sale del README (sus hooks igual necesitan bash); queda sólo en INSTALL.md.
  assert.ok(!s.includes('install.ps1'), 'sin alternativa PowerShell en el README');
  assert.ok(s.indexOf('`cd ~`') < s.indexOf('git clone <dirección-copiada>'), 'el `cd ~` va antes del clone');
});

test('M3 · cómo abrir el proyecto, Remote Control antes del primer mensaje y un ejemplo de mensaje', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: abrir el proyecto')) return;
  const s = seccion('Instalación');
  contiene(s, ['app de escritorio de Claude', 'pestaña Code', '«Quiero una tienda online para mi emprendimiento»', '`--sin-ventana`', 'Codex', '`/ia-stack`'], '## Instalación');
  const pasos = s.split('\n').filter((l) => /^\d+\. /u.test(l));
  const remote = pasos.findIndex((l) => l.includes('Remote Control'));
  const primero = pasos.findIndex((l) => l.includes('primer mensaje'));
  assert.ok(remote !== -1, 'Remote Control no es un paso numerado');
  assert.ok(primero !== -1 && remote < primero, 'Remote Control va antes del paso del primer mensaje');
});

test('M4 · hooks: sin duplicar UserPromptSubmit y el gate 1 avisado antes, después de la fase 3', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: hooks ronda 2')) return;
  const s = seccion('Instalación');
  // ronda 6: «después de la fase 3» era falso en un pedido chico (0 1 7 8 9); ahora dice con qué pieza aprobada se suma.
  contiene(s, ['`UserPromptSubmit` existente, sin duplicar la clave', 'con el preview aprobado (o el boceto, en un pedido chico)'], '## Instalación');
  // ronda 7: el porqué (con «el hook sólo admite») pasó después del paso 6; antes del paso 4 avisa el bullet de proyecto existente.
  const aviso = s.indexOf('si contesta pytest o Vitest, en la fase 7 Claude no suma el hook');
  const paso = s.indexOf('Hooks a mano');
  assert.ok(aviso !== -1 && paso !== -1 && aviso < paso, 'la advertencia del gate 1 va antes del paso de los hooks');
});

test('requisitos, Codex, revisión, cupo y comandos desde el clon', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: menores de instalación')) return;
  const s = seccion('Instalación');
  const requisitos = s.slice(0, s.search(/^\d+\. /mu));
  assert.ok(requisitos.includes('plan pago'), 'el plan pago va en los requisitos, antes de los pasos');
  assert.match(s, /Codex[^\n]*INSTALL\.md|INSTALL\.md[^\n]*Codex/u, 'falta la línea de Codex que remite a INSTALL.md');
  contiene(s, ['salvo donde se indique correr desde el clon'], '## Instalación');
  contiene(seccion('Para quién es'), ['Normalmente otra sesión de IA revisa el código'], '## Para quién es');
  // ronda 5: «tu plan (cupo)» pasó a «del cupo de tu plan», más llano para quien no programa.
  assert.ok(leer().split('\n')[2].includes('gastando lo mínimo del cupo de tu plan'), 'la línea 3 no habla del cupo');
});

test('glosario: términos nuevos y sin los topes sobre mensajes en Token', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: glosario ronda 2')) return;
  const g = glosario();
  for (const termino of ['Spec y preview:', 'Test, test rojo y suite:', 'Diff:', 'Recibo y seguridad base:', 'Alto requisito y área de riesgo:', 'Escalada:', 'Fase y gate:']) {
    assert.ok(g.has(termino), `el glosario no define «${termino}»`);
  }
  assert.ok(!g.get('Token:').includes('sobre mensajes'), 'Token: los topes sobre mensajes van en la sección interna');
  assert.ok(g.get('Ventana de contexto:').includes('todo el contexto'), 'la ventana cuenta todo el contexto');
  for (const termino of ['CI:', 'Push:']) assert.ok(g.get(termino).includes('uno de corrección si falla el CI'), `${termino} no dice el push de corrección`);
  assert.ok(/test rojo es una prueba que falla/u.test(seccion('Qué es').replace(/\s+/gu, ' ')), 'el principio 5 no aclara qué es un test rojo');
});

test('rondas: preview (hasta 3), EGM (5 o más, sin máximo), EGM del preview (sin mínimo) y la fase 4 en medio', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: rondas ronda 2')) return;
  const s = seccion('Rondas de brainstorming y EGM');
  contiene(s, ['5 rondas o más', 'sin máximo', 'hasta 3 rondas de preview', 'excepción al mínimo de 5', 'pedido medio que pasa por la fase 4'], '## Rondas');
});

test('fases, ventana, aprobación, verificador, archivos y estructura', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: menores de cuerpo')) return;
  assert.ok(seccion('El recorrido').includes('- **8 Publicar:**'), 'la fase 8 se llama como en el dibujo');
  assert.ok(seccion('El recorrido').includes('`dato_faltante`'), 'falta dato_faltante');
  const contexto = seccion('Contexto y handoff');
  contiene(contexto, ['todo el contexto', '`--sin-ventana`', 'más chico (desde 100000) se respeta'], '## Contexto y handoff');
  const aprobar = seccion('Cómo aprobás');
  contiene(aprobar, ['sin punto ni coma después de la versión', 'borrar las últimas filas', 'reescribir todo el archivo'], '## Cómo aprobás');
  assert.ok(!/scripts\/aprobar\.mjs "(sólo registra|vale una vez|editar una línea)/u.test(aprobar), 'quedan respaldos en comentarios de aprobar.mjs');
  contiene(seccion('Cómo sabés que esto es cierto'), ['o declara por qué no tiene respaldo'], '## Cómo sabés');
  contiene(seccion('Qué archivos crea en tu proyecto'), ['instalador anterior sin editar'], '## Qué archivos crea');
  assert.equal(seccion('Estructura del repositorio').split('entre otros').length - 1, 2, 'contracts/ y templates/ con «entre otros»');
});
