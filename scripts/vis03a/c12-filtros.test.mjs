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
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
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

/**
 * groupFreeValues de Classic, tal cual está en pages/ProductList.tsx (Classic no cambia).
 * Desde H0.4 (main 3de43db, PR #59) `norm` y `groupKey` viven en lib/listFilters.ts, con el
 * mismo código, y la página los importa de ahí; groupFreeValues sigue en la página.
 */
async function classicGroup() {
  const list = read('src/pages/ProductList.tsx').replace(/\r\n/g, '\n');
  const lib = read('src/lib/listFilters.ts').replace(/\r\n/g, '\n');
  assert.match(list, /import \{[^}]*\bgroupKey\b[^}]*\bnorm\b[^}]*\} from '@\/lib\/listFilters'/, 'Classic: ProductList toma norm y groupKey de lib/listFilters');
  const pick = (src, start, end) => {
    const i = src.indexOf(start);
    const j = src.indexOf(end, i);
    assert.ok(i >= 0 && j > i, `Classic: ${start}`);
    return src.slice(i, j + end.length);
  };
  const code = [pick(lib, 'const norm = ', ';\n'), pick(lib, 'const groupKey = ', ';\n'), pick(list, 'function groupFreeValues(', '\n}\n')].join('\n');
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

// ── A.9/A.10 · ?categoria= como en Classic ────────────────────────────────────
test('C12 · A.10 · ?categoria= repetido: mismas categorías y mismos productos que Classic (resolveFilterValues con keepUnknown, O entre categorías)', async () => {
  const V = await bundle('view', "export * from './src/templates/core/catalog/view';");
  const L = await bundle('list-filters', "export * from './src/lib/listFilters';");
  const U = await bundle('utils', "export * from './src/lib/utils';");
  // Classic: pages/ProductList resuelve y filtra así (y la página no cambia).
  const pl = read('src/pages/ProductList.tsx');
  assert.match(pl, /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.cats\), categoryNames, true\)/);
  assert.match(pl, /if \(selectedCats\.size > 0 && !productCategories\(p\)\.some\(\(c\) => selectedCats\.has\(c\)\)\) return false;/);
  const names = ['Remeras', 'Shorts y bermudas', 'Chombas', 'Ñandú', 'Remeras, musculosas', 'ACCESORIOS'];
  const products = [...names.map((c, i) => P(`p${i}`, { categories: [c] })), P('px', { categories: ['Remeras', 'Chombas'] }), P('py', { categories: [] })];
  const asks = [['Remeras'], ['remeras'], ['REMERAS', 'chombas'], [' Remeras ', 'remerás'], ['shorts  y bermudas', 'ñandu'], ['NANDU'], ['remeras, musculosas'], ['accesorios', 'Pantalones'], ['Rem'], [''], ['Remeras​'], [], ['Chombas', 'Remeras', 'chombas']];
  const ids = (l) => l.map((p) => p.id);
  for (const a of asks) {
    const want = [...L.resolveFilterValues(a, names, true)];
    const got = V.catalogResolveCategories(a, names);
    assert.deepEqual(got, want, `«${a.join('|')}»`);
    // Mismos productos: Classic filtra con O entre las categorías elegidas (sin elegidas, todos).
    const sel = new Set(want);
    const classic = products.filter((p) => sel.size === 0 || U.productCategories(p).some((c) => sel.has(c)));
    assert.deepEqual(ids(V.catalogBase(products, got, '')), ids(classic), `productos «${a.join('|')}»`);
  }
  // La vista toma todos los ?categoria= cuando no hay ruta ni ?cat (la ruta y ?cat mandan, como siempre).
  const sp = (q) => new URLSearchParams(q);
  const P2 = (route, q) => V.catalogParams(route, (k) => sp(q).get(k), false, (k) => sp(q).getAll(k));
  assert.deepEqual(P2(undefined, 'categoria=Remeras&categoria=Chombas').categories, ['Remeras', 'Chombas']);
  assert.deepEqual(P2(undefined, 'cat=Chombas&categoria=Remeras').categories, ['Chombas']);
  assert.deepEqual(P2('Chombas', 'categoria=Remeras').categories, ['Chombas']);
  assert.deepEqual(P2(undefined, '').categories, []);
  assert.equal(P2(undefined, 'categoria=Remeras').category, 'Remeras');
  assert.equal(P2(undefined, '').category, null);
});

