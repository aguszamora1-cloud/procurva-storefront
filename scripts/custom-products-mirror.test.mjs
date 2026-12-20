/**
 * Espejo · productos de una sección del comercio: Classic y las plantillas eligen lo mismo.
 *
 * components/home/CustomProductsSection (Classic) no exporta su selección y Classic no se
 * toca, así que src/templates/core/home/customProducts.ts es una copia. Esta prueba ejecuta
 * el COMPONENTE REAL de Classic (con los hooks y la grilla simulados) y la copia con los
 * mismos datos, y exige el mismo resultado: productos, orden, título, volanta, cantidad,
 * grilla o carrusel y categoría del enlace. Si cambia uno solo de los dos, falla.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLASSIC = 'src/components/home/CustomProductsSection.tsx';
const WORK = mkdtempSync(resolve(tmpdir(), 'espejo-productos-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));

/** Lo que rodea a la selección de Classic: datos de la prueba en lugar de la red y el contexto. */
const STUBS = {
  '@/context/PromotionsContext': 'export const usePromotions = () => ({promoForProduct: () => null});',
  react: 'export const useMemo = (f) => f();',
  '@/hooks/useProducts': 'export const useProducts = () => globalThis.__espejo.productos;',
  '@/context/StoreProvider': 'export const useStore = () => globalThis.__espejo.tienda;',
  '@/components/home/ProductsSection': 'export const ProductsSection = () => null;',
};
async function bundle(name, contents, stubs) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    jsx: 'automatic',
    jsxImportSource: 'espejo',
    alias: { '@': resolve(root, 'src') },
    define: { 'import.meta.env': '{}' },
    logLevel: 'silent',
    plugins: [
      {
        name: 'espejo',
        setup(b) {
          b.onResolve({ filter: /^espejo\/jsx-(dev-)?runtime$/ }, () => ({ path: 'jsx', namespace: 'espejo' }));
          if (stubs) b.onResolve({ filter: /.*/ }, (a) => (a.importer.replace(/\\/g, '/').endsWith(CLASSIC) && a.path in STUBS ? { path: a.path, namespace: 'espejo' } : undefined));
          b.onLoad({ filter: /.*/, namespace: 'espejo' }, (a) => ({
            contents: a.path === 'jsx' ? 'export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx; export const jsxDEV = jsx; export const Fragment = "f";' : STUBS[a.path],
            loader: 'js',
          }));
        },
      },
    ],
  });
  return import(pathToFileURL(outfile).href);
}
const classic = await bundle('classic', `export { CustomProductsSection } from './${CLASSIC.replace('.tsx', '')}';`, true);
const copia = await bundle('copia', "export { customProductsPlan } from './src/templates/core/home/customProducts'; export { homeSectionCards } from './src/templates/core/home/plan'; export { limitSectionCards } from '@/lib/homeSections';", false);

/** Lo que Classic le pasa a su grilla, en los términos de la copia. */
function deClassic(products, content, storeType, display) {
  globalThis.__espejo = { productos: { products, isLoading: false }, tienda: { storeType, productsDisplayMode: display } };
  const { props } = classic.CustomProductsSection({ section: { id: 'x', content } });
  const m = /^\/productos\?categoria=(.*)$/.exec(props.linkTo ?? '');
  if (props.linkTo) assert.ok(m, `enlace de Classic con otra forma: ${props.linkTo}`);
  return { products: props.products, heading: props.title, label: (props.label || '').trim(), maxItems: props.maxItems, display: props.display, categoryName: m ? decodeURIComponent(m[1]) : null };
}

