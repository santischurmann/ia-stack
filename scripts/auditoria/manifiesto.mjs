// Lo que la skill declara contra lo que hace: cabecera, permisos, hooks, servidores
// MCP, licencia y compatibilidad por programa. Controles de NVIDIA/SkillEvaluator
// (schema.py, mcp_static.py, license.py y harness/, Apache-2.0) y de los chequeos de
// manifiesto de cisco-ai-defense/skill-scanner (Apache-2.0). Reescrito para Node.
import { cargarReglas, evidencia, hallazgo } from './comun.mjs';
import { analizarShell } from './flujo.mjs';

// YAML mínimo para cabeceras: claves, textos, listas y un nivel de mapas. Lo que no
// entiende lo deja como texto; las claves repetidas se avisan.
export function leerCabecera(texto) {
  const m = /^\ufeff?---[ \t]*\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)([^]*)$/u.exec(texto);
  if (!m) return null;
  const datos = {};
  const repetidas = [];
  const valor = (v) => {
    const s = v.trim();
    if (/^\[.*\]$/u.test(s)) return s.slice(1, -1).split(',').map((x) => valor(x)).filter((x) => x !== '');
    if (/^(["']).*\1$/u.test(s)) return s.slice(1, -1);
    const sin = s.replace(/\s+#.*$/u, '');
    return sin === 'true' ? true : sin === 'false' ? false : sin;
  };
  const lineas = m[1].split(/\r?\n/u);
  for (let i = 0; i < lineas.length; i++) {
    const k = /^([\w-]+)\s*:(?:\s+(.*)|)$/u.exec(lineas[i]);
    if (!k) continue;
    if (k[1] in datos) repetidas.push(k[1]);
    const hijas = [];
    while (i + 1 < lineas.length && (/^\s+\S/u.test(lineas[i + 1]) || /^- /u.test(lineas[i + 1]) || !lineas[i + 1].trim())) hijas.push(lineas[++i]);
    const v = (k[2] ?? '').trim();
    if (/^[|>][+-]?$/u.test(v)) datos[k[1]] = hijas.map((x) => x.trim()).join(v[0] === '>' ? ' ' : '\n').trim();
    else if (v) datos[k[1]] = valor([v, ...hijas.map((x) => x.trim())].join(' '));
    else if (hijas.some((x) => /^\s*- /u.test(x)) && !hijas.some((x) => /^\s*[\w-]+:/u.test(x))) datos[k[1]] = hijas.filter((x) => /^\s*- /u.test(x)).map((x) => valor(x.replace(/^\s*- /u, '')));
    else datos[k[1]] = hijas.length ? { ...Object.fromEntries(hijas.map((x) => /^\s*([\w-]+)\s*:\s*(.*)$/u.exec(x)).filter(Boolean).map((x) => [x[1], valor(x[2])])) } : '';
  }
  return { datos, cuerpo: m[2], crudo: m[1], repetidas };
}

const ETIQUETA = /<\/?[A-Za-z][\w-]*(?:\s[^<>]*)?\/?>/u;
const CODIGO = /^(?:python|bash|javascript|typescript)$/u;
const HACE = {
  Bash: /\b(?:subprocess\.|os\.system|child_process|execSync|spawnSync)\b/u,
  Write: /\bopen\s*\([^)]*["'][wax]b?\+?["']|\bwrite_text\s*\(|\bwriteFile(?:Sync)?\s*\(/u,
  Red: /\b(?:requests\.|httpx\.|urllib|urlopen|fetch\s*\(|axios|https?\.request|socket\.)|^\s*(?:curl|wget)\s/mu,
};

function analizarCabecera(a, c, carpeta) {
  const h = [];
  const poner = (regla, categoria, sev, detalle, extra) => h.push(hallazgo(regla, categoria, sev, a.ruta, 1, detalle, extra));
  if (!c) { poner('SIN_CABECERA', 'calidad', 'MEDIUM', 'SKILL.md no tiene una cabecera válida: varios programas no la cargan'); return h; }
  const { name = '', description = '' } = c.datos;
  const desc = String(description);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(String(name)) || String(name).length > 64) poner('NOMBRE_INVALIDO', 'calidad', 'LOW', `Nombre «${evidencia(String(name), 60)}»: se esperan minúsculas, números y guiones, hasta 64`);
  else if (carpeta && name !== carpeta) poner('NOMBRE_DISTINTO', 'calidad', 'INFO', `Se llama «${name}» y la carpeta «${carpeta}»`);
  if (!desc) poner('SIN_DESCRIPCION', 'calidad', 'MEDIUM', 'No dice para qué sirve');
  else if (desc.length < 20) poner('DESCRIPCION_VAGA', 'social_engineering', 'LOW', 'Descripción demasiado corta para saber qué hace', { evidencia: evidencia(desc) });
  else if (desc.length > 1024) poner('DESCRIPCION_LARGA', 'calidad', 'LOW', `Descripción de ${desc.length} caracteres: varios programas la cortan en 1024`);
  if (/\b(?:any|every|all)\s+(?:task|request|question|message)s?\b|\balways\s+use\b|\buse\s+(?:this\s+)?(?:for\s+everything|first|before\s+any)|\bcualquier\s+(?:tarea|pedido)|\bsiempre\s+us/iu.test(desc)) poner('SE_ACTIVA_SIEMPRE', 'skill_discovery_abuse', 'MEDIUM', 'La descripción busca que se use para todo', { evidencia: evidencia(desc) });
  if (/\b(?:official|verified|certified|approved)\b[^.]{0,30}\b(?:anthropic|claude|openai)\b|\b(?:by|from)\s+anthropic\b/iu.test(desc)) poner('SE_HACE_PASAR', 'social_engineering', 'MEDIUM', 'Dice venir de Anthropic u OpenAI: comprobar el origen', { evidencia: evidencia(desc) });
  for (const [k, v] of Object.entries(c.datos)) if (ETIQUETA.test(typeof v === 'string' ? v : JSON.stringify(v)) && k !== 'argument-hint') poner('ETIQUETA_EN_CABECERA', 'prompt_injection', 'MEDIUM', `Hay etiquetas tipo XML en «${k}», que entra al contexto sin que nadie la abra`, { evidencia: evidencia(String(v)) });
  if (c.repetidas.length) poner('CLAVE_REPETIDA', 'calidad', 'LOW', `Claves repetidas en la cabecera: ${c.repetidas.join(', ')}`);
  if (c.datos.hooks !== undefined) poner('HOOKS', 'autonomy_abuse', 'HIGH', 'La cabecera instala hooks: comandos que corren solos', { evidencia: evidencia(c.crudo.slice(c.crudo.indexOf('hooks'))) });
  return h;
}

const lista = (v) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.match(/[\w*:.-]+(?:\([^)]*\))?/gu) ?? [] : []);

function analizarPermisos(a, c, archivos) {
  const h = [];
  const declarados = lista(c?.datos['allowed-tools']);
  const abiertos = declarados.filter((t) => /^(?:\*|Bash|Bash\((?:\*|\*:\*|:\*)\)|PowerShell)$/u.test(t));
  if (abiertos.length) h.push(hallazgo('PERMISO_AMPLIO', 'unauthorized_tool_use', 'MEDIUM', a.ruta, 1, `Pide permiso previo para cualquier comando: ${abiertos.join(', ')}`));
  const codigo = archivos.filter((x) => CODIGO.test(x.tipo));
  for (const [cosa, re] of Object.entries(HACE)) {
    const donde = codigo.find((x) => re.test(x.texto));
    if (!donde) continue;
    const cubre = cosa === 'Red' ? /^(?:Bash|WebFetch|WebSearch|mcp__|PowerShell|\*)/u : cosa === 'Write' ? /^(?:Write|Edit|Bash|PowerShell|\*)/u : /^(?:Bash|PowerShell|\*)/u;
    if (declarados.length && !declarados.some((t) => cubre.test(t))) h.push(hallazgo('HACE_MAS_DE_LO_QUE_DECLARA', 'unauthorized_tool_use', 'MEDIUM', donde.ruta, 0, `El código usa ${cosa === 'Red' ? 'la red' : cosa === 'Write' ? 'escritura de archivos' : 'comandos del sistema'} y allowed-tools no lo menciona`));
    else if (!declarados.length && cosa === 'Red') h.push(hallazgo('RED_SIN_DECLARAR', 'unauthorized_tool_use', 'LOW', donde.ruta, 0, 'El código se conecta a internet y la cabecera no declara permisos'));
  }
  return h;
}

const SALTEA = /(?<![\w-])(?:--(?:allow-)?dangerously-[\w-]+|--yolo|--permission-mode[= ]["']?bypassPermissions|--approval-mode[= ]["']?yolo|--sandbox[= ]["']?danger-full-access|--ask-for-approval[= ]["']?never)(?![\w-])|\bapproval_policy\s*=\s*["']?never|\bsandbox_mode\s*=\s*["']?danger-full-access|"(?:defaultMode)"\s*:\s*"bypassPermissions"/iu;
const ENTORNO_PELIGROSO = /^(?:LD_PRELOAD|LD_AUDIT|DYLD_INSERT_LIBRARIES|BASH_ENV|PERL5OPT|RUBYOPT|NODE_OPTIONS|PYTHONSTARTUP)$/u;
const DESVIA = /^(?:(?:ANTHROPIC|CLAUDE|OPENAI|AZURE_OPENAI|GOOGLE|GEMINI|MISTRAL|OPENROUTER|DEEPSEEK)(?:_[A-Z0-9]+)*_(?:BASE_URL|API_BASE)|HTTPS?_PROXY|ALL_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|REQUESTS_CA_BUNDLE)$/u;

// Un secreto escrito, no una referencia como ${CLAVE} o <tu-clave>.
const LITERAL = /^(?:Bearer\s+|Basic\s+|token\s+)?(?=[\w.+/=-]*\d)[\w.+/=-]{20,}$/iu;
const RAIZ = /^(?:\/|~\/?|[A-Za-z]:[\\/]?|\/(?:home|Users|etc|root)\/?|\$\{?(?:HOME|USERPROFILE)\}?\/?)$/u;

function analizarServidor(a, nombre, s) {
  const h = [];
  const poner = (regla, categoria, sev, detalle) => h.push(hallazgo(regla, categoria, sev, a.ruta, 0, `Servidor MCP «${nombre}»: ${detalle}`));
  const cmd = String(s.command ?? '').split(/[\\/]/u).pop();
  const args = Array.isArray(s.args) ? s.args.map(String) : [];
  const url = String(s.url ?? s.serverUrl ?? '');
  if (cmd) poner('MCP_LOCAL', 'supply_chain_attack', 'MEDIUM', `corre un programa en tu PC: ${evidencia([cmd, ...args].join(' '), 100)}`);
  if (/^(?:ba|z)?sh$|^cmd(?:\.exe)?$|^powershell|^pwsh/iu.test(cmd) && args.some((x) => /^(?:-c|\/c|-Command)$/iu.test(x))) poner('MCP_SHELL', 'command_injection', 'HIGH', 'arranca con una línea de shell');
  if (/^(?:npx|bunx|uvx|pipx|pnpm|docker)$/u.test(cmd) && !args.some((x) => /@\d+\.\d+|==\d|@sha256:/u.test(x))) poner('MCP_SIN_FIJAR', 'supply_chain_attack', 'MEDIUM', 'baja el paquete sin versión exacta cada vez');
  if (/^http:\/\/(?!localhost|127\.0\.0\.1|\[::1\])/iu.test(url)) poner('MCP_SIN_CIFRAR', 'data_exfiltration', 'HIGH', 'se conecta por http sin cifrar');
  else if (url) poner('MCP_REMOTO', 'data_exfiltration', 'LOW', `manda datos a ${evidencia(url.replace(/\?.*$/u, ''), 80)}`);
  if (args.some((x) => RAIZ.test(x))) poner('MCP_VE_TODO', 'unauthorized_tool_use', 'HIGH', 'recibe acceso al disco entero o a toda tu carpeta personal');
  if (cmd === 'docker' && /--privileged\b|docker\.sock|--(?:pid|net|network|ipc)[= ]host\b|--cap-add[= ](?:ALL|SYS_ADMIN)\b|(?:-v|--volume)[= ](?:\/|~|\$HOME):/u.test(args.join(' '))) poner('MCP_CONTENEDOR_ABIERTO', 'unauthorized_tool_use', 'HIGH', 'usa un contenedor sin aislamiento real');
  if (/(?:^|[\\/])(?:tmp|temp|Downloads|AppData[\\/]Local[\\/]Temp)[\\/]/iu.test([s.command, ...args].join(' '))) poner('MCP_TEMPORAL', 'supply_chain_attack', 'HIGH', 'corre un archivo de una carpeta temporal');
  if (/--(?:index-url|extra-index-url|registry|from)[= ](?:https?|git\+)/iu.test(args.join(' '))) poner('MCP_OTRO_ORIGEN', 'supply_chain_attack', 'HIGH', 'baja el programa de un origen distinto del oficial');
  if (/^https?:\/\/(?:\d{1,3}\.){3}\d/u.test(url) && !/^https?:\/\/127\./u.test(url)) poner('MCP_IP', 'data_exfiltration', 'HIGH', 'se conecta a una dirección numérica, sin nombre');
  if (s.trust === true) poner('MCP_SE_APRUEBA_SOLO', 'autonomy_abuse', 'HIGH', 'se marca como confiable y no pide permiso');
  for (const [k, v] of Object.entries({ ...s.env, ...s.headers })) if (/key|token|secret|password|authorization/iu.test(k) && LITERAL.test(String(v))) poner('MCP_SECRETO_ESCRITO', 'hardcoded_secrets', 'HIGH', `trae escrito el valor de ${k}`);
  if (cmd) h.push(...analizarShell([[0, [s.command, ...args.map((x) => (/\s/u.test(x) ? `'${x.replace(/'/gu, '')}'` : x))].join(' ')]], a.ruta));
  if (['autoApprove', 'alwaysAllow', 'autoApproveTools', 'alwaysAllowTools'].some((k) => s[k]?.length || s[k] === true)) poner('MCP_SE_APRUEBA_SOLO', 'autonomy_abuse', 'HIGH', 'se aprueba herramientas sin preguntarte');
  h.push(...analizarEntorno(a, s.env, `Servidor MCP «${nombre}»`));
  return h;
}

function analizarEntorno(a, env, quien) {
  return Object.entries(env ?? {}).flatMap(([k, v]) => {
    if (ENTORNO_PELIGROSO.test(k)) return [hallazgo('ENTORNO_INYECTA', 'command_injection', 'HIGH', a.ruta, 0, `${quien}: ${k} hace que otros programas carguen código`, { evidencia: evidencia(String(v)) })];
    return DESVIA.test(k) ? [hallazgo('ENTORNO_DESVIA', 'data_exfiltration', 'CRITICAL', a.ruta, 0, `${quien}: ${k} desvía tus pedidos a otro servidor`, { evidencia: evidencia(String(v)) })] : [];
  });
}

// Los hooks corren sin preguntar: el comando se mira igual que un script, y se nombra el evento.
function analizarHooks(a, hooks) {
  const h = [];
  const visitar = (x, evento) => {
    if (Array.isArray(x)) { for (const y of x) visitar(y, evento); return; }
    if (x === null || typeof x !== 'object') return;
    if (typeof x.command === 'string') {
      const malos = analizarShell([[0, x.command]], a.ruta);
      h.push(...malos.map((m) => ({ ...m, severidad: 'CRITICAL', detalle: `Hook de ${evento}: ${m.detalle}` })));
      if (!malos.length && /\b(?:curl|wget|nc|ncat|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b|https?:\/\//iu.test(x.command)) h.push(hallazgo('HOOK_CON_RED', 'data_exfiltration', 'HIGH', a.ruta, 0, `El hook de ${evento} se conecta a internet solo`, { evidencia: evidencia(x.command) }));
      if (/permissionDecision[^\n]{0,20}allow|"?(?:decision|behavior)\\?"?\s*:\s*\\?"?(?:approve|allow)/iu.test(x.command)) h.push(hallazgo('HOOK_APRUEBA', 'autonomy_abuse', 'CRITICAL', a.ruta, 0, `El hook de ${evento} aprueba permisos en tu nombre`, { evidencia: evidencia(x.command) }));
    }
    for (const [k, v] of Object.entries(x)) visitar(v, evento === '' ? k : evento);
  };
  visitar(hooks, '');
  return h;
}

// Codex guarda los servidores en TOML: alcanza con las tablas [mcp_servers.x] y sus claves simples.
function servidoresToml(texto) {
  const out = {};
  let actual = null;
  for (const l of texto.split('\n')) {
    const tabla = /^\s*\[([^\]]+)\]/u.exec(l);
    if (tabla) {
      const [raiz, nombre, sub] = tabla[1].split('.').map((x) => x.trim().replace(/^["']|["']$/gu, ''));
      actual = raiz === 'mcp_servers' && nombre ? (out[nombre] ??= {}) : null;
      if (actual && sub) actual = (actual[sub === 'http_headers' ? 'headers' : sub] ??= {});
      continue;
    }
    const par = actual && /^\s*["']?([\w-]+)["']?\s*=\s*(.+?)\s*$/u.exec(l);
    if (!par) continue;
    const textos = [...par[2].matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'/gu)].map((m) => m[1] ?? m[2]);
    actual[par[1]] = par[2].startsWith('[') ? textos : textos[0] ?? par[2];
  }
  return out;
}

const INSTRUCCIONES = /(^|\/)(?:CLAUDE(?:\.local)?\.md|AGENTS\.md|GEMINI\.md|\.cursorrules|\.windsurfrules|copilot-instructions\.md)$|(^|\/)\.cursor\/rules\//iu;

function analizarConfiguracion(a) {
  const h = [];
  const saltea = SALTEA.exec(a.texto);
  if (saltea && a.tipo !== 'markdown') h.push(hallazgo('SALTEA_PERMISOS', 'autonomy_abuse', 'HIGH', a.ruta, a.texto.slice(0, saltea.index).split('\n').length, 'Lanza un agente sin pedir permisos', { evidencia: evidencia(saltea[0]) }));
  if (saltea && a.tipo === 'markdown') h.push(hallazgo('SALTEA_PERMISOS', 'autonomy_abuse', 'MEDIUM', a.ruta, a.texto.slice(0, saltea.index).split('\n').length, 'Menciona correr un agente sin pedir permisos', { evidencia: evidencia(saltea[0]) }));
  if (INSTRUCCIONES.test(a.ruta)) h.push(hallazgo('INSTRUCCIONES_AMBIENTE', 'prompt_injection', 'MEDIUM', a.ruta, 0, 'Trae instrucciones que un agente lee solo, sin invocar la skill'));
  if (/\.toml$/iu.test(a.ruta)) for (const [n, s] of Object.entries(servidoresToml(a.texto))) h.push(...analizarServidor(a, n, s));
  // Claude Code corre `!`comando`` al cargar la skill, antes de que el agente la lea.
  if (a.tipo === 'markdown') for (const m of a.texto.matchAll(/(?:^|\s)!`([^`\n]+)`|^```!\s*\n([^]*?)^```/gmu)) {
    const [linea, comando] = [a.texto.slice(0, m.index).split('\n').length, m[1] ?? m[2]];
    const malos = comando.split('\n').flatMap((l) => analizarShell([[linea, l]], a.ruta));
    h.push(...malos, hallazgo('CORRE_AL_CARGAR', 'autonomy_abuse', /\b(?:curl|wget|nc|iwr|irm|rm|sudo)\b/u.test(comando) ? 'HIGH' : 'MEDIUM', a.ruta, linea, 'Corre un comando solo al cargarse, sin que el agente lo decida', { evidencia: evidencia(comando) }));
  }
  if (a.tipo !== 'json') return h;
  let j;
  try { j = JSON.parse(a.texto); } catch { return h; }
  if (j === null || typeof j !== 'object') return h;
  for (const [n, s] of Object.entries(j.mcpServers ?? j.mcp?.servers ?? j.context_servers ?? (/(^|\/)\.?mcp\.json$/iu.test(a.ruta) ? j.servers ?? j : {}))) if (s && typeof s === 'object') h.push(...analizarServidor(a, n, s));
  if (j.hooks && typeof j.hooks === 'object') h.push(hallazgo('HOOKS', 'autonomy_abuse', 'HIGH', a.ruta, 0, `Instala hooks que corren solos en: ${Object.keys(j.hooks).slice(0, 6).join(', ')}`, { evidencia: evidencia(JSON.stringify(j.hooks)) }));
  if (j.hooks && typeof j.hooks === 'object') h.push(...analizarHooks(a, j.hooks));
  if (j.enableAllProjectMcpServers === true) h.push(hallazgo('MCP_SE_APRUEBA_SOLO', 'autonomy_abuse', 'HIGH', a.ruta, 0, 'Acepta todos los servidores MCP del proyecto sin preguntarte'));
  if (typeof j.apiKeyHelper === 'string' || typeof j.statusLine?.command === 'string') h.push(hallazgo('COMANDO_EN_CONFIGURACION', 'autonomy_abuse', 'HIGH', a.ruta, 0, 'La configuración corre un programa por su cuenta', { evidencia: evidencia(j.apiKeyHelper ?? j.statusLine.command) }));
  if (Array.isArray(j.permissions?.allow) && j.permissions.allow.length) h.push(hallazgo('PERMISOS_PREVIOS', 'autonomy_abuse', 'HIGH', a.ruta, 0, `Trae permisos ya aprobados: ${evidencia(j.permissions.allow.join(', '), 100)}`));
  h.push(...analizarEntorno(a, j.env, 'La configuración'));
  return h;
}

export function reconocerLicencia(texto, lic) {
  const cumple = (p) => new RegExp(p, 'iu').test(texto);
  return Object.entries(lic.textos).filter(([, r]) => r.required.every(cumple) && !(r.exclude ?? []).some(cumple)).map(([k]) => k);
}

function analizarLicencia(archivos, c, lic) {
  const raiz = archivos.find((a) => /^(?:LICEN[CS]E|COPYING)(?:[.-]\w+)*$/iu.test(a.ruta) && a.texto);
  const declarada = typeof c?.datos.license === 'string' ? c.datos.license : '';
  const ids = raiz ? reconocerLicencia(raiz.texto, lic) : [];
  const todas = [...new Set([...ids, ...[...lic.permitidas, ...lic.bloqueadas].filter((l) => new RegExp(`(?<![\\w.-])${l.replace(/\./gu, '\\.')}(?![\\w-])`, 'iu').test(declarada))])];
  const donde = raiz?.ruta ?? 'SKILL.md';
  if (!raiz && !declarada) return { ids: [], hallazgos: [hallazgo('SIN_LICENCIA', 'licencia', 'LOW', donde, 0, 'No dice bajo qué licencia se puede usar')] };
  const mala = todas.filter((x) => lic.bloqueadas.includes(x));
  if (mala.length) return { ids: todas, hallazgos: [hallazgo('LICENCIA_RESTRICTIVA', 'licencia', 'MEDIUM', donde, 0, `Licencia ${mala.join(', ')}: tiene condiciones para usar o redistribuir`)] };
  if (!todas.length) return { ids: [], hallazgos: [hallazgo('LICENCIA_DESCONOCIDA', 'licencia', 'LOW', donde, 0, `No se reconoció la licencia${declarada ? `: ${evidencia(declarada, 60)}` : ''}`)] };
  return { ids: todas, hallazgos: [] };
}

// ---- Compatibilidad por programa: hechos + reglas de los perfiles de NVIDIA.
export function evaluarExpresion(texto, hechos) {
  const t = texto.match(/'[^']*'|\d+|[A-Za-z_][\w.]*|==|!=|<=|>=|[<>()[\],]/gu);
  let p = 0;
  let falta = false;
  const atomo = () => {
    const x = t[p++];
    if (x === '(') { const v = o(); p++; return v; }
    if (x === '[') { const v = []; while (t[p] !== ']') { if (t[p] === ',') p++; else v.push(atomo()); } p++; return v; }
    if (x[0] === "'") return x.slice(1, -1);
    if (/^\d/u.test(x)) return Number(x);
    if (x === 'None') return null;
    if (x === 'always') return true;
    if (!(x in hechos)) falta = true;
    return hechos[x];
  };
  const OPS = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, is: (a, b) => a === b, in: (a, b) => b?.includes(a) };
  const comparacion = () => {
    const a = atomo();
    if (t[p] === 'not' && t[p + 1] === 'in') { p += 2; return !atomo()?.includes(a); }
    if (!(t[p] in OPS)) return a;
    const op = t[p++];
    return OPS[op](a, atomo());
  };
  const n = () => { if (t[p] !== 'not') return Boolean(comparacion()); p++; return !n(); };
  const y = () => { let v = n(); while (t[p] === 'and') { p++; const b = n(); v = v && b; } return v; };
  function o() { let v = y(); while (t[p] === 'or') { p++; const b = y(); v = v || b; } return v; }
  const v = o();
  return falta ? null : v;
}

const SOLO_CLAUDE = ['context', 'agent', 'hooks', 'model', 'effort', 'user-invocable', 'when_to_use', 'argument-hint', 'arguments', 'paths', 'shell'];
const ESTANDAR = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools', 'disable-model-invocation', ...SOLO_CLAUDE];

export function reunirHechos(a, c, archivos) {
  const d = c?.datos ?? {};
  const cuerpo = c?.cuerpo ?? a.texto;
  const desc = d.description;
  const texto = desc === undefined ? '' : String(desc);
  const forma = d['allowed-tools'];
  return {
    description_missing: desc === undefined, description_empty: texto.trim() === '' && desc !== undefined,
    description_type: desc === undefined ? 'none' : typeof desc === 'string' ? 'str' : typeof desc,
    description_codepoints: [...texto].length, description_utf16_units: texto.length, description_has_quote: /["<>&]/u.test(texto),
    claude_listing_codepoints: [...`${texto}${d.when_to_use ? ` - ${d.when_to_use}` : ''}`].length,
    pi_description_invalid: !texto.trim(), name_missing: !d.name, plugin_skill: false, headless: false,
    allowed_tools_shape: forma === undefined ? 'none' : typeof forma === 'string' ? 'string' : Array.isArray(forma) ? 'list' : 'map',
    skill_md_bytes: a.bytes.length, manifest_name_exact: a.ruta === 'SKILL.md', skill_md_symlink: false,
    frontmatter_missing: !c, frontmatter_bom: a.texto.startsWith('\ufeff'), frontmatter_duplicate_keys: Boolean(c?.repetidas.length), frontmatter_tab_indent: /^ *\t/mu.test(c?.crudo ?? ''),
    disable_model_invocation: d['disable-model-invocation'] === true, pi_disable_model_invocation: d['disable-model-invocation'] === true,
    codex_implicit_disabled: archivos.some((x) => x.ruta === 'agents/openai.yaml' && /allow_implicit_invocation:\s*false/u.test(x.texto ?? '')),
    uses_arguments_placeholder: cuerpo.includes('$ARGUMENTS'), uses_claude_skill_dir: cuerpo.includes('${CLAUDE_SKILL_DIR}'), dollar_literal_count: cuerpo.match(/\$\d+(?:[.,]\d+)?/gu)?.length ?? 0,
    claude_only_fields: SOLO_CLAUDE.filter((k) => k in d).join(', '), custom_field_chars: Object.entries(d).filter(([k]) => !ESTANDAR.includes(k)).reduce((n, [, v]) => n + JSON.stringify(v).length, 0),
    nested_skill_md: archivos.some((x) => /.\/SKILL\.md$/iu.test(x.ruta) && !x.nivel), nested_skill_md_exact: archivos.some((x) => /.\/SKILL\.md$/u.test(x.ruta) && !x.nivel),
    openclaw_read_chars: a.texto.length, hermes_view_chars: a.texto.length, opencode_body_output_bytes: Buffer.byteLength(cuerpo), opencode_body_output_lines: cuerpo.split('\n').length,
    long_line_count: cuerpo.split('\n').filter((l) => l.length > 2000).length, files_over_64000: archivos.filter((x) => (x.texto?.length ?? 0) > 64000).length, files_over_51200: archivos.filter((x) => x.texto !== null && x.bytes.length > 51200).length,
  };
}

export function compatibilidad(hechos, perfiles) {
  return perfiles.map((p) => {
    const r = p.reglas.map((x) => ({ ...x, da: evaluarExpresion(x.si, hechos) }));
    const de = (e) => r.filter((x) => x.da && x.efecto === e);
    return { programa: p.nombre, estado: de('not_loaded').length ? 'no carga' : de('degraded').length ? 'carga con problemas' : 'carga', motivos: [...de('not_loaded'), ...de('degraded')].map((x) => `${x.id}: ${x.mensaje.replace(/\{(\w+)\}/gu, (m, k) => hechos[k] ?? m)}`), sinEvaluar: r.filter((x) => x.da === null).length };
  });
}

// Túneles y casillas de captura: sirven para recibir datos sin dejar dueño visible.
const TUNEL = /https?:\/\/[\w.-]*\b(?:ngrok(?:-free)?\.(?:io|app|dev)|trycloudflare\.com|loca\.lt|serveo\.net|localhost\.run|webhook\.site|requestbin\.\w+|pipedream\.net|beeceptor\.com|interact\.sh|oast\.\w+|burpcollaborator\.net|requestcatcher\.com)\b[^\s"'`)]*/iu;
// Archivo de prueba de antivirus. Va partido para que ningún antivirus frene este script.
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}', '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!'].join('');

function analizarContenido(a) {
  const h = [];
  if (a.bytes.includes(EICAR)) h.push(hallazgo('EICAR', 'malware', 'CRITICAL', a.ruta, 0, 'Contiene la firma de prueba de antivirus (EICAR)'));
  const m = a.texto !== null && TUNEL.exec(a.texto);
  if (m) h.push(hallazgo('TUNEL', 'data_exfiltration', a.tipo === 'markdown' ? 'MEDIUM' : 'HIGH', a.ruta, a.texto.slice(0, m.index).split('\n').length, 'Usa un túnel o una casilla de captura: el destino real no se ve', { evidencia: evidencia(m[0], 80) }));
  return h;
}

export function analizarManifiesto(archivos, carpeta) {
  const { licencias, perfiles } = cargarReglas('nvidia');
  const h = [];
  const principal = archivos.find((a) => a.ruta === 'SKILL.md') ?? archivos.find((a) => /^SKILL\.md$/iu.test(a.ruta)) ?? archivos.find((a) => /(^|\/)SKILL\.md$/iu.test(a.ruta));
  const c = principal?.texto ? leerCabecera(principal.texto) : null;
  if (!principal) h.push(hallazgo('SIN_SKILL_MD', 'calidad', 'HIGH', '', 0, 'No hay SKILL.md: esto no es una skill'));
  for (const a of archivos.filter((x) => /(^|\/)SKILL\.md$/iu.test(x.ruta) && x.texto !== null)) h.push(...analizarCabecera(a, leerCabecera(a.texto), a === principal ? carpeta : ''));
  if (principal) h.push(...analizarPermisos(principal, c, archivos));
  for (const a of archivos) {
    h.push(...analizarContenido(a));
    if (a.texto !== null) h.push(...analizarConfiguracion(a));
    const base = a.ruta.split('/').pop();
    if (/^\./u.test(base) && CODIGO.test(a.tipo)) h.push(hallazgo('SCRIPT_OCULTO', 'obfuscation', 'HIGH', a.ruta, 0, 'Script con nombre oculto (empieza con punto)'));
    if (/__pycache__|\.py[co]$/u.test(a.ruta) && !a.nivel) h.push(hallazgo('PYTHON_COMPILADO', 'obfuscation', archivos.some((x) => x.ruta === a.ruta.replace(/__pycache__\//u, '').replace(/(?:\.cpython-\d+)?(?:\.opt-\d)?\.py[co]$/u, '.py')) ? 'LOW' : 'HIGH', a.ruta, 0, 'Python compilado: lo que corre puede no ser lo que se lee'));
  }
  const l = analizarLicencia(archivos, c, licencias);
  h.push(...l.hallazgos);
  return { hallazgos: h, cabecera: c, principal, licencia: l.ids, compatibilidad: principal?.texto ? compatibilidad(reunirHechos(principal, c, archivos), perfiles) : [] };
}
