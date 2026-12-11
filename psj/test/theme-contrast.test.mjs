// Testa o tema PSJ: roda rebrand.sh numa cópia mínima (globals.css, layout.tsx e psj/) e
// verifica import idempotente, themeColor, tokens obrigatórios, contraste WCAG e matiz.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let fails = 0;
const ok = (m) => console.log(`ok   - ${m}`);
const bad = (m) => { console.log(`FAIL - ${m}`); fails++; };
const check = (c, m) => (c ? ok(m) : bad(m));

const tmp = mkdtempSync(join(tmpdir(), 'psj-theme-'));
for (const f of ['frontend/src/styles/globals.css', 'frontend/src/app/layout.tsx']) {
  mkdirSync(dirname(join(tmp, f)), { recursive: true });
  cpSync(join(ROOT, f), join(tmp, f));
}
cpSync(join(ROOT, 'psj'), join(tmp, 'psj'), { recursive: true });
const run = () => execFileSync('bash', [join(ROOT, 'psj/rebrand.sh'), tmp], { stdio: ['ignore', 'pipe', 'pipe'] });
const read = (f) => readFileSync(join(tmp, f), 'utf8');

const IMPORT = '@import "./psj-theme.css";';
let rc = 0;
try { run(); } catch (e) { rc = e.status ?? 1; console.log(String(e.stderr)); }
check(rc === 0, 'rebrand.sh sai com 0');
let globals = read('frontend/src/styles/globals.css');
check(globals.trimEnd().endsWith(IMPORT), 'globals.css termina com o import do tema');
try { run(); } catch { bad('2a execução falhou'); }
globals = read('frontend/src/styles/globals.css');
check(globals.split(IMPORT).length - 1 === 1, 'import aparece uma vez só após 2a execução');
check(globals.trimEnd().endsWith(IMPORT), 'import continua no fim após 2a execução');

const layout = read('frontend/src/app/layout.tsx');
check(/color:\s*'#faf6f0'/.test(layout) && /color:\s*'#0f1f1f'/.test(layout), 'themeColor light #faf6f0 e dark #0f1f1f');
check(!/'#ffffff'|'#0a0a0a'/.test(layout), 'themeColor antigo removido');

// --- parser de cores ---
const css = read('frontend/src/styles/psj-theme.css');
function blocks(src) {
  const out = {};
  for (const [, sel, body] of src.matchAll(/(^|\n)\s*(:root|\.dark)\s*\{([^}]*)\}/g).map((m) => [m[0], m[2], m[3]])) {
    out[sel] = {};
    for (const [, k, v] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[sel][k] = v.trim();
  }
  return out;
}
const theme = blocks(css);
const need = ['--primary', '--primary-foreground', '--background', '--foreground', '--sidebar', '--ring', '--accent'];
for (const sel of [':root', '.dark']) {
  check(theme[sel] && need.every((k) => k in theme[sel]), `${sel} define ${need.join(', ')}`);
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function parse(v, vars) {
  v = v.trim();
  let m;
  if ((m = v.match(/^var\((--[\w-]+)\)$/))) return parse(vars[m[1]], vars);
  if ((m = v.match(/^#([0-9a-f]{6})$/i))) {
    const n = parseInt(m[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255).map(lin), a: 1 };
  }
  if ((m = v.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+)%)?\s*\)$/))) {
    return { rgb: [m[1], m[2], m[3]].map((x) => lin(x / 255)), a: m[4] ? m[4] / 100 : 1 };
  }
  if ((m = v.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)%)?\s*\)$/))) {
    const [L, C, h] = [+m[1], +m[2], (+m[3] * Math.PI) / 180];
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
    ].map((x) => Math.min(1, Math.max(0, x)));
    return { rgb, a: m[4] ? m[4] / 100 : 1, L, C, H: +m[3] };
  }
  throw new Error(`cor não suportada: ${v}`);
}
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (x, y) => { const [p, q] = [lum(x), lum(y)].sort((a, b) => b - a); return (p + 0.05) / (q + 0.05); };
const hue = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { C: Math.hypot(a, b2), H: ((Math.atan2(b2, a) * 180) / Math.PI + 360) % 360 };
};

