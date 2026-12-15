/**
 * C17 · Mostrador V2 (VIS-03 · H6/H7).
 *
 * Parte 1 (H6): filtros con la regla de Classic (core/catalog/classic.ts). El filtro de
 * Classic se toma TAL CUAL del código de pages/ProductList.tsx (el cuerpo de
 * `baseProducts.filter(...)` y `groupFreeValues`), se ejecuta con las mismas entradas y
 * se compara con el núcleo en cientos de casos al azar: talle en cualquier color (colores
 * hermanos), varios valores por filtro, mayúsculas y tildes en la URL, segmento y marca
 * agrupados, precio por extremo y búsqueda.
 *
 * Parte 2 (H7): guardas de la plantilla (sin carrito directo, sin Supabase, sin precios
 * propios, CSS acotado a .ms-, sin textos comerciales inventados) y que use la lógica
 * común (ficha, bolsa, catálogo) en lugar de copiarla.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { read, repoRoot, stripComments, importsOf } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c17-'));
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

const LIST = read('src/pages/ProductList.tsx').replace(/\r\n/g, '\n');
const pick = (src, start, end) => {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, `Classic: no se encontró ${start}`);
  return src.slice(i, j + end.length);
};

/** El filtro de Classic, sacado de su código: mismo cuerpo, con sus variables como parámetros. */
async function classicCode() {
  const filterExpr = pick(LIST, 'baseProducts.filter((p) => {', '\n      })');
  const groupFn = pick(LIST, 'function groupFreeValues(', '\n}\n');
  return bundle(
    'classic-list',
    `import { norm, groupKey } from '@/lib/listFilters';
     import { productCategories, availableSizes, availableColors } from '@/lib/utils';
     ${groupFn}
     export { groupFreeValues };
     export function classicFilter(baseProducts, ctx) {
       const { query, selectedCats, selectedSegments, segmentGroups, selectedBrands, brandGroups, selectedSizes, selectedColors, min, max, listPriceInfo } = ctx;
       return ${filterExpr};
     }`,
  );
}

const K = await bundle('classic-core', "export * from './src/templates/core/catalog/classic'; export { toCatalogCards } from '@/lib/utils'; export { resolveFilterValues, priceParam } from '@/lib/listFilters';");

test('C17 · Classic: las líneas de opciones y selección que reproduce el núcleo siguen ahí', () => {
  const lines = [
    /const segmentGroups = useMemo\(\(\) => groupFreeValues\(baseProducts\.map\(\(p\) => p\.segment\)\), \[baseProducts\]\);/,
    /const brandGroups = useMemo\(\(\) => groupFreeValues\(baseProducts\.map\(\(p\) => p\.brand\)\), \[baseProducts\]\);/,
    /baseProducts\.forEach\(\(p\) => availableSizes\(p\)\.forEach\(\(s\) => set\.add\(s\)\)\);\s*return sortSizes\(Array\.from\(set\)\);/,
    /baseProducts\.forEach\(\(p\) => availableColors\(p\)\.forEach\(\(c\) => set\.add\(c\)\)\);\s*return Array\.from\(set\)\.sort\(\(a, b\) => a\.localeCompare\(b, 'es'\)\);/,
    /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.cats\), categoryNames, true\)/,
    /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.segments\), allSegments\)/,
    /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.brands\), allBrands\)/,
    /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.sizes\), allSizes\)/,
    /resolveFilterValues\(searchParams\.getAll\(FILTER_PARAMS\.colors\), allColors\)/,
    /const priceMin = priceParam\(searchParams\.get\(PRICE_MIN_PARAM\)\);/,
    /const min = priceMin\.trim\(\) === '' \? null : Number\(priceMin\);/,
    /const prices = baseProducts\.map\(\(p\) => listPriceInfo\(p\)\.mainPrice\)\.filter\(\(n\) => n > 0\);/,
    /<ProductGrid products=\{sorted\} grilla="listado" \/>/,
  ];
  for (const re of lines) assert.match(LIST, re);
});