test('C12 · A.10 · búsqueda ?q= como Classic: sin tildes ni mayúsculas, en nombre, SKU, marca y descripción', async () => {
  const V = await bundle('view', "export * from './src/templates/core/catalog/view';");
  const L = await bundle('list-filters', "export * from './src/lib/listFilters';");
  const pl = read('src/pages/ProductList.tsx');
  assert.match(pl, /const hay = norm\(\[p\.name, \(p as \{ sku\?: string \}\)\.sku, p\.brand, \(p as \{ description\?: string \}\)\.description\]\.filter\(Boolean\)\.join\(' '\)\);/);
  const products = [
    P('a', { name: 'Campera Ñandú', brand: 'Norte', sku: 'CN-01', description: 'Abrigo de invierno' }),
    P('b', { name: 'REMERA básica', brand: 'Índigo', sku: null, description: null }),
    P('c', { name: 'Short', brand: null, sku: 'SH-77', description: 'Tela liviana, ideal verano' }),
  ];
  for (const q of ['nandu', 'ÑANDÚ', 'remera', 'basica', 'indigo', 'cn-01', 'sh-7', 'verano', 'invierno', 'norte', 'zzz', 'a']) {
    const nq = L.norm(q);
    const classic = products.filter((p) => L.norm([p.name, p.sku, p.brand, p.description].filter(Boolean).join(' ')).includes(nq)).map((p) => p.id);
    assert.deepEqual(V.catalogBase(products, null, q).map((p) => p.id), classic, q);
  }
});

test('C12 · A.10 · orden implícito del listado y «nuevos» como Classic (fijados, marca, más nuevos); /categoria/X como la consulta', async () => {
  const V = await bundle('view', "export * from './src/templates/core/catalog/view';");
  const U = await bundle('utils', "export * from './src/lib/utils';");
  const pl = read('src/pages/ProductList.tsx');
  // Classic: «destacados» (implícito) y «nuevos», con los fijados del comercio y las marcas.
  assert.match(pl, /const ra = rank\.has\(a\.id\) \? \(rank\.get\(a\.id\) as number\) : a\.is_featured \? featured\.length : Infinity;/);
  assert.match(pl, /const ra = rank\.has\(a\.id\) \? \(rank\.get\(a\.id\) as number\) : a\.is_new_arrival \? newArrivals\.length : Infinity;/);
  assert.match(pl, /return ra !== rb \? ra - rb : byNewest\(a, b\);/);
  assert.match(read('src/pages/Category.tsx'), /products\.filter\(\(p\) => productCategories\(p\)\.includes\(category\)\)/);
  const classicSort = (list, pins, flag) => {
    const rank = new Map(pins.map((id, i) => [id, i]));
    const r = (p) => (rank.has(p.id) ? rank.get(p.id) : p[flag] ? pins.length : Infinity);
    return [...list].sort((a, b) => { const ra = r(a); const rb = r(b); return ra !== rb ? ra - rb : (b.created_at ?? '').localeCompare(a.created_at ?? ''); });
  };
  // Orden de la consulta (created_at DESC, agotados al final), con empates de fecha, marcas, fijados y tarjetas por color.
  const raw = [
    P('n1', { created_at: '2026-12-01', product_variants: [v('Negro', 'S', 1)] }),
    P('f1', { created_at: '2026-11-20', is_featured: true, display_variants_separately: true, product_variants: [v('Rojo', 'S', 1), v('Azul', 'M', 1)] }),
    P('t1', { created_at: '2026-11-20', is_new_arrival: true, product_variants: [v('Negro', 'M', 2)] }),
    P('t2', { created_at: '2026-11-20', product_variants: [v('Negro', 'L', 1)] }),
    P('p1', { created_at: '2026-10-01', product_variants: [v('Verde', 'S', 1)] }),
    P('x1', { created_at: '2026-09-01', is_featured: true, product_variants: [v('Gris', 'S', 0)] }),
    P('x2', { created_at: '2026-12-02', product_variants: [v('Gris', 'M', 0)] }),
  ];
  const keys = (l) => l.map((p) => p.card_key ?? p.id);
  for (const pins of [{ featured: [], newArrivals: [] }, { featured: ['p1', 'x2', 'zz'], newArrivals: ['t2', 'p1'] }]) {
    const base = V.catalogBase(raw, null, '');
    const want = (pinsFor, flag) => keys(U.toCatalogCards(classicSort(raw, pinsFor, flag)));
    assert.deepEqual(keys(V.catalogList(base, null, 'relevancia', () => 0, pins, true)), want(pins.featured, 'is_featured'), `destacados ${pins.featured}`);
    assert.deepEqual(keys(V.catalogList(base, null, 'nuevos', () => 0, pins, true)), want(pins.newArrivals, 'is_new_arrival'), `nuevos ${pins.newArrivals}`);
    // /categoria/X: la página de categoría de Classic muestra el orden de la consulta.
    assert.deepEqual(keys(V.catalogList(base, null, 'relevancia', () => 0, pins, false)), keys(U.toCatalogCards(raw)), 'ruta de categoría');
  }
  // La matriz no es trivial: con fijados, el primero es un fijado y los agotados siguen al fondo.
  const withPins = keys(V.catalogList(V.catalogBase(raw, null, ''), null, 'relevancia', () => 0, { featured: ['p1'], newArrivals: [] }, true));
  assert.equal(withPins[0], 'p1');
  assert.deepEqual(withPins.slice(-2).sort(), ['x1', 'x2']);
});

