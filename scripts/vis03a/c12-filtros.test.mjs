/**
 * VIS-03.A · C12 · Filtros del catálogo (A.5b): color, marca, segmento y precio.
 *
 * Prueba el núcleo (src/templates/core/catalog/filters.ts) con datos sintéticos:
 *  - agrupación de texto libre idéntica a `groupFreeValues` de Classic (que no se toca);
 *  - Y entre filtros, O dentro; color y talle en la misma variante; tarjeta por color;
 *  - opciones (menos de 2 = no se ofrece; 24 colores + los elegidos), conteos cruzados;
 *  - URL de ida y vuelta, valores inválidos y valores que no aplican a la vista;
 *  - sin filtros, la lista queda idéntica (mismo arreglo);
 *  - el núcleo no usa React, DOM ni almacenamiento, y no calcula precios;
 *  - tiempo con 1.000 productos.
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
import { read, repoRoot, stripComments, importsOf } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c12-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));

async function bundle(name, contents) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}' },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const F = await bundle('filters', "export * from './src/templates/core/catalog/filters';");

/** groupFreeValues de Classic, tal cual está en pages/ProductList.tsx (Classic no cambia). */
async function classicGroup() {
  const src = read('src/pages/ProductList.tsx').replace(/\r\n/g, '\n');
  const pick = (start, end) => {
    const i = src.indexOf(start);
    const j = src.indexOf(end, i);
    assert.ok(i >= 0 && j > i, `Classic: ${start}`);
    return src.slice(i, j + end.length);
  };
  const code = [pick('const norm = ', ';\n'), pick('const groupKey = ', ';\n'), pick('function groupFreeValues(', '\n}\n')].join('\n');
  return bundle('classic-group', `${code}\nexport { groupFreeValues, groupKey };`);
}

const v = (color, size, stock) => ({ color, size, stock, image_url: null });
const P = (id, o) => ({ id, name: id, categories: [], created_at: null, retail_price: 1000, product_variants: [], ...o });
const price = (p) => p.retail_price ?? 0;

// ── Agrupación de texto libre ─────────────────────────────────────────────────
const FREE = [
  ['Jordan', 'JORDAN', 'jordán', ' Jordan  ', 'Jor​dan', 'Nike', 'nike', 'NIKE', 'NIKE', 'Ñandú', 'ñandu', '', null, undefined, '   ', 'Adidas Originals', 'adidas  originals'],
  ['Masculino', 'masculino', 'Femenino', 'Unisex', 'UNISEX', 'unisex'],
  ['A', 'a', 'B'],
  ['ZZZ', 'zzz'],
];

test('C12 · marca y segmento se agrupan igual que Classic (etiqueta, clave y orden)', async () => {
  const C = await classicGroup();
  for (const values of FREE) {
    const classic = C.groupFreeValues(values);
    const ours = F.groupOptions(values.map((x) => [x]));
    assert.deepEqual(ours.map((o) => o.label), classic.labels, JSON.stringify(values));
    for (const o of ours) assert.equal(classic.labelByKey.get(o.key), o.label);
    for (const x of values) if ((x ?? '').trim()) assert.equal(F.filterKey(x), C.groupKey((x ?? '').replace(/\s+/g, ' ').trim()));
  }
});

test('C12 · sólo se agrupan mayúsculas, tildes y espacios: ningún parecido más', () => {
  const opts = F.groupOptions([['Azul'], ['azul'], ['Azul marino'], ['Azul Marino'], ['Azúl'], ['Negro'], ['Negro mate'], ['Gris melange'], ['Gris']]);
  assert.deepEqual(opts.map((o) => o.key), ['azul', 'azul marino', 'gris', 'gris melange', 'negro', 'negro mate']);
  assert.equal(opts.find((o) => o.key === 'azul').n, 3);
});

