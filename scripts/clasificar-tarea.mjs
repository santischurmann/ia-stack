// Detector liviano de complejidad + reglas de esfuerzo y presupuesto.
//
// POR QUE EXISTE. El contrato dice qué modelo hay en cada nivel, pero cada sesión elegía a ojo en
// cuál arrancar. Esto clasifica el texto de la tarea en mecánica (barato), patrón conocido (medio)
// o alto requisito (fuerte), con el piso por riesgo (las palabras, de contracts/tamano.json; el nivel, de contracts/model-routing.json). Exporta además
// tres funciones para otros scripts: a qué nivel subir tras una falla, si un esfuerzo está permitido y si el gasto va al ritmo.
//
// LIMITE HONESTO. Son palabras clave, no un modelo: una tarea de riesgo descrita sin ninguna de las
// palabras del piso puede salir como patrón conocido, o como mecánica si sólo habla de leer, correr pruebas u otra cosa de la lista MECANICO. Sólo puede SUBIR el nivel por riesgo, nunca bajarlo;
// ante duda el orquestador decide hacia arriba. `antes` es el script que conviene probar sin IA, o null. Uso: node scripts/clasificar-tarea.mjs "<tarea>"

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const contrato = JSON.parse(readFileSync(join(raiz, 'contracts/model-routing.json'), 'utf8'));

