/**
 * VIS-03.A · C8 · Regresión del build de producción de Classic (ESTRICTA).
 *
 * Construye la tienda con `vite build` (la misma configuración de producción) en
 * una carpeta temporal y compara la huella sha256 de CADA archivo del resultado
 * con la línea base guardada en scripts/vis03a/classic-bundle.base.json.
 *
 *   node scripts/vis03a/classic-bundle.mjs              compara (sale con 1 si algo cambió)
 *   node scripts/vis03a/classic-bundle.mjs --escribir   graba la línea base (sólo con el código
 *                                                       de la tienda idéntico al commit BASE)
 *   node scripts/vis03a/classic-bundle.mjs --dos-veces  además construye dos veces y exige que
 *                                                       el resultado sea idéntico (determinismo)
 *
 * Dos modos de build:
 *   apagado   VITE_TEMPLATE_APPS sin definir: es lo que hoy sirve producción. Es
 *             ESTRICTO: tiene que ser idéntico byte por byte. Ningún cambio en
 *             src/templates (núcleo, piezas, recetas) puede alterar este build.
 *   prendido  VITE_TEMPLATE_APPS=1. Se informa qué archivos cambiaron; es estricto
 *             sólo si se pide con --prendido-estricto (lo esperable en A.2+ es que
 *             cambien los chunks de plantillas y, por sus nombres, la entrada).
 *
 * Variables de entorno: se usan valores FIJOS y falsos (ninguna credencial) y se
 * ignoran los .env del repo, para que la huella dependa sólo del código.
 * No escribe en dist/ ni toca la red.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BASE, git, hasGit, repoRoot } from './lib.mjs';

// Un error del propio script (no poder borrar la carpeta temporal, un build que no arranca) no es «el build cambió»:
// sale con 2 y lo dice, para que nadie (tampoco mutantes.mjs) lo lea como un veredicto. 1 queda sólo para «cambió».
process.on('uncaughtException', (e) => {
  console.error(`C8 · ERROR del script, sin veredicto: ${e?.stack || e}`);
  process.exit(2);
});
const args = new Set(process.argv.slice(2));
const BASELINE = resolve(repoRoot, 'scripts/vis03a/classic-bundle.base.json');
const WORK = resolve(repoRoot, 'node_modules/.cache/vis03a/bundle');
const EMPTY_ENV = resolve(WORK, 'env-vacio');
/** Lo que entra al build además de src/: si cambia, la línea base deja de valer. */
const INPUTS = ['src', 'index.html', 'public', 'vite.config.ts', 'package-lock.json', 'tsconfig.json'];

const FIXED_ENV = {
  VITE_SUPABASE_URL: 'https://vis03a.invalid',
  VITE_SUPABASE_ANON_KEY: 'vis03a-clave-falsa',
  VITE_DEV_SLUG: '',
  VITE_DEV_DOMAIN: '',
  VITE_PREVIEW_PARENT_ORIGINS: 'https://procurva.app',
  VITE_TRYON_FRAME_ORIGIN: '',
  VITE_CLARITY_ENABLED: '1',
  VITE_CLARITY_BUSQUEDA_RESUELTA: '1',
};

function hashDir(dir, prefix = '') {
  const out = {};
  for (const name of readdirSync(dir).sort()) {
    const p = resolve(dir, name);
    const key = prefix ? `${prefix}/${name}` : name;
    if (statSync(p).isDirectory()) Object.assign(out, hashDir(p, key));
    else out[key] = createHash('sha256').update(readFileSync(p)).digest('hex');
  }
  return out;
}

async function buildOnce(mode, tag) {
  const { build } = await import('vite');
  for (const k of Object.keys(process.env)) if (k.startsWith('VITE_')) delete process.env[k];
  Object.assign(process.env, FIXED_ENV);
  if (mode === 'prendido') process.env.VITE_TEMPLATE_APPS = '1';
  const outDir = resolve(WORK, `${mode}-${tag}`);
  // En Windows otro proceso (antivirus, indexador) puede retener un momento un archivo recién escrito y el
  // borrado da EPERM/EBUSY (el reintento propio de rmSync no cubre EPERM): se reintenta hasta 10 s y, si sigue, es un error del script.
  for (let i = 0; ; i++) {
    try {
      rmSync(outDir, { recursive: true, force: true });
      break;
    } catch (e) {
      if (i >= 20 || !['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  mkdirSync(EMPTY_ENV, { recursive: true });
  await build({
    root: repoRoot,
    configFile: resolve(repoRoot, 'vite.config.ts'),
    envDir: EMPTY_ENV,
    mode: 'production',
    logLevel: 'error',
    build: { outDir, emptyOutDir: true },
  });
  return hashDir(outDir);
}

function diff(a, b) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return keys.filter((k) => a[k] !== b[k]).map((k) => `${k}: ${a[k] ? a[k].slice(0, 12) : '(no estaba)'} → ${b[k] ? b[k].slice(0, 12) : '(ya no está)'}`);
}

const t0 = Date.now();
const result = {};
for (const mode of ['apagado', 'prendido']) {
  result[mode] = await buildOnce(mode, 'a');
  if (args.has('--dos-veces')) {
    const again = await buildOnce(mode, 'b');
    const d = diff(result[mode], again);
    if (d.length) {
      console.error(`C8 · el build ${mode} NO es determinista:\n  ${d.join('\n  ')}`);
      process.exit(1);
    }
    console.log(`C8 · build ${mode}: dos corridas idénticas (${Object.keys(again).length} archivos)`);
  }
}

if (args.has('--escribir')) {
  if (!hasGit()) throw new Error('--escribir necesita git');
  try {
    git(['diff', '--quiet', BASE, '--', ...INPUTS]);
  } catch {
    console.error(`C8 · no grabo la línea base: el código de la tienda difiere de ${BASE} (src, index.html, public, vite.config, lock).`);
    process.exit(1);
  }
  writeFileSync(BASELINE, `${JSON.stringify({ _comment: 'VIS-03.A C8: huella sha256 de cada archivo del build de producción (vite build), con entorno fijo y falso. Se regenera sólo con el código igual al commit base (--escribir).', base: BASE, ...result }, null, 2)}\n`);
  console.log(`C8 · línea base grabada desde ${BASE}: apagado ${Object.keys(result.apagado).length} archivos, prendido ${Object.keys(result.prendido).length}`);
  process.exit(0);
}

const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
const off = diff(base.apagado, result.apagado);
const on = diff(base.prendido, result.prendido);
console.log(`C8 · base ${base.base} · ${Math.round((Date.now() - t0) / 1000)} s`);
console.log(off.length ? `C8 · APAGADO (lo que sirve producción) CAMBIÓ en ${off.length} archivo(s):\n  ${off.join('\n  ')}` : `C8 · apagado: idéntico (${Object.keys(result.apagado).length} archivos)`);
console.log(on.length ? `C8 · prendido: ${on.length} archivo(s) distintos (informe):\n  ${on.join('\n  ')}` : `C8 · prendido: idéntico (${Object.keys(result.prendido).length} archivos)`);
if (off.length || (args.has('--prendido-estricto') && on.length)) process.exit(1);