// ── Filtrado ────────────────────────────────────────────────────────────────
const CAT = [
  P('a', { brand: 'Norte', segment: 'Masculino', retail_price: 10000, product_variants: [v('Negro', 'S', 2), v('Rojo', 'M', 1), v('Blanco', 'L', 0)] }),
  P('b', { brand: 'norte', segment: 'Femenino', retail_price: 25000, product_variants: [v('negro', 'M', 1)] }),
  P('c', { brand: 'Sur', segment: 'masculino', retail_price: 40000, product_variants: [v('Azul', 'S', 1), v('Azul', 'M', 0)] }),
  P('d', { brand: null, segment: null, retail_price: 0, product_variants: [v('Verde', 'M', 3)] }),
  // Tarjetas por color del mismo producto (como las arma toCatalogCards).
  P('e', { brand: 'Sur', retail_price: 18000, variant_color: 'Rojo', card_key: 'e-rojo', product_variants: [v('Rojo', 'S', 1), v('Azul', 'M', 1)] }),
  P('e', { brand: 'Sur', retail_price: 18000, variant_color: 'Azul', card_key: 'e-azul', product_variants: [v('Rojo', 'S', 1), v('Azul', 'M', 1)] }),
];
const ids = (list) => list.map((p) => p.card_key ?? p.id);
const sel = (o) => ({ ...F.EMPTY_FILTERS, ...o });

test('C12 · sin filtros la lista es la misma (mismo arreglo, nada se recalcula)', () => {
  assert.equal(F.applyFilters(CAT, F.EMPTY_FILTERS, null, price), CAT);
  assert.equal(F.applyFilters(CAT, F.EMPTY_FILTERS, 'M', price), CAT, 'el talle lo filtra view.ts, no los filtros');
});

test('C12 · Y entre filtros, O dentro de cada uno', () => {
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['negro'] }), null, price)), ['a', 'b']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['negro', 'verde'] }), null, price)), ['a', 'b', 'd']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ brands: ['norte', 'sur'] }), null, price)), ['a', 'b', 'c', 'e-rojo', 'e-azul']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['negro'], brands: ['sur'] }), null, price)), []);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ segment: 'masculino' }), null, price)), ['a', 'c']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ brands: ['norte'], segment: 'femenino' }), null, price)), ['b']);
});

test('C12 · color sólo con stock; con talle, color y talle en la misma variante', () => {
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['blanco'] }), null, price)), [], 'Blanco sin stock');
  // «a» tiene Negro en S y Rojo en M: «M negro» no existe en «a», sí en «b».
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['negro'] }), 'M', price)), ['b']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['azul'] }), 'M', price)), ['e-azul'], 'Azul M de «c» no tiene stock');
});

test('C12 · tarjeta por color: entra por el color de la tarjeta', () => {
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['rojo'] }), null, price)), ['a', 'e-rojo']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ colors: ['azul'] }), null, price)), ['c', 'e-azul']);
});

test('C12 · precio: extremos incluidos, uno solo o los dos', () => {
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ price: { min: 10000, max: 25000 } }), null, price)), ['a', 'b', 'e-rojo', 'e-azul']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ price: { min: 25001, max: null } }), null, price)), ['c']);
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ price: { min: null, max: 9999 } }), null, price)), ['d']);
  // El núcleo usa el precio que recibe, no uno propio.
  assert.deepEqual(ids(F.applyFilters(CAT, sel({ price: { min: 1, max: 1 } }), null, () => 1)), ids(CAT));
});