const tamano = JSON.parse(readFileSync(join(raiz, 'contracts/tamano.json'), 'utf8'));
// Áreas de riesgo genéricas (plata, seguridad, autenticación, migraciones de datos), leídas de contracts/tamano.json.
const RIESGO = new RegExp(tamano.reglas.riesgos.flatMap((area) => tamano.reglas.palabras_riesgo[area]).join('|'), 'iu');
const ALTO = /adversari|arquitect|dise[nñ](?:ar|a|á|e|emos)(?:me|nos)?(?:l[oae]s?)?(?!\p{L})|dise[nñ]o (?:profundo|t[eé]cnico|del? (?:(?:el|la|los|las|un|una|unos|unas) )?(?:sistema|datos|base|api|esquema|modelo|m[oó]dulo))|diagn[oó]stico profundo|(?<![\p{L}.])specs?(?!\p{L}|[/\\]|\.(?!md)\w)|plan de (?:implementaci|migraci|trabajo|prueba|acci|despliegue|refactor|fases)|renombr\p{L}* .*(?:columnas?|tablas?)(?!\p{L})/iu;
// Mecánica: la tarea EMPIEZA leyendo, contando o renombrando, y no pide además construir nada.
// «Mostrar» sólo vale con algo del repo y nada más: «mostrar el estado del envío» es construir interfaz.
const MECANICO = /^\s*(?:le(?:er|é|e)|resum(?:ir|í|e)|busca|(?:muestra|mostr(?:ar|á))(?= (?:(?:el|la|los|las|un|una|últim[oa]s?) )*(?:(?:diff|logs?|contenido|archivos?|carpetas?|estado|historial|commits?|ramas?|líneas?|salida|versi[oó]n|readme|changelog|usos?)(?: del? (?:(?:el|la|los|las) )?(?:(?:archivo|carpeta|rama) )?(?:git|repo(?:sitorio)?|archivos?|carpetas?|ramas?|commits?|diff|`[^`]*`|(?:\.{0,2}|~|[a-z]:)[/\\]\S*|\S+[/\\]\S*[/\\]\S*|\S+[/\\]|\S+\.\w+))?|`[^`]*`|(?:\.{0,2}|~|[a-z]:)[/\\]\S*|\S+[/\\]\S*[/\\]\S*|\S+[/\\]|\S+\.\w+)\s*\.?\s*$)|(?:busc|encontr|list|cont)(?:ar|á)|renombr(?:ar|á) (?:(?:la|el) (?:variable|constante|función|método|clase|parámetro|archivo|carpeta) )?\S+ (?:a|por) \S+$|ver|git (?:status|log|diff|show|blame|grep|fetch|add|commit)|ordenar imports|actualizar (?:el |la |los )?(?:changelog|readme|documentaci[oó]n|docs)|corr(?:er|é|e) (?:el |la |los |las )?(?:tests?|pruebas?|suites?|build|lint\p{L}*)|(?:corregir|arreglar) (?:un |el |los )?typos?)(?![\p{L}\p{N}])/iu;
const CONSTRUYE = /(?<!\p{L})(?:implement|agreg|cre[aá]|constru|integr|guard|escrib|(?:correg|corrij|arregl)(?!\p{L}* (?:un |el |los )?typo)|cambi|modific|program|desarroll|refactor|optimiz|conect|borr(?:ar|a|á|al|e)|elimin|quit(?:ar|a|á|al|e)|mov(?:er|é|e|í)|muev|vaci|push|reset|rebase|merge|clean|--force|--hard|--amend|checkout|restore|stash|sub(?:ir|í)|añad|ajust|aplic|gener|hac(?:er|é)|hag|arm(?:ar|á)|sum(?:ar|á)|actualiz(?!\p{L}* (?:el |la |los )?(?:changelog|readme|documentaci[oó]n|docs))|reemplaz|reescrib|soluci[oó]n|resolv|despleg|deploy|public(?:ar|á|al)|instal)/iu;
// Lista cerrada: después de un enlace (y, una coma, `&&`…) sólo puede venir otra lectura o algo que se lee. Lo que no se reconoce no es mecánica.
const OTRA_COSA = new RegExp(String.raw`(?:(?<!\p{L})(?:y|e|o|luego|después|para)\s+|[,.:]\s+)(?!`
  + String.raw`(?:le|resum|busc|encontr|list|cont|mostr|muestr|dec|dime|ver|inform|report|explic|coment)(?:[aeiáéí]r?)?(?:me|nos)?(?:l[oae]s?)?(?!\p{L})`
  + String.raw`|(?:y|e|o|luego|después|para|el|la|los|las|un|una|unos|unas|su|sus|de|del|en|con|sin|qué|que|cuál|cuáles|cuántos|cuántas|cómo|dónde|quién)(?!\p{L})`
  + String.raw`|["'«\x60]|[^\s]*[\d/\\]|[^\s]+\.\w)\S`, 'iu');
// «y los…» sigue siendo lectura sólo si la tarea empezó leyendo: en «actualizar el readme y los componentes» es otra tarea.
const LEE = /^\s*(?:le(?:er|é|e)|resum(?:ir|í|e)|busca|muestra|(?:busc|encontr|list|cont|mostr)(?:ar|á)|ver)(?!\p{L})/iu;
const Y_ARTICULO = /(?:(?<!\p{L})(?:y|e|o)|,)\s+(?:el|la|los|las|un|una|unos|unas|su|sus)(?!\p{L})/iu;
// Encadenar comandos o renglones, o insistir hasta que algo pase, nunca es una sola lectura.
const ENCADENA = /[;\n]|&&|\||\s[-–—]\s|\s\((?=\p{L})|(?<!\p{L})(?:hasta|para|y) que(?!\p{L})/iu;
// Infinitivo, imperativo con tilde o voseo con pronombre (mandale, ejecutalo), en cualquier lugar, que no sea de lectura. Rutas y código no cuentan; un falso positivo sólo sube a medio.
const CODIGO = /(?:usos? de|definici[oó]n de|funci[oó]n|m[eé]todo|llaman? a|usan?) \S+|`[^`]*`|\S*[/\\]\S*|\S+\.\w+/gu;
const OTRO_VERBO = /(?<!\p{L})(?!(?:le|resum|busc|encontr|list|cont|mostr|muestr|dec|v|inform|report|explic|coment)(?:(?:[aei]r|[áéí])(?:me|nos)?(?:l[oae]s?)?|[aei](?:(?:me|nos|se)?l[oae]s?|me|nos))(?!\p{L})|(?:modelos?|escalas?|menos|locales|reales|totales|manuales|canales|finales|actuales|qué|está|esté|acá|allá|así|aquí|allí|ahí|ayer|server|user|header|folder|docker|router|primer|cualquier|lugar)(?!\p{L}))\p{L}{2,}(?:(?:[aeií]r|[áéí])(?:me|nos)?(?:l[oae]s?)?|[aei](?:(?:me|nos|se)?l[oae]s?|me|nos))(?!\p{L})/iu;
const DIAGNOSTICO = /por qu[eé]|causa|(?<!\p{L})(?:mejor(?:es)?|conviene|estrategias?|opci[oó]n(?:es)?|motivos?|raz[oó]n(?:es)?|origen|demoras?|problemas?|alternativas?|mejoras?|fugas? de|memory leaks?|cuellos? de botella|condici[oó]n(?:es)? de carrera|rendimiento|regresi[oó]n(?:es)?|vulnerabilidad(?:es)?)(?!\p{L})|(?<!\p{L})(?:bugs?|error(?:es)?|fall[ao]s?|rot[oa]s?|lent[oa]s?)(?!\p{L})|qué (?:le )?pasa|no (?:funciona|anda|carga|abre|responde)|se (?:rompe|cuelga|traba)/iu;
// «Mostrar X en la tarjeta» es construir interfaz, no leer.
const EN_PANTALLA = /(?<!\p{L})en (?:(?:el|la|los|las|un|una) )?(?:pantalla|p[aá]gina|tarjeta|men[uú]|modal|bot[oó]n|formulario|panel|tablero|dashboard|inicio|home|portada|carrito|barra|encabezado|header|footer|pie|widget|popup|landing|app|web|sitio|interfaz|perfil|cuenta|secci[oó]n|lista|tabla|ventana|vista)s?(?!\p{L})/iu;
// Después de «cómo», leer es sólo una descripción («cómo funciona», «cómo se calcula»); «cómo hacemos» o «cómo mejoro» es lograrlo.
// Una barra sola («fecha/hora») no es una ruta: en «mostrar», la ruta empieza con ./ o /, termina en /, tiene dos barras o extensión.
// «Ver que mande el mail» o «buscar una forma de que cargue rápido» es lograrlo; «ver qué manda», leer.
const VER_QUE = /^\s*ver (?:que|de)(?!\p{L})|(?<!\p{L})(?:(?:formas?|maneras?|modos?) de(?!\p{L})|c[oó]mo (?!(?:se |le |lo |la )?(?:es|son|\p{L}*[aeáé]n?)(?!\p{L})))/iu;
const PLAN_O_SPEC = /(?<![\p{L}.])specs?(?!\p{L}|[/\\]|\.(?!md)\w)|plan de|arquitect\p{L}*|dise[nñ]o/giu;
// Lo que un script contesta sin gastar IA (skills/ahorro.md).
const ANTES = [
  [/(?<!\p{L})gast(?!os(?!\p{L}))\p{L}* .*tokens|gastos (?:de|en) tokens|tokens .*(?<!\p{L})gast(?!os(?!\p{L}))/iu, 'node scripts/rastro.mjs'],
  [/(?<!\p{L})(?:corr(?:er|é|e)|ejecut\p{L}*) .*(?<!\p{L})(?:test|prueba|suite|build|lint)/iu, 'node scripts/salida-corta.mjs -- <comando>'],
  [/dónde|(?:^[\s¿]*|(?<!\p{L})(?:ver|mir|le[eé]|dec[ií]|mostr|muestr|sab|averigu|revis|busc|encontr)\p{L}* )donde (?:est[aá]|se )|qui[eé]n (?:llama|usa)|^\s*(?:busc(?:ar|á|a)|encontr(?:ar|á))(?!\p{L})/iu, 'node scripts/mapa.mjs simbolo <nombre> (o donde, texto)'],
];

export function clasificarTarea(texto) {
  const porRiesgo = RIESGO.test(texto);
  let clase = 'patron_conocido';
  const mecanica = MECANICO.test(texto) && [CONSTRUYE, DIAGNOSTICO, OTRA_COSA, ENCADENA, EN_PANTALLA, VER_QUE].every((re) => !re.test(texto)) && (LEE.test(texto) || !Y_ARTICULO.test(texto)) && !OTRO_VERBO.test(texto.replace(MECANICO, '').replace(CODIGO, ' '));
  if (porRiesgo || ALTO.test(mecanica ? texto.replace(PLAN_O_SPEC, ' ') : texto)) clase = 'alto_requisito';
  // Leer una spec, un plan o un diseño no pide el nivel fuerte, pero tampoco el barato.
  else if (mecanica && !ALTO.test(texto)) clase = 'mecanica';
  const nivel = contrato.complejidad.clases[clase];
  const { modelo } = contrato.niveles[nivel];
  const antes = ANTES.find(([re]) => re.test(texto))?.[1] ?? null;
  return { clase, nivel, modelo, esfuerzo: contrato.niveles[nivel].esfuerzo, por_riesgo: porRiesgo, antes };
}

/**
 * Nivel al que se sube cuando un encargo falla (`escalada.por_falla`), o `null` si no hay siguiente:
 * `null` significa frenar y preguntarle a la persona. `c` existe para probar un contrato roto.
 */
export function siguienteNivel(nivel, c = contrato) {
  const mapa = c?.escalada?.por_falla;
  if (!mapa || typeof mapa !== 'object') throw new Error('contrato sin escalada.por_falla');
  return typeof nivel === 'string' && Object.hasOwn(mapa, nivel) ? mapa[nivel] : null;
}

/** El esfuerzo permitido es el campo `esfuerzo` del contrato; ningún otro. */
export function esfuerzoPermitido({ esfuerzo }) {
  return esfuerzo === contrato.esfuerzo;
}

/** semanal/ventana: fracción gastada (0–1); dias: días de la semana transcurridos; horas: de la ventana de 5 h. */
export function ritmoPresupuesto({ semanal, dias, ventana, horas }) {
  const p = contrato.presupuesto;
  for (const [k, v] of Object.entries({ semanal, dias, ventana, horas })) if (!Number.isFinite(v)) throw new Error(`falta ${k}: con el cupo desconocido no se calcula el ritmo`);
  for (const [k, v] of Object.entries({ semanal, ventana })) if (v < 0 || v > 1.5) throw new Error(`${k} va de 0 a 1, no en porcentaje: ${v}`);
  for (const [k, v] of Object.entries({ dias, horas })) if (v < 0) throw new Error(`${k} no puede ser negativo: ${v}`);
  if (ventana >= p.freno_ventana_5h || semanal >= 1) return { estado: 'freno' };
  const encima = semanal > p.por_dia * dias || ventana > p.por_hora_ventana_5h * horas;
  return { estado: encima ? 'encima' : 'ok' };
}

if (process.argv[1]?.endsWith('clasificar-tarea.mjs')) {
  const texto = process.argv.slice(2).join(' ').trim();
  if (!texto) {
    process.stderr.write('uso: node scripts/clasificar-tarea.mjs "<tarea>"\n');
    process.exit(2);
  }
  process.stdout.write(`${JSON.stringify(clasificarTarea(texto))}\n`);
}
