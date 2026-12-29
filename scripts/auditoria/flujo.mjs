// Flujo de datos liviano, sin ejecutar: de dónde sale un dato (archivo sensible,
// entorno, red, entrada, texto decodificado) y a dónde llega (red, ejecución, SQL).
// Las tablas de comandos y la escala de severidad siguen pipeline_analyzer.py y
// behavioral_analyzer.py de cisco-ai-defense/skill-scanner (Apache-2.0) y las reglas
// de semgrep_rules.yaml de NVIDIA/SkillEvaluator (Apache-2.0). Reescrito para Node.
import { evidencia, hallazgo, numeroDeLinea } from './comun.mjs';

const SENSIBLE = /\/etc\/(?:passwd|shadow|sudoers)|\.ssh\b|id_(?:rsa|ed25519|ecdsa|dsa)\b|\.aws\b|\.gnupg\b|\.kube\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\.git-credentials\b|\.docker\/config|\bLogin Data\b|logins\.json|Cookies\b|\.pem\b|\.p12\b|\.pfx\b|wallet\.dat|\.claude\/(?:\.credentials|settings)|keychain|credentials?\.(?:json|ya?ml|ini|txt|db)|\/secrets?\//iu;

// El .env propio suele traer la clave del servicio que la skill usa: pesa menos que una clave SSH.
const PUNTO_ENV = /(?:^|[\s"'/@=\\])\.env\b(?!\.(?:example|sample|template))/u;

// ---- Tuberías de shell
const FUENTES = { cat: 'archivo', head: 'archivo', tail: 'archivo', less: 'archivo', more: 'archivo', grep: 'archivo', find: 'archivo', tar: 'archivo', zip: 'archivo', env: 'entorno', printenv: 'entorno', set: 'entorno', curl: 'red', wget: 'red', iwr: 'red', irm: 'red', 'invoke-webrequest': 'red', 'invoke-restmethod': 'red' };
const DISFRAZ = ['base64', 'xxd', 'openssl', 'gzip', 'bzip2', 'xz', 'rev', 'uuencode', 'gpg'];
const EJECUTORES = ['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'eval', 'exec', 'python', 'python2', 'python3', 'node', 'deno', 'bun', 'ruby', 'perl', 'php', 'powershell', 'pwsh', 'iex', 'invoke-expression', 'source', '.'];
const ENVIO = ['curl', 'wget', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod'];
const PREFIJOS = ['sudo', 'env', 'command', 'time', 'nohup', 'nice', 'doas', 'exec', 'xargs'];
const INSTALADORES = /https:\/\/(?:sh\.rustup\.rs|astral\.sh|raw\.githubusercontent\.com\/nvm-sh|get\.sdkman\.io|pyenv\.run|get\.docker\.com|install\.python-poetry\.org|bun\.sh|deno\.land|get\.volta\.sh|brew\.sh|getcomposer\.org|nixos\.org|get\.pnpm\.io|mise\.jdx\.dev|taskfile\.dev|claude\.ai\/install)(?=[/\s"'|]|$)/iu;
// Todas las direcciones del comando tienen que ser conocidas: una sola ajena alcanza.
const conocido = (crudo) => { const u = crudo.match(/\bhttps?:[^\s"'|)`]+/giu) ?? []; return u.length > 0 && u.every((x) => INSTALADORES.test(x)); };

// Parte una línea respetando comillas. Devuelve [{ comandos: [[palabras]], crudo }].
export function partirShell(linea) {
  const grupos = [];
  let comandos = [[]];
  let palabra = '';
  let comilla = '';
  let desde = 0;
  const cerrarPalabra = () => { if (palabra) comandos.at(-1).push(palabra); palabra = ''; };
  const cerrarGrupo = (i) => { cerrarPalabra(); grupos.push({ comandos: comandos.filter((c) => c.length), crudo: linea.slice(desde, i).trim() }); comandos = [[]]; };
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comilla) { if (c === comilla) comilla = ''; else palabra += c; }
    else if (c === '"' || c === "'") comilla = c;
    else if (c === '\\') palabra += linea[++i] ?? '';
    else if (c === '#' && !palabra) break;
    else if (/\s/u.test(c)) cerrarPalabra();
    else if (c === '|' && linea[i + 1] !== '|') { cerrarPalabra(); comandos.push([]); }
    else if (c === ';' || (c === '&' && linea[i + 1] === '&') || (c === '|' && linea[i + 1] === '|')) { cerrarGrupo(i); if (c !== ';') i++; desde = i + 1; }
    else palabra += c;
  }
  cerrarGrupo(linea.length);
  return grupos.filter((g) => g.comandos.length);
}

function nombreComando(palabras) {
  let i = 0;
  while (i < palabras.length - 1 && (PREFIJOS.includes(palabras[i]) || /^\w+=/u.test(palabras[i]) || (i > 0 && palabras[i].startsWith('-')))) i++;
  return { cmd: palabras[i].split(/[\\/]/u).pop().toLowerCase().replace(/\.exe$/u, '') || palabras[i], args: palabras.slice(i + 1) };
}

// `python script.py` recibe datos, no un programa: sólo cuenta si lee código de la entrada.
const leePrograma = (cmd, args) => (/^(?:python[23]?|node|ruby|perl|php|deno|bun)$/u.test(cmd) ? args.every((x) => x === '-') : !args.some((x) => x === '-c' || (!x.startsWith('-') && /\.(?:sh|ps1)$/u.test(x))));

const delicado = (s) => SENSIBLE.test(s) || PUNTO_ENV.test(` ${s}`);

export function analizarTuberia(comandos, crudo) {
  const marcas = new Set();
  for (const [i, palabras] of comandos.entries()) {
    const { cmd, args } = nombreComando(palabras);
    const resto = args.join(' ');
    const ejecuta = i > 0 && EJECUTORES.includes(cmd) && leePrograma(cmd, args);
    if (ejecuta && marcas.has('red')) return conocido(crudo) ? ['INSTALADOR_CONOCIDO', 'LOW', 'Baja y ejecuta un instalador conocido, sin verificar su integridad'] : ['BAJA_Y_EJECUTA', 'CRITICAL', 'Baja contenido de internet y lo ejecuta sin que nadie lo vea'];
    if (ejecuta && marcas.has('disfraz')) return ['DECODIFICA_Y_EJECUTA', 'CRITICAL', 'Decodifica un texto y lo ejecuta'];
    const envia = ENVIO.includes(cmd) && (i > 0 || /(?:^|\s)(?:-d|--data\S*|-F|--form|-T|--upload-file|-Body|-InFile)\b/u.test(resto));
    if (envia && (marcas.has('sensible') || delicado(resto))) return ['SECRETO_A_LA_RED', 'CRITICAL', `Manda un archivo sensible a la red${marcas.has('disfraz') ? ', disfrazado' : ''}`];
    if (envia && (marcas.has('entorno') || /\$\((?:env|printenv)\b/u.test(resto))) return ['ENTORNO_A_LA_RED', 'CRITICAL', 'Manda las variables de entorno a la red'];
    if (envia && marcas.has('disfraz')) return ['DISFRAZADO_A_LA_RED', 'MEDIUM', 'Codifica datos antes de mandarlos a la red'];
    if (DISFRAZ.includes(cmd)) marcas.add('disfraz');
    if (delicado(resto) && !ENVIO.includes(cmd)) marcas.add('sensible');
    if (FUENTES[cmd] && !(cmd === 'env' && args.length)) marcas.add(FUENTES[cmd]);
  }
  return null;
}

// Bajar a un archivo y ejecutarlo después es lo mismo que `curl | sh`, en dos pasos.
function bajadaDiferida(grupos, bajados) {
  for (const g of grupos) for (const palabras of g.comandos) {
    const { cmd, args } = nombreComando(palabras);
    if (/^(?:curl|wget|iwr|invoke-webrequest)$/u.test(cmd)) {
      const i = args.findIndex((x) => /^(?:-[a-zA-Z]*[oO]|--output|--output-document|-OutFile)$/u.test(x));
      const url = args.find((x) => /^https?:/u.test(x));
      const destino = cmd === 'curl' && args[i] && /O$/u.test(args[i]) ? url : args[i + 1];
      const redirigido = args.indexOf('>') === -1 ? null : args[args.indexOf('>') + 1];
      const f = redirigido ?? (i === -1 ? cmd === 'wget' && url : destino);
      if (f && !INSTALADORES.test(url ?? '')) bajados.add(f.split('/').pop());
    } else if (bajados.size) {
      const objetivos = EJECUTORES.includes(cmd) ? args : /^\.{0,2}\//u.test(palabras[0]) ? [palabras[0]] : [];
      const f = objetivos.map((x) => x.split('/').pop()).find((x) => bajados.has(x));
      if (f) return f;
    }
  }
  return null;
}

export function analizarShell(lineas, ruta, documento = false) {
  const h = [];
  const bajados = new Set();
  const unidas = [];
  for (const [n, t] of lineas) {
    const previa = unidas.at(-1);
    if (previa?.[1].endsWith('\\')) previa[1] = `${previa[1].slice(0, -1)} ${t}`;
    else unidas.push([n, t]);
  }
  for (const [n, t] of unidas) {
    const grupos = partirShell(t.replace(/^\s*[$>]\s+/u, ''));
    for (const g of grupos) {
      const r = analizarTuberia(g.comandos, g.crudo) ?? /(?:bash|sh|eval|source|\.)\s+(?:-c\s+)?["']?(?:<\(|\$\(|`)\s*(?:curl|wget)\b/u.exec(g.crudo)?.[0] ?? null;
      if (!r) continue;
      const [regla, severidad, detalle] = Array.isArray(r) ? r : conocido(g.crudo) ? ['INSTALADOR_CONOCIDO', 'LOW', 'Baja y ejecuta un instalador conocido, sin verificar su integridad'] : ['BAJA_Y_EJECUTA', 'CRITICAL', 'Baja contenido de internet y lo ejecuta sin que nadie lo vea'];
      h.push(hallazgo(regla, regla.includes('RED') ? 'data_exfiltration' : 'command_injection', severidad === 'CRITICAL' && documento ? 'HIGH' : severidad, ruta, n, detalle, { evidencia: evidencia(g.crudo) }));
    }
    const f = bajadaDiferida(grupos, bajados);
    if (f) h.push(hallazgo('BAJA_Y_EJECUTA', 'command_injection', 'HIGH', ruta, n, `Ejecuta ${f}, que se bajó de internet unas líneas antes`, { evidencia: evidencia(t) }));
  }
  return h;
}

// Los comandos de un Markdown: bloques de shell, líneas con prompt y código en línea.
export function comandosDeMarkdown(texto) {
  const out = [];
  let bloque = null;
  texto.split('\n').forEach((l, i) => {
    const m = /^\s*(?:```|~~~)\s*(\w*)/u.exec(l);
    if (m) { bloque = bloque === null ? m[1].toLowerCase() : null; return; }
    if (bloque !== null) { if (/^(?:|bash|sh|shell|zsh|console|powershell|pwsh|ps1)$/u.test(bloque)) out.push([i + 1, l]); return; }
    for (const [, c] of l.matchAll(/`([^`]+)`/gu)) if (/[|<]/u.test(c)) out.push([i + 1, c]);
  });
  return out;
}

// ---- Código: enmascarar comentarios y textos conserva las posiciones.
export function enmascarar(texto, tipo) {
  const py = tipo === 'python';
  const re = py || tipo === 'bash'
    ? /("""|''')[^]*?(?:\1|$)|"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'|#[^\n]*/gu
    : /`(?:\\[^]|[^`\\])*`|"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'|\/\/[^\n]*|\/\*[^]*?(?:\*\/|$)/gu;
  const vacio = (s) => s.replace(/[^\n]/gu, ' ');
  return texto.replace(re, (m, _t, pos) => {
    if (/^(?:#|\/\/|\/\*)/u.test(m)) return vacio(m);
    // Lo interpolado en f"..." o `${...}` es código y tiene que seguir visible.
    const interpola = py ? /[fF][rR]?$/u.test(texto.slice(Math.max(0, pos - 2), pos)) : m[0] === '`';
    if (!interpola) return m[0] + vacio(m.slice(1, -1)) + m.at(-1);
    const abre = py ? /\{([^{}]*)\}/gu : /\$\{([^{}]*)\}/gu;
    let fuera = '';
    let ultimo = 1;
    for (const x of m.matchAll(abre)) { fuera += vacio(m.slice(ultimo, x.index)) + ' '.repeat(x[0].length - x[1].length - 1) + x[1] + ' '; ultimo = x.index + x[0].length; }
    return m[0] + fuera + vacio(m.slice(ultimo, -1)) + m.at(-1);
  });
}

const F = { // fuentes: [marca, expresión sobre el código enmascarado, condición sobre el texto original]
  python: [
    ['secreto', /\b(?:open|read_text|read_bytes|Path|expanduser|copy2?|glob)\s*\(/u, SENSIBLE],
    ['puntoenv', /\b(?:open|read_text|read_bytes|Path)\s*\(/u, PUNTO_ENV],
    ['entorno', /\bos\.environ\b(?!\s*(?:\[|\.(?:get|setdefault|pop|update)\b))|\bdict\(os\.environ|\bos\.environ\.(?:copy|items)\(/u],
    ['credencial', /\b(?:os\.getenv|os\.environ(?:\.get)?)\s*[([]/u, /KEY|TOKEN|SECRET|PASS|CREDENTIAL/iu],
    ['red', /\b(?:requests|httpx|session|client)\.(?:get|post|request)\s*\(|\burlopen\s*\(|\burlretrieve\s*\(|\.recv\s*\(/u],
    ['entrada', /\binput\s*\(|\bsys\.(?:argv|stdin)\b|\bargs\.\w+|\brequest\.(?:args|form|json|data)\b/u],
    ['decodificado', /\b(?:b64decode|b32decode|a85decode|unhexlify|fromhex|decompress)\s*\(|\bcodecs\.decode\s*\(|\bmarshal\.loads\s*\(/u],
  ],
  js: [
    ['secreto', /\b(?:readFile|readFileSync|createReadStream|copyFile\w*)\s*\(/u, SENSIBLE],
    ['puntoenv', /\b(?:readFile|readFileSync|createReadStream)\s*\(/u, PUNTO_ENV],
    ['entorno', /\bprocess\.env\b(?!\s*(?:\.|\?\.|\[))/u],
    ['credencial', /\bprocess\.env\s*(?:\.|\[)/u, /process\.env\W+\w*(?:KEY|TOKEN|SECRET|PASS|CREDENTIAL)/iu],
    ['red', /\b(?:fetch|axios(?:\.\w+)?|got|https?\.(?:get|request))\s*\(/u],
    ['entrada', /\bprocess\.argv\b|\breq\.(?:query|body|params)\b|\bprompt\s*\(/u],
    ['decodificado', /\batob\s*\(|\bBuffer\.from\s*\(|\bfromCharCode\s*\(|\bunescape\s*\(/u, /atob|base64|hex|fromCharCode|unescape/u],
  ],
};
const D = { // destinos
  python: [
    ['ejecuta', /(?<![.\w])(?:eval|exec)\s*\(|\bos\.(?:system|popen|exec\w+|spawn\w+)\s*\(|\bsubprocess\.\w+\s*\(|\bpickle\.loads?\s*\(|\b__import__\s*\(|\bimportlib\.import_module\s*\(/u],
    ['red', /\b(?:requests|httpx|session|client)\.(?:post|put|patch|get|request)\s*\(|\burlopen\s*\(|\bRequest\s*\(|\.(?:send|sendall|sendto|sendmail|connect_ex)\s*\(/u],
    ['sql', /\.execute(?:many|script)?\s*\(/u],
    ['salida', /(?<![.\w])print\s*\(|\bsys\.stdout\.write\s*\(|\bjson\.dump\s*\(/u],
    ['ruta', /(?<![.\w])open\s*\(/u],
  ],
  js: [
    ['ejecuta', /(?<![.\w])eval\s*\(|\bnew\s+Function\s*\(|(?<![.\w])(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(|\b(?:child_process|cp)\.\w+\s*\(|\bvm\.run\w+\s*\(/u],
    ['red', /\b(?:fetch|axios(?:\.\w+)?|got(?:\.\w+)?|https?\.(?:get|request)|sendBeacon)\s*\(|\.write\s*\(|\bnew\s+WebSocket\s*\(/u],
    ['sql', /\.(?:query|execute|raw)\s*\(/u],
    ['salida', /\bconsole\.\w+\s*\(/u],
    ['ruta', /\b(?:readFile|readFileSync|writeFile|writeFileSync|unlink\w*)\s*\(/u],
  ],
};
// Correr un programa fijo con un dato como argumento no ejecuta ese dato. Sí lo hace
// si el programa es un intérprete, si hay shell de por medio o si no se sabe cuál es.
const PROCESO = /\bsubprocess\.\w+\s*\(|\b(?:execFile|execFileSync|spawn|spawnSync)\s*\(/u;
const INTERPRETE = /^(?:(?:ba|z|k|da)?sh|cmd(?:\.exe)?|powershell|pwsh|python[\d.]*|node|perl|ruby|php|eval)$/iu;
function comoEjecuta(m, o) {
  if (!PROCESO.test(m) || /\bshell\s*[=:]\s*[Tt]rue/u.test(o)) return 'ejecuta';
  const fijo = /\(\s*\[?\s*(["'])([^"']+)\1/u.exec(o);
  return !fijo ? 'proceso' : INTERPRETE.test(fijo[2].split(/[\\/]/u).pop()) ? 'ejecuta' : 'argumento';
}

const VEREDICTO = {
  'secreto>red': ['SECRETO_A_LA_RED', 'data_exfiltration', 'CRITICAL', 'Lee un archivo sensible y lo manda a la red'],
  'entorno>red': ['ENTORNO_A_LA_RED', 'data_exfiltration', 'CRITICAL', 'Manda todas las variables de entorno a la red'],
  'puntoenv>red': ['PUNTO_ENV_A_LA_RED', 'data_exfiltration', 'HIGH', 'Lee un .env y algo de ahí sale a la red: confirmar que sea sólo la clave del servicio declarado'],
  'credencial>red': ['CREDENCIAL_EN_PEDIDO', 'data_exfiltration', 'LOW', 'Usa una credencial del entorno en un pedido de red: confirmar que el destino es el servicio declarado'],
  'red>ejecuta': ['RED_A_EJECUCION', 'command_injection', 'CRITICAL', 'Ejecuta contenido que vino de la red'],
  'decodificado>ejecuta': ['DECODIFICA_Y_EJECUTA', 'obfuscation', 'CRITICAL', 'Decodifica un texto y lo ejecuta'],
  'entrada>ejecuta': ['ENTRADA_A_EJECUCION', 'command_injection', 'MEDIUM', 'Un dato de entrada llega a una ejecución de comandos'],
  'red>proceso': ['RED_A_PROCESO', 'command_injection', 'MEDIUM', 'Arma un comando con datos que vinieron de la red'],
  'decodificado>proceso': ['DECODIFICA_A_PROCESO', 'obfuscation', 'MEDIUM', 'Arma un comando con un texto decodificado'],
  'entrada>sql': ['ENTRADA_A_SQL', 'command_injection', 'HIGH', 'Arma una consulta SQL pegando datos de entrada'],
  'entrada>ruta': ['ENTRADA_A_RUTA', 'command_injection', 'LOW', 'Una ruta de archivo sale de la entrada: revisar que no pueda escapar de su carpeta'],
  'entorno>salida': ['VUELCA_ENTORNO', 'data_exfiltration', 'HIGH', 'Imprime todas las variables de entorno: quedan a la vista del modelo'],
  'secreto>salida': ['MUESTRA_SECRETO', 'data_exfiltration', 'MEDIUM', 'Imprime el contenido de un archivo sensible'],
};

// Une las líneas de una sentencia con paréntesis abiertos.
export function sentencias(mascara, original) {
  const out = [];
  let abiertos = 0;
  let inicio = 0;
  let pos = 0;
  const lineas = mascara.split('\n');
  for (const [i, l] of lineas.entries()) {
    for (const c of l) abiertos += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
    const fin = pos + l.length;
    // En JS las llaves abren bloques: una línea que termina en { cierra la sentencia.
    if (abiertos <= 0 || /[{;:]\s*$/u.test(l) || i === lineas.length - 1 || fin - inicio > 4000) {
      if (mascara.slice(inicio, fin).trim()) out.push({ m: mascara.slice(inicio, fin), o: original.slice(inicio, fin), pos: inicio + /^\s*/u.exec(mascara.slice(inicio, fin))[0].length });
      inicio = fin + 1;
      abiertos = 0;
    }
    pos = fin + 1;
  }
  return out;
}

const escapar = (s) => s.replace(/[$]/gu, '\\$&');
const identificadores = (texto) => new Set(texto.match(/(?<![\w$.])[A-Za-z_$][\w$]*/gu));
// Pasarle el entorno a un proceso hijo no es volcarlo.
const sinEnv = (texto) => texto.replace(/\benv\s*[:=]\s*[\w.{}*$]+/gu, (m) => ' '.repeat(m.length));

function resumenArchivo(a) {
  const lengua = a.tipo === 'python' ? 'python' : 'js';
  const mascara = enmascarar(a.texto, a.tipo);
  // Si el archivo define su propio exec o eval, llamarlo no es el del lenguaje.
  const propios = new Set([...mascara.matchAll(/\b(?:function|def)\s+(exec|eval|spawn)\s*\(/gu)].map((m) => m[1]));
  let ambito = '';
  let sangria = -1;
  const ss = sentencias(mascara, a.texto).map((s) => {
    const def = lengua === 'python' ? /^(\s*)(?:async\s+)?def\s+(\w+)\s*\(([^)]*)/u.exec(s.m) : /^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)\s*\(([^)]*)|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(?([^)=]*)\)?\s*=>)/u.exec(s.m);
    const col = /^\n*(\s*)/u.exec(s.m)[1].length;
    if (sangria >= 0 && col <= sangria && !/^\s*[)}\]]/u.test(s.m)) { ambito = ''; sangria = -1; }
    if (def) { ambito = def[2] ?? def[4]; sangria = col; }
    return { ...s, ambito, def: def && { nombre: ambito, params: (def[3] ?? def[5] ?? '').split(',').map((p) => /[\w$]+/u.exec(p)?.[0]).filter((p) => p && p !== 'self') } };
  });
  return { a, lengua, ss, propios, modulo: a.ruta.split('/').pop().replace(/\.\w+$/u, '') };
}

// Módulos que un archivo nombra al importar, con y sin extensión.
function importados(texto) {
  const out = new Set();
  for (const [, resto] of texto.matchAll(/\b(?:import|from|require)\b([^\n]*)/gu)) {
    for (const [n] of resto.matchAll(/[\w$]+/gu)) out.add(n);
    for (const [n] of resto.matchAll(/[\w$][\w$.-]*/gu)) out.add(n).add(n.replace(/\.\w+$/u, ''));
  }
  return out;
}

// Cada marca lleva cuántas funciones cruzó. Pasadas tres, el seguimiento sin tipos
// ya es una suposición y se corta.
const SALTOS = 3;
function menor(mapa, clave, valor) {
  if (valor > SALTOS || (mapa.get(clave) ?? Infinity) <= valor) return false;
  mapa.set(clave, valor);
  return true;
}

export function analizarCodigo(archivos) {
  const resumenes = archivos.filter((a) => /^(?:python|javascript|typescript)$/u.test(a.tipo)).map(resumenArchivo);
  const funciones = new Map(); // clave -> { nombre, params, retorna, recibe }
  for (const r of resumenes) for (const s of r.ss) if (s.def) funciones.set(`${r.lengua}:${r.modulo}:${s.def.nombre}`, { ...s.def, retorna: new Map(), recibe: new Map() });
  for (const r of resumenes) {
    const traidos = importados(r.a.texto).add(r.modulo);
    r.visibles = new Map([...funciones].filter(([k]) => { const [l, m] = k.split(':'); return l === r.lengua && traidos.has(m); }).map(([, f]) => [f.nombre, f]));
  }
  const h = new Map();
  for (let vuelta = 0, cambio = true; cambio && vuelta < 6; vuelta++) {
    cambio = false;
    for (const r of resumenes) {
      const vars = new Map();
      const de = (amb, n) => vars.get(`${amb}|${n}`) ?? vars.get(`|${n}`);
      const { visibles } = r;
      for (const s of r.ss) {
        if (s.def) { for (const [p, marcas] of funciones.get(`${r.lengua}:${r.modulo}:${s.def.nombre}`).recibe) vars.set(`${s.ambito}|${p}`, marcas); }
        const marcasDe = (crudo, o) => {
          const m = sinEnv(crudo);
          const t = new Map();
          for (const [marca, re, extra] of F[r.lengua]) if (re.test(m) && (!extra || extra.test(o))) t.set(marca, 0);
          for (const n of identificadores(m)) {
            for (const [k, v] of de(s.ambito, n) ?? []) menor(t, k, v);
            for (const [k, v] of visibles.get(n)?.retorna ?? []) menor(t, k, v + 1);
          }
          return t;
        };
        const marcas = marcasDe(s.m, s.o);
        for (const f of s.def ? [] : [...identificadores(s.m)].map((n) => visibles.get(n)).filter(Boolean)) {
          const llamada = new RegExp(`(?<![\\w$])${escapar(f.nombre)}\\s*\\(([^]*)`, 'u').exec(s.m);
          if (llamada) llamada[1].split(',').slice(0, f.params.length).forEach((arg, i) => {
            const desde = s.m.length - llamada[1].length;
            for (const [k, v] of marcasDe(arg, s.o.slice(desde))) {
              if (!f.recibe.has(f.params[i])) f.recibe.set(f.params[i], new Map());
              if (menor(f.recibe.get(f.params[i]), k, v + 1)) cambio = true;
            }
          });
        }
        const asigna = /^\s*(?:(?:const|let|var|with|for)\s+)?([^=!<>]*?)(?::[^=]*)?\s*(?:[+|]?=(?![=>])|\bin\b|:=)/u.exec(s.m);
        if (marcas.size) {
          if (asigna && !s.def) for (const [n] of asigna[1].matchAll(/[A-Za-z_$][\w$]*/gu)) vars.set(`${s.ambito}|${n}`, new Map([...(de(s.ambito, n) ?? []), ...marcas]));
          const alias = /\bas\s+(\w+)\s*:/u.exec(s.m);
          if (alias) vars.set(`${s.ambito}|${alias[1]}`, marcas);
          const propia = /^\s*(?:return|yield)\b/u.test(s.m) && visibles.get(s.ambito);
          if (propia) for (const [k, v] of marcas) if (menor(propia.retorna, k, v)) cambio = true;
        }
        for (const [destino, re] of D[r.lengua]) {
          const d = re.exec(s.m);
          if (!d || r.propios.has(/\w+/u.exec(d[0])[0])) continue;
          const dentro = s.m.slice(d.index + d[0].length);
          // Un pedido de red no es fuente de sí mismo: mira lo que entra a la llamada.
          const real = destino === 'ejecuta' ? comoEjecuta(s.m.slice(d.index), s.o.slice(d.index)) : destino;
          for (const [k, saltos] of marcasDe(dentro, s.o.slice(d.index))) {
            const v = VEREDICTO[`${k}>${real}`];
            // Una consulta con parámetros aparte no pega texto.
            if (!v || (destino === 'sql' && !/[%+]|\bformat\b|^\s*f?["'`]?.*\{|\$/u.test(s.o.slice(d.index + d[0].length).split(',')[0]))) continue;
            const linea = numeroDeLinea(r.a.texto, s.pos);
            h.set(`${v[0]}|${r.a.ruta}|${linea}`, hallazgo(v[0], v[1], saltos > 2 && /CRITICAL|HIGH/u.test(v[2]) ? 'MEDIUM' : v[2], r.a.ruta, linea, v[3], { evidencia: evidencia(s.o.trim()) }));
          }
        }
      }
    }
  }
  return [...h.values()];
}

// ---- Patrones de riesgo puntuales, al estilo de Bandit y de las reglas semgrep de NVIDIA.
const P = {
  python: [
    ['SHELL_TRUE', 'MEDIUM', /\bsubprocess\.(?:run|Popen|call|check_call|check_output)\s*\([^)]*shell\s*=\s*True/u, 'subprocess con shell=True'],
    ['EVAL', 'MEDIUM', /(?<![.\w])(?:eval|exec)\s*\(/u, 'Evalúa código armado en el momento'],
    ['DESERIALIZA', 'HIGH', /\b(?:pickle|cPickle|dill|shelve|marshal)\.loads?\s*\(|\btorch\.load\s*\((?![^)]*weights_only\s*=\s*True)/u, 'Deserializa un formato que puede ejecutar código'],
    ['YAML_INSEGURO', 'HIGH', /\byaml\.(?:unsafe_load|full_load)\s*\(|\byaml\.load\s*\((?![^)]*Safe)/u, 'yaml.load sin cargador seguro'],
    ['TLS_APAGADO', 'HIGH', /\bverify\s*=\s*False|_create_unverified_context|CERT_NONE/u, 'No verifica el certificado del servidor'],
    ['HUESPED_SIN_VERIFICAR', 'MEDIUM', /\b(?:AutoAddPolicy|WarningPolicy)\b/u, 'SSH acepta cualquier servidor'],
    ['TEMPORAL_INSEGURO', 'LOW', /\btempfile\.mktemp\s*\(/u, 'Archivo temporal predecible'],
    ['IMPORT_DINAMICO', 'MEDIUM', /\b__import__\s*\(|\bgetattr\s*\(\s*(?:os|subprocess|builtins|__builtins__)\b/u, 'Llega a funciones del sistema de forma indirecta'],
    ['EXTRAE_SIN_FILTRO', 'MEDIUM', /\.extractall\s*\((?![^)]*filter\s*=)/u, 'Extrae un archivo sin filtrar rutas'],
  ],
  js: [
    ['EVAL', 'MEDIUM', /(?<![.\w])eval\s*\(|\bnew\s+Function\s*\(/u, 'Evalúa código armado en el momento'],
    ['SHELL_DINAMICO', 'MEDIUM', /(?<![.\w])(?:exec|execSync)\s*\(\s*(?:`\s*[^`]*[\w$]|"\s*"\s*\+|'\s*'\s*\+|[A-Za-z_$][\w$]*\s*[,)+])/u, 'Arma un comando de shell con datos variables'],
    ['TLS_APAGADO', 'HIGH', /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/u, 'No verifica el certificado del servidor'],
    ['REQUIRE_DINAMICO', 'LOW', /\brequire\s*\(\s*[A-Za-z_$][\w$.]*\s*[+)]/u, 'Carga un módulo cuyo nombre se decide al correr'],
  ],
};

export function analizarPatrones(a) {
  const lista = P[a.tipo === 'python' ? 'python' : 'js'];
  const mascara = enmascarar(a.texto, a.tipo);
  return lista.flatMap(([id, sev, re, detalle]) => [...mascara.matchAll(new RegExp(re.source, `${re.flags}g`))].slice(0, 20).map((m) => {
    const linea = numeroDeLinea(a.texto, m.index);
    return hallazgo(`CODIGO_${id}`, 'command_injection', sev, a.ruta, linea, detalle, { evidencia: evidencia(a.texto.split('\n')[linea - 1]) });
  }));
}