// ── Opciones y conteos ────────────────────────────────────────────────────────
test('C12 · opciones de la vista; con menos de 2, el filtro no se ofrece', () => {
  const f = F.catalogFacets(CAT, price);
  // Empate «Norte»/«norte»: la regla de Classic elige por orden alfabético (minúscula primero).
  assert.deepEqual(f.brands.map((o) => o.label), ['norte', 'Sur']);
  assert.deepEqual(f.segments.map((o) => [o.key, o.label]), [['femenino', 'Femenino'], ['masculino', 'masculino']]);
  // Colores: más frecuentes primero (productos distintos; las dos tarjetas de «e» son un producto por color).
  assert.deepEqual(f.colors.map((o) => o.key), ['azul', 'negro', 'rojo', 'verde']);
  assert.deepEqual(f.price, { min: 10000, max: 40000 });
  const one = F.catalogFacets([CAT[0], CAT[2]].map((p) => ({ ...p, brand: 'X', segment: 'Masculino' })), price);
  assert.deepEqual(one.brands, [], 'una sola marca');
  assert.deepEqual(one.segments, [], 'un solo segmento');
  assert.deepEqual(F.catalogFacets([CAT[0]], price).price, null, 'un solo precio');
  assert.deepEqual(F.catalogFacets([CAT[3], { ...CAT[3], id: 'd2' }], price).price, null, 'todos en 0');
  const none = F.catalogFacets([], price);
  assert.deepEqual(none, { colors: [], brands: [], segments: [], price: null });
  // Columna opcional ausente (migración faltante): sin filtro y sin error.
  const noCols = F.catalogFacets(CAT.map(({ brand, segment, ...p }) => p), price);
  assert.deepEqual([noCols.brands, noCols.segments], [[], []]);
});

test('C12 · conteos cruzados con los demás filtros y el talle', () => {
  const f = F.catalogFacets(CAT, price);
  const c0 = F.facetCounts(CAT, f, F.EMPTY_FILTERS, null, price);
  assert.deepEqual(Object.fromEntries(c0.brands), { norte: 2, sur: 2 });
  assert.deepEqual(Object.fromEntries(c0.colors), { azul: 2, negro: 2, rojo: 2, verde: 1 });
  // Con marca Norte: los colores cuentan sólo Norte; las marcas no se cuentan a sí mismas.
  const c1 = F.facetCounts(CAT, f, sel({ brands: ['norte'] }), null, price);
  assert.deepEqual(Object.fromEntries(c1.colors), { azul: 0, negro: 2, rojo: 1, verde: 0 });
  assert.deepEqual(Object.fromEntries(c1.brands), { norte: 2, sur: 2 });
  // Con talle M: color en la misma variante.
  const c2 = F.facetCounts(CAT, f, F.EMPTY_FILTERS, 'M', price);
  assert.deepEqual(Object.fromEntries(c2.colors), { azul: 1, negro: 1, rojo: 1, verde: 1 });
  assert.deepEqual(Object.fromEntries(c2.brands), { norte: 2, sur: 1 }, 'c no tiene M con stock');
});

test('C12 · colores: los 24 más frecuentes y los elegidos siempre visibles; búsqueda', () => {
  const many = Array.from({ length: 30 }, (_, i) => P(`m${i}`, { product_variants: Array.from({ length: 30 }, (_, k) => v(`Color ${String(i + k).padStart(2, '0')}`, 'U', 1)) }));
  const f = F.catalogFacets(many, price);
  assert.equal(f.colors.length, 59);
  const top = F.topColors(f.colors, []);
  assert.equal(top.length, 24);
  assert.deepEqual(top, f.colors.slice(0, 24));
  const last = f.colors.at(-1).key;
  assert.deepEqual(F.topColors(f.colors, [last]).map((o) => o.key), [...f.colors.slice(0, 24).map((o) => o.key), last]);
  assert.equal(F.FILTER_TOP_COLORS, 24);
  assert.deepEqual(F.searchOptions(f.colors, 'COLÓR 5').map((o) => o.key), f.colors.filter((o) => o.key.startsWith('color 5')).map((o) => o.key));
  assert.equal(F.searchOptions(f.colors, '  ').length, 59);
});

// ── URL ───────────────────────────────────────────────────────────────────────
const fromUrl = (qs) => {
  const p = new URLSearchParams(qs);
  return F.readFilters((k) => p.getAll(k));
};