// ── Datos al azar (determinísticos) ──────────────────────────────────────────
let seed = 17;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const one = (xs) => xs[Math.floor(rnd() * xs.length)];
const some = (xs) => xs.filter(() => rnd() < 0.35);
const COLORS = ['Negro', 'negro', 'Rojo', 'Azul marino', 'Azul', 'Blanco'];
const SIZES = ['S', 'M', 'L', 'XL', '40', 'Único'];
function product(i) {
  const colors = some(COLORS);
  const variants = [];
  for (const c of colors.length ? colors : [null]) for (const s of some(SIZES)) variants.push({ color: c, size: s, stock: one([0, 0, 1, 3]), image_url: null });
  return {
    id: `p${i}`,
    name: one(['Remera Jordan', 'Short Nike', 'Chomba piqué', 'Buzo canguro', 'Remera básica']) + ` ${i}`,
    description: one(['algodón peinado', 'secado rápido', '', null]),
    sku: one(['RJ-1', 'SN-2', null]),
    brand: one(['Nike', 'NIKE', 'nike', 'Adidas', 'Jordán', 'jordan', null, '']),
    segment: one(['Hombre', 'hombre', 'Mujer', 'Unisex', 'UNISEX', null]),
    categories: some(['Remeras', 'Shorts', 'Chombas']),
    created_at: `2026-0${1 + (i % 9)}-1${i % 9}`,
    retail_price: one([9999, 15000, 25000.5, 40000, 0]),
    display_variants_separately: rnd() < 0.7,
    product_variants: variants,
  };
}
const price = (p) => p.retail_price ?? 0;
const tweak = (s) => one([s, s.toUpperCase(), s.toLowerCase(), ` ${s} `, s.normalize('NFD')]);

test('C17 · H6 · el filtro del núcleo da los mismos productos que el de Classic (600 casos)', async () => {
  const C = await classicCode();
  const cats = ['Remeras', 'Shorts', 'Chombas'];
  for (let n = 0; n < 600; n++) {
    const base = Array.from({ length: 4 + Math.floor(rnd() * 14) }, (_, i) => product(n * 100 + i));
    const opts = K.classicOptions(base, price);
    // Opciones: las mismas que arma Classic.
    const segC = C.groupFreeValues(base.map((p) => p.segment));
    const braC = C.groupFreeValues(base.map((p) => p.brand));
    assert.deepEqual(opts.segments.labels, segC.labels);
    assert.deepEqual([...opts.brands.labelByKey], [...braC.labelByKey]);
    // URL como la escribe una persona (mayúsculas, tildes, espacios) y valores que no existen.
    const url = new URLSearchParams();
    some(cats).forEach((c) => url.append('categoria', tweak(c)));
    if (rnd() < 0.2) url.append('categoria', 'no-existe');
    some(opts.sizes).forEach((s) => url.append('talle', tweak(s)));
    some(opts.colors).forEach((c) => url.append('color', tweak(c)));
    some(opts.segments.labels).forEach((s) => url.append('segmento', tweak(s)));
    some(opts.brands.labels).forEach((s) => url.append('marca', tweak(s)));
    if (rnd() < 0.2) url.append('talle', 'XXXL');
    if (rnd() < 0.4) url.set('precio_min', one(['10000', '15000.5', '-3', 'abc', '']));
    if (rnd() < 0.4) url.set('precio_max', one(['26000', '40000', '9999', 'x']));
    const query = one(['', '', 'remera', 'JORDAN', 'algodon', 'rj-1', 'zz']);
    const sel = K.classicSelection((k) => url.getAll(k), (k) => url.get(k), opts, cats);
    const ours = K.classicFilter(base, sel, opts, query, price).map((p) => p.id);
    // Classic con su propio código.
    const allSizes = opts.sizes;
    const allColors = opts.colors;
    const pmin = K.priceParam(url.get('precio_min'));
    const pmax = K.priceParam(url.get('precio_max'));
    const theirs = C.classicFilter(base, {
      query,
      selectedCats: K.resolveFilterValues(url.getAll('categoria'), cats, true),
      selectedSegments: K.resolveFilterValues(url.getAll('segmento'), segC.labels),
      segmentGroups: segC,
      selectedBrands: K.resolveFilterValues(url.getAll('marca'), braC.labels),
      brandGroups: braC,
      selectedSizes: K.resolveFilterValues(url.getAll('talle'), allSizes),
      selectedColors: K.resolveFilterValues(url.getAll('color'), allColors),
      min: pmin.trim() === '' ? null : Number(pmin),
      max: pmax.trim() === '' ? null : Number(pmax),
      listPriceInfo: (p) => ({ mainPrice: price(p) }),
    }).map((p) => p.id);
    assert.deepEqual(ours, theirs, `caso ${n}: ${url} q=${query}`);
  }
});