// ── Datos al azar (determinísticos) ──────────────────────────────────────────
let seed = 72;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const one = (xs) => xs[Math.floor(rnd() * xs.length)];
const CATS = ['Remeras', 'Camperas y buzos', 'Pantalones', 'Niños', 'Accesorios'];
const BRANDS = ['Nike', 'NIKE', ' Adidas ', 'Jordán', '', null];
const SEGMENTS = ['Hombre', 'hombre', 'Mujer', 'Unisex', null];
const product = (i) => {
  const cats = CATS.filter(() => rnd() < 0.4);
  const base = one([9999, 15000, 25000.5, 40000, 0]);
  return {
    id: `p${i}`,
    name: `Producto ${i}`,
    category: cats[0] ?? one(['Remeras', null]),
    ...(rnd() < 0.7 ? { categories: cats } : {}),
    brand: one(BRANDS),
    segment: one(SEGMENTS),
    retail_price: base,
    retail_price_card: one([null, base * 1.2]),
    retail_price_transfer: one([null, base]),
    wholesale_price: one([null, 5000, 8000, '7000', 12000]),
    display_variants_separately: rnd() < 0.5,
    created_at: `2026-0${1 + (i % 9)}-1${i % 9}`,
    product_variants: ['Negro', 'Rojo'].filter(() => rnd() < 0.7).map((color, k) => ({ id: `${i}-${k}`, color, size: 'M', stock: one([0, 2]), image_url: null })),
  };
};
const VALUES = { category: [...CATS, 'remeras', ' NIÑOS ', 'No existe'], brand: ['nike', 'Adidas', 'JORDÁN', 'No existe'], segment: ['hombre', 'Mujer ', 'No existe'], all: ['', 'Remeras'], otro: ['Remeras'] };
const content = () => {
  const source = one([undefined, 'all', 'category', 'category', 'brand', 'segment', 'otro']);
  return {
    source,
    value: one([undefined, '', '  ', ...(VALUES[source ?? 'all'] ?? [])]),
    heading: one([undefined, '', '  ', 'Shop the look', ' Sets ']),
    label: one([undefined, '', ' Nuevo ', 'Temporada']),
    sort: one([undefined, 'default', 'newest', 'price_asc', 'price_desc']),
    max_items: one([undefined, 0, -3, 1, 4, 12, 48, 60, '8', null]),
    display_mode: one([undefined, 'grid', 'carousel', 'otro']),
  };
};

test('la copia de las plantillas elige lo mismo que Classic (3000 casos)', () => {
  const vistos = { filtrados: 0, porPrecio: 0, mayorista: 0, conEnlace: 0, vacios: 0, carrusel: 0 };
  for (let k = 0; k < 3000; k++) {
    const products = Array.from({ length: one([0, 1, 5, 14, 30]) }, (_, i) => product(i));
    const c = content();
    const storeType = one(['retail', 'wholesale']);
    const storeDisplay = one(['grid', 'carousel']);
    const caso = `caso ${k}: ${JSON.stringify(c)} ${storeType}`;
    const antes = products.map((p) => p.id);
    const a = deClassic(products, c, storeType, storeDisplay);
    const b = copia.customProductsPlan(products, c, storeType, storeDisplay);
    assert.deepEqual(b.products.map((p) => p.id), a.products.map((p) => p.id), `productos y orden · ${caso}`);
    assert.ok(b.products.every((p, i) => p === a.products[i]), `los mismos objetos · ${caso}`);
    const { products: _a, ...restoA } = a;
    const { products: _b, ...restoB } = b;
    assert.deepEqual(restoB, restoA, caso);
    assert.deepEqual(products.map((p) => p.id), antes, `el catálogo no se reordena · ${caso}`);
    // El corte en tarjetas por color es la misma función de Classic.
    assert.deepEqual(copia.homeSectionCards(b.products, b.maxItems).cards.map((p) => p.card_key ?? p.id), copia.limitSectionCards(a.products, a.maxItems).cards.map((p) => p.card_key ?? p.id), `tarjetas · ${caso}`);
    if (b.products.length && b.products.length < products.length) vistos.filtrados++;
    if (/^price/.test(c.sort ?? '') && b.products.length > 2) vistos.porPrecio++;
    if (/^price/.test(c.sort ?? '') && storeType === 'wholesale' && b.products.length > 2) vistos.mayorista++;
    if (b.categoryName) vistos.conEnlace++;
    if (products.length && !b.products.length) vistos.vacios++;
    if (b.display === 'carousel') vistos.carrusel++;
  }
  // La muestra no es trivial: aparece cada rama que la copia reproduce.
  for (const [rama, n] of Object.entries(vistos)) assert.ok(n > 100, `${rama}: ${n} casos`);
});

test('mientras carga el catálogo, ninguna de las dos pinta la sección', () => {
  globalThis.__espejo = { productos: { products: [], isLoading: true }, tienda: { storeType: 'retail', productsDisplayMode: 'grid' } };
  assert.equal(classic.CustomProductsSection({ section: { id: 'x', content: {} } }), null);
  assert.match(readFileSync(resolve(root, 'src/templates/mostrador/Sections.tsx'), 'utf8'), /if \(isLoading \|\| cards\.length === 0\) return null;/);
});

test('Mostrador usa la copia del núcleo (no otra selección propia)', () => {
  const src = readFileSync(resolve(root, 'src/templates/mostrador/Sections.tsx'), 'utf8');
  assert.match(src, /customProductsPlan\(products, c, storeType, productsDisplayMode === 'carousel' \? 'carousel' : 'grid'\)/);
  assert.match(src, /homeSectionCards\(plan\.products, plan\.maxItems\)\.cards/);
});
