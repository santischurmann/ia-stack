// salida-corta: el comando corre igual, todo queda en disco y al contexto sólo llega lo que decide.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { ejecutable, main, resumir, tapar } from '../scripts/salida-corta.mjs';

const script = fileURLToPath(new URL('../scripts/salida-corta.mjs', import.meta.url));
const enCarpeta = (f) => { const d = mkdtempSync(join(tmpdir(), 'salida-')); try { return f(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const correr = (d, ...args) => spawnSync(process.execPath, [script, ...args], { cwd: d, encoding: 'utf8' });
const clave = `ghp_${'a1B2c3D4e5'.repeat(4)}`;

test('muestra el error con su traza y el final, y omite el ruido', () => {
  const ruido = Array.from({ length: 200 }, (_, i) => `✔ pasa ${i}`);
  const t = [...ruido.slice(0, 100), 'TypeError: x is undefined', '    at f (a.js:3:1)', '    at g (b.js:9:2)', ...ruido.slice(100), 'pass 200', 'fail 1'].join('\n');
  const r = resumir(t);
  assert.match(r.texto, /TypeError: x is undefined\n {4}at f \(a\.js:3:1\)\n {4}at g/u);
  assert.match(r.texto, /pass 200\nfail 1$/u);
  assert.match(r.texto, /… 100 líneas/u);
  assert.equal(r.total, 205);
  assert.ok(r.texto.length < 400, r.texto);
});

test('los contadores en cero no son errores y las repetidas se juntan', () => {
  const t = ['0 errors, 0 warnings', '# fail 0', ...Array(50).fill('ERROR: conexión rechazada'), ...Array.from({ length: 10 }, (_, i) => `ok ${i}`)].join('\n');
  const r = resumir(t);
  assert.match(r.texto, /ERROR: conexión rechazada {2}×50/u);
  assert.doesNotMatch(r.texto, /0 errors|# fail 0/u);
});

test('respeta el tope, dice que recortó y nunca pierde el final', () => {
  const t = [...Array.from({ length: 500 }, (_, i) => `Error: caso ${i} ${'x'.repeat(400)}`), 'fail 500'].join('\n');
  const r = resumir(t, 1000);
  assert.ok(r.texto.length <= 1100, String(r.texto.length));
  assert.equal(r.recortado, true);
  assert.match(r.texto, /Error: caso 0 /u);
  assert.match(r.texto, /fail 500$/u);
  assert.equal(resumir('').texto, '');
  assert.equal(resumir('hola\n').recortado, false);
});

test('tapa claves en lo que muestra y en lo que guarda, sin colores de terminal', () => {
  assert.equal(tapar(`token ${clave} fin`), 'token [clave tapada] fin');
  assert.equal(tapar('api_key="abcd1234efgh5678"'), 'api_key="[clave tapada]"');
  assert.equal(tapar('DB_PASSWORD=supersecreta99'), 'DB_PASSWORD=[clave tapada]');
  assert.equal(tapar('postgres://ana:clavelarga@host/db'), 'postgres://ana:[clave tapada]@host/db');
  assert.equal(tapar(`-----BEGIN PRIVATE${' '}KEY-----\nMIIE\n-----END PRIVATE${' '}KEY-----`), '[clave tapada]');
  assert.equal(tapar('\u001b[31mrojo\u001b[0m'), 'rojo');
  enCarpeta((d) => {
    const r = correr(d, '--', process.execPath, '-e', `for(let i=0;i<99;i++)console.log(${JSON.stringify(clave)}+i)`);
    assert.doesNotMatch(r.stdout, /ghp_/u);
    const dir = join(d, '.ia-stack', 'salidas');
    for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /ghp_/u);
  });
});

test('conserva el código de salida, guarda todo y no se versiona', () => enCarpeta((d) => {
  const r = correr(d, '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.log('línea '+i);console.error('Error: roto');process.exit(3)");
  assert.equal(r.status, 3);
  assert.match(r.stdout, /^salida 3 · .*100 líneas/u);
  assert.match(r.stdout, /Error: roto/u);
  const ruta = /\.ia-stack\/salidas\/\S+\.txt/u.exec(r.stdout)[0];
  assert.match(readFileSync(join(d, ruta), 'utf8'), /línea 50/u);
  assert.equal(readFileSync(join(d, '.ia-stack', 'salidas', '.gitignore'), 'utf8'), '*\n');
}));

test('si falla sin decir «error», muestra más cola', () => {
  const t = Array.from({ length: 200 }, (_, i) => `paso ${i}`).join('\n');
  assert.match(resumir(t, 2000, true).texto, /^… 170 líneas\npaso 170\n/u);
  assert.match(resumir(t).texto, /^… 194 líneas\npaso 194\n/u);
});

test('una salida corta va entera y sin archivo', () => enCarpeta((d) => {
  const r = correr(d, '--', process.execPath, '-e', "console.log('listo')");
  assert.equal(r.stdout, 'salida 0 · 1 línea\nlisto\n');
  assert.equal(existsSync(join(d, '.ia-stack')), false);
}));

test('guarda las últimas 20 y no borra archivos ajenos', () => enCarpeta((d) => {
  const dir = join(d, '.ia-stack', 'salidas');
  mkdirSync(dir, { recursive: true });
  for (let i = 10; i < 40; i++) writeFileSync(join(dir, `2020-01-01T00-00-${i}-000-node.txt`), '');
  writeFileSync(join(dir, 'mio.txt'), 'mío');
  correr(d, '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.log(i)");
  const quedan = readdirSync(dir);
  assert.equal(quedan.filter((f) => /^\d{4}-/u.test(f)).length, 20);
  assert.ok(quedan.includes('mio.txt'));
  assert.ok(!quedan.includes('2020-01-01T00-00-10-000-node.txt'));
}));

test('uso incorrecto sale 2; comando inexistente 127; sin shell', () => enCarpeta((d) => {
  assert.equal(correr(d).status, 2);
  assert.equal(correr(d, '--').status, 2);
  assert.equal(correr(d, '--tope', 'x', '--', 'node').status, 2);
  assert.equal(correr(d, '--tope', '100', '--', 'node').status, 2);
  const r = correr(d, '--', 'no-existe-este-comando');
  assert.equal(r.status, 127);
  assert.match(r.stderr, /no se pudo correr/u);
  assert.match(correr(d, '--', process.execPath, '-e', 'console.log(process.argv[1])', 'a && b').stdout, /a && b/u);
}));

test('npm y npx corren por node, sin .cmd; una señal da 1', () => {
  const [cmd, args] = ejecutable('npm', ['test'], { existe: () => true, node: '/n/node' });
  assert.equal(cmd, '/n/node');
  assert.match(args[0], /npm-cli\.js$/u);
  assert.equal(args[1], 'test');
  assert.match(ejecutable('npx', ['x'], { existe: () => true, node: '/n/node' })[1][0], /npx-cli\.js$/u);
  assert.deepEqual(ejecutable('npm', ['test'], { existe: () => false }), ['npm', ['test']]);
  assert.deepEqual(ejecutable('git', ['status']), ['git', ['status']]);
  const dicho = [];
  assert.equal(main(['--', 'x'], { lanzar: () => ({ status: null, signal: 'SIGKILL', stdout: '', stderr: '' }), escribir: (s) => dicho.push(s) }), 1);
  assert.match(dicho.join(''), /cortado por SIGKILL/u);
});

test('salida sin salto final, sólo de error, y con más errores que lugar', () => enCarpeta((d) => {
  assert.equal(correr(d, '--', process.execPath, '-e', "process.stdout.write('a')").stdout, 'salida 0 · 1 línea\na\n');
  const r = correr(d, '--tope', '500', '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.error('Error: '+i+'x'.repeat(200));process.exitCode=1");
  assert.match(r.stdout, /hay errores o trazas que no entraron: leelo por rango/u);
}));

const PEM = `-----BEGIN PRIVATE${' '}KEY-----`;
test('una marca de clave sin cierre no se lleva el resto de la salida', () => {
  const s = tapar(`Error: falta ${PEM} en el archivo\nsegunda línea\n`);
  assert.match(s, /segunda línea/u);
  assert.doesNotMatch(tapar(`${PEM}\n${'A1b2'.repeat(16)}\n${'C3d4'.repeat(16)}\nfin`), /A1b2|C3d4/u);
});

test('tapa claves con sufijo, sin usuario, Basic, escapadas y cortas; deja leer el código y las ubicaciones', () => {
  for (const [t, secreto] of [['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI', 'wJalr'], ['SECRET_KEY=abcdefghij', 'abcdefghij'], ['redis://:miclave@host', 'miclave'],
    ['Authorization: Basic dXNlcjpwYXNz', 'dXNl'], ['{\\"password\\":\\"abcdefgh\\"}', 'abcdefgh'], ['password=abc123', 'abc123']]) assert.ok(!tapar(t).includes(secreto), t);
  for (const t of ['const token = obtenerToken(req)', 'Unexpected token: src/archivo.js:10:5', 'password: string;', 'token:\nsiguiente línea']) assert.equal(tapar(t), t);
});

test('un conteo en cero no esconde otro que no lo es', () => {
  const ruido = Array.from({ length: 60 }, (_, i) => `paso ${i}`);
  for (const l of ['12 runs, 2 failures, 0 errors', '3 failed, 0 errors', 'Error: 0 is not a valid port']) assert.ok(resumir([l, ...ruido].join('\n')).texto.startsWith(l), l);
  for (const l of ['0 failed, 12 passed', 'errors: 0', 'no errors']) assert.ok(!resumir([l, ...ruido].join('\n')).texto.includes(l), l);
});

test('el final se lee entero y una traza enorme conserva su mensaje', () => {
  const larga = Array.from({ length: 60 }, (_, i) => `src/componentes/formulario/Entrada${i}.tsx: falta la propiedad obligatoria`);
  assert.ok(resumir(larga.join('\n'), 2000, true).texto.endsWith(larga.at(-1)));
  const traza = ['TypeError: x no es función', ...Array.from({ length: 28 }, () => `    at ${'f'.repeat(90)}`), ...Array.from({ length: 40 }, (_, i) => `paso ${i}`)];
  const r = resumir(traza.join('\n'));
  assert.match(r.texto, /^TypeError: x no es función/u);
  assert.equal(r.recortado, true);
});

test('si no se puede guardar, igual informa y conserva el código de salida', () => enCarpeta((d) => {
  writeFileSync(join(d, '.ia-stack'), 'es un archivo, no una carpeta');
  const r = spawnSync(process.execPath, [script, '--', process.execPath, '-e', "for(let i=0;i<99;i++)console.log('paso',i)"], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no se pudo guardar/u);
}));

test('salida cortada por tamaño se dice incompleta, y en un éxito manda el resumen de stdout', () => enCarpeta((d) => {
  const correr = (r) => { let s = ''; const antes = process.cwd(); process.chdir(d); try { main(['--', 'x'], { lanzar: () => r, escribir: (t) => { s += t; } }); } finally { process.chdir(antes); } return s; };
  assert.match(correr({ status: null, signal: 'SIGTERM', error: { code: 'ENOBUFS' }, stdout: 'a\n'.repeat(99), stderr: '' }), /incompleta/u);
  assert.match(correr({ status: 0, stdout: 'fin', stderr: 'sin salto' }), /sin salto\nfin/u);
  assert.match(correr({ status: 0, stdout: `${'a\n'.repeat(60)}42 passed\n`, stderr: 'aviso\n'.repeat(20) }), /42 passed\n$/u);
}));

test('npm sin su script junto a node: lo dice', () => {
  let s = '';
  assert.equal(main(['--', 'npm', 'test'], { lanzar: () => ({ status: null, error: { code: 'ENOENT' }, stdout: null }), avisar: (t) => { s += t; } }), 127);
  assert.doesNotMatch(s, /sí andan/u);
});

test('tapa claves tipadas, con := y =>, con espacios o comas; no tapa cantidades de tokens', () => {
  const v = 'hunter2secret';
  for (const t of [`const apiKey: string = "${v}"`, `password := "${v}"`, `'password' => '${v}'`, `password="mi ${v} larga"`, `PASSWORD=ab,${v}`,
    `password=Ab(${v}`, `password=true-${v}`, `whsec_${v}`, `sk_test_${v}`, `sb_secret_${v}`,
    `-----BEGIN PGP PRIVATE${' '}KEY BLOCK-----\n${v}\n-----END PGP PRIVATE${' '}KEY BLOCK-----`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['max_tokens=200000', 'total_tokens: 128000', 'npm_lifecycle_event=test:unit', 'password: string | null;', 'const token = leer(a, b)']) assert.equal(tapar(t), t);
  assert.equal(tapar(tapar(`password="mi ${v}"`)), 'password="[clave tapada]"');
});

test('reconoce errores en plural, en español, de Rust y de npm', () => {
  const ruido = Array.from({ length: 60 }, (_, i) => `paso ${i}`);
  for (const l of ['La conexión falló al iniciar', 'Found 3 errors in 2 files', "thread 'main' panicked at src/main.rs", 'npm ERR! code E404', 'hay 3 errores']) assert.ok(resumir([l, ...ruido].join('\n')).texto.startsWith(l), l);
  for (const l of ['0 errores', 'ok src/errors.test.js']) assert.ok(!resumir([l, ...ruido].join('\n')).texto.includes(l), l);
});

test('pasarse de tamaño sólo por stderr no es «no se pudo correr»', () => enCarpeta((d) => {
  const antes = process.cwd(); let s = ''; process.chdir(d);
  try { assert.equal(main(['--', 'x'], { lanzar: () => ({ status: null, signal: 'SIGTERM', error: { code: 'ENOBUFS' }, stdout: '', stderr: 'e\n'.repeat(99) }), escribir: (t) => { s += t; }, avisar: () => {} }), 1); } finally { process.chdir(antes); }
  assert.match(s, /incompleta/u);
}));

test('tapar no se cuelga con texto repetido', () => {
  const inicio = performance.now();
  tapar('token-'.repeat(50000));
  tapar(`token: ${'a '.repeat(100000)}`);
  assert.ok(performance.now() - inicio < 2000);
});

const relleno = (n) => Array.from({ length: n }, (_, i) => `paso ${i}`);

test('la causa de una falla de Jest entra aunque haya líneas vacías en el medio', () => {
  const r = resumir([...relleno(40), '  ● suite › suma', '', '    expect(received).toBe(expected)', '', '    Expected: 1', '    Received: 2', '', '  ● suite › resta', '', '    Expected: 5', ...relleno(20)].join('\n'));
  assert.match(r.texto, /● suite › suma[\s\S]*Expected: 1\n {4}Received: 2[\s\S]*● suite › resta[\s\S]*Expected: 5/u);
});

test('ESLint: cada error va con su archivo y no se juntan los de archivos distintos', () => {
  const r = resumir([...relleno(40), '/repo/a.js', "  3:5  error  'x' is not defined", '', '/repo/b.js', "  3:5  error  'x' is not defined", '', ...relleno(20)].join('\n'));
  assert.match(r.texto, /\/repo\/a\.js\n {2}3:5 {2}error/u);
  assert.match(r.texto, /\/repo\/b\.js\n {2}3:5 {2}error/u);
  assert.doesNotMatch(r.texto, /×2/u);
});

test('un nombre de archivo con «error» no es un error; un tipo o una constante sí', () => {
  const r = resumir([...relleno(40), '✓ src/error.test.ts', 'dist/MyError.js 3 kB', 'java.lang.NullPointerException: nulo', 'código NETWORK_ERROR', ...relleno(20)].join('\n'));
  assert.doesNotMatch(r.texto, /error\.test|MyError/u);
  assert.match(r.texto, /NullPointerException[\s\S]*NETWORK_ERROR/u);
});

test('si falló, un aviso del compilador con archivo y línea cuenta como error', () => {
  const t = [...relleno(40), './x.go:3:2: undefined: foo', './x.c:4:1: warning: sin uso', ...relleno(40), 'FAIL pkg [build failed]'].join('\n');
  assert.match(resumir(t, 2000, true).texto, /x\.go:3:2: undefined: foo/u);
  assert.doesNotMatch(resumir(t, 2000, true).texto, /sin uso/u);
  assert.doesNotMatch(resumir(t).texto, /x\.go/u);
});

test('tapa contraseñas de variables cortas y de opciones, y deja el código normal', () => {
  const v = `abcd${'1234'}efgh`;
  for (const t of [`SMTP_PASS=${v}`, `DB_PASS=${v}`, `Server=x;Pwd=${v};`, `passphrase: ${v}`, `mysql --password ${v}`, `cli --token "${v}"`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['const token = session.accessToken;', 'password: body.password,', 'PWD=/srv/app/web', 'tests_passed: 200123', 'usá --token <tu-token>']) assert.equal(tapar(t), t);
});

test('el nombre de un error no es una clave, y una clave por defecto en el código sí', () => {
  const v = `super${'secreto'}123`;
  assert.equal(tapar('JsonWebTokenError: invalid signature'), 'JsonWebTokenError: invalid signature');
  for (const t of [`const secret = process.env.JWT_SECRET || '${v}'`, `SECRET = os.environ.get("SECRET_KEY", "${v}")`, `clave = os.getenv('DB_PASS', '${v}')`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ["const modo = process.env.NODE_ENV || 'development'", 'const token = response.data.token;', 'maxTokens: options.maxTokens,', 'const tokens = texto.length / 4;', 'token: Promise<string>;']) assert.equal(tapar(t), t);
});

test('un comando que no imprime nada lo dice', () => enCarpeta((d) => assert.equal(correr(d, '--', process.execPath, '-e', '0').stdout, 'salida 0 · sin salida\n')));

test('una prueba que pasa no es un error aunque su nombre lo diga', () => {
  const verdes = Array.from({ length: 80 }, (_, i) => `✔ devuelve error si falta el archivo ${i}\nok ${i} - throws Error on empty input`);
  const r = resumir([...verdes, '✖ suma mal', '  Error: 1 !== 2', ...relleno(20)].join('\n'));
  assert.match(r.texto, /✖ suma mal\n {2}Error: 1 !== 2/u);
  assert.doesNotMatch(r.texto, /falta el archivo|throws/u);
  assert.equal(r.recortado, false);
});

test('hablar de tokens o leer una variable no es una clave', () => {
  for (const t of ['Ahorro de tokens: evitar releer', 'apiKey: env.OPENAI_API_KEY,', 'password: credentials.password,']) assert.equal(tapar(t), t);
});

test('tapa claves con espacio en el nombre, en español o con prefijo, y también después de «invalid token»', () => {
  const v = `${'a8f3'}${'c9d2'}e1b4`;
  for (const t of [`S3 Secret Key: ${v}`, `API key: ${v}`, `Private Key: ${v}`, `DB_PWD=${v}`, `MYSQL_PWD=${v}`, `ENCRYPTION_KEY=${v}`, `signing-key: ${v}`, `Contraseña: ${v}`, `contrasena=${v}`,
    `Error: invalid token: ${v}`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['Unexpected token: src/archivo.js:10:5', 'Error: missing token: revisar', 'lista.map((token) => token.value);', 'const token = accessToken;', 'OLDPWD=/srv/app/web']) assert.equal(tapar(t), t);
});

test('un valor inocente no esconde la clave que viene pegada después', () => {
  const v = `abc${'123'}secreto`;
  for (const t of [`{"access_token":null,"password":"${v}"}`, `{token:getToken(),password:"${v} con espacio"}`, `{"tokenError":false,"password":"${v}"}`, `auth: { user: 'a', pass: '${v}' }`]) assert.ok(!tapar(t).includes(v) && !tapar(t).includes('con espacio'), t);
  assert.equal(tapar('pass: 120000 fail: 0'), 'pass: 120000 fail: 0');
});

test('la clave se tapa aunque la siga otro dato, traiga espacios o una comilla escapada', () => {
  const v = `8f3a9c${'71d2e4b6'}`;
  for (const t of [`token: ${v} expires=2026-12-29`, `password: ${v} host=localhost`, `--password "mi ${v} larga"`, `{"password":"ab\\"${v}"}`, `const token: string | null = "${v}"`, `token: ${v}= siguiente`]) {
    const r = tapar(t);
    assert.ok(!r.includes(v) && !r.includes('larga'), r);
  }
  assert.match(tapar(`token: ${v} expires=2026-12-29`), /expires=2026-12-29$/u);
  for (const t of ['--password "$CLAVE_LOCAL"', 'const token: string = leer()']) assert.equal(tapar(t), t);
});

test('se tapan --pass=valor, la clave de un aviso y la que parece una llamada entre comillas', () => {
  const v = `Verano${'2024'}`;
  for (const t of [`--pass=${v}`, `--password="mi ${v} larga"`, `Invalid password: ${v}!`, `PASSWORD="Verano(${v})"`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['Unexpected token: src/archivo.js:10:5', 'const password = leer(entrada)', '--pass=$CLAVE_LOCAL']) assert.equal(tapar(t), t);
});

test('una cantidad de tokens en JSON pegado no se lleva el error que sigue, y una línea enorme no tarda', () => {
  const t = '{"total_tokens":1200,"error":"timeout"}';
  assert.equal(tapar(t), t);
  const v = `zz${'99'}clave88`;
  assert.ok(!tapar(`{"total_tokens":1200,"password":"${v}"}`).includes(v));
  assert.equal(tapar(`password: ${v}${'x'.repeat(900)} sigue`), 'password: [clave tapada] sigue');
  const antes = Date.now();
  tapar('"token":null,"relleno":"aaaaaaaaaaaaaaaaaaaa",'.repeat(40000));
  assert.ok(Date.now() - antes < 4000, `${Date.now() - antes} ms`);
});

test('una clave pasada como opción se tapa aunque el nombre tenga prefijo o venga en una lista de argumentos', () => {
  const v = `zz${'99'}clave88`;
  for (const t of [`> deploy --access-token ${v}`, `--client-secret ${v}`, `--db-password "${v}"`, `spawnargs: [ '--password', '${v}' ]`, `["--auth-token","${v}"]`, `[\n  '--api-key',\n  '${v}'\n]`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['--max-tokens 4096000', 'usá `--token`, después seguí', '--password-file /etc/archivo', "[ '--token', '--verbose' ]"]) assert.equal(tapar(t), t);
  const antes = Date.now();
  tapar('--a-b-c-d-e-f-g-h '.repeat(20000));
  tapar(`--${'a-'.repeat(100000)}`);
  assert.ok(Date.now() - antes < 4000, `${Date.now() - antes} ms`);
});

test('se tapan una contraseña de base con barra y las claves en XML, sin tocar otras direcciones ni código', () => {
  const v = `zz${'99'}clave88`;
  for (const t of [`invalid URL: postgres://${'app'}:ab/${v}@db.example.com:5432/x`, `<password>${v}</password>`, `<add key="ApiKey" value="${v}"/>`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['http://localhost:5173/@vite/client', 'postgres://db.example.com:5432/x', 'useState<Token>(valorInicial)', '<password>${env.CLAVE}</password>', '<add key="Idioma" value="castellano"/>']) assert.equal(tapar(t), t);
});

test('una contraseña con arroba en una dirección se tapa entera', () => {
  const v = `zz${'99'}@clave@88`;
  for (const e of ['postgres', 'https']) assert.equal(tapar(`${e}://${'app'}:${v}@db.example.com:5432/x`), `${e}://app:[clave tapada]@db.example.com:5432/x`);
});

test('claves entre corchetes, comparadas con espacios y en SQL', () => {
  const v = `zz${'99'}clavelarga`;
  for (const t of [`os.environ["API_KEY"] = "${v}"`, `app.config["SECRET_KEY"] = "${v}"`, `cfg['password'] = '${v}'`, `if (password === "${v}")`, `if token == "${v}":`, `password != '${v}'`,
    `CREATE USER app WITH PASSWORD '${v}';`, `ALTER ROLE app password '${v}'`, `CREATE USER app IDENTIFIED BY '${v}'`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['if (password !== confirmPassword) {', 'if (token === esperado) {', "if (typeof token === 'function')", "typeof secret === 'object'", 'porToken[token] = usuario', "PASSWORD '$CLAVE_LOCAL'"]) assert.equal(tapar(t), t);
});

test('dos errores con el mismo comienzo y distinta traza se muestran los dos; una traza cortada se avisa', () => {
  const falla = (n) => ['Traceback (most recent call last):', `  File "prueba.py", line ${n}, in test`, `ValueError: caso ${n}`];
  const relleno = Array.from({ length: 40 }, (_, i) => `paso ${i}`);
  const r = resumir([...falla(11), 'sigue', ...falla(22), 'sigue', ...falla(22), ...relleno].join('\n'), 4000);
  assert.match(r.texto, /line 11, in test/u);
  assert.match(r.texto, /line 22, in test/u);
  assert.match(r.texto, /Traceback \(most recent call last\): {2}×2/u);
  assert.equal(r.recortado, false);
  const larga = ['TypeError: x no es función', ...Array.from({ length: 45 }, (_, i) => `    at f${i} (a.js:${i})`), ...relleno];
  assert.equal(resumir(larga.join('\n'), 20000).recortado, true);
});

test('pwd y pass con comillas, con flecha y pegados a otro nombre', () => {
  const v = `zz${'99'}clavelarga`;
  for (const t of [`"pwd": "${v}"`, `'DB_PWD' => '${v}'`, `cfg['pwd'] = '${v}'`, `dbPass = "${v}"`, `smtpPass: '${v}'`, `dbPwd = "${v}"`, `'pass' => '${v}'`, `cfg["pass"] = "${v}"`, `if (pass === "${v}")`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['bypass = "desactivado"', 'compass: "norte-sur"', 'PWD=/srv/app/web', 'pass: 120000 fail: 0', 'userPassed = "correcto"']) assert.equal(tapar(t), t);
});

test('«errores: 0» y parecidos no cuentan como error, y se muestra más cola si falló', () => {
  const lineas = Array.from({ length: 60 }, (_, i) => `paso ${i}`);
  for (const cero of ['errores: 0', 'fallas: 0', 'failing: 0', 'errors = 0']) assert.match(resumir([cero, ...lineas].join('\n'), 4000, true).texto, /paso 35/u, cero);
});

test('el valor por defecto de una clave se tapa, venga de donde venga', () => {
  const v = `zz${'99'}clavelarga`;
  for (const t of [`const apiKey = import.meta.env.VITE_API_KEY || "${v}"`, `const token = config.token ?? '${v}'`, `password = os.getenv("DB_PASSWORD") or "${v}"`, `const s = cfg['client_secret'] || "${v}"`, `const k = settings.apiKey.value ?? "${v}"`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ["const modo = config.modo ?? 'development'", 'const token = config.token ?? null;', "const nombre = user.name || 'anonimo'"]) assert.equal(tapar(t), t);
});

test('las claves de una conexión de Azure se tapan', () => {
  const v = `Zz${'99'}clavelarga+/abc`;
  for (const t of [`DefaultEndpointsProtocol=https;AccountName=x;AccountKey=${v}==;EndpointSuffix=core.windows.net`, `Endpoint=sb://x/;SharedAccessKeyName=raiz;SharedAccessKey=${v}=`, `https://x.blob.core.windows.net/a?sv=2024&sig=${v}`]) assert.ok(!tapar(t).includes(v), t);
});

test('la traza de rustc entra entera, con la línea de código que empieza con su número', () => {
  const error = ['error[E0308]: mismatched types', '  --> src/main.rs:4:18', '   |', '4  |     let x: i32 = "a";', '   |   ^^^ expected `i32`, found `&str`'];
  const cola = Array.from({ length: 60 }, (_, i) => `paso ${i}`);
  assert.match(resumir([...error, '', ...cola].join('\n'), 4000, true).texto, /expected `i32`, found/u);
});

test('una clave pegada a un salto de línea escapado (registro JSON) también se tapa', () => {
  const v = 'aB3d'.repeat(9);
  for (const salto of ['\\n', '\\r\\n', '\\t']) {
    for (const t of [`ghp${'_'}${v}`, `eyJ${v}.${v}.${v}`, `Bearer ${v}`, `Authorization: Basic ${v}`, `pwd='${v}'`, `pass: "${v}"`, `IDENTIFIED BY '${v}'`]) assert.ok(!tapar(`{"stdout":"listo${salto}${t}"}`).includes(v), salto + t);
  }
});

test('ronda 24 · `pass` a secas con un valor suelto se tapa; un conteo o un tiempo, no', () => {
  const v = ['Muestra', '4821'].join('');
  for (const t of [`PASS=${v}`, `  pass: ${v}`, `{"stdout":"listo\\nPASS=${v}"}`]) assert.ok(!tapar(t).includes(v), t);
  for (const t of ['pass: 120000 fail: 0', 'pass: 120000ms', 'pass: 1234.56ms', 'pass: correcto', 'bypass=opcion12']) assert.equal(tapar(t), t);
});

test('ronda 24 · un traceback de Python muestra su causa aunque la excepción no termine en Error', () => {
  const traza = (n, causa) => ['Traceback (most recent call last):', ...Array.from({ length: n }, (_, k) => `  File "prueba.py", line ${k}, in f`), causa];
  const relleno = Array.from({ length: 60 }, (_, k) => `línea ${k}`);
  const a = "subprocess.TimeoutExpired: Command 'x' timed out after 5 seconds";
  const b = 'requests.exceptions.ReadTimeout: Read timed out.';
  const r = resumir([...traza(2, a), ...relleno, ...traza(2, b), ...relleno].join('\n'), 2000, true);
  assert.ok(r.texto.includes(a) && r.texto.includes(b), r.texto);
  assert.doesNotMatch(r.texto, /×2/u);
  const larga = resumir([...traza(80, a), ...relleno].join('\n'), 2000, true);
  assert.ok(larga.texto.includes(a), larga.texto);
  assert.equal(larga.recortado, true);
  const cortada = resumir([...traza(2, ''), ...relleno].join('\n'), 2000, true);
  assert.doesNotMatch(cortada.texto, /línea 0$/mu);
});

test('ronda 25 · una clave se tapa también en llamadas, con tipos de otros lenguajes, en directivas, opciones y pares nombre/valor', () => {
  const v = ['muestra', '4821'].join('');
  const w = ['solamente', 'letras'].join('');
  const q = (x) => `"${x}"`;
  for (const t of [`define('DB_PASSWORD', '${w}');`, `headers.set('x-api-key', '${v}')`, `localStorage.setItem('token', ${q(w)})`, `client.login(token, ${q(v)})`, `('password', '${v}')`,
    `const API_KEY: &str = ${q(v)};`, `static API_KEY: &'static str = ${q(w)};`, `val password: String? = ${q(w)}`, `let token: String! = ${q(v)}`, `var apiKey string = ${q(w)}`, `char password[] = ${q(w)};`,
    `#define API_KEY ${q(w)}`, `ENV API_KEY ${v}`, `setx API_TOKEN ${v}`, `Connect-Db -Password ${q(w)}`, `Connect-Db -Password ${v}`,
    `{"key":"token","value":"${v}"}`, `- name: API_KEY\n  value: ${v}`]) {
    const r = tapar(t);
    assert.ok(!r.includes(v) && !r.includes(w) && r.includes('[clave tapada]'), r);
  }
  assert.ok(!tapar(`Invalid token: ${['abc123', 'def456', 'ghi789'].join('.')}`).includes('ghi789'));
  for (const t of ['Unexpected token: archivo1.min.js', 'Invalid token: src/a1.test.ts', 'max_tokens, "claude-opus-4-8"', 'import { token } from "./token2-lib.js"', ['token', " 'foo', name: 'abc12345'"].join(':'), '#define TOKEN_MAX 100000',
    'const token = leer("archivo-2026")', 'los tokens por modelo "modelo-4821"', 'test("token vencido 12", () => {', 'ENV NODE_ENV production1', 'usa -token para eso', 'ENV TOKEN_FILE $RUTA_2026']) assert.equal(tapar(t), t);
});

test('ronda 28 · un error más allá de lo que se muestra de una línea larga se avisa', () => {
  const larga = (fin) => `{"datos":"${'x '.repeat(1200)}"${fin}}`;
  assert.equal(resumir(larga(',"error":"sin conexión"')).recortado, true);
  assert.equal(resumir(larga('')).recortado, false);
  assert.equal(resumir(`Error: ${'x '.repeat(1200)}`).recortado, false); // el error se ve; lo cortado ya lleva «…»
});

test('ronda 29 · con `bun test` se ven los nombres de lo que falló, y lo que pasó no cuenta como error', () => {
  const t = [...Array.from({ length: 3 }, (_, i) => `(fail) suma ${i} > da 3 [0.12ms]`), ...Array.from({ length: 60 }, (_, i) => `(pass) maneja el error ${i}`), ' 60 pass', ' 3 fail', 'Ran 63 tests'].join('\n');
  const r = resumir(t, 2000, true);
  for (const i of [0, 1, 2]) assert.match(r.texto, new RegExp(`suma ${i} `, 'u'));
  assert.doesNotMatch(r.texto, /maneja el error 5 /u);
  assert.doesNotMatch(resumir([' 0 fail', ...Array.from({ length: 60 }, (_, i) => `(pass) x ${i}`)].join('\n'), 2000).texto, /0 fail/u);
});

test('ronda 29 · una clave entre comillas triples también se tapa', () => {
  const v = ['hun', 'ter2', 'secreto9'].join('');
  for (const q of ['"""', "'''"]) for (const n of ['password', 'val api_key', 'DB_PASSWORD']) {
    assert.ok(!tapar([n, ' = ', q, v, q].join('')).includes(v), `${n} ${q}`);
    assert.ok(!tapar([n, ' = ', q, '\n', v, '\n', q].join('')).includes(v), `${n} ${q} en varias líneas`);
  }
});

test('ronda 29 · si una salida vieja no se puede borrar, la nueva igual se guarda y se dice dónde', () => enCarpeta((d) => {
  const dir = join(d, '.ia-stack', 'salidas');
  for (let i = 10; i < 60; i++) mkdirSync(join(dir, `2020-01-01T00-00-${i}-vieja.txt`), { recursive: true }); // una carpeta: borrarla como archivo falla
  const r = correr(d, '--', process.execPath, '-e', 'for (let i = 0; i < 300; i++) console.log(i)');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /completa en \.ia-stack\/salidas\//u);
}));