test('C17 · H6 · talle con colores hermanos: el producto pasa por cualquier color y se ven todas sus tarjetas', () => {
  const p = {
    id: 'r1', name: 'Remera', categories: ['Remeras'], retail_price: 1000, created_at: '2026-01-01', display_variants_separately: true,
    product_variants: [{ color: 'Negro', size: 'M', stock: 2 }, { color: 'Rojo', size: 'S', stock: 1 }, { color: 'Rojo', size: 'M', stock: 0 }],
  };
  const opts = K.classicOptions([p], price);
  const url = new URLSearchParams('talle=m');
  const sel = K.classicSelection((k) => url.getAll(k), (k) => url.get(k), opts, ['Remeras']);
  const cards = K.toCatalogCards(K.classicFilter([p], sel, opts, '', price));
  assert.deepEqual(cards.map((c) => c.variant_color), ['Negro', 'Rojo'], 'la tarjeta Rojo se ve aunque Rojo no tenga M (como Classic)');
  assert.equal(K.classicActiveCount(sel), 1);
});

test('C17 · H6 · el orden acepta los nombres de Classic y escribe los de Classic', () => {
  const values = [...LIST.matchAll(/\{ value: '([a-z_]+)', label:/g)].map((m) => m[1]);
  assert.deepEqual(values, ['destacados', 'nuevos', 'precio_asc', 'precio_desc', 'az'], 'opciones de orden de Classic');
  const expect = { destacados: 'relevancia', nuevos: 'nuevos', precio_asc: 'menor', precio_desc: 'mayor', az: 'az' };
  for (const v of values) {
    assert.equal(K.classicSort(v, false), expect[v], v);
    assert.equal(K.CLASSIC_SORT_PARAM[expect[v]], v, `${v} se escribe igual`);
  }
  // Los del núcleo (enlaces de A.10) también valen; «seccion» sólo dentro de una sección.
  assert.equal(K.classicSort('menor', false), 'menor');
  assert.equal(K.classicSort('seccion', false), 'relevancia');
  assert.equal(K.classicSort('seccion', true), 'seccion');
  assert.equal(K.classicSort('cualquiera', true), 'seccion');
  assert.equal(K.classicSort(null, false), 'relevancia');
});

// ── Parte 2 · guardas de la plantilla (H7) ─────────────────────────────────────
const KIT = resolve(repoRoot, 'src/templates/mostrador');
const kitFiles = existsSync(KIT) ? readdirSync(KIT).filter((f) => /\.(tsx?|css)$/.test(f)) : [];
const kitSrc = (f) => read(`src/templates/mostrador/${f}`);

test('C17 · Mostrador existe y tiene sus piezas', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  for (const f of ['Mostrador.tsx', 'recipe.ts', 'Chrome.tsx', 'Home.tsx', 'Catalog.tsx', 'Product.tsx', 'Cart.tsx', 'mostrador.css']) assert.ok(kitFiles.includes(f), `falta ${f}`);
});