test('C12 · URL: ida y vuelta estable y sin tocar los demás parámetros', () => {
  const cases = [
    sel({}),
    sel({ colors: ['rojo', 'azul marino'], brands: ['sur'] }),
    sel({ segment: 'masculino', price: { min: 1000, max: null } }),
    sel({ colors: ['negro'], brands: ['norte', 'jordan'], segment: 'unisex', price: { min: null, max: 25000 } }),
    sel({ price: { min: 0, max: 0 } }),
  ];
  for (const s of cases) {
    const base = new URLSearchParams('q=remera&talle=M&orden=menor');
    const out = F.writeFilters(base, s);
    assert.equal(out.get('q'), 'remera');
    assert.equal(out.get('talle'), 'M');
    assert.equal(out.get('orden'), 'menor');
    const back = F.readFilters((k) => out.getAll(k));
    assert.deepEqual(back, { ...s, colors: [...s.colors].sort(), brands: [...s.brands].sort() });
    assert.equal(String(F.writeFilters(out, back)), String(out), 'escribir dos veces da lo mismo');
  }
  assert.equal(String(F.writeFilters(new URLSearchParams('q=x'), F.EMPTY_FILTERS)), 'q=x');
});

test('C12 · URL: valores repetidos, con mayúsculas o inválidos', () => {
  assert.deepEqual(fromUrl('color=Negro&color=negro&color=&color=NEGRO').colors, ['negro']);
  assert.deepEqual(fromUrl('marca=Nike&marca=Jord%C3%A1n').brands, ['jordan', 'nike']);
  assert.equal(fromUrl('segmento=a&segmento=b').segment, null, 'segmento es uno solo');
  assert.equal(fromUrl('segmento=Masculino').segment, 'masculino');
  for (const bad of ['abc', '10-5', '-', '', '1.5-3', '1e3-', '-1-5', '10 - 20', '1234567890-']) assert.equal(F.parsePriceRange(bad), null, bad);
  assert.deepEqual(F.parsePriceRange('10-20'), { min: 10, max: 20 });
  assert.deepEqual(F.parsePriceRange('-20'), { min: null, max: 20 });
  assert.deepEqual(F.parsePriceRange('10-'), { min: 10, max: null });
  assert.deepEqual(F.parsePriceRange('7-7'), { min: 7, max: 7 });
});

test('C12 · valores que no aplican a la vista se ignoran (no filtran ni cuentan)', () => {
  const f = F.catalogFacets(CAT, price);
  const raw = fromUrl('color=violeta&color=negro&marca=inexistente&segmento=ninos&precio=1-2');
  const eff = F.effectiveFilters(raw, f);
  assert.deepEqual(eff, { colors: ['negro'], brands: [], segment: null, price: { min: 1, max: 2 } });
  // Filtro no ofrecido (menos de 2 opciones): su parámetro no filtra.
  const oneSeg = CAT.map((p) => ({ ...p, segment: 'Masculino' }));
  assert.equal(F.effectiveFilters(fromUrl('segmento=masculino'), F.catalogFacets(oneSeg, price)).segment, null);
  assert.equal(F.effectiveFilters(fromUrl('precio=1-2'), F.catalogFacets([CAT[0]], price)).price, null);
  assert.equal(F.activeFilterCount(eff), 2);
  assert.deepEqual(F.toggleKey(['b'], 'a'), ['a', 'b']);
  assert.deepEqual(F.toggleKey(['a', 'b'], 'a'), ['b']);
});

