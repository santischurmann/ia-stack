// F4 · Ronda 3 de EGM sobre README e INSTALL: fija en texto los arreglos verificables.
//
// EL PROBLEMA QUE RESUELVE. La ronda 3 de EGM encontró que la instalación tenía el orden cambiado:
// Remote Control se prendía después de pegar los hooks, aunque ese mensaje ya es el primero (el hook
// de inicio ordena leer SKILL.md y la fase 0 corre), y no se decía que hay que reiniciar la sesión
// para que Claude Code cargue los hooks nuevos. Además: Windows con dos caminos, el gate 1 explicado
// en una sola frase larga, el clone sin decir primero de dónde sale la dirección, un glosario con
// términos sin definir y en desorden, cifras que sólo estaban en los dibujos, y respaldos que no
// cubrían el bloque. Este test deja cada arreglo escrito para que no vuelva a perderse.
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

const seccion = (titulo, archivo = 'README.md') => {
  const s = secciones(leer(archivo)).find((x) => x.titulo === titulo);
  assert.ok(s, `${archivo}: falta ## ${titulo}`);
  return s.cuerpo;
};

const plano = (texto) => texto.replace(/\s+/gu, ' ');

/** Busca cada frase con los espacios colapsados: un salto de línea en la prosa no la parte. */
const contiene = (texto, frases, donde) => {
  const p = plano(texto);
  for (const frase of frases) assert.ok(p.includes(frase), `${donde} no dice «${frase}»`);
};

/** Pasos numerados de una sección, cada uno con sus líneas de continuación, en texto plano. */
function pasos(cuerpo) {
  const salida = [];
  let actual = null;
  for (const linea of cuerpo.split('\n')) {
    if (/^\d+\. /u.test(linea)) { actual = linea; salida.push(actual); continue; }
    if (actual !== null && /^ {2,}\S/u.test(linea)) { salida[salida.length - 1] += ` ${linea.trim()}`; continue; }
    actual = null;
  }
  return salida.map(plano);
}

const indice = (lista, frase) => lista.findIndex((p) => p.includes(frase));

/** Bloques de código cercados, unidos. */
const codigo = (texto) => [...texto.matchAll(/```[^\n]*\n([\s\S]*?)```/gu)].map((m) => m[1]).join('\n');

test('M1 · README: Remote Control antes de los hooks, el pegado es el primer mensaje, después reiniciar y recién ahí el pedido', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: orden ronda 3')) return;
  const p = pasos(seccion('Instalación'));
  const remote = indice(p, 'Remote Control');
  const hooks = indice(p, 'Hooks a mano');
  const reinicio = indice(p, 'reiniciá la sesión');
  const pedido = indice(p, '«Quiero una tienda online para mi emprendimiento»');
  assert.ok(remote !== -1 && hooks !== -1 && remote < hooks, `Remote Control (${remote}) va antes del paso de «Hooks a mano» (${hooks})`);
  assert.ok(reinicio > hooks, `reiniciar la sesión (${reinicio}) va después de sumar los hooks (${hooks})`);
  assert.ok(pedido >= reinicio && reinicio !== -1, `el primer pedido (${pedido}) va después de reiniciar (${reinicio})`);
  contiene(p[remote], ['para que la sesión no se corte si la PC se duerme', 'se frena y avisa'], 'el paso de Remote Control');
  // ronda 6: «Claude Code carga los hooks al arrancar» pasó al paso de los hooks, que lleva el sin-respaldo de terceros;
  // el paso de reiniciar quedó respaldado en INSTALL «Después».
  contiene(p[hooks], ['primer mensaje', 'runtime/SKILL.md', 'fase 0', 'Claude Code carga los hooks al arrancar: por eso el paso 5'], 'el paso de los hooks');
  contiene(p[reinicio], ['reiniciá de nuevo'], 'el paso de reiniciar');
  contiene(p[pedido], ['Recién ahí'], 'el paso del pedido');
});

test('M1 · INSTALL «Después»: el mismo orden y el aviso de reiniciar', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: orden ronda 3')) return;
  const p = pasos(seccion('Después', 'INSTALL.md'));
  const remote = indice(p, 'Remote Control');
  const hooks = indice(p, 'Hooks a mano');
  const reinicio = indice(p, 'Reiniciá la sesión');
  assert.ok(remote !== -1 && remote < hooks, `INSTALL: Remote Control (${remote}) antes de los hooks (${hooks})`);
  assert.ok(reinicio > hooks, `INSTALL: reiniciar (${reinicio}) después de los hooks (${hooks})`);
  contiene(p[hooks], ['primer mensaje'], 'INSTALL: el paso de los hooks');
  contiene(p[reinicio], ['Claude Code carga los hooks al arrancar', 'Recién ahí'], 'INSTALL: el paso de reiniciar');
  contiene(p[remote], ['para que la sesión no se corte si la PC se duerme'], 'INSTALL: el paso de Remote Control');
});

test('M2 · INSTALL: clone fuera del proyecto y PowerShell con Bypass, avisando que los hooks necesitan bash', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'INSTALL: Windows ronda 3')) return;
  const s = seccion('Instalación en un proyecto', 'INSTALL.md');
  assert.ok(s.includes('powershell -ExecutionPolicy Bypass -File .\\scripts\\install.ps1 -ProjectDir'), 'falta el comando de PowerShell con Bypass');
  assert.equal(s.split('cd ~\ngit clone <dirección-del-repo>').length - 1, 2, 'los dos clone van precedidos de `cd ~`');
  contiene(s, ['los hooks igual necesitan bash'], 'INSTALL: la alternativa PowerShell');
});