test('C17 · Mostrador no toca el carrito, Supabase ni precios por su cuenta', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  for (const f of kitFiles.filter((x) => /\.tsx?$/.test(x))) {
    const raw = kitSrc(f);
    const src = stripComments(raw);
    assert.doesNotMatch(src, /\buseCart\s*\(/, `${f}: la bolsa se lee con useCartView/useCartPanel`);
    assert.doesNotMatch(src, /(?<!Storage\.)\b(updateQty|removeItem|addItem)\b/, `${f}: la bolsa se edita con las acciones de cada fila`);
    for (const spec of importsOf(src)) {
      assert.ok(!/CartContext|@\/lib\/supabase|@supabase\//.test(spec), `${f}: importa ${spec}`);
      assert.ok(!/^\.\.\/(atelier|atelier2|distrito|momentum)\//.test(spec), `${f}: importa otra plantilla (${spec})`);
      assert.ok(!/@\/lib\/(cartAmounts|pricing|priceInfo)/.test(spec), `${f}: calcula precios (${spec})`);
    }
    assert.doesNotMatch(src, /\b(getPriceInfo|priceFor|resolvePricePair|listPriceInfo)\s*\(/, `${f}: los precios salen de PriceView/useTplPrice/useCartView`);
    // Sin textos comerciales fijos: cuotas, envío gratis o descuentos salen de la tienda.
    assert.doesNotMatch(src, /['"`>][^'"`<]*\b(\d+ cuotas sin inter[eé]s|env[ií]o gratis a todo el pa[ií]s|\d+\s?% (off|de descuento))/i, `${f}: texto comercial inventado`);
  }
});

test('C17 · Mostrador usa la lógica común (ficha, bolsa, catálogo y filtros de Classic)', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  const all = kitFiles.filter((x) => /\.tsx?$/.test(x)).map((f) => stripComments(kitSrc(f))).join('\n');
  assert.match(all, /from '\.\.\/shared\/usePdpView'/, 'ficha común');
  assert.match(all, /from '\.\.\/shared\/useCartPanel'/, 'bolsa común');
  assert.match(all, /from '\.\.\/shared\/useClassicCatalog'/, 'catálogo con los filtros de Classic');
  assert.match(all, /<PriceView\b/, 'precio común');
  assert.doesNotMatch(all, /\busePdp\(|\buseTplTiers\(|\bplanRightColumn\(/, 'no rearma la ficha: usa usePdpView');
});

test('C17 · CSS de Mostrador acotado a .ms- (y nadie más lo usa)', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  const css = stripComments(kitSrc('mostrador.css')).replace(/@media[^{]*\{/g, '{');
  const sels = [...css.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith('@') && !/^(from|to|\d+%)$/.test(s));
  const loose = sels.flatMap((s) => s.split(/,(?![^(]*\))/).map((x) => x.trim())).filter((s) => s && !/\.ms(?![\w-])|\.ms-|^:root|^html\[data-tpl-preview="mostrador"\]/.test(s));
  assert.deepEqual(loose, []);
  for (const dir of readdirSync(resolve(repoRoot, 'src/templates'), { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name === 'mostrador') continue;
    for (const f of readdirSync(resolve(repoRoot, 'src/templates', dir.name))) {
      if (!/\.(tsx?|css)$/.test(f)) continue;
      // VIS-03 · H9 (aprobado por Agus 14/12): la tabla de recetas nombra la carpeta de Mostrador
      // sólo en su cargador diferido (una línea exacta); nada más fuera del kit la usa.
      const LOADER = "  mostrador: () => import('../mostrador/recipe').then((m) => m.mostradorRecipe),\n";
      let src = read(`src/templates/${dir.name}/${f}`).replace(/\r\n/g, '\n');
      if (`${dir.name}/${f}` === 'registry/recipes.ts') { assert.equal(src.split(LOADER).length, 2, 'el cargador de Mostrador, una vez'); src = src.replace(LOADER, ''); }
      assert.doesNotMatch(src, /mostrador\/|['"`.\s]ms-[a-z]/, `${dir.name}/${f} no usa Mostrador`);
    }
  }
});

test('C17 · cierre piloto · la portada no salta al llegar los banners (CLS)', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  // Mientras los banners cargan no hay lista de imágenes: la portada única de respaldo no se muestra para
  // después cambiarla por los banners (medido: CLS 0,40 en celular entrando desde /productos).
  const hook = stripComments(read('src/templates/shared/useHeroSlides.ts'));
  assert.match(hook, /const slides: HeroSlide\[\] = isLoading \? \[\] :/, 'useHeroSlides: sin imágenes mientras cargan los banners');
  // La pila de imágenes conserva el alto reservado hasta la primera imagen, en escritorio y en celular.
  const home = stripComments(kitSrc('Home.tsx'));
  assert.match(home, /className="ms-hero__stack" data-wait=\{!shown \|\| undefined\}/, 'Home: la pila espera la primera imagen');
  const css = stripComments(kitSrc('mostrador.css'));
  assert.match(css, /\.ms-hero__stack\[data-wait\] \{ aspect-ratio: 2\.2;/, 'espacio reservado en escritorio');
  assert.match(css, /\.ms-hero--wait, \.ms-hero__stack--cover, \.ms-hero__stack\[data-wait\] \{ aspect-ratio: 1; \}/, 'espacio reservado en celular');
});

test('C17 · cierre piloto · controles táctiles de 44 px en el celular', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  const css = stripComments(kitSrc('mostrador.css'));
  const mobile = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.match(mobile, /\.ms \.tpl-tst__nav button \{ width: 44px; height: 44px; \}/, 'flechas de testimonios');
  assert.match(mobile, /\.ms-chips \.ms-chip \{ min-width: 44px;/, 'chips de la hoja de filtros');
  assert.match(mobile, /\.ms-line__x \{ min-width: 44px;/, 'quitar de la bolsa');
  assert.match(mobile, /\.ms-ft__c li a, \.ms-crumbs a \{ min-width: 44px; \}/, 'enlaces del pie y migas');
  assert.match(mobile, /\.ms a\[href\*="wa\.me"\], [^{]*\.ms button:has\(> \.lucide-tag\), \.ms button\.underline-offset-4 \{ display: inline-flex; align-items: center; min-height: 44px; \}/, 'controles compartidos dentro de Mostrador');
});

test('C17 · preparación piloto · el aviso de privacidad manda sobre el popup del newsletter', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  // Con la red lenta el aviso llegaba después del popup (z 45 contra 1100) y quedaba debajo: mientras el aviso
  // esté en pantalla el popup no se ve ni recibe clics. Sólo Mostrador: el popup y el aviso son los de Classic.
  const chrome = stripComments(kitSrc('Chrome.tsx'));
  assert.match(chrome, /<div className="ms-nlpop">\s*<TemplateNewsletterPopup ink=\{ink\} \/>\s*<\/div>/, 'Chrome: el popup va dentro de .ms-nlpop');
  assert.equal(chrome.split('<TemplateNewsletterPopup').length - 1, 1, 'un solo popup');
  const css = stripComments(kitSrc('mostrador.css'));
  assert.match(css, /\.ms-nlpop \{ display: contents; \}/, 'sin caja propia');
  assert.match(css, /html:has\(section\[data-pc-aviso-privacidad\]\) \.ms-nlpop \{ display: none; \}/, 'oculto mientras el aviso está en pantalla');
});

test('C17 · preparación piloto · preguntas frecuentes en dos columnas y pie móvil con políticas largas', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, () => {
  const css = stripComments(kitSrc('mostrador.css'));
  const desk = css.slice(0, css.indexOf('@media (max-width: 760px)'));
  const mobile = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.match(desk, /\.ms \.tpl-store section:has\(button\[aria-controls\^='faq-'\]\) > div \{ display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 2fr\);/, 'FAQ: 1fr 2fr en escritorio');
  assert.match(desk, /\.ms \.tpl-store section:has\(button\[aria-controls\^='faq-'\]\) h2 \{ font-size: 28px; font-weight: 600; [^}]*text-transform: none; text-align: left;/, 'FAQ: título de la maqueta');
  assert.match(desk, /\.ms \.tpl-store button\[aria-controls\^='faq-'\] \{ min-height: 56px;/, 'FAQ: filas de 56 px');
  assert.match(mobile, /\.ms \.tpl-store section:has\(button\[aria-controls\^='faq-'\]\) > div \{ grid-template-columns: minmax\(0, 1fr\);/, 'FAQ: una columna en el celular');
  const chrome = stripComments(kitSrc('Chrome.tsx'));
  assert.match(chrome, /className="ms-ft__c" data-long=\{p\.text\.length > LONG_POLICY \|\| undefined\}/, 'pie: marca las políticas largas');
  assert.match(mobile, /\.ms-ft__c\[data-long\] \{ grid-column: 1 \/ -1; \}/, 'pie: ancho completo en el celular');
  assert.match(mobile, /\.ms-ft__g \{ grid-auto-flow: row dense; \}/, 'pie: sin huecos');
  assert.doesNotMatch(desk, /\.ms-ft__c\[data-long\]/, 'pie: el escritorio no cambia');
});

test('C17 · L1 · insignias de confianza: datos y reglas de Classic, franja propia, sólo en mostrador@2', { skip: kitFiles.length === 0 && 'todavía sin plantilla' }, async () => {
  const trust = stripComments(kitSrc('Trust.tsx'));
  // Los textos del comercio, filtrados con la misma regla de respaldo que la barra de Classic.
  assert.match(trust, /config\.trustBadgeLabels/);
  assert.match(trust, /trustBadgeBacked\(labels\[i\], facts\)/);
  assert.match(trust, /useStorePayFacts\(\)/);
  assert.match(trust, /useFirstPaintGate\(/, 'espera las entregas antes del primer pintado');
  // Sus colores (fondo y texto), llevados a contraste legible.
  assert.match(trust, /config\.trustBadgesBgColor/);
  assert.match(trust, /config\.trustBadgesTextColorCustom/);
  assert.match(trust, /readableOn\(/);
  // Ningún texto propio: sólo lo que guardó el comercio.
  assert.doesNotMatch(trust, />\s*[A-ZÁÉÍÓÚ][a-záéíóúñ]+[^<{]*</, 'sin textos fijos');
  assert.doesNotMatch(trust, /from '@\/components\/TrustBadges'/, 'franja propia, no la barra de Classic');
  // Portada: bloque propio en el orden del comercio y con su interruptor (store.on); ficha: debajo del envío.
  const home = stripComments(kitSrc('Home.tsx'));
  assert.match(home, /k === 'trust_badges'/);
  assert.match(home, /case 'trust_badges':\s*return <MostradorTrust variant="band" \/>;/);
  assert.match(home, /if \(!store\.on\(key\)\) return null;/);
  const product = stripComments(kitSrc('Product.tsx'));
  assert.match(product, /<ShippingCalculator productId=\{product\.id\} \/>[\s\S]{0,200}\{config\.sections\.trustBadges && <MostradorTrust variant="list" \/>\}/);
  // Registro: sólo la versión 2 declara la capacidad y pinta la sección; la 1 queda como se publicó.
  const C = await bundle('catalogo-l1', `export * from '@/templates/registry/catalog';`);
  const v = (n) => C.TEMPLATE_CATALOG.find((e) => e.id === 'mostrador' && e.version === n);
  assert.ok(!v(1).capabilities.includes('trust-badges') && !v(1).sections.shared.includes('trust_badges'), 'mostrador@1 sin insignias');
  assert.ok(v(2).capabilities.includes('trust-badges') && v(2).sections.shared.includes('trust_badges'), 'mostrador@2 con insignias');
});
