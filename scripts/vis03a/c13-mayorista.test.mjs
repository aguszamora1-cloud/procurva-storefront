/**
 * VIS-03.A · C13 · Atelier 2 nunca se monta en una tienda mayorista (D-H4, 08/12/2026).
 *
 * Tres capas, cada una con su prueba:
 *   1. Registro: Atelier 2 no es una plantilla aplicable (ni kit en APP_KITS ni
 *      definición en STORE_TEMPLATES). Ninguna tienda puede guardarla.
 *   2. Producción: la decisión real (lib/templateApp · decideTemplateApp) no da
 *      plantilla a ninguna tienda que no sea minorista, para cada plantilla del
 *      registro. Y el montaje de Atelier 2 existe sólo en vite DEV y sólo en la
 *      vista previa de desarrollo.
 *   3. Desarrollo: el propio kit (atelier2/Atelier2.tsx) muestra un aviso y no
 *      monta el marco ni las páginas cuando la tienda es mayorista. TemplateApp
 *      está congelado (C9), por eso la barrera vive en el kit.
 *
 * ESTRICTA.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { read, repoRoot } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c13-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

async function bundle(name, contents, plugins = []) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'tsx' },
    bundle: true, format: 'esm', platform: 'node', outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    jsx: 'automatic',
    nodePaths: [resolve(repoRoot, 'node_modules')],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    plugins,
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

test('C13.1 · Atelier 2 no está en el registro de plantillas (ninguna tienda puede aplicarla)', async () => {
  const reg = await bundle('registro', `export { APP_KITS, STORE_TEMPLATES } from './src/lib/storeTemplates';`);
  assert.ok(!reg.APP_KITS.some((k) => /atelier2|atelier-2/i.test(k)), `APP_KITS: ${reg.APP_KITS}`);
  for (const d of reg.STORE_TEMPLATES) {
    assert.doesNotMatch(JSON.stringify(d), /atelier2|atelier-2/i, d.id);
    if (d.id === 'atelier') assert.equal(d.components?.app?.kit, 'atelier', 'atelier del registro = Atelier 1');
  }
});

test('C13.2 · producción: ninguna plantilla se monta fuera del canal minorista (decideTemplateApp real)', async () => {
  const m = await bundle('decision', `export { decideTemplateApp } from './src/lib/templateApp'; export { STORE_TEMPLATES } from './src/lib/storeTemplates';`);
  const apps = m.STORE_TEMPLATES.filter((d) => d.components?.app);
  assert.ok(apps.length >= 3, 'hay plantillas con tienda completa para probar');
  const base = { enabled: true, outfitsSection: false, mostrarOutfit: false, outfits: [] };
  for (const d of apps) {
    const template = { id: d.id, version: d.version };
    // Control: minorista sí monta (si no, la prueba no probaría nada).
    assert.deepEqual(m.decideTemplateApp({ ...base, template, storeType: 'retail' }), { kit: d.components.app.kit, block: null }, `${d.id} minorista`);
    assert.deepEqual(m.decideTemplateApp({ ...base, template, storeType: 'wholesale' }), { kit: null, block: 'mayorista' }, `${d.id} mayorista`);
    for (const storeType of [null, undefined, '', 'WHOLESALE', 'Retail', 'mayorista', 'store_2'])
      assert.equal(m.decideTemplateApp({ ...base, template, storeType }).kit, null, `${d.id} · ${String(storeType)}`);
  }
});

test('C13.2 · producción: Atelier 2 sólo existe en vite DEV y en la vista previa de desarrollo', () => {
  const host = strip(read('src/templates/TemplateApp.tsx'));
  assert.match(host, /const ATELIER2_DEV: ComponentType \| null = import\.meta\.env\.DEV\s*\?\s*lazy\(\(\) => import\('\.\/atelier2\/Atelier2'\)/);
  // La definición y la línea de montaje (condición y valor), condicionada a la vista previa de desarrollo de Atelier.
  assert.equal((host.match(/ATELIER2_DEV/g) ?? []).length, 3, 'ATELIER2_DEV: la definición y la línea de montaje');
  assert.match(host, /const Kit = ATELIER2_DEV && devPreview && id === 'atelier' && devAtelier2 \? ATELIER2_DEV : KITS\[id\];/);
  assert.doesNotMatch(host, /import\(['"]\.\/atelier2\/Atelier2['"]\)[\s\S]*import\(['"]\.\/atelier2\/Atelier2['"]\)/, 'un solo import del kit');
  assert.match(strip(read('src/templates/shared/devAtelier2.ts')), /export const devAtelier2: boolean =\s*import\.meta\.env\.DEV && /);
  // Ningún otro archivo de la tienda importa el kit.
  const app = strip(read('src/App.tsx'));
  assert.doesNotMatch(app, /atelier2/i);
});

/** El kit con sus páginas simuladas y el tipo de tienda leído de globalThis.__storeType. */
const kitFakes = {
  name: 'atelier2-simulado',
  setup(b) {
    const mods = {
      '@/context/StoreProvider': `export const useStoreType = () => globalThis.__storeType;`,
      './Chrome': `import { createElement } from 'react'; export const Atelier2Shell = ({ children }) => createElement('div', { id: 'marco' }, children);`,
      './Home': `export const Atelier2Home = () => null;`,
      './Catalog': `export const Atelier2Catalog = () => null;`,
      './Product': `export const Atelier2Product = () => null;`,
      './Cart': `export const Atelier2CartPage = () => null;`,
      './atelier2.css': ``,
    };
    b.onResolve({ filter: /^(@\/context\/StoreProvider|\.\/(Chrome|Home|Catalog|Product|Cart|atelier2\.css))$/ }, (a) => (a.importer.endsWith('Atelier2.tsx') || a.path.startsWith('@/') ? { path: a.path, namespace: 'fake' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: mods[a.path], loader: 'js', resolveDir: repoRoot }));
  },
};

test('C13.3 · desarrollo: el kit no monta el marco ni las páginas en una tienda mayorista', async () => {
  const m = await bundle('kit', `import { createElement } from 'react';
    import { renderToString } from 'react-dom/server.node';
    import { atelier2Kit } from './src/templates/atelier2/Atelier2';
    export function render(storeType) { globalThis.__storeType = storeType; return renderToString(createElement(atelier2Kit.Shell, null, createElement('p', { id: 'pagina' }, 'PAGINA'))); }`, [kitFakes]);
  const may = m.render('wholesale');
  assert.doesNotMatch(may, /PAGINA|id="marco"/, `mayorista: ${may}`);
  assert.match(may, /mayorista/i, 'mayorista: un aviso que lo dice');
  for (const st of ['retail', null, undefined]) {
    const out = m.render(st);
    assert.match(out, /<div id="marco"><p id="pagina">PAGINA<\/p><\/div>/, `${String(st)}: el marco con la página, sin nada más`);
  }
});