// ── Guardas ───────────────────────────────────────────────────────────────────
test('C12 · el núcleo de filtros no usa React, DOM ni almacenamiento y no calcula precios', () => {
  const src = stripComments(read('src/templates/core/catalog/filters.ts'));
  const bad = importsOf(src).filter((s) => !/^(@\/lib\/types|\.\/view)$/.test(s));
  assert.deepEqual(bad, [], 'sólo importa tipos y el núcleo del catálogo');
  assert.doesNotMatch(src, /\b(window|document|sessionStorage|localStorage|useState|useMemo|useEffect|React)\b/);
  assert.doesNotMatch(src, /\b(listPriceInfo|getPriceInfo|priceFor|getPromotionalPrice|retail_price|wholesale_price|compare_at_price)\b/);
  assert.doesNotMatch(src, /\bsupplier/i, 'la marca nunca es el proveedor');
});

test('C12 · rendimiento: 1.000 productos con 12 variantes, opciones y conteos en menos de 150 ms', () => {
  const colors = Array.from({ length: 180 }, (_, i) => `Color ${i}`);
  const big = Array.from({ length: 1000 }, (_, i) => P(`b${i}`, { brand: `Marca ${i % 30}`, segment: ['Masculino', 'Femenino', 'Unisex'][i % 3], retail_price: 5000 + (i % 97) * 500, product_variants: Array.from({ length: 12 }, (_, k) => v(colors[(i * 7 + k) % 180], ['S', 'M', 'L', 'XL'][k % 4], k % 5)) }));
  const t0 = performance.now();
  const f = F.catalogFacets(big, price);
  const s = sel({ colors: [f.colors[0].key, f.colors[5].key], brands: [f.brands[2].key], price: { min: 8000, max: 40000 } });
  const list = F.applyFilters(big, { ...s, brands: [] }, null, price);
  F.applyFilters(big, s, 'M', price);
  F.facetCounts(big, f, s, 'M', price);
  const ms = performance.now() - t0;
  assert.ok(list.length > 0);
  assert.ok(ms < 150, `${ms.toFixed(1)} ms`);
  console.log(`# C12 rendimiento: ${ms.toFixed(1)} ms (1.000 productos, 180 colores)`);
});