test('C12 · A.10 · precio en ?precio_min= y ?precio_max= como Classic; los enlaces con ?precio= siguen andando', async () => {
  const L = await bundle('list-filters', "export * from './src/lib/listFilters';");
  const pl = read('src/pages/ProductList.tsx');
  assert.match(pl, /const priceMin = priceParam\(searchParams\.get\(PRICE_MIN_PARAM\)\);/);
  assert.match(pl, /if \(min != null && !Number\.isNaN\(min\) && price < min\) return false;/);
  assert.match(pl, /if \(max != null && !Number\.isNaN\(max\) && price > max\) return false;/);
  const read2 = (q) => F.readPrice((k) => new URLSearchParams(q).getAll(k));
  // Mismo criterio que Classic, valor por valor (incluye decimales, negativos, basura y min > max).
  const vals = ['', '0', '1500', '1500.5', ' 2000 ', '-1', 'abc', '1e3', '99999999999'];
  for (const lo of vals) for (const hi of vals) {
    const q = new URLSearchParams();
    if (lo) q.set('precio_min', lo);
    if (hi) q.set('precio_max', hi);
    const cmin = L.priceParam(q.get('precio_min'));
    const cmax = L.priceParam(q.get('precio_max'));
    const want = cmin === '' && cmax === '' ? null : { min: cmin === '' ? null : Number(cmin), max: cmax === '' ? null : Number(cmax) };
    assert.deepEqual(read2(q.toString()), want, q.toString());
    // Y filtra los mismos productos que Classic.
    const sel = { ...F.EMPTY_FILTERS, price: want };
    const classic = CAT.filter((p) => { const x = price(p); const mn = cmin === '' ? null : Number(cmin); const mx = cmax === '' ? null : Number(cmax); return !(mn != null && x < mn) && !(mx != null && x > mx); });
    assert.deepEqual(F.applyFilters(CAT, sel, null, price).map((p) => p.card_key ?? p.id), classic.map((p) => p.card_key ?? p.id), q.toString());
  }
  // Enlaces viejos: sin los nuevos, ?precio=min-max; con los nuevos, mandan los nuevos.
  assert.deepEqual(read2('precio=10-20'), { min: 10, max: 20 });
  assert.deepEqual(read2('precio=-20'), { min: null, max: 20 });
  assert.equal(read2('precio=20-10'), null);
  assert.deepEqual(read2('precio=10-20&precio_max=50'), { min: null, max: 50 });
  // Se escriben siempre los nuevos y se quita el viejo.
  const w = (q, price) => F.writeFilters(new URLSearchParams(q), { ...F.EMPTY_FILTERS, price }).toString();
  assert.equal(w('precio=10-20&orden=az', { min: 10, max: 20 }), 'orden=az&precio_min=10&precio_max=20');
  assert.equal(w('precio_min=5', { min: null, max: 30 }), 'precio_max=30');
  assert.equal(w('precio=10-20&precio_min=1&precio_max=2&q=x', null), 'q=x');
});

