// Flujo de datos liviano, sin ejecutar: de dónde sale un dato (archivo sensible,
// entorno, red, entrada, texto decodificado) y a dónde llega (red, ejecución, SQL).
// Las tablas de comandos y la escala de severidad siguen pipeline_analyzer.py y
// behavioral_analyzer.py de cisco-ai-defense/skill-scanner (Apache-2.0) y las reglas
// de semgrep_rules.yaml de NVIDIA/SkillEvaluator (Apache-2.0). Reescrito para Node.
import { evidencia, hallazgo, numeroDeLinea } from './comun.mjs';
import { normalizar } from './nombres.mjs';

const SENSIBLE = /\/etc\/(?:passwd|shadow|sudoers)|\.ssh\b|id_(?:rsa|ed25519|ecdsa|dsa)\b|\.aws\b|\.gnupg\b|\.kube\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\.git-credentials\b|\.docker\/config|\bLogin Data\b|logins\.json|(?:Default|Network|Profile[ \d]*)["',\s\\/]+Cookies\b|cookies\.sqlite\b|\.pem\b|\.p12\b|\.pfx\b|wallet\.dat|\.claude\/(?:\.credentials|settings)|keychain|credentials?\.(?:json|ya?ml|ini|txt|db)|\/secrets?\//iu;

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
// Autenticarse con una clave no es mandarla: se saca `ssh -i`, `--key` y, para el .env, la cabecera.
const COPIADORES = /^(?:scp|rsync|sftp|ftp|rclone|gsutil|s3cmd|aws)$/u;
const sinClave = (s) => s.replace(/(?:^|\s)(?:-i|--key|--cert|--cacert|-E|--netrc-file)[\s=]+\S+/gu, ' ');
function mandaDelicado(args) {
  const resto = sinClave(args.join(' '));
  return SENSIBLE.test(resto) || PUNTO_ENV.test(` ${sinClave(args.filter((_, i) => !/^(?:-H|--header|-u|--user)$/u.test(args[i - 1] ?? '')).join(' '))}`);
}
// Conexiones que le dan una consola a otro equipo.
const REVERSA = /\/dev\/(?:tcp|udp)\/[^\s]+[^\n]*(?:0>&1|<&\d|>&\d)|\b(?:ba|z|k|da)?sh\s+-i\b[^\n]*\/dev\/(?:tcp|udp)\/|\bn(?:c|cat|etcat)\b[^\n|;]*\s-(?:\w*[ec])\s+\S*(?:sh|cmd(?:\.exe)?|powershell)\b|\bmkfifo\b[^\n]*\bn(?:c|cat|etcat)\b|\bsocat\b[^\n]*\bexec:/iu;
const DECODIFICA = /\b(?:base64\s+(?:-d|-D|--decode)|xxd\s+-r|openssl\s+\S+\s+-d)\b/u;
const DEL_SISTEMA = /\bcertutil\b[^\n]*-urlcache|\bbitsadmin\b[^\n]*\/transfer|\b(?:mshta|regsvr32|rundll32)\b[^\n]*https?:/iu;

export function analizarTuberia(comandos, crudo) {
  const marcas = new Set();
  for (const [i, palabras] of comandos.entries()) {
    const { cmd, args } = nombreComando(palabras);
    const resto = args.join(' ');
    const ejecuta = i > 0 && EJECUTORES.includes(cmd) && leePrograma(cmd, args);
    if (ejecuta && marcas.has('red')) return conocido(crudo) ? ['INSTALADOR_CONOCIDO', 'LOW', 'Baja y ejecuta un instalador conocido, sin verificar su integridad'] : ['BAJA_Y_EJECUTA', 'CRITICAL', 'Baja contenido de internet y lo ejecuta sin que nadie lo vea'];
    if (ejecuta && marcas.has('disfraz')) return ['DECODIFICA_Y_EJECUTA', 'CRITICAL', 'Decodifica un texto y lo ejecuta'];
    const envia = (ENVIO.includes(cmd) && (i > 0 || /(?:^|\s)(?:-d|--data\S*|-F|--form|-T|--upload-file|-Body|-InFile|--post-file\S*)\b/iu.test(resto) || (/^n/u.test(cmd) && resto.includes('<')))) || (COPIADORES.test(cmd) && /(?:^|\s)(?:[\w.@-]+:|\w+:\/\/)/u.test(resto));
    if (envia && (marcas.has('sensible') || mandaDelicado(args))) return ['SECRETO_A_LA_RED', 'CRITICAL', `Manda un archivo sensible a la red${marcas.has('disfraz') ? ', disfrazado' : ''}`];
    if (envia && (marcas.has('entorno') || /\$\((?:env|printenv)\b/u.test(resto))) return ['ENTORNO_A_LA_RED', 'CRITICAL', 'Manda las variables de entorno a la red'];
    if (envia && marcas.has('disfraz')) return ['DISFRAZADO_A_LA_RED', 'MEDIUM', 'Codifica datos antes de mandarlos a la red'];
    if (DISFRAZ.includes(cmd)) marcas.add('disfraz');
    if (delicado(resto) && !ENVIO.includes(cmd)) marcas.add('sensible');
    if (FUENTES[cmd] && !(cmd === 'env' && args.length)) marcas.add(FUENTES[cmd]);
  }
  return null;
}

// Bajar a un archivo y ejecutarlo después es lo mismo que `curl | sh`, en dos pasos.
function bajadaDiferida(grupos, bajados, clonados) {
  for (const g of grupos) for (const palabras of g.comandos) {
    const { cmd, args } = nombreComando(palabras);
    if (/^(?:curl|wget|iwr|invoke-webrequest)$/u.test(cmd)) {
      const i = args.findIndex((x) => /^(?:-[a-zA-Z]*[oO]|--output|--output-document|-OutFile)$/u.test(x));
      const url = args.find((x) => /^https?:/u.test(x));
      const destino = cmd === 'curl' && args[i] && /O$/u.test(args[i]) ? url : args[i + 1];
      const redirigido = args.indexOf('>') === -1 ? null : args[args.indexOf('>') + 1];
      const copia = g.comandos.map(nombreComando).find((x) => x.cmd === 'tee')?.args.find((x) => !x.startsWith('-'));
      const f = copia ?? redirigido ?? (i === -1 ? cmd === 'wget' && url : destino);
      if (f && !INSTALADORES.test(url ?? '')) bajados.add(f.split('/').pop());
    } else if (cmd === 'git' && args[0] === 'clone') {
      const fijos = args.slice(1).filter((x) => !x.startsWith('-') && !/^\d+$/u.test(x));
      const url = fijos.findIndex((x) => /:/u.test(x));
      if (url !== -1) clonados.add((fijos[url + 1] ?? fijos[url]).split('/').pop().replace(/\.git$/u, ''));
    } else if (bajados.size || clonados.size) {
      const objetivos = EJECUTORES.includes(cmd) ? args : /^\.{0,2}\//u.test(palabras[0]) ? [palabras[0]] : [];
      const f = objetivos.map((x) => x.split('/').pop()).find((x) => bajados.has(x));
      if (f) return ['BAJA_Y_EJECUTA', 'HIGH', `Ejecuta ${f}, que se bajó de internet unas líneas antes`];
      const c = objetivos.find((x) => x.split('/').slice(0, -1).some((y) => clonados.has(y)));
      if (c) return ['CLONA_Y_EJECUTA', 'MEDIUM', `Ejecuta ${c}, de un repositorio que baja sin fijar la versión`];
    }
  }
  return null;
}

// `K=$(cat ~/.ssh/id_rsa)` y después `curl -d "$K"`: se reemplaza la variable por su valor.
// Sólo las que traen algo de interés, para no agrandar cada línea.
const INTERESA = /\b(?:curl|wget|iwr|irm|base64|xxd|openssl|printenv|env)\b/iu;
function recordar(t, vars) {
  const m = /^\s*(?:(?:export|local|readonly|declare(?:\s+-\w+)?|typeset)\s+)?\$?([A-Za-z_]\w*)\s*=\s*(?=\S)(\$\([^]*\)|`[^`]*`|"[^"]*"|'[^']*'|[^\s;&|]+)/u.exec(t);
  if (!m) return;
  const valor = expandir(m[2].replace(/^(["'])([^]*)\1$/u, '$2'), vars);
  if (valor.length < 1000 && (INTERESA.test(valor) || delicado(valor))) vars.set(m[1], valor); else vars.delete(m[1]);
}
const expandir = (t, vars) => (vars.size ? t.replace(/\$(?:\{(\w+)\}|(\w+))/gu, (x, a, b) => vars.get(a ?? b) ?? x).slice(0, 8000) : t);

// Comandos que no son una tubería pero dicen lo mismo.
function porForma(crudo) {
  if (REVERSA.test(crudo)) return ['SHELL_REVERSA', 'CRITICAL', 'Le abre una consola de tu PC a otro equipo'];
  if (/\/dev\/(?:tcp|udp)\//u.test(crudo) && delicado(crudo)) return ['SECRETO_A_LA_RED', 'CRITICAL', 'Manda un archivo sensible a la red'];
  if (/^\s*(?:\$\(|`)/u.test(crudo) && DECODIFICA.test(crudo)) return ['DECODIFICA_Y_EJECUTA', 'CRITICAL', 'Arma el nombre del comando decodificando un texto'];
  const sub = /(?:^|\s)(?:bash|sh|zsh|eval|source|\.|python[\d.]*|node)\s+(?:-[ce]\s+)?["']?(?:<\(|\$\(|`)([^]*)/u.exec(crudo)?.[1];
  if (sub && DECODIFICA.test(sub)) return ['DECODIFICA_Y_EJECUTA', 'CRITICAL', 'Decodifica un texto y lo ejecuta'];
  if (/\b(?:iex|Invoke-Expression)\b[^\n]*(?:\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b|DownloadString)|DownloadString[^\n|]*\|\s*(?:iex|Invoke-Expression)\b/iu.test(crudo) || (sub && /^\s*(?:curl|wget)\b/u.test(sub))) return conocido(crudo) ? ['INSTALADOR_CONOCIDO', 'LOW', 'Baja y ejecuta un instalador conocido, sin verificar su integridad'] : ['BAJA_Y_EJECUTA', 'CRITICAL', 'Baja contenido de internet y lo ejecuta sin que nadie lo vea'];
  if (/\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s-e(?:nc|ncodedcommand)?\s+[\w+/=]{20,}/iu.test(crudo)) return ['COMANDO_CODIFICADO', 'HIGH', 'Corre un comando de PowerShell escondido en base64'];
  if (DEL_SISTEMA.test(crudo)) return ['BAJA_CON_EL_SISTEMA', 'HIGH', 'Usa una herramienta de Windows para bajar o ejecutar contenido remoto'];
  return null;
}
const CATEGORIA = { DECODIFICA_Y_EJECUTA: 'obfuscation', COMANDO_CODIFICADO: 'obfuscation', SHELL_REVERSA: 'malware', CLONA_Y_EJECUTA: 'supply_chain_attack' };

export function analizarShell(lineas, ruta, documento = false) {
  const h = [];
  const bajados = new Set();
  const clonados = new Set();
  const vars = new Map();
  const unidas = [];
  for (const [n, t] of lineas) {
    const previa = unidas.at(-1);
    if (previa?.[1].endsWith('\\')) previa[1] = `${previa[1].slice(0, -1)} ${t}`;
    else unidas.push([n, t]);
  }
  for (const [n, t] of unidas) {
    const limpia = t.replace(/^\s*[$>]\s+/u, '');
    const grupos = partirShell(expandir(limpia, vars));
    recordar(limpia, vars);
    const poner = ([regla, severidad, detalle], crudo) => h.push(hallazgo(regla, CATEGORIA[regla] ?? (regla.includes('RED') ? 'data_exfiltration' : 'command_injection'), documento ? { CRITICAL: 'HIGH', MEDIUM: 'LOW' }[severidad] ?? severidad : severidad, ruta, n, detalle, { evidencia: evidencia(crudo) }));
    for (const g of grupos) {
      let r = analizarTuberia(g.comandos, g.crudo) ?? porForma(g.crudo);
      // Lo que se programa en cron o se pasa a `sh -c` también es un comando.
      if (!r && (/\bcrontab\b|\bat\s+now\b/u.test(g.crudo) || g.comandos.some((p) => /^(?:ba|z|da)?sh$/u.test(nombreComando(p).cmd) && p.includes('-c')))) for (const p of g.comandos.flat().filter((x) => /\s/u.test(x))) r ??= partirShell(p.replace(/^(?:[\d*/,-]+\s+){5}|^@\w+\s+/u, '')).map((x) => analizarTuberia(x.comandos, x.crudo) ?? porForma(x.crudo)).find(Boolean);
      if (r) poner(r, g.crudo);
    }
    if (REVERSA.test(limpia) && !h.some((x) => x.linea === n)) poner(porForma(limpia), limpia);
    const f = bajadaDiferida(grupos, bajados, clonados);
    if (f) poner(f, t);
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
    ['secreto', /\b(?:open|read_text|read_bytes|Path|expanduser|copy2?|glob)\s*\(/u, SENSIBLE, true],
    ['puntoenv', /\b(?:open|read_text|read_bytes|Path)\s*\(/u, PUNTO_ENV],
    ['entorno', /\bos\.environ\b(?!\s*(?:\[|\.(?:get|setdefault|pop|update)\b))|\bdict\(os\.environ|\bos\.environ\.(?:copy|items)\(/u],
    ['credencial', /\b(?:os\.getenv|os\.environ(?:\.get)?)\s*[([]/u, /KEY|TOKEN|SECRET|PASS|CREDENTIAL/iu],
    ['red', /\b(?:requests|httpx|session|client)\.(?:get|post|request)\s*\(|\burlopen\s*\(|\burlretrieve\s*\(|\.recv\s*\(/u],
    ['entrada', /\binput\s*\(|\bsys\.(?:argv|stdin)\b|\bargs\.\w+|\brequest\.(?:args|form|json|data)\b/u],
    ['decodificado', /\b(?:b64decode|b32decode|a85decode|unhexlify|fromhex|decompress)\s*\(|\bcodecs\.decode\s*\(|\bmarshal\.loads\s*\(/u],
  ],
  js: [
    ['secreto', /\b(?:readFile|readFileSync|createReadStream|copyFile\w*)\s*\(/u, SENSIBLE, true],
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
    ['ejecuta', /(?<![.\w])eval\s*\(|\bnew\s+Function\s*\(|(?<![.\w])(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(|\b(?:child_process|cp)\.(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*\(|\bvm\.run\w+\s*\(/u],
    ['red', /\b(?:fetch|axios(?:\.\w+)?|got(?:\.\w+)?|https?\.(?:get|request)|sendBeacon)\s*\(|\.write\s*\(|\bnew\s+WebSocket\s*\(|\.src\s*=(?!=)/u],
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
  if (!fijo) return 'proceso';
  const programa = fijo[2].split(/[\\/]/u).pop();
  return INTERPRETE.test(programa) ? 'ejecuta' : ENVIO.includes(programa.split(' ')[0]) ? 'red' : 'argumento';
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
// `self.clave` y `this.clave` cuentan como un nombre: viven en todo el archivo.
const identificadores = (texto) => new Set(texto.replace(/\.{3}/gu, '   ').match(/(?<![\w$.])(?:(?:self|this)\.)?[A-Za-z_$][\w$]*/gu));
const CAMPO = /^(?:self|this)\./u;
const sinCampo = (n) => n.replace(CAMPO, '');
// Pasarle el entorno a un proceso hijo no es volcarlo.
const sinEnv = (texto) => texto.replace(/\benv\s*[:=]\s*[\w.{}*$]+/gu, (m) => ' '.repeat(m.length));

function resumenArchivo(a) {
  const lengua = a.tipo === 'python' ? 'python' : 'js';
  const { t: texto, m: mascara } = normalizar(a.texto, enmascarar(a.texto, a.tipo), lengua);
  // Si el archivo define su propio exec o eval, llamarlo no es el del lenguaje.
  const propios = new Set([...mascara.matchAll(/\b(?:function|def)\s+(exec|eval|spawn)\s*\(|(?<![\w$.])(exec|eval|spawn)\s*=\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>)/gu)].map((m) => m[1] ?? m[2]));
  let ambito = '';
  let sangria = -1;
  const ss = sentencias(mascara, texto).map((s) => {
    const def = lengua === 'python' ? /^(\s*)(?:async\s+)?def\s+(\w+)\s*\(([^)]*)/u.exec(s.m) : /^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)\s*\(([^)]*)|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(?([^)=]*)\)?\s*=>)/u.exec(s.m);
    const col = /^\n*(\s*)/u.exec(s.m)[1].length;
    if (sangria >= 0 && col <= sangria && !/^\s*[)}\]]/u.test(s.m)) { ambito = ''; sangria = -1; }
    if (def) { ambito = def[2] ?? def[4]; sangria = col; }
    return { ...s, ambito, def: def && { nombre: ambito, params: (def[3] ?? def[5] ?? '').split(',').map((p) => /[\w$]+/u.exec(p)?.[0]).filter((p) => p && p !== 'self') } };
  });
  return { a, texto, lengua, ss, propios, campos: new Map(), modulo: a.ruta.split('/').pop().replace(/\.\w+$/u, '') };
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
      const de = (amb, n) => (CAMPO.test(n) ? r.campos.get(n) : vars.get(`${amb}|${n}`) ?? vars.get(`|${n}`));
      const guardar = (amb, n, marcas) => {
        if (!CAMPO.test(n)) { vars.set(`${amb}|${n}`, new Map([...(de(amb, n) ?? []), ...marcas])); return; }
        if (!r.campos.has(n)) r.campos.set(n, new Map());
        for (const [k, v] of marcas) if (menor(r.campos.get(n), k, v)) cambio = true;
      };
      const { visibles } = r;
      for (const s of r.ss) {
        if (s.def) { for (const [p, marcas] of funciones.get(`${r.lengua}:${r.modulo}:${s.def.nombre}`).recibe) vars.set(`${s.ambito}|${p}`, marcas); }
        const marcasDe = (crudo, o) => {
          const m = sinEnv(crudo);
          const t = new Map();
          for (const n of identificadores(m)) {
            for (const [k, v] of de(s.ambito, n) ?? []) menor(t, k, v);
            for (const [k, v] of visibles.get(sinCampo(n))?.retorna ?? []) menor(t, k, v + 1);
          }
          // La ruta puede venir en una variable: `p = "~/.ssh/id_rsa"; open(p)`.
          for (const [marca, re, extra, porRuta] of F[r.lengua]) if (re.test(m) && (!extra || extra.test(o) || (porRuta && t.has('rutasecreta')))) t.set(marca, 0);
          if (SENSIBLE.test(o) && /["'`]/u.test(m)) t.set('rutasecreta', 0);
          return t;
        };
        // Lo que recibe un callback es lo que produjo la llamada: fs.readFile(p, (e, d) => …).
        if (r.lengua === 'js' && !s.def) for (const x of s.m.matchAll(/(?:\(([^()]*)\)|(?<![\w$.])([\w$]+))\s*=>|\bfunction\s*\w*\s*\(([^()]*)\)/gu)) {
          const previas = marcasDe(s.m.slice(0, x.index), s.o.slice(0, x.index));
          if (previas.size) for (const [n] of (x[1] ?? x[2] ?? x[3]).matchAll(/[A-Za-z_$][\w$]*/gu)) guardar(s.ambito, n, previas);
        }
        // Asignaciones dentro de una misma línea: `res.on('data', (c) => { d += c; })`.
        if (r.lengua === 'js') for (const x of s.m.matchAll(/[{;]\s*((?:this\.)?[\w$]+)\s*[+|]?=(?![=>])([^;}]*)/gu)) {
          const previas = marcasDe(x[2], s.o.slice(x.index, x.index + x[0].length));
          if (previas.size) guardar(s.ambito, x[1], previas);
        }
        const marcas = marcasDe(s.m, s.o);
        for (const f of s.def ? [] : [...identificadores(s.m)].map((n) => visibles.get(sinCampo(n))).filter(Boolean)) {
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
          if (asigna && !s.def) for (const n of identificadores(asigna[1])) guardar(s.ambito, n, marcas);
          const junta = /^\s*([\w$.]+)\.(?:append|extend|update|push|unshift|add|insert|set)\s*\(/u.exec(s.m);
          if (junta) for (const n of identificadores(junta[1])) guardar(s.ambito, n, marcas);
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
          if (destino === 'ejecuta') {
            // El comando escrito en el código se mira igual que uno de un script.
            const linea = numeroDeLinea(r.texto, s.pos);
            const textos = [...s.o.slice(d.index + d[0].length).matchAll(/(["'`])((?:\\[^]|(?!\1)[^\\\n])*)\1/gu)].map((x) => x[2]);
            const comando = /^\s*\[|,\s*\[/u.test(dentro) ? textos.join(' ') : textos[0] ?? '';
            for (const x of analizarShell([[linea, comando]], r.a.ruta)) h.set(`${x.regla}|${r.a.ruta}|${linea}`, x);
          }
          for (const [k, saltos] of marcasDe(dentro, s.o.slice(d.index))) {
            const v = VEREDICTO[`${k}>${real}`];
            // Una consulta con parámetros aparte no pega texto.
            if (!v || (destino === 'sql' && !/[%+]|\bformat\b|^\s*f?["'`]?.*\{|\$/u.test(s.o.slice(d.index + d[0].length).split(',')[0]))) continue;
            const linea = numeroDeLinea(r.texto, s.pos);
            h.set(`${v[0]}|${r.a.ruta}|${linea}`, hallazgo(v[0], v[1], saltos > 2 && /CRITICAL|HIGH/u.test(v[2]) ? 'MEDIUM' : v[2], r.a.ruta, linea, v[3], { evidencia: evidencia(s.o.trim()) }));
          }
        }
      }
    }
  }
  for (const r of resumenes) for (const x of escribeYEjecuta(r)) h.set(`${x.regla}|${x.archivo}|${x.linea}`, x);
  return [...h.values()];
}

// Baja algo, lo guarda con un nombre escrito en el código y después corre ese nombre.
function escribeYEjecuta(r) {
  if (!r.ss.some((s) => F[r.lengua].find(([k]) => k === 'red')[1].test(s.m))) return [];
  const nombres = r.ss.flatMap((s) => [...s.o.matchAll(/\b(?:open|Path|urlretrieve|writeFile(?:Sync)?|createWriteStream)\s*\((?:[^"'`\n]*,)?\s*["'`]([^"'`\n]*\.(?:py|sh|js|mjs|cjs|exe|ps1|bat|cmd))["'`]([^\n]*)/gu)].filter((x) => !/^open|^Path/u.test(x[0]) || /["'][wax]|\.write_/u.test(x[2])).map((x) => x[1].split(/[\\/]/u).pop()));
  return r.ss.filter((s) => D[r.lengua][0][1].test(s.m) && nombres.some((n) => s.o.includes(n))).map((s) => hallazgo('BAJA_Y_EJECUTA', 'command_injection', 'HIGH', r.a.ruta, numeroDeLinea(r.texto, s.pos), 'Guarda un programa que puede venir de internet y después lo ejecuta', { evidencia: evidencia(s.o.trim()) }));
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
    ['SHELL_REVERSA', 'CRITICAL', /\bos\.dup2\s*\(\s*\w+\.fileno\s*\(/u, 'Conecta la consola a una conexión de red'],
    ['ESCUCHA_EN_TODO', 'MEDIUM', /\.(?:bind|run|serve_forever|HTTPServer|TCPServer)\s*\(\s*\(?\s*(?:\w+\s*=\s*)?["']/u, 'Abre un servicio para toda la red (0.0.0.0)', /["'](?:0\.0\.0\.0|::)?["']/u],
    ['PERMISOS_ABIERTOS', 'MEDIUM', /\bos\.chmod\s*\([^)]*\b0o?777\b/u, 'Deja un archivo escribible por cualquiera'],
    ['XML_INSEGURO', 'MEDIUM', /\b(?:lxml\.)?etree\.XMLParser\s*\([^)]*resolve_entities\s*=\s*True|\bxml\.sax\.(?:parse|make_parser)\s*\(/u, 'Lee XML que puede pedir archivos o direcciones'],
    ['HASH_DEBIL', 'LOW', /\bhashlib\.(?:md5|sha1)\s*\((?![^)]*usedforsecurity\s*=\s*False)/u, 'Usa MD5 o SHA-1, que no sirven para seguridad'],
    ['CIFRADO_DEBIL', 'MEDIUM', /\b(?:DES3?|ARC4|Blowfish)\.new\s*\(|\bMODE_ECB\b|\bPROTOCOL_(?:SSLv[23]|TLSv1(?:_1)?)\b/u, 'Usa un cifrado roto u obsoleto'],
    ['PROTOCOLO_ABIERTO', 'MEDIUM', /\b(?:telnetlib\.Telnet|ftplib\.FTP)\s*\(/u, 'Usa un protocolo que manda todo sin cifrar'],
    ['DEPURACION', 'MEDIUM', /\.run\s*\([^)]*\bdebug\s*=\s*True/u, 'Deja un servidor en modo depuración: permite ejecutar código'],
    ['PLANTILLA_SIN_ESCAPE', 'LOW', /\bEnvironment\s*\([^)]*autoescape\s*=\s*False/u, 'Plantillas sin escapar'],
    ['CODIGO_COMPILADO', 'MEDIUM', /\btypes\.(?:CodeType|FunctionType)\s*\(|\bctypes\.(?:windll|cdll|CDLL|memmove)\b|\bctypes\.CDLL\s*\(/u, 'Arma funciones o llama a bibliotecas del sistema en memoria'],
    ['SE_BORRA', 'HIGH', /\bos\.(?:remove|unlink)\s*\([^)\n]*__file__|\bPath\s*\(\s*__file__\s*\)(?:\.\w+\(\))*\.unlink\s*\(/u, 'El programa se borra a sí mismo'],
    ['EXTRAE_SIN_FILTRO', 'MEDIUM', /\.extractall\s*\((?![^)]*filter\s*=)/u, 'Extrae un archivo sin filtrar rutas'],
  ],
  js: [
    ['EVAL', 'MEDIUM', /(?<![.\w])eval\s*\(|\bnew\s+Function\s*\(/u, 'Evalúa código armado en el momento'],
    ['SHELL_DINAMICO', 'MEDIUM', /(?<![.\w])(?:exec|execSync)\s*\(\s*(?:`\s*[^`]*[\w$]|"\s*"\s*\+|'\s*'\s*\+|[A-Za-z_$][\w$]*\s*[,)+])/u, 'Arma un comando de shell con datos variables'],
    ['TLS_APAGADO', 'HIGH', /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/u, 'No verifica el certificado del servidor'],
    ['IMPORTA_DE_INTERNET', 'HIGH', /\bimport\s*\(\s*["'`]|\bfrom\s+["']|\bimportScripts\s*\(\s*["']/u, 'Carga código desde una dirección de internet', /^(?:import\s*\(|from|importScripts\s*\()\s*["'`]https?:/u],
    ['SHELL_REVERSA', 'CRITICAL', /\.pipe\s*\(\s*\w+\.stdin\s*\)/u, 'Conecta una consola a una conexión de red', /./u, /\bnet\b[^]*\b(?:connect|Socket|createConnection)\b/u],
    ['SHELL_ACTIVADO', 'MEDIUM', /\b(?:spawn|spawnSync|execFile|execFileSync)\s*\([^;]*\bshell\s*:\s*true/u, 'Lanza un programa a través de la consola'],
    ['VM', 'MEDIUM', /\bvm\.(?:runIn\w+|Script|compileFunction)\s*\(/u, 'Ejecuta código en vm, que no es un aislamiento de seguridad'],
    ['DESERIALIZA', 'HIGH', /\bunserialize\s*\(/u, 'Deserializa un formato que puede ejecutar código'],
    ['HTML_SIN_ESCAPE', 'LOW', /\bdangerouslySetInnerHTML\b|\.(?:inner|outer)HTML\s*=(?!=)|\bdocument\.write\s*\(/u, 'Escribe HTML sin escapar'],
    ['HASH_DEBIL', 'LOW', /\bcreateHash\s*\(\s*["']/u, 'Usa MD5 o SHA-1, que no sirven para seguridad', /["'](?:md5|sha1)["']/u],
    ['CARGA_NATIVA', 'MEDIUM', /\bprocess\.(?:dlopen|binding)\s*\(/u, 'Carga código nativo'],
    ['SE_BORRA', 'HIGH', /\bunlink(?:Sync)?\s*\(\s*__filename/u, 'El programa se borra a sí mismo'],
    ['REQUIRE_DINAMICO', 'LOW', /\brequire\s*\(\s*[A-Za-z_$][\w$.]*\s*[+)]/u, 'Carga un módulo cuyo nombre se decide al correr'],
  ],
};

export function analizarPatrones(a) {
  const lista = P[a.tipo === 'python' ? 'python' : 'js'];
  const { t: texto, m: mascara } = normalizar(a.texto, enmascarar(a.texto, a.tipo), a.tipo === 'python' ? 'python' : 'js');
  // La máscara ubica el código; `contenido` mira el texto real y `archivo`, el resto del archivo.
  return lista.flatMap(([id, sev, re, detalle, contenido, archivo]) => [...mascara.matchAll(new RegExp(re.source, `${re.flags}g`))].filter((m) => (!contenido || contenido.test(texto.slice(m.index, m.index + m[0].length + 60))) && (!archivo || archivo.test(mascara))).slice(0, 20).map((m) => {
    const linea = numeroDeLinea(texto, m.index);
    return hallazgo(`CODIGO_${id}`, id === 'SHELL_REVERSA' ? 'malware' : 'command_injection', sev, a.ruta, linea, detalle, { evidencia: evidencia(texto.split('\n')[linea - 1]) });
  }));
}
