/**
 * STOREFRONT-PERF-01 · ¿De dónde sale cada diferencia del build contra main?
 *
 * Construye un árbol con el mismo entorno fijo y falso que scripts/vis03a/classic-bundle.mjs y
 * guarda la huella de CADA MÓDULO ya transformado (sin los nombres con hash de los chunks, que
 * cambian en cadena). Después compara main con la rama. Sale con 1 si cambia un módulo, el CSS o
 * un archivo estático que no es de PERF-01. No reemplaza ni modifica C8: sólo informa.
 *
 *   node scripts/perf/atribuir-bundle.mjs --medir <arbol> <salida.json>
 *   node scripts/perf/atribuir-bundle.mjs --comparar <main.json> <rama.json>
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ENV = {
  VITE_SUPABASE_URL: 'https://vis03a.invalid',
  VITE_SUPABASE_ANON_KEY: 'vis03a-clave-falsa',
  VITE_DEV_SLUG: '',
  VITE_DEV_DOMAIN: '',
  VITE_PREVIEW_PARENT_ORIGINS: 'https://procurva.app',
  VITE_TRYON_FRAME_ORIGIN: '',
  VITE_CLARITY_ENABLED: '1',
  VITE_CLARITY_BUSQUEDA_RESUELTA: '1',
};
const PERF01 = new Set(['index.html', 'src/App.tsx', 'src/context/FirstPaintContext.tsx', 'src/context/StoreProvider.tsx', 'src/lib/tiendaTemprana.ts']);
// Con manualChunks en forma de objeto, Rollup crea un envoltorio de entrada por cada paquete CommonJS
// nombrado; con la forma de función (vite.config.ts de PERF-01) no. El código de React es el mismo.
const ENVOLTORIOS = new Set(['node_modules/react/index.js?commonjs-entry', 'node_modules/react-dom/index.js?commonjs-entry']);
// Única regla de CSS nueva: la clase del fade del gate (FirstPaintContext.tsx).
const REGLA_CSS = '.opacity-\\[0\\.01\\]{opacity:.01}';
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

async function construir(vite, root, prendido) {
  for (const k of Object.keys(process.env)) if (k.startsWith('VITE_')) delete process.env[k];
  Object.assign(process.env, ENV, prendido ? { VITE_TEMPLATE_APPS: '1' } : {});
  const envDir = join(tmpdir(), 'perf01-env-vacio');
  mkdirSync(envDir, { recursive: true });
  const raiz = root.replace(/\\/g, '/');
  const corta = (id) => {
    const s = id.replace(/\\/g, '/').replace(/\0/g, '');
    const nm = s.lastIndexOf('node_modules/');
    return nm >= 0 ? s.slice(nm) : s.replace(`${raiz}/`, '');
  };
  const modulos = {};
  const archivos = {};
  const chunk = {};
  const reglas = [];
  await vite.build({
    root,
    configFile: resolve(root, 'vite.config.ts'),
    envDir,
    mode: 'production',
    logLevel: 'error',
    build: { write: false },
    plugins: [{
      name: 'atribuir',
      enforce: 'post',
      moduleParsed(m) {
        if (m.code != null) modulos[corta(m.id)] = sha(m.code.replaceAll('\r\n', '\n').replaceAll(raiz, ''));
      },
      generateBundle(_, bundle) {
        for (const [n, o] of Object.entries(bundle)) {
          if (o.type === 'asset') {
            const nombre = n.replace(/-[\w-]{8}(\.\w+)$/, '$1');
            const css = nombre.endsWith('.css') ? Buffer.from(o.source).toString('utf8') : null;
            if (css?.includes(REGLA_CSS)) reglas.push(nombre + ' ' + REGLA_CSS);
            archivos[nombre] = sha(css ? css.replace(REGLA_CSS, '') : o.source);
          } else for (const id of Object.keys(o.modules)) chunk[corta(id)] = o.name;
        }
      },
    }],
  });
  return { modulos, archivos, chunk, reglas };
}

const distintos = (x, y) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).sort();
const [modo, p1, p2] = process.argv.slice(2);
if (modo === '--medir' && p1 && p2) {
  const root = resolve(p1);
  const salida = resolve(p2);
  const vite = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href);
  process.chdir(root);
  const r = { vite: createRequire(join(root, 'package.json'))('vite/package.json').version, apagado: await construir(vite, root, false), prendido: await construir(vite, root, true) };
  writeFileSync(salida, JSON.stringify(r, null, 1));
  console.log(`medido ${root} (vite ${r.vite})`);
} else if (modo === '--comparar' && p1 && p2) {
  const a = JSON.parse(readFileSync(p1, 'utf8'));
  const b = JSON.parse(readFileSync(p2, 'utf8'));
  let ajenos = 0;
  for (const m of ['apagado', 'prendido']) {
    console.log(`== plantillas ${m} · ${Object.keys(a[m].modulos).length} módulos en main, ${Object.keys(b[m].modulos).length} en la rama`);
    for (const que of ['modulos', 'archivos']) {
      for (const k of distintos(a[m][que], b[m][que])) {
        const propio = PERF01.has(k) || (ENVOLTORIOS.has(k) && !b[m][que][k]);
        if (!propio) ajenos++;
        console.log(`  ${propio ? 'PERF-01' : 'AJENO  '} ${que === 'archivos' ? 'archivo ' : ''}${k}: ${a[m][que][k] ?? '(no estaba)'} → ${b[m][que][k] ?? '(ya no está)'}`);
      }
    }
    console.log(`  regla de CSS de PERF-01: main [${a[m].reglas}] · rama [${b[m].reglas}]`);
    const mudados = distintos(a[m].chunk, b[m].chunk);
    console.log(`  módulos que cambian de chunk: ${mudados.length}`);
    for (const k of mudados) console.log(`    ${k}: ${a[m].chunk[k] ?? '(no estaba)'} → ${b[m].chunk[k] ?? '(ya no está)'}`);
  }
  console.log(ajenos ? `${ajenos} diferencia(s) AJENAS a PERF-01` : 'Toda la diferencia de código contra main sale de PERF-01');
  process.exit(ajenos ? 1 : 0);
} else {
  console.error('uso: --medir <arbol> <salida.json> | --comparar <main.json> <rama.json>');
  process.exit(2);
}