test('C12 · A.9 · A-Z y agotadas al fondo en el mismo orden que Classic (ordena productos y después arma tarjetas)', async () => {
  const V = await bundle('view', "export * from './src/templates/core/catalog/view';");
  const U = await bundle('utils', "export * from './src/lib/utils';");
  // Classic: pages/ProductList ordena productos por nombre y ProductGrid arma las tarjetas.
  assert.match(read('src/pages/ProductList.tsx'), /case 'az':\s*return arr\.sort\(\(a, b\) => a\.name\.localeCompare\(b\.name, 'es'\)\);/);
  assert.match(read('src/components/ProductGrid.tsx'), /toCatalogCards\(products\)/);
  const raw = [
    P('z', { name: 'Zapatilla', product_variants: [v('Negro', '40', 1)] }),
    P('c', { name: 'Chomba', display_variants_separately: true, product_variants: [v('Rojo', 'S', 1), v('Azul', 'M', 1), v('Blanco', 'L', 2)] }),
    P('a', { name: 'Árbol', product_variants: [v('Verde', 'S', 0)] }),
    P('b', { name: 'buzo', display_variants_separately: true, product_variants: [v('Negro', 'S', 0), v('Gris', 'M', 1)] }),
    P('c2', { name: 'Chomba', product_variants: [v('Negro', 'S', 3)] }),
    P('m', { name: 'Medias', product_variants: [] }),
  ];
  const keys = (l) => l.map((p) => p.card_key ?? p.id);
  const classic = keys(U.toCatalogCards([...raw].sort((a, b) => a.name.localeCompare(b.name, 'es'))));
  const now = keys(V.catalogList(V.catalogBase(raw, null, ''), null, 'az', () => 0));
  assert.deepEqual(now, classic);
  // La matriz no es trivial: hay tarjetas por color y agotadas que bajan.
  assert.ok(classic.some((k) => k.includes('::')) && classic.at(-1) !== 'z', classic.join(','));
  // Cualquier orden deja las agotadas al fondo (sort estable).
  for (const s of ['relevancia', 'nuevos', 'menor', 'mayor', 'az']) {
    const l = V.catalogList(V.catalogBase(raw, null, ''), null, s, (p) => p.retail_price ?? 0);
    const firstOut = l.findIndex((p) => !U.hasStock(p));
    assert.ok(firstOut < 0 || l.slice(firstOut).every((p) => !U.hasStock(p)), `${s}: ${keys(l).join(',')}`);
  }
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
  // A.10: el precio de la URL se aplica aunque la vista no ofrezca el filtro, como en Classic.
  assert.deepEqual(F.effectiveFilters(fromUrl('precio=1-2'), F.catalogFacets([CAT[0]], price)).price, { min: 1, max: 2 });
  assert.equal(F.activeFilterCount(eff), 2);
  assert.deepEqual(F.toggleKey(['b'], 'a'), ['a', 'b']);
  assert.deepEqual(F.toggleKey(['a', 'b'], 'a'), ['b']);
});