test('M3 · gate 1 en dos casos: proyecto nuevo y proyecto existente', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: gate 1 ronda 3')) return;
  const s = seccion('Instalación');
  // Ronda 4: el hook del gate 1 se suma al entrar a la fase 7 en los dos casos; la pregunta va en el mensaje del paso de hooks.
  contiene(s, ['**Proyecto nuevo:** en el paso 4 pedí sólo el de aprobaciones', '«¿con qué se prueba este proyecto?»',
    'si es `node --test` y el hook no está', '**Proyecto existente:** en el mismo mensaje del paso 4'], '## Instalación');
  assert.ok(s.indexOf('**Proyecto existente:**') < s.indexOf('Hooks a mano'), 'los dos casos van antes del paso de los hooks');
});

test('M4 y M5 · Claude Code de dónde sale, y sin UserPromptSubmit con --sin-ventana', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: Claude Code y sin-ventana')) return;
  const s = seccion('Instalación');
  contiene(s, ['la app de escritorio de Claude (https://claude.ai/download), pestaña Code', 'plan pago',
    'pedile que cree la clave', '(opciones del instalador, ver INSTALL.md)'], '## Instalación');
  contiene(seccion('Hooks a mano', 'INSTALL.md'), ['pedile que cree la clave'], 'INSTALL: Hooks a mano');
});

test('clone: primero de dónde sale la dirección, después el comando sin los < >, y el link al ancla real', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: clone ronda 3')) return;
  const s = plano(seccion('Instalación'));
  assert.ok(s.indexOf('botón verde «Code»') < s.indexOf('git clone <dirección-copiada>'), 'la dirección se explica antes del comando');
  assert.ok(s.includes('sin los `< >`'), 'falta «sin los < >»');
  assert.ok(s.includes('](INSTALL.md#hooks-a-mano)'), 'falta el link a INSTALL.md#hooks-a-mano');
  assert.match(leer('INSTALL.md'), /^## Hooks a mano$/mu, 'el ancla #hooks-a-mano sale de este título');
});

test('glosario: términos nuevos, en orden alfabético y con Codex, convergido y boceto en llano', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: glosario ronda 3')) return;
  const lineas = seccion('Glosario').split('\n').filter((l) => /^- \*\*[^*]+\*\*/u.test(l));
  const terminos = lineas.map((l) => /^- \*\*([^*]+?):?\*\*/u.exec(l)[1]);
  for (const termino of ['CAIO', 'Cupo y esfuerzo', 'Handoff y hook', 'Runtime, skill y stack']) {
    assert.ok(terminos.includes(termino), `el glosario no define «${termino}»`);
  }
  const ordenados = [...terminos].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
  assert.deepEqual(terminos, ordenados, 'el glosario va en orden alfabético');
  const linea = (termino) => lineas[terminos.indexOf(termino)];
  assert.ok(linea('Host').includes('Codex'), 'Host no dice qué es Codex');
  assert.ok(linea('EGM y ronda limpia').includes('convergido'), 'EGM no dice qué es convergido');
  assert.ok(linea('Spec y preview').includes('boceto'), 'Spec y preview no dice qué es un boceto');
  assert.ok(linea('Cupo y esfuerzo').includes('`medium`'), 'esfuerzo sin su valor');
  contiene(seccion('El recorrido'), ['vacío, repetido, límite, error', 'ordenar sin cambiar conducta'], 'la fase 7 en llano');
});

test('gate 3 dice lo de contracts/gates.json y el EGM del preview corre sólo en grande', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: gate 3')) return;
  const gates = JSON.parse(leer('contracts/gates.json'));
  const nombre = gates.gates.find((g) => g.n === 3).nombre;
  const linea = seccion('Los gates').split('\n').find((l) => l.startsWith('- **Gate 3:**'));
  assert.ok(linea.includes(nombre), `Gate 3 no dice «${nombre}»`);
  assert.ok(linea.includes('sólo en grande'), 'Gate 3 no dice que el EGM del preview es sólo en grande');
});

test('menores: revisión sin otra sesión, nivel fuerte, verificador desde el clon, tildes y cifras fuera de los dibujos', (t) => {
  if (saltarSiEsRuntimeInstalado(t, repoRoot, 'README: menores ronda 3')) return;
  contiene(seccion('Para quién es'), ['el host no lo deja'], '## Para quién es');
  contiene(seccion('Rondas de brainstorming y EGM'), ['nivel fuerte (ver Modelos)'], '## Rondas');
  contiene(seccion('Cómo sabés que esto es cierto'), ['desde el clon'], '## Cómo sabés');
  contiene(seccion('Cómo aprobás'), ['sin tildes', 'lo que sigue después de la frase, libre'], '## Cómo aprobás');
  const dibujos = codigo(leer());
  for (const cifra of ['42.000', '60.000', '10 fases', '6 apoyos', '60 líneas']) assert.ok(!dibujos.includes(cifra), `«${cifra}» sigue sólo en un dibujo`);
  contiene(seccion('Contexto y handoff'), ['84.000 tokens en el orquestador'], '## Contexto y handoff');
});
