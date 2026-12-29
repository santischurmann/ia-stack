// Secretos y datos personales. Patrones de config/pii_patterns.yaml de
// NVIDIA/SkillEvaluator (Apache-2.0) más proveedores y entropía propios.
import { cargarReglas, evidencia, hallazgo } from './comun.mjs';

const PROVEEDORES = [
  ['Google', /\bAIza[0-9A-Za-z_-]{35}\b/u], ['GitLab', /\bglpat-[0-9A-Za-z_-]{20,}\b/u], ['npm', /\bnpm_[0-9A-Za-z]{36}\b/u],
  ['PyPI', /\bpypi-AgEIcHlwaS5vcmc[\w-]{50,}\b/u], ['Slack', /\bxox[abeprs]-[0-9A-Za-z-]{10,}\b/u], ['SendGrid', /\bSG\.[\w-]{22}\.[\w-]{43}\b/u],
  ['Hugging Face', /\bhf_[0-9A-Za-z]{34,}\b/u], ['GitHub', /\b(?:gh[opsur]_[0-9A-Za-z]{36,}|github_pat_\w{60,})\b/u], ['Telegram', /\b\d{8,10}:AA[\w-]{33}\b/u],
  ['Anthropic', /\bsk-ant-[\w-]{40,}\b/u], ['OpenAI', /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}\b/u], ['Vercel', /\bvc[a-z]_[0-9A-Za-z]{24,}\b/u],
];
const DE_MUESTRA = /example|sample|dummy|placeholder|replace|change_?me|your[-_ ]|<[^>]+>|x{4,}|\*{3,}|\.\.\.|1234|abcd|redacted|fake|ejemplo|\$\{?\w/iu;
const ASIGNACION = /(?:key|token|secret|passw(?:or)?d|pwd|credential)\w*["']?\s*[:=]\s*["']([A-Za-z0-9+/=_.-]{20,200})["']/giu;

export function entropia(s) {
  const n = {};
  for (const c of s) n[c] = (n[c] ?? 0) + 1;
  return -Object.values(n).reduce((t, k) => t + (k / s.length) * Math.log2(k / s.length), 0);
}

// Nunca se muestra el valor: sólo el comienzo, para poder ubicarlo.
const tapar = (s) => `${evidencia(s.slice(0, 4), 4)}…(${s.length} caracteres)`;
const luhn = (s) => [...s.replace(/\D/gu, '')].reverse().reduce((t, d, i) => { const x = Number(d) * (i % 2 ? 2 : 1); return t + (x > 9 ? x - 9 : x); }, 0) % 10 === 0;

export function analizarDatos(archivos, { pii = cargarReglas('nvidia').pii } = {}) {
  const reglas = pii.map((p) => ({ ...p, re: new RegExp(p.patron[0], `gu${p.patron[1] ?? ''}`) }));
  const h = new Map();
  const sumar = (x) => h.set(`${x.regla}|${x.archivo}|${x.linea}`, x);
  for (const a of archivos) {
    if (a.texto === null) continue;
    a.texto.split('\n').forEach((l, i) => {
      if (l.length > 20000) return;
      for (const [quien, re] of PROVEEDORES) {
        const m = re.exec(l);
        if (m) sumar(hallazgo('SECRETO', 'hardcoded_secrets', DE_MUESTRA.test(m[0]) ? 'INFO' : 'CRITICAL', a.ruta, i + 1, `Clave con formato de ${quien} escrita en el archivo`, { evidencia: tapar(m[0]) }));
      }
      for (const m of l.matchAll(ASIGNACION)) if (entropia(m[1]) > 3.8 && /\d/u.test(m[1]) && !DE_MUESTRA.test(m[1])) sumar(hallazgo('SECRETO_PROBABLE', 'hardcoded_secrets', 'HIGH', a.ruta, i + 1, 'Valor de apariencia aleatoria asignado a un nombre de credencial', { evidencia: tapar(m[1]) }));
      for (const r of reglas) for (const m of l.matchAll(r.re)) {
        if (r.excepciones?.some((e) => l.includes(e)) || DE_MUESTRA.test(m[0]) || (r.id === 'PII_CREDIT_CARDS' && !luhn(m[0]))) continue;
        // Datos personales sueltos no son un ataque: se informan, no frenan.
        const secreto = /DATABASE|JWT|SECRET|WEBHOOK|AWS_IDENTIFIERS_1|TOKENS|PRIVATE/u.test(r.id);
        sumar(hallazgo(r.id, secreto ? 'hardcoded_secrets' : 'datos_personales', secreto ? 'HIGH' : 'LOW', a.ruta, i + 1, r.descripcion, { evidencia: tapar(m[0]) }));
      }
    });
  }
  return [...h.values()];
}