// ── Guardas ───────────────────────────────────────────────────────────────────
test('C12 · el núcleo de filtros no usa React, DOM ni almacenamiento y no calcula precios', () => {
  const src = stripComments(read('src/templates/core/catalog/filters.ts'));
  // A.10: también lib/listFilters de Classic (puro: nombres y validación del precio de la URL).
  const bad = importsOf(src).filter((s) => !/^(@\/lib\/types|\.\/view|@\/lib\/listFilters)$/.test(s));
  assert.deepEqual(bad, [], 'sólo importa tipos, el núcleo del catálogo y lib/listFilters');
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
        export const useSearchParams = () => [new URLSearchParams(globalThis.__flt.search), (next, opts) => globalThis.__flt.log.push([String(next), opts])];
        // Desde main #62 los combos (ComboProductHint) llegan por shared/commerce.ts: sólo se importa, no se usa acá.
        export const Link = () => null;`,
      '@/hooks/useProducts': `export const useProducts = () => ({ products: globalThis.__flt.products, isLoading: false });`,
      // A.10: las categorías salen de los productos (el respaldo de useCategories sin tabla de orden).
      '@/hooks/useCategories': `export const useCategories = (raw) => ({ categories: [...new Set(raw.flatMap((p) => Array.isArray(p.categories) ? p.categories : []))].sort((a, b) => a.localeCompare(b, 'es')).map((name) => ({ name, count: 1, imageUrl: null })) });`,
      // A.10: fijados del comercio (sin fijados salvo que la prueba los ponga).
      '@/hooks/useFeaturedSections': `export const useFeaturedSections = () => globalThis.__flt.pins ?? { featured: [], newArrivals: [], offersOrder: [], loading: false, ok: true };`,
      '@/lib/supabase': `export const supabase = {};`,
    };
    b.onResolve({ filter: /^(react-router-dom|@\/hooks\/useProducts|@\/hooks\/useCategories|@\/hooks\/useFeaturedSections|@\/lib\/supabase)$/ }, (a) => ({ path: a.path, namespace: 'fake' }));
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
  // A.10: el orden implícito del listado es el «destacados» de Classic: sin fijados ni marcas, los más nuevos primero.
  assert.deepEqual(r.view.products.map((p) => p.id), ['b', 'a'], 'sólo el talle filtra; color y marca se ignoran');
});

test('C12 · adaptador: lee la URL, filtra, ordena y escribe con replace', () => {
  let r = hook('color=negro&orden=mayor&q=');
  assert.deepEqual(r.flt.products.map((p) => p.id), ['b', 'a'], 'Negro, de mayor a menor precio');
  assert.equal(r.flt.count, 2);
  assert.equal(r.flt.active, 1);
  assert.equal(r.flt.offered, true);
  assert.equal(r.flt.counts, null, 'sin hoja abierta no se cuentan opciones');
  r.flt.toggle('colors', 'azul');
  r.flt.toggle('brands', 'sur');
  r.flt.setSegment('femenino');
  r.flt.setPrice({ min: 20000, max: null });
  r.flt.setPrice({ min: null, max: null });
  r.flt.clear();
  assert.deepEqual(r.log.map(([u]) => u), [
    'orden=mayor&q=&color=azul&color=negro',
    'orden=mayor&q=&color=negro&marca=sur',
    'orden=mayor&q=&color=negro&segmento=femenino',
    'orden=mayor&q=&color=negro&precio_min=20000',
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

test('C12 · A.10 · adaptador: varios ?categoria=, fijados del comercio (espera mientras llegan) y filtros con el mismo orden', () => {
  const prods = [
    P('r1', { categories: ['Remeras'], created_at: '2026-11-03', retail_price: 1000, product_variants: [v('Negro', 'S', 1)] }),
    P('c1', { categories: ['Chombas'], created_at: '2026-11-02', retail_price: 3000, product_variants: [v('Negro', 'M', 1)] }),
    P('s1', { categories: ['Shorts'], created_at: '2026-11-04', retail_price: 2000, product_variants: [v('Azul', 'S', 1)] }),
    P('rc', { categories: ['Remeras', 'Chombas'], created_at: '2026-11-01', retail_price: 4000, product_variants: [v('Rojo', 'S', 1)] }),
  ];
  const run = (search, pins, enabled = false) => {
    globalThis.__flt = { params: {}, search, products: prods, log: [], pins };
    const out = H.run(enabled, false);
    delete globalThis.__flt.pins;
    return out;
  };
  const noPins = { featured: [], newArrivals: [], offersOrder: [], loading: false, ok: true };
  let r = run('categoria=remeras&categoria=CHOMBAS', noPins);
  assert.deepEqual(r.view.selectedCategories.slice().sort(), ['Chombas', 'Remeras'].sort());
  assert.equal(r.view.category, null, 'con varias, no hay una sola categoría');
  assert.deepEqual(r.view.products.map((p) => p.id), ['r1', 'c1', 'rc'], 'O entre categorías, los más nuevos primero');
  // Fijados: el fijado va primero en el listado; mientras llegan, la vista espera.
  r = run('categoria=Remeras&categoria=Chombas', { ...noPins, featured: ['rc'] });
  assert.deepEqual(r.view.products.map((p) => p.id), ['rc', 'r1', 'c1']);
  assert.equal(run('', { ...noPins, loading: true }).view.isLoading, true, 'espera los fijados');
  assert.equal(run('orden=menor', { ...noPins, loading: true }).view.isLoading, false, 'por precio no los necesita');
  // Con los filtros prendidos, las mismas categorías y el mismo orden.
  r = run('categoria=Remeras&categoria=Chombas&color=negro', { ...noPins, featured: ['c1'] }, true);
  assert.deepEqual(r.flt.products.map((p) => p.id), ['c1', 'r1']);
  r = run('categoria=Remeras&categoria=Chombas&precio_min=2000', noPins, true);
  assert.deepEqual(r.flt.products.map((p) => p.id), ['c1', 'rc'], 'precio_min como Classic');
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

// ── A.5b.3 · Hoja (atelier2/Filters.tsx) ─────────────────────────────────────
// Render real (react-dom/server) con una vista de filtros armada a mano.
async function sheetModule() {
  const outfile = resolve(WORK, 'sheet.mjs');
  await build({
    stdin: {
      contents: `import { createElement } from 'react';
        import { renderToString } from 'react-dom/server.node';
        import { Atelier2FilterSections, Atelier2FilterChips } from './src/templates/atelier2/Filters';
        export const sections = (flt) => renderToString(createElement(Atelier2FilterSections, { flt }));
        export const chips = (flt) => renderToString(createElement(Atelier2FilterChips, { flt }));`,
      resolveDir: repoRoot,
      loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'node', outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    plugins: [fakes],
    loader: { '.css': 'empty' },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}
const S = await sheetModule();
const opt = (key, label, n = 1) => ({ key, label, n });
const COLORS = [opt('negro', 'Negro', 40), opt('zzz', 'Zzz', 30), ...Array.from({ length: 28 }, (_, i) => opt(`c${String(i).padStart(2, '0')}`, `Tono ${i}`, 20 - (i % 5)))];
const fltView = (o = {}) => ({
  facets: { colors: COLORS, brands: [opt('norte', 'Norte'), opt('sur', 'Sur')], segments: [], price: { min: 1000, max: 90000 } },
  selection: { colors: ['c27'], brands: [], segment: null, price: null },
  counts: { colors: new Map(COLORS.map((c, i) => [c.key, i === 3 ? 0 : 2])), brands: new Map([['norte', 0], ['sur', 3]]), segments: new Map() },
  active: 1, offered: true,
  toggle: () => {}, setSegment: () => {}, setPrice: () => {}, clear: () => {},
  ...o,
});
const count = (html, re) => (html.match(re) ?? []).length;

test('C12 · hoja: 24 colores más los elegidos, «Ver todos», muestra sólo de colores conocidos', () => {
  const html = S.sections(fltView());
  const colorBlock = html.slice(html.indexOf('<legend>Color</legend>'), html.indexOf('<legend>Marca</legend>'));
  assert.equal(count(colorBlock, /class="a2-opt a2-opt--f"/g), 25, '24 + el elegido fuera del tope');
  assert.match(colorBlock, /Ver todos \(<!-- -->30<!-- -->\)|Ver todos \(30\)/);
  assert.match(colorBlock, /aria-pressed="true"[^>]*>Tono 27/);
  assert.equal(count(colorBlock, /class="a2-opt__sw"/g), 1, 'sólo «Negro» tiene muestra; «Zzz» y los «Tono» no (sin gris de relleno)');
});

test('C12 · hoja: conteos, opciones en 0 deshabilitadas salvo elegidas, filtros vacíos ocultos', () => {
  const html = S.sections(fltView());
  assert.equal(count(html, /disabled=""/g), 2, 'un color y una marca en 0');
  assert.doesNotMatch(html, /<legend>Segmento<\/legend>/, 'sin segmentos no hay sección');
  assert.match(html, /<legend>Precio<\/legend>/);
  assert.match(html, /<input name="min" type="number" inputMode="numeric"|inputmode="numeric"/i);
  assert.match(html, /<span>Mínimo<\/span>/);
  const sel = S.sections(fltView({ selection: { colors: ['c27'], brands: ['norte'], segment: null, price: null } }));
  assert.equal(count(sel, /disabled=""/g), 1, 'la marca elegida en 0 se puede quitar');
  const none = S.sections(fltView({ facets: { colors: [], brands: [], segments: [], price: null } }));
  assert.doesNotMatch(none, /<legend>/, 'sin opciones no se dibuja nada');
  const closed = S.sections(fltView({ counts: null }));
  assert.doesNotMatch(closed, /a2-opt__n/, 'sin conteos (hoja recién abierta) no se muestran números');
});

test('C12 · chips: uno por valor elegido, con su texto para quitarlo', () => {
  const html = S.chips(fltView({ selection: { colors: ['negro', 'c27'], brands: ['sur'], segment: null, price: { min: null, max: 25000 } } }));
  assert.equal(count(html, /class="a2-chip a2-chip--x"/g), 4);
  for (const label of ['Quitar color Negro', 'Quitar color Tono 27', 'Quitar marca Sur', 'Quitar precio Hasta']) assert.ok(html.includes(label), label);
});

test('C12 · precio al confirmar, swatch sin relleno y opción sólo en DEV', () => {
  const src = stripComments(read('src/templates/atelier2/Filters.tsx'));
  assert.equal(count(src, /setPrice\(\{/g), 1, 'un rango se escribe en un solo lugar (el envío); el chip sólo lo quita con null');
  assert.match(src, /if \(!bad\) flt\.setPrice\(\{ min, max \}\);/);
  assert.match(src, /onSubmit=\{submit\}/);
  assert.doesNotMatch(src, /onChange=\{[^}]*setPrice|onInput=/, 'nunca al tipear');
  assert.match(src, /resolveColorHex\(o\.label\)/);
  assert.doesNotMatch(src, /colorToHex/, 'sin gris de relleno');
  const opt = stripComments(read('src/templates/atelier2/options.ts'));
  assert.match(opt, /filters: import\.meta\.env\.DEV \? readDevFilters\(\) : false/);
  assert.equal(count(opt, /(?<!function )readDevFilters\(\)/g), 1,'la URL se lee sólo detrás de import.meta.env.DEV');
});

test('C12 · las clases de A.5b no pisan las del kit (tarjetas, ficha y hoja de siempre)', () => {
  // El CSS del kit se carga aunque los filtros estén apagados: una regla nueva sobre una clase
  // existente (p. ej. `.a2-price` del precio de la tarjeta o `.a2-sw` del selector de color de
  // la ficha) cambiaría la tienda de siempre. Cada clase del bloque A.5b es nueva y sólo la usa
  // Filters.tsx; la única excepción es el estado deshabilitado de `.a2-opt` (talles del catálogo,
  // que nunca se deshabilitan) y su modificador `--f`.
  const css = read('src/templates/atelier2/atelier2.css').replace(/\r\n/g, '\n');
  const at = css.indexOf('/* A.5b:');
  assert.ok(at > 0, 'bloque A.5b presente');
  const before = css.slice(0, at);
  const block = css.slice(at);
  const classes = new Set([...block.matchAll(/\.(a2-[a-z0-9_-]+)/g)].map((m) => m[1]));
  const allowed = new Set(['a2-opt', 'a2-btn']);
  const others = readdirSync(resolve(repoRoot, 'src/templates/atelier2'))
    .filter((f) => f.endsWith('.tsx') && f !== 'Filters.tsx')
    .map((f) => read(`src/templates/atelier2/${f}`))
    .join('\n');
  assert.ok(others.includes('a2-card'), 'se leyeron los componentes del kit');
  const filters = read('src/templates/atelier2/Filters.tsx');
  // Los nombres de clase sólo tienen letras, números, «-» y «_»: no hace falta escaparlos.
  for (const c of classes) {
    if (allowed.has(c)) continue;
    assert.doesNotMatch(before, new RegExp(`[.]${c}(?![a-z0-9_-])`), `.${c} ya existía en el CSS del kit`);
    assert.doesNotMatch(others, new RegExp(`["' ]${c}["' ]`), `.${c} lo usa otro componente del kit`);
    assert.match(filters, new RegExp(`["' ]${c}["' ]`), `.${c} sin uso en Filters.tsx`);
  }
  assert.ok(classes.has('a2-pf') && classes.has('a2-opt__sw'));
});