// ── A.5b.2 · Adaptador (shared/useCatalogFilters.ts) y opción del kit ─────────
// El hook corre de verdad (react-dom/server) con el router y los productos simulados, como en C11.
const fakes = {
  name: 'filtros-simulado',
  setup(b) {
    const mods = {
      'react-router-dom': `export const useParams = () => globalThis.__flt.params;
        export const useSearchParams = () => [new URLSearchParams(globalThis.__flt.search), (next, opts) => globalThis.__flt.log.push([String(next), opts])];`,
      '@/hooks/useProducts': `export const useProducts = () => ({ products: globalThis.__flt.products, isLoading: false });`,
      '@/hooks/useCategories': `export const useCategories = () => ({ categories: [] });`,
      '@/lib/supabase': `export const supabase = {};`,
    };
    b.onResolve({ filter: /^(react-router-dom|@\/hooks\/useProducts|@\/hooks\/useCategories|@\/lib\/supabase)$/ }, (a) => ({ path: a.path, namespace: 'fake' }));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: mods[a.path], loader: 'js', resolveDir: repoRoot }));
  },
};
async function hookModule() {
  const outfile = resolve(WORK, 'hook.mjs');
  await build({
    stdin: {
      contents: `import { createElement } from 'react';
        import { renderToString } from 'react-dom/server.node';
        import { useCatalogView } from './src/templates/shared/useCatalogView';
        import { useCatalogFilters } from './src/templates/shared/useCatalogFilters';
        export function run(enabled, open) { let out; const C = () => { const view = useCatalogView(); out = { view, flt: useCatalogFilters(view, enabled, open) }; return null; }; renderToString(createElement(C)); return out; }`,
      resolveDir: repoRoot,
      loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'node', outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    plugins: [fakes],
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}
const H = await hookModule();
const LIVE = [
  P('a', { brand: 'Norte', segment: 'Masculino', retail_price: 10000, created_at: '2026-11-01', product_variants: [v('Negro', 'S', 2), v('Rojo', 'M', 1)] }),
  P('b', { brand: 'Sur', segment: 'Femenino', retail_price: 25000, created_at: '2026-11-02', product_variants: [v('Negro', 'M', 1)] }),
  P('c', { brand: 'Sur', segment: 'Femenino', retail_price: 40000, created_at: '2026-11-03', product_variants: [v('Azul', 'S', 1)] }),
];
const hook = (search, enabled = true, open = false) => {
  globalThis.__flt = { params: {}, search, products: LIVE, log: [] };
  return { ...H.run(enabled, open), log: globalThis.__flt.log };
};

test('C12 · adaptador apagado: devuelve null y no escribe la URL', () => {
  const r = hook('color=negro&marca=sur&talle=M', false, true);
  assert.equal(r.flt, null);
  assert.deepEqual(r.log, []);
  assert.deepEqual(r.view.products.map((p) => p.id), ['a', 'b'], 'sólo el talle filtra; color y marca se ignoran');
});

test('C12 · adaptador: lee la URL, filtra, ordena y escribe con replace', () => {
  let r = hook('color=negro&orden=mayor&q=');
  assert.deepEqual(r.flt.products.map((p) => p.id), ['b', 'a'], 'Negro, de mayor a menor precio');
  assert.equal(r.flt.count, 2);
  assert.equal(r.flt.active, 1);
  assert.equal(r.flt.offered, true);
  assert.equal(r.flt.counts, null, 'sin hoja abierta no se cuentan opciones');
  r.flt.toggleColor('azul');
  r.flt.toggleBrand('sur');
  r.flt.setSegment('femenino');
  r.flt.setPrice({ min: 20000, max: null });
  r.flt.setPrice({ min: null, max: null });
  r.flt.clear();
  assert.deepEqual(r.log.map(([u]) => u), [
    'orden=mayor&q=&color=azul&color=negro',
    'orden=mayor&q=&color=negro&marca=sur',
    'orden=mayor&q=&color=negro&segmento=femenino',
    'orden=mayor&q=&color=negro&precio=20000-',
    'orden=mayor&q=&color=negro',
    'orden=mayor&q=',
  ]);
  for (const [, opts] of r.log) assert.deepEqual(opts, { replace: true }, 'nunca push');
  r = hook('talle=M&color=negro&marca=sur');
  assert.deepEqual(r.flt.products.map((p) => p.id), ['b'], 'talle M + Negro + Sur');
  r.flt.clear();
  assert.equal(r.log[0][0], '', '«Quitar filtros» también quita el talle');
});

test('C12 · adaptador: valores que no aplican se ignoran; conteos con la hoja abierta', () => {
  const r = hook('color=violeta&segmento=ninos&precio=50-10', true, true);
  assert.deepEqual(r.flt.selection, { colors: [], brands: [], segment: null, price: null });
  assert.equal(r.flt.products.length, 3);
  assert.deepEqual(Object.fromEntries(r.flt.counts.brands), { norte: 1, sur: 2 });
  assert.deepEqual(r.log, []);
});

test('C12 · la opción del kit está apagada fuera de la receta DEV y el catálogo la respeta', () => {
  const opt = stripComments(read('src/templates/atelier2/options.ts'));
  assert.match(opt, /filters: import\.meta\.env\.DEV \? readDevFilters\(\) : false,/);
  assert.match(opt, /\.get\(PARAM\) === '1'/);
  // Sin almacenamiento: si no, el kit aparecería en el detector de P11.paginacion (C2) aunque usePaged dejara de guardar.
  assert.doesNotMatch(opt, /sessionStorage|localStorage/);
  assert.doesNotMatch(opt, /filters: true/);
  const cat = stripComments(read('src/templates/atelier2/Catalog.tsx'));
  assert.match(cat, /useCatalogFilters\(view, atelier2Options\.filters, filters\)/);
  assert.match(cat, /usePaged\(flt \? flt\.products : view\.products,/);
});