const rows = [];
for (const sel of [':root', '.dark']) {
  const vars = sel === '.dark' ? { ...theme[':root'], ...theme['.dark'] } : theme[':root'];
  const pairs = [
    ['--primary', '--primary-foreground'], ['--foreground', '--background'], ['--card-foreground', '--card'],
    ['--popover-foreground', '--popover'], ['--secondary-foreground', '--secondary'], ['--accent-foreground', '--accent'],
    ['--sidebar-foreground', '--sidebar'], ['--sidebar-primary-foreground', '--sidebar-primary'],
    ['--sidebar-accent-foreground', '--sidebar-accent'], ['--muted-foreground', '--background'],
    ['--muted-foreground', '--muted']
  ];
  for (const [fg, bg] of pairs) {
    const c = contrast(parse(vars[fg], vars).rgb, parse(vars[bg], vars).rgb);
    rows.push(`${sel.padEnd(5)} ${fg} / ${bg}: ${c.toFixed(2)}`);
    check(c >= 4.5, `contraste ${sel} ${fg}/${bg} = ${c.toFixed(2)} >= 4.5`);
  }
  // destructive como fundo de botão com texto branco; e como texto sobre o fundo
  const dBg = contrast(parse(vars['--destructive'], vars).rgb, parse(vars['--background'], vars).rgb);
  rows.push(`${sel.padEnd(5)} --destructive / --background: ${dBg.toFixed(2)}`);
  check(dBg >= 3, `contraste ${sel} --destructive/--background = ${dBg.toFixed(2)} >= 3`);
  for (const [k, v] of Object.entries(vars)) {
    if (k.startsWith('--badge-') || k === '--radius') continue;
    const c = parse(v, vars);
    const { C, H } = hue(c.rgb);
    if (C >= 0.01 && H >= 300 && H <= 340) bad(`${sel} ${k} (${v}) tem matiz ${H.toFixed(0)} (magenta)`);
  }
}
const OPAQUE = [':root', '.dark'].flatMap((s) => Object.keys(theme[s]));
// Todo token de cor do globals.css original, fora badge, deve ser sobrescrito pelo tema nos dois blocos.
const orig = blocks(readFileSync(join(ROOT, 'frontend/src/styles/globals.css'), 'utf8'));
for (const sel of [':root', '.dark']) {
  const miss = Object.keys(orig[sel]).filter((k) => !k.startsWith('--badge-') && !/^--(radius|font-)/.test(k) && !/^--text-/.test(k) && !(k in theme[sel]));
  check(miss.length === 0, `${sel}: tema cobre todos os tokens de cor do upstream${miss.length ? ' (faltam ' + miss.join(', ') + ')' : ''}`);
}
check(OPAQUE.length > 0, 'tema não vazio');
// --- falha alta ---
function failCase(name, mutate, rx) {
  const d = mkdtempSync(join(tmpdir(), 'psj-fail-'));
  for (const f of ['frontend/src/styles/globals.css', 'frontend/src/app/layout.tsx']) {
    mkdirSync(dirname(join(d, f)), { recursive: true });
    cpSync(join(ROOT, f), join(d, f));
  }
  cpSync(join(ROOT, 'psj'), join(d, 'psj'), { recursive: true });
  mutate(d);
  let code = 0, err = '';
  try { execFileSync('bash', [join(ROOT, 'psj/rebrand.sh'), d], { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { code = e.status ?? 1; err = String(e.stderr); }
  check(code !== 0 && rx.test(err), `${name}: sai != 0 com mensagem (${code})`);
}
failCase('layout com themeColor em outro formato', (d) => {
  const f = join(d, 'frontend/src/app/layout.tsx');
  writeFileSync(f, readFileSync(f, 'utf8').replace(/'/g, '"'));
}, /themeColor não ajustado/);
failCase('frontend sem globals.css', (d) => rmSync(join(d, 'frontend/src/styles/globals.css')), /globals\.css não existe/);
failCase('frontend sem layout.tsx', (d) => rmSync(join(d, 'frontend/src/app/layout.tsx')), /layout\.tsx não existe/);

console.log(rows.join('\n'));
console.log(fails ? `\n${fails} falha(s)` : '\ntudo ok');
process.exit(fails ? 1 : 0);
