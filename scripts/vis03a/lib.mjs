/**
 * VIS-03.A · utilidades comunes de los contratos de plantillas.
 *
 * Sólo lectura de archivos del repo (y de git, cuando una prueba lo pide). No
 * importa código de la tienda ni toca la red.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const SRC = resolve(repoRoot, 'src');
export const TEMPLATES = resolve(SRC, 'templates');

/**
 * Commit de referencia de VIS-03.A: origin/main de la tienda integrado en la rama.
 * Primero 8ef09c1 (al aprobar el plan, 03/12/2026); desde H0 (08/12/2026) ceddf33; desde H0.1 (09/12/2026) 2b0a02b; desde H0.2 (09/12/2026) 1e14c36; desde H0.3 (11/12/2026) 55b24c4; desde H0.4 (12/12/2026) 3de43db; desde la integración de combos (14/12/2026, PR #62) 9d480f9; desde la integración de #64–#67 (14/12/2026) da8cbb4.
 * Las v1, TemplateApp y la línea base de C8 se comparan contra este commit.
 * Se puede pisar con VIS03A_BASE (por ejemplo, para correr sobre otra base).
 */
export const BASE = process.env.VIS03A_BASE || 'da8cbb4';

/**
 * LEG (privacidad y cumplimiento), integrado con aprobación de Agus el 15/12/2026:
 * main ef9c901 (Mostrador) + LEG + LEG en Mostrador (integ/leg-tienda 20b7b4c).
 * LEG cambia archivos que esta suite congela: el pie de las v1 (pieza legal), TemplateApp
 * y App (capa de privacidad y rutas legales), main.tsx (consentimiento), writeGuard,
 * Checkout y el host de recetas. Los controles de CONGELAMIENTO comparan contra esta base;
 * los de EXTRACCIÓN (lo que hacía el código antes de VIS-03) siguen contra BASE.
 * Se puede pisar con VIS03A_BASE_LEG.
 */
export const BASE_LEG = process.env.VIS03A_BASE_LEG || '20b7b4c';

/** Kits de la v1 (congelados) y kit de referencia. */
export const V1_KITS = ['atelier', 'distrito', 'momentum'];
export const REFERENCE_KIT = 'atelier2';

export const rel = (abs) => relative(repoRoot, abs).split(sep).join('/');
export const read = (p) => readFileSync(resolve(repoRoot, p), 'utf8');
export const exists = (p) => existsSync(resolve(repoRoot, p));

/** Archivos de un directorio (recursivo) con la extensión pedida, como rutas del repo. */
export function files(dir, re = /\.(tsx?|css)$/) {
  const abs = resolve(repoRoot, dir);
  if (!existsSync(abs)) return [];
  const out = [];
  for (const name of readdirSync(abs)) {
    const p = resolve(abs, name);
    if (statSync(p).isDirectory()) out.push(...files(rel(p), re));
    else if (re.test(name)) out.push(rel(p));
  }
  return out.sort();
}

/** Código sin comentarios (bloque y línea), para que un comentario no cuente como uso. */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));
}

/** Especificadores de import estáticos y dinámicos de un archivo. */
export function importsOf(src) {
  const code = stripComments(src);
  const out = new Set();
  for (const m of code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) out.add(m[1]);
  for (const m of code.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.add(m[1]);
  for (const m of code.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) out.add(m[1]);
  return [...out];
}

/** Resuelve un import relativo o con `@/` a una ruta del repo existente (o null si es un paquete). */
export function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith('@/')) base = resolve(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(repoRoot, dirname(fromFile), spec);
  else return null;
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts'), resolve(base, 'index.tsx')]) {
    if (existsSync(cand) && statSync(cand).isFile()) return rel(cand);
  }
  return null;
}

/**
 * Cierre de imports desde unos archivos de entrada, sin salir de `src/`.
 * Devuelve el conjunto de rutas del repo alcanzables (incluye las entradas).
 */
export function importClosure(entries, stop = () => false) {
  const seen = new Set();
  const stack = [...entries];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || !exists(f)) continue;
    seen.add(f);
    if (!/\.(tsx?)$/.test(f) || stop(f)) continue;
    for (const spec of importsOf(read(f))) {
      const r = resolveImport(f, spec);
      if (r && !seen.has(r)) stack.push(r);
    }
  }
  return seen;
}

/**
 * Archivos de un kit (su carpeta) y lo que importa de templates/ (shared, core…).
 * El recorrido no entra al montaje (TemplateApp, del que los kits importan el tipo
 * TemplateKit) ni a otros kits: si no, el alcance de uno arrastraría a todos.
 */
export function kitScope(kit) {
  const own = files(`src/templates/${kit}`);
  const otherKit = (f) => {
    const m = f.match(/^src\/templates\/([^/]+)\//);
    return m && m[1] !== kit && !['shared', 'core', 'parts'].includes(m[1]);
  };
  const stop = (f) => f === 'src/templates/TemplateApp.tsx' || otherKit(f);
  const closure = new Set([...importClosure(own.filter((f) => /\.tsx?$/.test(f)), stop)].filter((f) => !stop(f)));
  const templatesOnly = [...closure].filter((f) => f.startsWith('src/templates/'));
  return { own, templates: [...new Set([...own, ...templatesOnly])].sort(), closure };
}

/** ¿Hay git en el repo? Las pruebas que lo necesitan fallan explícitamente sin él (no se saltean solas). */
export function hasGit() {
  try {
    execFileSync('git', ['rev-parse', '--git-dir'], { cwd: repoRoot, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

export function git(args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Contenido de un archivo en un commit (null si no existía). Normaliza CRLF. */
export function gitShow(commit, path) {
  try {
    return git(['show', `${commit}:${path}`]).replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
}

/** Tabla de texto simple para los informes (sin dependencias). */
export function table(rows, cols) {
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  const line = (vals) => vals.map((v, i) => String(v ?? '').padEnd(w[i])).join(' | ');
  return [line(cols), w.map((n) => '-'.repeat(n)).join('-|-'), ...rows.map((r) => line(cols.map((c) => r[c])))].join('\n');
}

/** Imprime un informe sólo si VIS03A_INFORME=1 o si se pide con --informe; siempre cabe en la salida de node --test. */
export function report(title, body) {
  if (process.env.VIS03A_SILENCIO === '1') return;
  console.log(`\n── ${title} ──\n${body}`);
}
