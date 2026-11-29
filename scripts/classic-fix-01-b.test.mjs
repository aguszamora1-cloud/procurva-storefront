/**
 * CLASSIC-FIX-01 · Bloque B: links, portada y volanta. Corre con
 * `npm run test:classic-fix-b`. La comprobación en navegador está en
 * e2e/classic-fix-01/visual.mjs.
 *
 *  1. storeLinkTarget: qué link del comercio es de la tienda (misma pestaña) y
 *     cuál de afuera (otra pestaña).
 *  2. Guardas: los banners y la portada de Classic no vuelven a abrir links de
 *     la tienda en otra pestaña; la portada mide el alto visible menos lo de
 *     arriba (sin 100vh fijo); Destacados sin volanta de fábrica.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/classic-fix-01-b-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export * from './src/lib/storeLink.ts'; export { normalizeStoreConfig } from './src/lib/storeConfig.ts';`,
    resolveDir: repoRoot,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  alias: { '@': resolve(repoRoot, 'src') },
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent',
  outfile,
});
const M = await import(pathToFileURL(outfile).href);
const code = (f) => readFileSync(resolve(repoRoot, f), 'utf8');
const HOST = 'mitienda.procurva.app';

test('1. links de la tienda: misma pestaña', () => {
  assert.deepEqual(M.storeLinkTarget('/categoria/Remeras', HOST), { internal: true, href: '/categoria/Remeras' });
  assert.deepEqual(M.storeLinkTarget('  /productos?orden=precio ', HOST), { internal: true, href: '/productos?orden=precio' });
  assert.deepEqual(M.storeLinkTarget('https://mitienda.procurva.app/categoria/Sets#x', HOST), { internal: true, href: '/categoria/Sets#x' });
  assert.deepEqual(M.storeLinkTarget('HTTPS://MiTienda.procurva.app', HOST), { internal: true, href: '/' });
});

test('1b. links de afuera: otra pestaña, con protocolo', () => {
  assert.deepEqual(M.storeLinkTarget('https://example.org/x', HOST), { internal: false, href: 'https://example.org/x' });
  assert.deepEqual(M.storeLinkTarget('instagram.com/tienda', HOST), { internal: false, href: 'https://instagram.com/tienda' });
  assert.deepEqual(M.storeLinkTarget('wa.me/5493410000000', HOST), { internal: false, href: 'https://wa.me/5493410000000' });
  assert.deepEqual(M.storeLinkTarget('//otro.com/x', HOST), { internal: false, href: 'https://otro.com/x' }, 'protocolo relativo no es una ruta');
  assert.deepEqual(M.storeLinkTarget('mailto:hola@tienda.com', HOST), { internal: false, href: 'mailto:hola@tienda.com' });
  assert.deepEqual(M.storeLinkTarget('https://otratienda.procurva.app/x', HOST), { internal: false, href: 'https://otratienda.procurva.app/x' });
  assert.equal(M.storeLinkTarget('', HOST), null);
  assert.equal(M.storeLinkTarget(null, HOST), null);
});

test('2a. banners y portada de Classic: sin target=_blank fijo en links del comercio', () => {
  const banner = code('src/components/home/CustomBannerSection.tsx');
  assert.doesNotMatch(banner, /target="_blank"/);
  assert.equal((banner.match(/<SectionLink to=\{(slide|sl)\.link_url\}/g) ?? []).length, 2);
  const hero = code('src/components/Hero.tsx');
  assert.doesNotMatch(hero, /href=\{slide\.link\} target="_blank"/);
  assert.match(hero, /<SectionLink to=\{slide\.link\}/);
  const link = code('src/components/SectionLink.tsx');
  assert.match(link, /storeLinkTarget\(/);
  assert.match(link, /rel="noopener noreferrer"/);
});

test('2b. portada: alto visible menos lo de arriba, sin 100vh fijo en escritorio', () => {
  const hero = code('src/components/Hero.tsx');
  assert.doesNotMatch(hero, /md:h-screen/, 'el 100vh fijo cortaba el botón');
  assert.equal((hero.match(/hero-fill'/g) ?? []).length, 2, 'caja y esqueleto miden lo mismo (sin salto)');
  assert.equal((hero.match(/hero-fit-max[' ]/g) ?? []).length, 2);
  assert.match(hero, /useHeroOffset\(sectionRef/);
  const css = code('src/styles/globals.css');
  assert.match(css, /\.hero-fill \{\s*height: calc\(100vh - var\(--hero-offset, 0px\)\);\s*height: calc\(100svh - var\(--hero-offset, 0px\)\);/);
});

test('2c. Destacados sin volanta de fábrica; la del comercio se respeta', () => {
  const store = (settings) =>
    M.normalizeStoreConfig({ company_id: 'c1', name: 'T', slug: 't', plan: 'TIENDA', store_type: 'retail', settings });
  assert.equal(store({}).sectionHeadings.featured.label, '');
  assert.equal(store({}).sectionHeadings.featured.title, 'Destacados');
  assert.equal(store({ section_titles: { featured: { subtitle: 'Elegidos' } } }).sectionHeadings.featured.label, 'Elegidos');
  // Las demás volantas de fábrica no cambian.
  assert.equal(store({}).sectionHeadings.new_arrivals.label, 'Recién llegados');
  assert.equal(store({}).sectionHeadings.categories.label, 'Explorá');
});
