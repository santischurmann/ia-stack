// F3 · reglas nuevas del piso de seguridad: falsos positivos de relleno, más formatos de secreto,
// secretos expuestos al cliente, historial del rango a publicar, cadena de suministro y RLS.
// Los secretos de ejemplo se arman por concatenación: este archivo también pasa por el escáner.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const gate = join(repoRoot, 'scripts', 'verify-security-baseline.mjs');
const { USAGE, historyFindings, lockfileFindings, main, scanFile } = await import(pathToFileURL(gate).href);

const cats = (findings) => findings.map((item) => `${item.severity}/${item.category}`);

function run(args, cwd) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [gate, ...args], { cwd, encoding: 'utf8', env });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function git(root, ...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  return result.stdout.trim();
}

function repo() {
  const root = mkdtempSync(join(tmpdir(), 'ia-sec-f3-'));
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 'ia-stack-tests@example.com');
  git(root, 'config', 'user.name', 'IA Stack security tests');
  git(root, 'config', 'core.autocrlf', 'false');
  put(root, 'base.js', 'export const clean = true;\n');
  commit(root, 'base');
  return root;
}

function put(root, path, content) {
  const file = join(root, ...path.split('/'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function commit(root, message) {
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', message);
  return git(root, 'rev-parse', 'HEAD');
}

function capture(args, cwd) {
  const out = [];
  const err = [];
  const status = main(args, { cwd, write: (t) => out.push(t), writeError: (t) => err.push(t) });
  return { status, out: out.join('\n'), err: err.join('\n') };
}

// --- 1. Falsos positivos ------------------------------------------------------------------------

test('.env.example, .env.sample y .env.template no son archivos sensibles; .env.local sí', () => {
  for (const name of ['.env.example', '.env.sample', '.env.template', 'app/.env.example']) {
    assert.deepEqual(scanFile(name, 'PORT=3000\n'), [], name);
  }
  assert.deepEqual(cats(scanFile('.env.local', 'PORT=3000\n')), ['critical/committed-sensitive-artifact']);
  assert.deepEqual(cats(scanFile('.env', 'PORT=3000\n')), ['critical/committed-sensitive-artifact']);
});

test('los valores de relleno no cuentan como secreto', () => {
  const k = 'api' + '_key';
  const relleno = [
    ['.env.example', `DATABASE_${'PASS' + 'WORD'}=changeme12345\n`],
    ['.env.example', `${k.toUpperCase()}=your_EXAMPLE_value_here\n`],
    ['config.js', `const ${k} = '<tu-clave-aca>';\n`],
    ['config.js', `const ${k} = 'placeholder-value';\n`],
    ['config.js', `const ${k} = ''; // se completa desde el entorno al arrancar\n`],
    ['config.js', `const s = '${'rk' + '_live_'}${'x'.repeat(24)}';\n`],
    ['config.js', `const s = '${'sk' + '_live_'}${'X'.repeat(24)}';\n`],
    ['config.js', `const s = '${'AK' + 'IA'}IOSFODNN7${'EXAM' + 'PLE'}';\n`],
    ['docker-compose.yml', `url: ${'postgres' + '://app:'}${'pass' + 'word'}@db:5432/app\n`],
    ['docker-compose.yml', `url: ${'postgres' + '://app:'}\${DB_PASS}@db:5432/app\n`],
  ];
  for (const [path, content] of relleno) {
    assert.deepEqual(scanFile(path, content), [], content);
  }
});

test('un relleno al principio no tapa un secreto real más abajo', () => {
  const k = 'to' + 'ken';
  const content = `${k} = "<relleno-aca>"\n${k} = "realvalue123456"\n`;
  const found = scanFile('a.js', content);
  assert.deepEqual(cats(found), ['critical/hardcoded-secret']);
  assert.equal(found[0].location, 'a.js:2');
  const unquoted = `API_${'KEY'}=changeme-0000000\nAPI_${'KEY'}=Zq81mNcvB7rT2wPl\n`;
  assert.equal(scanFile('.env.example', unquoted)[0].location, '.env.example:2');
  assert.deepEqual(cats(scanFile('a.js', `${k} = 'realvalue123456\n`)), ['critical/hardcoded-secret'], 'sin comilla de cierre el valor llega hasta el fin de línea');
});

// --- 2. Formatos de secreto ---------------------------------------------------------------------

test('formatos nuevos de proveedor: Slack, Google, GitLab, npm, SendGrid, rk_live_ y URL de base con contraseña', () => {
  const casos = [
    ['slack-token', 'xo' + 'xb-' + '1234567890-abcdefghijkl'],
    ['google-api-key', 'AI' + 'za' + 'Sy0123456789abcdefghijABCDEFGHIJ_-k'],
    ['gitlab-token', 'gl' + 'pat-' + 'abcdefghij0123456789'],
    ['npm-token', 'np' + 'm_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'],
    ['sendgrid-api-key', 'S' + 'G.' + 'abcdefghijklmnopqrstuv.' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq'],
    ['stripe-live-restricted', 'rk' + '_live_' + 'abcdefghij0123456789AB'],
    ['database-url-password', 'postgres' + 'ql://app:' + 'S3cr3tPw9' + '@db.local:5432/app'],
    ['database-url-password', 'mongodb' + '+srv://app:' + 'S3cr3tPw9' + '@cluster0.example.net/app'],
  ];
  for (const [category, value] of casos) {
    const found = scanFile('notes.txt', `valor: ${value}\n`);
    assert.deepEqual(cats(found), [`critical/${category}`], value);
    assert.ok(!found[0].evidence.includes(value), 'el valor queda redactado');
  }
});

// --- 3. Secretos expuestos al cliente -----------------------------------------------------------

test('un secreto en una variable con prefijo público es alto', () => {
  for (const name of ['NEXT_PUBLIC_' + 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_' + 'API_SECRET', 'EXPO_PUBLIC_' + 'PRIVATE_TOKEN', 'NEXT_PUBLIC_' + 'DB_PASSWORD']) {
    assert.deepEqual(cats(scanFile('src/env.ts', `const v = process.env.${name};\n`)), ['high/client-exposed-secret'], name);
    assert.deepEqual(cats(scanFile('.env.example', `${name}=\n`)), ['high/client-exposed-secret'], name);
  }
  for (const name of ['NEXT_PUBLIC_' + 'SUPABASE_ANON_KEY', 'VITE_' + 'STRIPE_PUBLISHABLE_KEY', 'INVI' + 'TE_TOKEN']) {
    assert.deepEqual(scanFile('src/env.ts', `const v = process.env.${name};\n`), [], name);
  }
  assert.deepEqual(scanFile('docs/guia.md', `Nunca uses ${'NEXT_PUBLIC_' + 'X_SECRET'}.\n`), [], 'la prosa no es código');
});

test('service_role en código de frontend es alto; en el servidor no', () => {
  const line = `const c = createClient(url, process.env.SUPABASE_${'SERVICE' + '_ROLE'}_KEY);\n`;
  for (const path of ['src/components/Admin.tsx', 'app/page.tsx', 'pages/index.jsx', 'components/x.vue', 'hooks/useAdmin.ts']) {
    assert.deepEqual(cats(scanFile(path, line)), ['high/client-exposed-secret'], path);
  }
  for (const path of ['app/api/admin/route.ts', 'pages/api/x.js', 'app/page.server.ts', 'lib/admin.ts', 'components/README.md']) {
    assert.deepEqual(scanFile(path, line), [], path);
  }
});

// --- 5. Cadena de suministro --------------------------------------------------------------------

test('package.json: scripts de instalación y dependencias sin versión del registro son medios', () => {
  const manifest = JSON.stringify({
    name: 'x',
    scripts: { postinstall: 'node setup.js', test: 'node --test' },
    dependencies: { a: 'git+https://example.com/a.git', b: 'latest', c: '*', ok: '^1.2.3' },
    devDependencies: { d: 'file:../d', e: 'http://example.com/e.tgz' },
    optionalDependencies: 'roto',
  }, null, 2);
  const found = scanFile('package.json', manifest);
  assert.deepEqual(cats(found), Array(6).fill('medium/supply-chain-manifest'));
  assert.match(found[0].evidence, /postinstall/u);
  assert.ok(found.slice(1).every((f, i) => f.evidence.includes(['a@', 'b@', 'c@', 'd@', 'e@'][i])));
  assert.equal(found[1].location, 'package.json:8');
  assert.deepEqual(scanFile('package.json', '{ roto'), [], 'un JSON inválido no inventa hallazgos');
  assert.deepEqual(scanFile('package.json', 'null'), []);
  assert.deepEqual(scanFile('web/package.json', '{"scripts":["postinstall"],"dependencies":{"q":1}}'), []);
});

test('CI sin npm ci ni --frozen-lockfile es medio', () => {
  const wf = (cmd) => ['on: pull_request', 'jobs:', '  b:', '    steps:', `      - run: ${cmd}`, ''].join('\n');
  for (const cmd of ['npm install', 'npm i', 'yarn', 'yarn install', 'pnpm install', 'npm ci && npm install']) {
    assert.deepEqual(cats(scanFile('.github/workflows/ci.yml', wf(cmd))), ['medium/supply-chain-ci-install'], cmd);
  }
  for (const cmd of ['npm ci', 'pnpm install --frozen-lockfile', 'yarn install --frozen-lockfile', 'yarn install --immutable', 'npm install -g pnpm', 'yarn build', '"# npm install"']) {
    assert.deepEqual(scanFile('.github/workflows/ci.yml', wf(cmd)), [], cmd);
  }
  assert.deepEqual(scanFile('.github/workflows/ci.yml', `${wf('npm ci')}# npm install\n`), [], 'un comentario no instala');
});

test('lockfileFindings: falta el lockfile o está ignorado, teniendo dependencias: alto', () => {
  const tree = (paths) => (p) => paths.includes(p);
  const reads = {
    'package.json': '{"dependencies":{"a":"1.0.0"}}',
    'web/package.json': '{"devDependencies":{"a":"1.0.0"}}',
    'empty/package.json': '{"name":"x","dependencies":{}}',
    'bad/package.json': '{ roto',
  };
  const read = (p) => reads[p];
  const never = () => false;
  const base = { cwd: '.', read, isIgnored: never };
  assert.deepEqual(cats(lockfileFindings({ ...base, files: ['package.json'], exists: tree(['package.json']) })), ['high/supply-chain-lockfile']);
  assert.deepEqual(lockfileFindings({ ...base, files: ['package.json'], exists: tree(['package.json', 'package-lock.json']) }), []);
  assert.deepEqual(lockfileFindings({ ...base, files: ['web/package.json'], exists: tree(['web/package.json', 'pnpm-lock.yaml']) }), [], 'el lockfile del workspace vale');
  const ignored = lockfileFindings({ ...base, files: ['package.json'], exists: tree(['package.json', 'yarn.lock']), isIgnored: (p) => p === 'yarn.lock' });
  assert.deepEqual(cats(ignored), ['high/supply-chain-lockfile']);
  assert.match(ignored[0].evidence, /yarn\.lock/u);
  assert.deepEqual(lockfileFindings({ ...base, files: ['empty/package.json'], exists: tree(['empty/package.json']) }), [], 'sin dependencias no hace falta');
  assert.deepEqual(lockfileFindings({ ...base, files: ['bad/package.json'], exists: tree(['bad/package.json']) }), []);
  assert.deepEqual(lockfileFindings({ ...base, files: ['gone/package-lock.json', 'src/a.js'], exists: never }), [], 'sin package.json no hay qué exigir');
  const borrado = lockfileFindings({ ...base, files: ['package-lock.json'], exists: tree(['package.json']) });
  assert.deepEqual(cats(borrado), ['high/supply-chain-lockfile'], 'borrar el lockfile también se ve');
});

test('lockfileFindings con git real: el lockfile en .gitignore se detecta, y fuera de un repo falla', () => {
  const root = repo();
  const plain = mkdtempSync(join(tmpdir(), 'ia-sec-f3-nogit-'));
  try {
    put(root, 'package.json', '{"dependencies":{"a":"1.0.0"}}');
    put(root, 'package-lock.json', '{}');
    put(root, '.gitignore', 'package-lock.json\n');
    const r = capture(['check'], root);
    assert.equal(r.status, 1, r.err);
    assert.match(r.err, /HIGH supply-chain-lockfile package\.json:1/u);
    put(root, '.gitignore', '');
    assert.equal(capture(['check'], root).status, 0);
    put(plain, 'package.json', '{"dependencies":{"a":"1.0.0"}}');
    put(plain, 'package-lock.json', '{}');
    assert.throws(() => lockfileFindings({ cwd: plain, files: ['package.json'] }));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(plain, { recursive: true, force: true });
  }
});

// --- 6. RLS -------------------------------------------------------------------------------------

test('RLS en .sql: USING (true) es alto; CREATE TABLE sin ENABLE ROW LEVEL SECURITY es medio', () => {
  assert.deepEqual(cats(scanFile('db/1.sql', 'create policy p on notes for select using ( TRUE );\nalter table notes enable row level security;\n')), ['high/rls-open-policy']);
  assert.deepEqual(scanFile('db/2.sql', 'create policy p on notes using (auth.uid() = user_id);\n'), []);
  const sql = [
    'CREATE TABLE public.notes (id int);',
    'CREATE TABLE IF NOT EXISTS "Items" (id int);',
    'create table logs (id int);',
    'CREATE TEMP TABLE t (id int);',
    'ALTER TABLE notes ENABLE ROW LEVEL SECURITY;',
    'ALTER TABLE ONLY "Items" ENABLE ROW LEVEL SECURITY;',
  ].join('\n');
  const found = scanFile('supabase/migrations/3.sql', sql);
  assert.deepEqual(cats(found), ['medium/rls-not-enabled']);
  assert.match(found[0].evidence, /logs/u);
  assert.equal(found[0].location, 'supabase/migrations/3.sql:3');
  assert.deepEqual(scanFile('notes.md', 'CREATE TABLE x (id int);\nusing (true)\n'), [], 'sólo .sql');
});

// --- 4. Historial -------------------------------------------------------------------------------

test('--history: un secreto agregado y después borrado se detecta igual', () => {
  const root = repo();
  try {
    const base = git(root, 'rev-parse', 'HEAD');
    put(root, 'a.js', `// uno\n// dos\nconst ${'to' + 'ken'} = '${'gh' + 'p_'}abcdefghijklmnopqrstuvwxyz0123';\n`);
    const added = commit(root, 'agrega');
    rmSync(join(root, 'a.js'));
    commit(root, 'borra');
    const without = run(['check', '--base', base], root);
    assert.equal(without.status, 0, without.output);
    const r = run(['check', '--base', base, '--history', base], root);
    assert.equal(r.status, 1, r.output);
    assert.match(r.output, /CRITICAL secret-in-history a\.js:3 — github-token added in commit [0-9a-f]{12}/u);
    assert.ok(r.output.includes(added.slice(0, 12)));
    assert.ok(!r.output.includes('abcdefghijklmnop'), 'el valor queda redactado');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--history: un .env agregado y borrado, y lo que no es secreto no se informa', () => {
  const root = repo();
  try {
    const base = git(root, 'rev-parse', 'HEAD');
    put(root, '.env', 'PORT=3000\n');
    put(root, 'b.js', `${'ev' + 'al'}(x);\nconst k = '${'rk' + '_live_'}${'x'.repeat(24)}';\n`);
    commit(root, 'agrega');
    rmSync(join(root, '.env'));
    commit(root, 'borra');
    const r = capture(['check', '--history', base], root);
    assert.equal(r.status, 1, r.err);
    assert.match(r.err, /secret-in-history \.env:1 — committed-sensitive-artifact/u);
    assert.doesNotMatch(r.err, /b\.js/u, 'ni la inyección ni el relleno son secretos del historial');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('historyFindings parsea el diff: hunks, líneas que empiezan con ++, borrados y rutas con espacios', () => {
  const sha = 'a'.repeat(40);
  const credencial = `${'to' + 'ken'} = "realvalue123456"`;
  const log = [
    '', `\0commit ${sha}`, '',
    'diff --git a/x y.js b/x y.js', 'index 1..2 100644', '--- a/x y.js', '+++ b/x y.js\t',
    '@@ -0,0 +4,2 @@', '+++ no es cabecera', `+${credencial}`,
    'diff --git a/old.js b/old.js', 'deleted file mode 100644', '--- a/old.js', '+++ /dev/null',
    '@@ -1 +0,0 @@', `-${credencial}`,
    'diff --git a/z.js b/z.js', '--- a/z.js', '+++ b/z.js', '@@ -3 +3 @@', `-viejo`, `+${credencial}`, '\\ No newline at end of file',
  ].join('\n');
  const calls = [];
  const result = historyFindings({ cwd: 'r', base: 'B', gitRun: (args, cwd) => { calls.push([args, cwd]); return log; } });
  assert.equal(result.commits, 1);
  assert.deepEqual(result.findings.map((f) => f.location), ['x y.js:5', 'z.js:3']);
  assert.ok(result.findings.every((f) => f.severity === 'critical' && f.category === 'secret-in-history'));
  assert.ok(calls[0][0].includes('B..HEAD') && calls[0][1] === 'r');
  assert.deepEqual(historyFindings({ base: 'B', gitRun: () => '' }), { commits: 0, findings: [] });
});

test('--history en la CLI: VACÍO sin commits, OK con commits limpios, base inválida rechaza', () => {
  const root = repo();
  try {
    const head = git(root, 'rev-parse', 'HEAD');
    assert.match(capture(['check', '--history', head], root).out, /^VACÍO: /u);
    put(root, 'c.js', 'export const c = 1;\n');
    commit(root, 'limpio');
    const ok = capture(['check', '--history', head], root);
    assert.equal(ok.status, 0, ok.err);
    assert.match(ok.out, /^OK: .*1 commit\(s\) of history/u);
    const bad = capture(['check', '--history', 'no-existe'], root);
    assert.equal(bad.status, 1);
    assert.match(bad.err, /unable to collect the release surface/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--history es una opción con valor que no se repite', () => {
  assert.match(USAGE, /--history <git-revision>/u);
  for (const args of [['check', '--history'], ['check', '--history', ' '], ['check', '--history', 'a', '--history', 'b']]) {
    assert.equal(capture(args, '.').status, 2, args.join(' '));
  }
});

test('los hallazgos medios se avisan sin bloquear', () => {
  const root = repo();
  try {
    put(root, '.github/workflows/ci.yml', 'on: pull_request\njobs:\n  b:\n    steps:\n      - run: npm install\n');
    const r = capture(['check'], root);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /AVISO MEDIUM supply-chain-ci-install \.github\/workflows\/ci\.yml:5/u);
    assert.match(r.out, /OK: /u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Falso positivo en el propio repo: RegExp.prototype.exec no ejecuta comandos -------------------

test('un .exec( de método (RegExp, drivers) no es ejecución dinámica; la llamada suelta sí', () => {
  const ex = 'ex' + 'ec';
  for (const line of [`const m = PATRON.${ex}(texto);`, `const h = /^## (.+)$/u.${ex}(linea);`, `const r = linea.${ex}(texto);`]) {
    assert.deepEqual(scanFile('src/a.mjs', `${line}
`), [], line);
  }
  for (const line of [`${ex}(comando);`, `child_process.${ex}(comando);`]) {
    assert.deepEqual(cats(scanFile('src/a.mjs', `${line}
`)), ['high/injection-surface'], line);
  }
});

// --- 9. Crédito ---------------------------------------------------------------------------------

test('el script nombra de dónde vienen las ideas, con su licencia', async () => {
  const { readFileSync } = await import('node:fs');
  const second = readFileSync(gate, 'utf8').split('\n')[1];
  assert.match(second, /^\/\/ Ideas adaptadas de .*cyber-neo \(MIT\).*Anthropic-Cybersecurity-Skills \(Apache-2\.0\)/u);
});
