/**
 * VIS-03.A · C11 · Extracciones al núcleo: mismo resultado que la base.
 *
 * Cada vez que lógica de Atelier 2 pasa a src/templates/core (A.2 en adelante), el
 * archivo de Atelier 2 queda como reexportación. Esta prueba empaqueta la versión
 * del commit base (BASE, lib.mjs) y la actual, las corre con los mismos datos y
 * exige resultados idénticos, incluido el orden de las claves (el orden de las
 * variables CSS llega al atributo style).
 *
 * ESTRICTA. Sin git (copia suelta) falla: no hay contra qué comparar.
 */
import { test } from 'node:test';
import { COMMERCE, approvedCommerce } from './cuotas-aprobadas.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BASE, BASE_LEG, git, gitShow, hasGit, repoRoot } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c11-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));

async function bundle(name, contents, resolveDir) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    // lib/ lee import.meta.env (Vite); en node no hay entorno: el mismo valor vacío para las dos versiones.
    define: { 'import.meta.env': '{}' },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

/** Helpers de lib/ (los mismos para la base y la versión actual): arman los datos de entrada reales. */
const libModule = (contents) => bundle(`lib-${Math.abs([...contents].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}`, contents, repoRoot);

/** La versión del commit base de un archivo de plantillas, empaquetada con la lib actual. */
async function baseModule(path) {
  const dest = resolve(WORK, 'base', path);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, gitShow(BASE, path));
  return bundle(`base-${path.replace(/\W+/g, '-')}`, `export * from ${JSON.stringify(dest.split('\\').join('/'))};`, WORK);
}
const currentModule = (path) => bundle(`now-${path.replace(/\W+/g, '-')}`, `export * from './${path}';`, repoRoot);

// ── Datos ─────────────────────────────────────────────────────────────────────
const pal = (colorPrimary, colorSecondary, colorAccent, colorBackground, colorText, headerBackground = null) => ({ colorPrimary, colorSecondary, colorAccent, colorBackground, colorText, headerBackground });
function palettes() {
  const out = [
    pal('#ff0000', '#f5f5f5', '#16a34a', '#ffffff', '#000000'),
    pal('#2fa9e6', '#000000', '#16a34a', '#030303', '#ffffff'),
    pal('#ffff00', '#fffde7', '#ffeb3b', '#fffff0', '#9e9e9e'),
    pal('#333333', '#777777', '#16a34a', '#808080', '#707070'),
    pal('#000000', '#ffffff', '#000000', '#ffffff', '#ffffff'),
    pal('#000000', '#f5f5f5', '#16a34a', '#ffffff', '#111111', '#1e3a8a'),
    pal('#000000', '#f5f5f5', '#16a34a', '#111111', '#eeeeee', '#fafafa'),
    // Bordes: hex corto, mayúsculas, inválidos, vacíos y encabezado vacío.
    pal('#F00', '#FFF', '#0A0', '#FFFFFF', '#000'),
    pal('rojo', '#f5f5f5', '', '#ffffff', 'zzz'),
    pal('#ff0000', 'nada', '#16a34a', '', '#000000', ''),
    pal('#ff0000', '#f5f5f5', '#16a34a', '#ffffff', '#000000', undefined),
  ];
  for (const seed0 of [7, 11, 2026]) {
    let seed = seed0;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const hex = () => `#${Array.from({ length: 3 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('')}`;
    for (let i = 0; i < 600; i++) out.push(pal(hex(), hex(), hex(), hex(), hex(), rnd() < 0.2 ? hex() : null));
  }
  return out;
}

// ── Extracciones registradas ─────────────────────────────────────────────────
const EXTRACTIONS = [
  {
    etapa: 'A.2',
    archivo: 'src/templates/atelier2/colors.ts',
    nucleo: 'src/templates/core/palette/colors.ts',
    casos(M) {
      const ps = palettes();
      const out = [M.AA, M.SOFT, M.SOFT_MIN];
      for (const p of ps) {
        out.push(Object.entries(M.atelier2Vars(p)), M.atelier2Colors(p));
        out.push(M.newsletterButton(p.colorPrimary, p.colorSecondary, p.colorText));
        out.push(M.shiftTo(p.colorText, [p.colorBackground, p.colorSecondary], 4.6), M.shiftTo(p.colorPrimary, [p.colorBackground], 3.1));
        out.push(M.readableOn(p.colorText, p.colorBackground), M.readableOn(p.colorAccent, p.colorBackground, [p.colorSecondary]));
        out.push(M.softSurface(p.colorText, p.colorBackground));
      }
      return out;
    },
  },
  {
    etapa: 'A.2',
    archivo: 'src/templates/atelier2/facts.ts',
    nucleo: 'src/templates/core/facts/facts.ts',
    casos(M) {
      const out = [M.trustBadgesBacked()];
      // Cuotas: todas las combinaciones de número, explícito y texto de tarjeta.
      for (const installmentsCount of [-1, 0, 1, 2, 3, 6, 12, NaN])
        for (const installmentsExplicit of [true, false, undefined])
          for (const cardPaymentText of ['', '   ', 'Hasta 6 cuotas', undefined])
            out.push(M.installmentsBacked({ installmentsCount, installmentsExplicit, cardPaymentText }));
      // Promesa de envío: prendida/apagada, título explícito o de fábrica, espacios.
      for (const shippingPromiseEnabled of [true, false, undefined])
        for (const shippingPromiseTitle of ['', '  ', 'Envío rápido', '  Llega mañana  '])
          for (const shippingPromiseTitleExplicit of [true, false, undefined])
            for (const shippingPromiseSubtitle of ['', '   ', 'A todo el país', '  CABA en 24 h '])
              out.push(M.shippingPromiseLines({ shippingPromiseEnabled, shippingPromiseTitle, shippingPromiseTitleExplicit, shippingPromiseSubtitle }));
      return out;
    },
  },
  {
    etapa: 'A.3',
    archivo: 'src/templates/shared/cartRows.ts',
    nucleo: 'src/templates/core/cart/rows.ts',
    lib: `export { cartLineKey, priceCartItems } from './src/lib/cart.ts';
      export { sumCartSubtotals } from './src/lib/cartAmounts.ts';
      export { computeQuantityPromos } from './src/lib/promotions.ts';`,
    casos(M, L) {
      return cartCases(M, L);
    },
  },
];

// ── Carritos para cartRows (A.3) ─────────────────────────────────────────────
// Mismos tipos de línea que agrupa Classic: suelto, escalón «Lleva N», curva, pack,
// curva surtida; con promo por cantidad (y sin), promo automática con tachado,
// cupón (pricedItems más baratos que los ítems), cantidades distintas y las
// configuraciones de precio de la tienda. Las acciones de cantidad se registran.
function cartCases(M, L) {
  const base = { name: 'Remera', image_url: null, categories: ['Remeras'] };
  const suelto = (qty, extra = {}) => ({ ...base, product_id: 'p-suelto', variant_id: 'v-s1', size: 'M', color: 'Negro', unit_price: 10000, unit_price_cash: 9000, qty, ...extra });
  const autoPromo = (qty) => ({ ...base, product_id: 'p-auto', variant_id: 'v-a1', size: 'L', color: 'Rojo', unit_price: 8000, unit_price_original: 10000, unit_price_cash: 7200, unit_price_cash_original: 9000, promo_id: 'pr1', qty });
  const tier = (group, units, variant, size, color, qty = 1) => ({
    ...base, product_id: 'p-tier', variant_id: variant, size, color,
    unit_price: units === 2 ? 8500 : 8000, unit_price_original: 10000, unit_price_cash: units === 2 ? 7650 : 7200,
    qty, source: 'tier', tierGroupId: group, tierLabel: units === 2 ? 'Lleva 2 — 15% OFF' : 'Lleva 3 — 20% OFF',
  });
  const lleva2 = [tier('g2', 2, 'v-t1', 'M', 'Negro'), tier('g2', 2, 'v-t2', 'L', 'Rojo')];
  const lleva3 = [tier('g3', 3, 'v-t1', 'M', 'Negro', 2), tier('g3', 3, 'v-t3', 'S', 'Blanco')];
  const curva = ['S', 'M', 'L'].map((size, i) => ({ ...base, product_id: 'p-curva', variant_id: `v-c${i}`, size, color: 'Negro', unit_price: 5000, qty: 1, source: 'curva', curves: 1 }));
  const pack = ['S', 'M'].map((size, i) => ({ ...base, product_id: 'p-pack', variant_id: `v-p${i}`, size, color: 'Azul', unit_price: 4000, qty: 3, source: 'pack', packId: 'pk1', packLabel: 'Pack x6', packs: 1 }));
  const surtida = { ...base, product_id: 'p-surt', variant_id: null, size: null, color: null, unit_price: 4500, qty: 6, source: 'curva_surtida', curves: 1, lineId: 'l1' };
  const qtyPromo = {
    id: 'q1', company_id: 'c', name: 'Llevá 2', description: null, promo_type: 'quantity', min_quantity: 2,
    discount_type: 'percentage', discount_value_minorista: 10, discount_value_mayorista: 10, channel: 'both', scope: 'products',
    starts_at: null, ends_at: null, stackable_with_coupons: true, min_purchase_amount: null, max_discount_amount: null,
    badge_text: null, badge_color: null, show_countdown: null, banner_image_url: null, is_active: true,
    ecommerce_promotion_items: [{ item_type: 'product', item_id: 'p-suelto' }, { item_type: 'product', item_id: 'p-tier' }],
  };
  // La misma promo por cantidad, que además alcanza a la línea con promo automática (tachado + promo por cantidad).
  // Con 30 % le gana a la promo automática (8.000 contra 7.000): la línea con tachado propio también baja por cantidad.
  const qtyPromoAll = { ...qtyPromo, id: 'q2', discount_value_minorista: 30, discount_value_mayorista: 30, ecommerce_promotion_items: [...qtyPromo.ecommerce_promotion_items, { item_type: 'product', item_id: 'p-auto' }, { item_type: 'product', item_id: 'p-odd' }] };
  // Precios que no dividen exacto por la cantidad (redondeo del precio por unidad).
  const odd = (qty) => ({ ...base, product_id: 'p-odd', variant_id: 'v-o1', size: 'XL', color: 'Verde', unit_price: 9999, unit_price_cash: 8887, qty });
  const byLineFor = (items, promos) => L.computeQuantityPromos(
    items.filter((it) => it.source !== 'tier').map((it) => ({
      key: L.cartLineKey(it), productId: it.product_id, categories: it.categories ?? [], color: it.color ?? null,
      qty: it.qty, unitPriceBase: it.unit_price, unitPriceOriginal: it.unit_price_original ?? it.unit_price,
    })),
    promos, 'retail');
  const CONFIGS = [
    { priceDisplay: 'all', cashLabel: 'en efectivo', priceEmphasis: 'cash', freeShippingFrom: 100000 },
    { priceDisplay: 'all', cashLabel: 'por transferencia', priceEmphasis: 'card', freeShippingFrom: 50000 },
    { priceDisplay: 'card', cashLabel: 'en efectivo', freeShippingFrom: 0 },
    { priceDisplay: 'cash', cashLabel: 'contado', freeShippingFrom: 30000 },
  ];
  const CARTS = [
    [], [suelto(1)], [suelto(2)], [suelto(5)], [autoPromo(1)], [autoPromo(3)], lleva2, lleva3, curva, pack, [surtida],
    [suelto(2), ...lleva2, ...lleva3, ...curva, ...pack, surtida],
    [suelto(1), autoPromo(2), ...lleva2],
    [suelto(3, { unit_price_cash: null })],
    [odd(1)], [odd(3)], [odd(7), autoPromo(3)],
  ];
  const out = [];
  for (const items of CARTS) {
    for (const promos of [[], [qtyPromo], [qtyPromoAll]]) {
      const byLine = byLineFor(items, promos);
      const priced = L.priceCartItems(items, byLine, 'retail');
      // Cupón: el checkout baja los precios de los ítems (useCartCoupon). Se simulan un 10 % redondeado
      // y un 13 % sin redondear (precios que no dividen exacto).
      const pct = (f, round) => priced.map((i) => ({ ...i, unit_price: round(i.unit_price * f), ...(typeof i.unit_price_cash === 'number' ? { unit_price_cash: round(i.unit_price_cash * f) } : {}) }));
      const coupons = [pct(0.9, Math.round), pct(0.87, (x) => x)];
      // Caso límite: la promo baja sólo el contado (la tarjeta queda igual): qtyPromo sin tachado.
      const cashOnly = priced.map((i, n) => ({ ...i, unit_price: items[n].unit_price }));
      for (const pricedItems of [priced, cashOnly, ...coupons]) {
        const withCoupon = coupons.includes(pricedItems);
        for (const cfg of CONFIGS) {
          const calls = [];
          const actions = { updateQty: (k, q) => calls.push(['updateQty', k, q]), removeItem: (k) => calls.push(['removeItem', k]) };
          const rows = M.buildCartRows(items, pricedItems, byLine, cfg, actions);
          for (const r of rows) { r.qty?.inc(); r.qty?.dec(); r.remove(); }
          const plain = rows.map(({ qty, remove, ...r }) => ({ ...r, qty: Boolean(qty) }));
          // Totales: con cupón que aplica, y con un código guardado que no aplica (sin descuento).
          for (const discount of withCoupon ? [1, 0] : [0]) {
            const sums = { ...L.sumCartSubtotals(pricedItems), discountCash: discount, discountCard: discount };
            out.push(M.cartTotals(sums, cfg, withCoupon ? 'CUPON10' : null), M.cartTotals(sums, cfg, null));
          }
          out.push(plain, calls);
        }
      }
    }
  }
  for (const n of [0, 1, 2, 12]) out.push(M.unitsLabel(n));
  out.push(M.autoPromoStrike(autoPromo(2), { big: 16000, small: null, smallLabel: '', strike: null, isCash: false }));
  return out;
}

test('C11 · hay git y el commit base', () => {
  assert.ok(hasGit(), 'C11 necesita git: compara contra el commit base');
  assert.doesNotThrow(() => git(['cat-file', '-e', `${BASE}^{commit}`]));
});

for (const x of EXTRACTIONS) {
  test(`C11 · ${x.etapa} · ${x.archivo}: mismas exportaciones y mismos resultados que en la base`, async () => {
    const [before, now] = [await baseModule(x.archivo), await currentModule(x.archivo)];
    assert.deepEqual(Object.keys(now).sort(), Object.keys(before).sort(), 'mismas exportaciones');
    const L = x.lib ? await libModule(x.lib) : null;
    const a = x.casos(before, L);
    const b = x.casos(now, L);
    assert.equal(b.length, a.length);
    const diffs = [];
    for (let i = 0; i < a.length && diffs.length < 5; i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diffs.push(`caso ${i}: ${JSON.stringify(a[i]).slice(0, 160)} ≠ ${JSON.stringify(b[i]).slice(0, 160)}`);
    assert.deepEqual(diffs, [], `${a.length} casos`);
  });
  test(`C11 · ${x.etapa} · la lógica está en ${x.nucleo} y ${x.archivo} sólo la reexporta`, async () => {
    const { read } = await import('./lib.mjs');
    const kit = read(x.archivo);
    assert.match(kit, new RegExp(`from '\\.\\./${x.nucleo.replace('src/templates/', '').replace(/\.ts$/, '').replace(/\//g, '\\/')}'`));
    assert.ok(read(x.nucleo).length > kit.length, 'el núcleo tiene la lógica');
  });
}

// Integración de diseño (20/12). Se exige el conjunto exacto de rutas y el
// contenido completo contra la referencia de cada etapa, incluidos los imports.
// Las reglas de compra, selección, carga y recortes anteriores siguen congeladas.
const CART = 'src/context/CartContext.tsx';
const CATEGORIES = 'src/hooks/useCategories.ts';
const HERO = 'src/components/Hero.tsx';
const PROMOS = 'src/context/PromotionsContext.tsx';

function expectedDesign(base, path) {
  let src = gitShow(base, path);
  assert.equal(typeof src, 'string', path);
  function once(before, after) {
    assert.equal(src.split(before).length, 2, path + ': ancla histórica única ' + before);
    src = src.replace(before, after);
  }
  switch (path) {
    case CART:
      src = "import { comparisonFrame } from '@/design/comparisonFrame';\n" + src;
      once('function loadFromStorage(): CartItem[] {\n', 'function loadFromStorage(): CartItem[] {\n  if (comparisonFrame) return [];\n');
      once('    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));',
           '    if (!comparisonFrame) window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));');
      once('    const correr = () => {', '    if (comparisonFrame) return;\n    const correr = () => {');
      break;
    case CATEGORIES:
      once("import { useStoreStatus } from '@/context/StoreProvider';",
           "import { useDesignDraft, useStoreStatus } from '@/context/StoreProvider';");
      once('const [order, setOrder]', 'const [published, setOrder]');
      once('  const categories = useMemo<CategoryInfo[]>(() => {',
           '  const order = useDesignDraft()?.categories ?? published;\n  const categories = useMemo<CategoryInfo[]>(() => {');
      break;
    case COMMERCE:
      return approvedCommerce(src);
    case HERO:
      src = "import { bannerPosition } from '@/design/focus';\n" + src;
      once('interface Slide {\n', 'interface Slide {\n  focus?: string;\n');
      for (const args of ['b.image_url_mobile, b.image_url', 'b.image_url']) {
        once('.map((b) => ({ image: first(' + args + ')',
             '.map((b) => ({ focus:bannerPosition(b, config, isMobile), image: first(' + args + ')');
      }
      once('              key={s.image}\n', '              key={s.image}\n              style={s.focus ? {objectPosition:s.focus} : undefined}\n');
      break;
    case PROMOS:
      // Pedido de Agus 30/12/2026 (HUELLA APROBADA por Agus): sólo se calla el ANUNCIO de la
      // promo por cantidad en el producto. `promotions`, que es lo que cobra el carrito, no cambia.
      once("import { useStoreStatus } from '@/context/StoreProvider';", "import { useStore, useStoreStatus } from '@/context/StoreProvider';");
      once('  const { companyId, storeType } = useStoreStatus();\n',
           '  const { companyId, storeType } = useStoreStatus();\n  // Sólo lo que se ANUNCIA en el producto: el carrito calcula con `promotions`.\n  const { showQuantityOnProduct } = useStore();\n');
      once('      quantityPromoForProduct(product, promotions, effectiveStoreType, color),\n    [promotions, effectiveStoreType],',
           '      showQuantityOnProduct ? quantityPromoForProduct(product, promotions, effectiveStoreType, color) : null,\n    [promotions, effectiveStoreType, showQuantityOnProduct],');
      once('const promo = quantityPromoForProduct(product, promotions, effectiveStoreType, color);', 'const promo = quantityPromoFor(product, color);');
      once('quantityPromoMessage(promo, effectiveStoreType) : null;\n    },\n    [promotions, effectiveStoreType],',
           'quantityPromoMessage(promo, effectiveStoreType) : null;\n    },\n    [quantityPromoFor, effectiveStoreType],');
      break;
    default:
      assert.fail('Cambio no admitido: ' + path);
  }
  return src;
}

function exactDesignDiff(base, paths, changed) {
  const names = git(['diff','--no-ext-diff','--name-only',base,'--',...paths]).trim();
  assert.equal(names, changed.join('\n'), 'conjunto exacto de archivos de la etapa');
  assert.equal(git(['diff','--summary',base,'--',...paths]).trim(), '', 'sin renombres, bajas ni cambios de modo');
  for (const path of changed) {
    const expected = expectedDesign(base, path);
    assert.equal(readFileSync(resolve(repoRoot, path), 'utf8').replace(/\r\n/g, '\n'), expected, path);
  }
}

test('C11 · el contrato rechaza variantes que cambian almacenamiento, orden o selección de fotos', () => {
  const mutations = [
    [CART, 'if (!comparisonFrame)', 'if (comparisonFrame)'],
    [CATEGORIES, '?? published', '?? []'],
    [HERO, 'first(b.image_url_mobile, b.image_url)', 'first(b.image_url)'],
  ];
  for (const [path, from, to] of mutations) {
    const expected = expectedDesign(BASE, path);
    const changed = readFileSync(resolve(repoRoot, path), 'utf8').replace(/\r\n/g, '\n').replace(from, to);
    assert.notEqual(changed, expected, path);
  }
});

test('C11 · la lib que usan las dos versiones es la de la base (contraste, carrito, montos, promos)', () => {
  // Si lib/ cambia, la comparación de arriba ya no aísla la extracción. Además: en A.3
  // ninguna regla de precio, promo, cupón ni carrito puede cambiar.
  const LIB = ['src/lib/contrast.ts', 'src/lib/theme.ts', 'src/lib/cart.ts', 'src/lib/cartAmounts.ts', 'src/lib/promotions.ts', 'src/lib/types.ts', 'src/lib/utils.ts', 'src/lib/tierPurchase.ts', 'src/lib/coupons.ts', 'src/hooks/useTierPurchase.ts', 'src/hooks/useCartPromos.ts', 'src/hooks/useCartCoupon.ts', 'src/context/CartContext.tsx', 'src/context/PromotionsContext.tsx'];
  // VIS-03 · H9 (aprobado por Agus 14/12): types.ts suma SOLO el campo opcional `templateRef`
  // de StoreConfig (la referencia del catálogo nuevo). Ninguna regla cambia: el resto de la
  // lista sigue idéntico a la base y types.ts, sin ese bloque exacto, también.
  exactDesignDiff(BASE, LIB.filter((f) => f !== 'src/lib/types.ts'), [CART, PROMOS]);
  const H9_TYPES = '  /**\n   * H9: la referencia guardada {id, version} tal cual, validada sólo en su forma,\n   * para el catálogo nuevo de plantillas (templates/registry). `template` sigue\n   * siendo sólo de las v1 y no cambia. Puede faltar en una entrada de caché\n   * anterior: leer con guarda.\n   */\n  templateRef?: StoreTemplateRef | null;\n';
  const types = readFileSync(resolve(repoRoot, 'src/lib/types.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(types.split(H9_TYPES).length, 2, 'types.ts: el bloque de templateRef, exactamente una vez');
  // Pedido y aprobado por Agus el 30/12/2026: sólo tipos, ninguna regla de precio ni carrito.
  // Estilo de la volanta del destacado y etiquetas de tarjeta arriba del nombre.
  const VOLANTA = "  /** Aspecto de la volanta: texto de color o bloque con movimiento. Sin esto, el texto chico de siempre. */\n  label_effect?: 'texto' | 'cinta' | 'letras' | 'barrido';\n  /** Color de la volanta con aspecto propio; vacío = acento de la tienda. */\n  label_color?: string;\n";
  const ARRIBA = " | 'above-name';";
  assert.equal(types.split(VOLANTA).length, 2, 'types.ts: el bloque de la volanta, exactamente una vez');
  assert.equal(types.split(ARRIBA).length, 3, 'types.ts: la posición nueva, exactamente dos veces');
  // Pedido de Agus 30/12/2026 (HUELLA APROBADA por Agus): ocultar cantidades y combos en el producto.
  const FICHA_RAW = '  // «Elegí cómo comprar» en el producto. En false no se muestran; el carrito descuenta igual.\n  show_quantity_on_product?: boolean;       // default true: 2 remeras, 3 remeras…\n  show_combos_on_product?: boolean;         // default true\n';
  const FICHA_CFG = '  /** Mostrar en el producto las promos por cantidad / los combos. El carrito los aplica igual. */\n  showQuantityOnProduct: boolean;\n  showCombosOnProduct: boolean;\n';
  for (const b of [FICHA_RAW, FICHA_CFG]) assert.equal(types.split(b).length, 2, 'types.ts: cada bloque de la ficha, exactamente una vez');
  const sinAgregados = types.replace(H9_TYPES, '').replace(VOLANTA, '').replaceAll(ARRIBA, ';').replace(FICHA_RAW, '').replace(FICHA_CFG, '');
  assert.equal(sinAgregados, gitShow(BASE, 'src/lib/types.ts'), 'types.ts cambió además de lo declarado');
});

// ── A.4 · Compra desde la ficha (core/pdp/buy.ts + shared/useBuy.ts) ─────────────
// La base es buyAction / tierBuyAction de shared/commerce.ts en BASE (siguen ahí, sin
// cambios, para las v1). Se toman sólo esas dos funciones (el resto del archivo arrastra
// contextos y Supabase) y se corren contra un DOM simulado que registra qué se agrega,
// a qué elemento se lleva el scroll y cuál recibe el foco, con qué opciones.

/** DOM simulado: fichas (`roots`) con fieldsets y unidades, más formularios fuera de toda ficha. */
function fakeDom(spec) {
  const log = [];
  const el = (n) => ({
    scrollIntoView: (o) => log.push(['scroll', n.id, o]),
    focus: (o) => log.push(['focus', n.id, o]),
    querySelector: (sel) => {
      if (sel !== 'button:not([disabled])') throw new Error(`selector inesperado en ${n.id}: ${sel}`);
      const b = (n.buttons || []).find((x) => !x.disabled);
      return b ? el(b) : null;
    },
  });
  const root = (r) => ({
    querySelector: (sel) => {
      if (sel === 'fieldset') return r.fieldsets?.[0] ? el(r.fieldsets[0]) : null;
      const m = /^\[data-unit="(.*)"\]$/.exec(sel);
      if (m) return r.units?.[m[1]] ? el(r.units[m[1]]) : null;
      throw new Error(`selector inesperado en la ficha ${r.cls}: ${sel}`);
    },
  });
  // document.querySelector('.<clase> <selector>'): la PRIMERA ficha con esa clase (como el navegador).
  const document = {
    querySelector: (sel) => {
      const m = /^\.(\S+) (.+)$/.exec(sel);
      if (!m) throw new Error(`selector inesperado en document: ${sel}`);
      const r = spec.roots.find((x) => x.cls === m[1]);
      return r ? root(r).querySelector(m[2]) : null;
    },
  };
  return { log, document, rootOf: (i) => (spec.roots[i] ? root(spec.roots[i]) : null) };
}

const btn = (id, disabled = false) => ({ id, disabled });
const fs = (id, buttons) => ({ id, buttons });
/** Fichas posibles: con dos selectores (el primero con un botón deshabilitado), sin botones habilitados, sin selectores, con unidades. */
const DOMS = {
  completa: { cls: 'a2-pdp', fieldsets: [fs('f-color', [btn('c-off', true), btn('c-on')]), fs('f-talle', [btn('t-on')])] },
  sinHabilitados: { cls: 'a2-pdp', fieldsets: [fs('f-x', [btn('x-off', true)])] },
  sinSelectores: { cls: 'a2-pdp', fieldsets: [] },
  unidades: { cls: 'a2-pdp', fieldsets: [fs('f-tiers', [btn('tier-on')])], units: { 0: fs('u0', [btn('u0-off', true), btn('u0-on')]), 1: fs('u1', [btn('u1-on')]) } },
  unidadesSinBotones: { cls: 'a2-pdp', fieldsets: [], units: { 0: fs('u0', []) } },
};
const ISSUES = [null, { kind: 'unit', unit: 0 }, { kind: 'unit', unit: 1 }, { kind: 'unit', unit: 7 }, { kind: 'stock', variant: { color: 'Negro', size: 'M' }, requested: 3 }];

async function buyModules() {
  const src = gitShow(BASE, 'src/templates/shared/commerce.ts');
  const grab = (name) => {
    const i = src.indexOf(`export function ${name}(`);
    const j = src.indexOf('\n}\n', i);
    assert.ok(i >= 0 && j > i, `${name} en la base`);
    return src.slice(i, j + 3);
  };
  const base = await bundle('base-buy', `${grab('buyAction')}\n${grab('tierBuyAction')}`, repoRoot);
  const now = await currentModule('src/templates/shared/useBuy.ts');
  return { base, now };
}

/** Corre un clic con la base (document global, selector de clase) o con useBuy (raíz de la ficha). */
function click(kind, which, { base, now }, spec, state, rootIndex = 0) {
  const dom = fakeDom(spec);
  const prev = globalThis.document;
  globalThis.document = dom.document;
  try {
    const pdp = { canAdd: state.canAdd, add: () => dom.log.push(['add']) };
    const tier = { tierValid: state.tierValid, tierIssue: state.tierIssue, handleAddTier: () => dom.log.push(['addTier']) };
    const handlers = kind === 'base' ? null : now.buyHandlers(() => dom.rootOf(rootIndex));
    if (which === 'buy') (kind === 'base' ? base.buyAction(pdp, '.a2-pdp') : handlers.buy(pdp))();
    else (kind === 'base' ? base.tierBuyAction(tier, '.a2-pdp') : handlers.tierBuy(tier))();
  } finally {
    globalThis.document = prev;
  }
  return dom.log;
}

test('C11 · A.4 · useBuy decide y lleva al mismo destino que buyAction / tierBuyAction de la base (matriz completa)', async () => {
  const mods = await buyModules();
  const diffs = [];
  let n = 0;
  const pages = [...Object.entries(DOMS).map(([k, r]) => [k, { roots: [r] }]), ['sinFicha', { roots: [] }]];
  for (const [page, spec] of pages) {
    for (const canAdd of [true, false]) {
      n++;
      const a = click('base', 'buy', mods, spec, { canAdd });
      const b = click('now', 'buy', mods, spec, { canAdd });
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`suelto ${page} canAdd=${canAdd}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
    }
    for (const tierValid of [true, false]) {
      for (const tierIssue of ISSUES) {
        n++;
        const a = click('base', 'tier', mods, spec, { tierValid, tierIssue });
        const b = click('now', 'tier', mods, spec, { tierValid, tierIssue });
        if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`escalón ${page} valid=${tierValid} issue=${JSON.stringify(tierIssue)}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
      }
    }
  }
  assert.ok(n >= 70, `${n} casos`);
  assert.deepEqual(diffs.slice(0, 5), [], `${n} casos`);
});

test('C11 · A.4 · el destino se busca sólo dentro de la ficha propia (no otra ficha ni formularios de la página)', async () => {
  const mods = await buyModules();
  // Primero otra ficha con la misma clase (p. ej. una vista previa) y un formulario ajeno; la propia es la segunda.
  const otra = { cls: 'a2-pdp', fieldsets: [fs('otra-f', [btn('otra-b')])], units: { 0: fs('otra-u0', [btn('otra-u0-b')]) } };
  const propia = { cls: 'a2-pdp', fieldsets: [fs('propia-f', [btn('propia-b')])], units: { 0: fs('propia-u0', [btn('propia-u0-b')]) } };
  const newsletter = { cls: 'nl-form', fieldsets: [fs('nl-f', [btn('nl-b')])] };
  const spec = { roots: [otra, newsletter, propia] };
  const ids = (log) => log.map((x) => x[1]).filter(Boolean);
  const suelto = ids(click('now', 'buy', mods, spec, { canAdd: false }, 2));
  const unidad = ids(click('now', 'tier', mods, spec, { tierValid: false, tierIssue: { kind: 'unit', unit: 0 } }, 2));
  const sinUnidad = ids(click('now', 'tier', mods, spec, { tierValid: false, tierIssue: { kind: 'unit', unit: 9 } }, 2));
  assert.deepEqual(suelto, ['propia-f', 'propia-b']);
  assert.deepEqual(unidad, ['propia-u0', 'propia-u0-b']);
  assert.deepEqual(sinUnidad, ['propia-f', 'propia-b']);
  for (const x of [...suelto, ...unidad, ...sinUnidad]) assert.ok(x.startsWith('propia-'), `${x} está fuera de la ficha propia`);
  // Sin la ficha montada no se toca nada ni se agrega nada.
  assert.deepEqual(click('now', 'buy', mods, spec, { canAdd: false }, 5), []);
  assert.deepEqual(click('now', 'tier', mods, spec, { tierValid: false, tierIssue: { kind: 'unit', unit: 0 } }, 5), []);
});

test('C11 · A.4 · Atelier 2 compra con useBuy (raíz en .a2-pdp); las v1 y lo comercial conservan la base con el delta exacto de cuotas F', async () => {
  const { read } = await import('./lib.mjs');
  const product = read('src/templates/atelier2/Product.tsx');
  // H6: la ficha común (shared/usePdpView.tsx) arma la compra con useBuy; Atelier 2 la usa.
  assert.match(product, /\busePdpView\b[^\n]*from '\.\.\/shared\/usePdpView';/);
  assert.match(read('src/templates/shared/usePdpView.tsx'), /import \{ useBuy \} from '\.\/useBuy';/);
  assert.doesNotMatch(product, /\b(buyAction|tierBuyAction)\b/, 'Atelier 2 ya no usa los selectores globales');
  assert.match(product, /<div ref=\{rootRef\} className="a2-wrap a2-pdp">/, 'la raíz de la búsqueda es la ficha');
  assert.match(read('src/templates/shared/useBuy.ts'), /from '\.\.\/core\/pdp\/buy'/, 'la decisión es la del núcleo');
  // buyAction / tierBuyAction de las v1, el plan de la ficha y la capa comercial conservan la base, salvo la única línea de cuotas de F.
  const SAME = ['src/templates/shared/commerce.ts', 'src/templates/shared/TierPicker.tsx', 'src/lib/productLayoutPlan.ts', 'src/lib/productLayout.ts', 'src/pages/ProductDetail.tsx', 'src/pages/Checkout.tsx', 'src/hooks/useTierPurchase.ts', 'src/lib/tierPurchase.ts', 'src/context/CartContext.tsx'];
  // LEG (15/12/2026): Checkout trae LEG (A1, B1, LEG-6); lo comercial se congela con LEG (BASE_LEG, lib.mjs).
  exactDesignDiff(BASE_LEG, SAME, [CART, COMMERCE]);
});

// ── A.5a · Catálogo (core/catalog/view.ts + shared/useCatalogView.ts, core/catalog/paged.ts) ─
// La base es useCatalog (y sizesInStock) de shared/commerce.ts en BASE, que siguen ahí sin
// cambios para las v1. Las dos versiones corren como hooks de verdad (react-dom/server) con
// el router, los productos y las categorías simulados: mismos productos, mismo orden, mismo
// conteo, mismos talles y la misma URL nueva al cambiar orden o talle.

/** Router, productos y categorías simulados: los lee cada render desde globalThis.__cat. */
const catalogFakes = {
  name: 'catalogo-simulado',
  setup(b) {
    const mods = {
      'react-router-dom': `export const useParams = () => globalThis.__cat.params;
        export const useSearchParams = () => [new URLSearchParams(globalThis.__cat.search), (next, opts) => globalThis.__cat.log.push([String(next), opts])];
        // Desde main #62 los combos (ComboProductHint) llegan por shared/commerce.ts: sólo se importa, no se usa acá.
        export const Link = () => null;`,
      '@/hooks/useProducts': `export const useProducts = () => ({ products: globalThis.__cat.products, isLoading: globalThis.__cat.isLoading });`,
      '@/hooks/useCategories': `export const useCategories = (raw) => ({ categories: [{ name: 'de', n: raw.length }] });`,
      // El resto de shared/commerce.ts (lo arrastra shared/Price.tsx) no se usa acá: sin cliente real.
      '@/lib/supabase': `export const supabase = {};`,
      // A.10: fijados del comercio (sin fijados; C12 prueba el orden con fijados y marcas).
      '@/hooks/useFeaturedSections': `export const useFeaturedSections = () => ({ featured: [], newArrivals: [], offersOrder: [], loading: false, ok: true });`,
    };
    b.onResolve({ filter: /^(react-router-dom|@\/hooks\/useProducts|@\/hooks\/useCategories|@\/hooks\/useFeaturedSections|@\/lib\/supabase)$/ }, (a) => ({ path: a.path, namespace: 'fake' }));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: mods[a.path], loader: 'js', resolveDir: repoRoot }));
  },
};

async function bundleCatalog(name, hookImport) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: {
      contents: `import { createElement } from 'react';
        import { renderToString } from 'react-dom/server.node';
        ${hookImport}
        export function run() { let out; const C = () => { out = HOOK(); return null; }; renderToString(createElement(C)); return out; }`,
      resolveDir: repoRoot,
      loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'node', outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    plugins: [catalogFakes],
    // La versión de la base vive en una carpeta temporal: react se resuelve desde el repo.
    nodePaths: [resolve(repoRoot, 'node_modules')],
    // react-dom/server de node es CommonJS y pide módulos de node (util, stream): require real.
    // (La versión del navegador deja un MessageChannel abierto y el proceso no termina.)
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

async function catalogModules() {
  const src = gitShow(BASE, 'src/templates/shared/commerce.ts');
  const grab = (name) => {
    const i = src.indexOf(`export function ${name}(`);
    const j = src.indexOf('\n}\n', i);
    assert.ok(i >= 0 && j > i, `${name} en la base`);
    return src.slice(i, j + 3);
  };
  const dest = resolve(WORK, 'base-catalog.ts');
  writeFileSync(dest, `import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { listPriceInfo, productCategories, sortSizes, toCatalogCards } from '@/lib/utils';
${grab('sizesInStock')}
${grab('useCatalog')}
// A.9: Classic manda las agotadas al fondo después de ordenar (ProductGrid → toCatalogCards);
// la base de Atelier 2 lo hacía antes de ordenar y los órdenes las volvían a mezclar. Se aplica
// la misma regla sobre la salida de la base: todo lo demás se sigue comparando igual.
// A.10: en el listado (sin ruta) el orden implícito es el «destacados» de Classic; sin fijados
// ni marcas (como acá), los más nuevos primero (sort estable). C12 lo compara con fijados y marcas.
import { hasStock as __hasStock } from '@/lib/utils';
const __newest = (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '');
export function useCatalogA9(...args) {
  const v = useCatalog(...args);
  const listing = !globalThis.__cat.params.name;
  const list = v.sort === 'relevancia' && listing ? [...v.products].sort(__newest) : v.products;
  return { ...v, products: [...list].sort((a, b) => Number(__hasStock(b)) - Number(__hasStock(a))) };
}`);
  const base = await bundleCatalog('base-catalog', `import { useCatalogA9 as HOOK } from ${JSON.stringify(dest.split('\\').join('/'))};`);
  const now = await bundleCatalog('now-catalog', `import { useCatalogView as HOOK } from './src/templates/shared/useCatalogView';`);
  return { base, now };
}

// Catálogo sintético: categorías, marcas, tildes y mayúsculas, talles con y sin stock, tarjetas
// por color, precios iguales (empates) y por talle, fechas iguales, sin fecha y agotados.
const v = (color, size, stock) => ({ color, size, stock, image_url: null });
const CAT_PRODUCTS = [
  { id: 'p01', name: 'Remera Básica', brand: 'Norte', categories: ['Remeras'], created_at: '2026-11-03T10:00:00+00:00', retail_price: 20000, product_variants: [v('Negro', 'S', 2), v('Negro', 'M', 0), v('Blanco', 'L', 1)] },
  { id: 'p02', name: 'Jean Mom', brand: 'Índigo', categories: ['Pantalones'], created_at: '2026-11-03T10:00:00+00:00', retail_price: 45000, retail_price_card: 52000, product_variants: [v('Azul', '38', 3), v('Azul', '40', 1)] },
  { id: 'p03', name: 'BUZO CANGURO', brand: null, categories: ['Buzos', 'Remeras'], created_at: '2026-10-01T09:00:00+00:00', retail_price: 20000, product_variants: [v('Gris', 'XL', 0)] },
  { id: 'p04', name: 'Campera Ñandú', brand: 'norte', categories: ['Camperas'], created_at: null, retail_price: 90000, compare_at_price: 120000, product_variants: [v('Verde', 'M', 1), v('Verde', 'XXL', 2)] },
  { id: 'p05', name: 'Remera Estampada', brand: 'Sur', categories: ['Remeras'], created_at: '2026-11-04T10:00:00+00:00', retail_price: 25000, display_variants_separately: true, product_variants: [v('Rojo', 'S', 1), v('Rojo', 'M', 1), v('Azul', 'S', 0), v('Azul', 'L', 4)] },
  { id: 'p06', name: 'Short Playa', brand: 'Sur', categories: [], created_at: '2026-09-15T00:00:00+00:00', retail_price: 18000, size_price_adjustments: { XL: { type: 'amount', value: -3000 } }, product_variants: [v(null, 'L', 1), v(null, 'XL', 1)] },
  { id: 'p07', name: 'Medias x3', brand: 'Norte', categories: ['Accesorios'], created_at: '2026-11-03T10:00:00+00:00', retail_price: 20000, product_variants: [v('Negro', 'Único', 5)] },
  { id: 'p08', name: 'Pantalón Cargo', brand: 'Índigo', categories: ['Pantalones'], created_at: '2026-08-01T00:00:00+00:00', retail_price: 45000, product_variants: [v('Beige', '42', 1), v('Beige', '44', 1), v('Beige', '46', 1), v('Beige', '48', 1)] },
  { id: 'p09', name: 'Gorra', brand: 'Sur', categories: 'Accesorios', created_at: '2026-07-01T00:00:00+00:00', retail_price: 0, product_variants: [] },
];
// Muchos talles (más de 12 en el catálogo entero: sin filtro fuera de una categoría).
const MANY = Array.from({ length: 14 }, (_, i) => ({ id: `m${i}`, name: `Calza ${i}`, brand: 'Norte', categories: ['Calzas'], created_at: `2026-06-${String(10 + i).padStart(2, '0')}T00:00:00+00:00`, retail_price: 15000 + (i % 3) * 1000, product_variants: [v('Negro', `T${i}`, 1)] }));

const CAT_SCENES = [];
for (const [catalogo, products] of [['chico', CAT_PRODUCTS], ['con muchos talles', [...CAT_PRODUCTS, ...MANY]], ['vacío', []]])
  for (const [ruta, params] of [['sin categoría', {}], ['ruta Remeras', { name: 'Remeras' }], ['ruta codificada', { name: encodeURIComponent('Ñandú Camperas') }], ['ruta Calzas', { name: 'Calzas' }]])
    for (const q of ['', 'cat=Pantalones', 'cat=Accesorios', 'q=remera', 'q=%20NORTE%20', 'q=%C3%B1and%C3%BA', 'q=nada', 'cat=Remeras&q=b%C3%A1sica'])
      for (const t of ['', 'talle=S', 'talle=XL', 'talle=T3', 'talle=Z'])
        for (const o of ['', 'orden=nuevos', 'orden=menor', 'orden=mayor', 'orden=cualquiera'])
          CAT_SCENES.push({ catalogo, products, ruta, params, search: [q, t, o].filter(Boolean).join('&'), isLoading: catalogo === 'vacío' });

function runCatalog(mod, scene) {
  globalThis.__cat = { params: scene.params, search: scene.search, products: scene.products, isLoading: scene.isLoading, log: [] };
  const view = mod.run();
  // Cambios de orden y talle: la URL nueva que pide cada versión.
  for (const s of ['relevancia', 'nuevos', 'menor', 'mayor']) view.setSort(s);
  for (const s of [null, 'M', ...view.sizes.slice(0, 2)]) view.setSize(s);
  // A.9 suma a la vista lo que la base no tenía (órdenes ofrecidos, error, reintento y
  // sección): se comparan aparte (a9Extras), no contra la base. A.10 suma las categorías
  // elegidas, los fijados y si es el listado: también aparte.
  const { products, all, categories, setSort, setSize, sorts, error, reload, section, selectedCategories, pins, listing, ...rest } = view;
  return {
    ...rest,
    tarjetas: products.map((p) => `${p.card_key ?? p.id}|${p.name}`),
    all: all === scene.products,
    categories,
    url: globalThis.__cat.log,
  };
}

/** Lo que A.9 agregó a la vista, sin sección y con la lectura simulada (sin error). */
function a9Extras(mod, scene) {
  globalThis.__cat = { params: scene.params, search: scene.search, products: scene.products, isLoading: scene.isLoading, log: [] };
  const { sorts, error, reload, section, selectedCategories, pins, listing, category } = mod.run();
  return { sorts, error, reload: typeof reload, section, selectedCategories, sameCategory: selectedCategories.length === 1 ? selectedCategories[0] === category : category === null, pins, listing };
}

test('C11 · A.5a · useCatalogView da lo mismo que useCatalog de la base (productos, orden, conteo, talles y URL)', async () => {
  const mods = await catalogModules();
  const diffs = [];
  for (const scene of CAT_SCENES) {
    const a = JSON.stringify(runCatalog(mods.base, scene));
    const b = JSON.stringify(runCatalog(mods.now, scene));
    if (a !== b && diffs.length < 5) diffs.push(`${scene.catalogo} · ${scene.ruta} · ?${scene.search}: ${a.slice(0, 200)} ≠ ${b.slice(0, 200)}`);
  }
  assert.deepEqual(diffs, [], `${CAT_SCENES.length} casos`);
  // La matriz no es trivial: hay vistas con y sin resultados, con y sin filtro de talle y con orden.
  const seen = CAT_SCENES.map((s) => runCatalog(mods.now, s));
  assert.ok(seen.some((x) => x.tarjetas.length === 0) && seen.some((x) => x.tarjetas.length > 5));
  assert.ok(seen.some((x) => x.sizes.length === 0) && seen.some((x) => x.sizes.length > 12));
  assert.ok(new Set(seen.map((x) => x.sort)).size === 4);
  // A.9: fuera de una sección, los cuatro órdenes de la base más A-Z; sin error, con reintento.
  // A.10: las categorías elegidas son la de la ruta o la de ?cat (una), y `category` es esa; sin fijados.
  for (const scene of CAT_SCENES) {
    const cat = scene.params.name ? decodeURIComponent(scene.params.name) : new URLSearchParams(scene.search).get('cat');
    assert.deepEqual(a9Extras(mods.now, scene), {
      sorts: ['relevancia', 'nuevos', 'menor', 'mayor', 'az'], error: null, reload: 'function', section: null,
      selectedCategories: cat == null ? [] : [cat], sameCategory: true, pins: { featured: [], newArrivals: [] }, listing: !scene.params.name,
    });
  }
});

test('C11 · A.5a · tandas y lo guardado para volver: el núcleo hace lo mismo que Atelier 2 en la base', async () => {
  const src = gitShow(BASE, 'src/templates/atelier2/Catalog.tsx');
  // Las reglas de la base, tal cual (si cambian en la base, esta prueba se actualiza a conciencia).
  for (const line of [
    'const PAGE = 24;',
    "const saved = navType === 'POP' ? readSaved(viewKey) : null;",
    'return { key: viewKey, shown: saved ? Math.max(PAGE, saved.shown) : PAGE };',
    'const shown = paging.key === viewKey ? paging.shown : PAGE;',
    'const more = () => setPaging({ key: viewKey, shown: shown + PAGE });',
    'const viewKey = `${pathname}?${search}`;',
  ]) assert.ok(src.includes(line), `base: ${line}`);
  const i = src.indexOf('function readSaved(');
  const j = src.indexOf('\n}\n', i);
  const store = new Map();
  globalThis.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null) };
  const base = await bundle('base-readsaved', `const RESTORE_PREFIX = 'a2-catalogo:';\nexport ${src.slice(i, j + 3)}`, repoRoot);
  const core = await currentModule('src/templates/core/catalog/paged.ts');
  const RAWS = [null, '', 'null', '0', '[]', '{}', '{"shown":48}', '{"y":10}', '{"shown":"48","y":1}', '{"shown":48,"y":0}', '{"shown":0,"y":-5}', '{"shown":12.5,"y":1e9,"extra":1}', '{bad json', '"texto"', '{"shown":null,"y":3}'];
  for (const raw of RAWS) {
    store.clear();
    if (raw !== null) store.set('a2-catalogo:/productos?', raw);
    assert.deepEqual(core.parsePagedSaved(raw), base.readSaved('/productos?'), `guardado ${raw}`);
  }
  delete globalThis.sessionStorage;
  // Transiciones: arranque (con y sin guardado, POP o no), cambio de vista y una tanda más.
  assert.equal(core.CATALOG_PAGE, 24);
  assert.equal(core.pagedViewKey('/categoria/Remeras', 'talle=M&orden=menor'), '/categoria/Remeras?talle=M&orden=menor');
  for (const nav of ['POP', 'PUSH', 'REPLACE']) assert.equal(core.pagedRestores(nav), nav === 'POP');
  for (const saved of [null, { shown: 0, y: 1 }, { shown: 24, y: 1 }, { shown: 72, y: 900 }, { shown: 30, y: 0 }]) {
    const start = core.pagedStart('/a?', saved);
    assert.deepEqual(start, { key: '/a?', shown: saved ? Math.max(24, saved.shown) : 24 });
    assert.equal(core.pagedShown(start, '/a?'), start.shown);
    assert.equal(core.pagedShown(start, '/b?'), 24, 'otra vista empieza de cero');
    assert.deepEqual(core.pagedMore('/a?', start.shown), { key: '/a?', shown: start.shown + 24 });
  }
});

test('C11 · A.5a · Atelier 2 usa el núcleo del catálogo; las v1, el precio y Classic conservan la base con el delta exacto de cuotas F', async () => {
  const { read } = await import('./lib.mjs');
  const cat = read('src/templates/atelier2/Catalog.tsx');
  assert.match(cat, /import \{ useCatalogView \} from '\.\.\/shared\/useCatalogView';/);
  assert.match(cat, /import \{ usePaged \} from '\.\.\/shared\/usePaged';/);
  const code = cat.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\buseCatalog\(|sessionStorage|const PAGE\b/, 'la lógica ya no está en el kit');
  assert.match(cat, /const RESTORE_PREFIX = 'a2-catalogo:';/, 'misma clave de la sessionStorage');
  assert.match(read('src/templates/shared/useCatalogView.ts'), /from '\.\.\/core\/catalog\/view'/);
  assert.match(read('src/templates/shared/usePaged.ts'), /from '\.\.\/core\/catalog\/paged'/);
  // El precio para ordenar es el principal de la lista (el mismo de useCatalog).
  assert.match(read('src/templates/shared/Price.tsx'), /export function catalogSortPrice\(p: Product\): number \{\r?\n\s*return listPriceInfo\(p\)\.mainPrice;\r?\n\}/);
  const SAME = ['src/templates/shared/commerce.ts', 'src/hooks/useProducts.ts', 'src/hooks/useCategories.ts', 'src/lib/utils.ts', 'src/pages/ProductList.tsx', 'src/pages/Category.tsx', 'src/pages/Checkout.tsx', 'src/context/CartContext.tsx'];
  // LEG (15/12/2026): Checkout trae LEG; se congela con LEG (BASE_LEG, lib.mjs).
  exactDesignDiff(BASE_LEG, SAME, [CART, CATEGORIES, COMMERCE]);
});

// ── A.6a · Portada (core/home/plan.ts) ────────────────────────────────────────
// La base es atelier2/Home.tsx de BASE (igual en 0ed9194): las reglas de orden y de corte
// estaban en línea dentro del componente. Se toman TAL CUAL de la base (si cambian, esta
// prueba se actualiza a conciencia), se arman en un oráculo y se corren contra el núcleo
// con los mismos datos: mismos bloques, mismo orden y los mismos productos (mismo objeto).

const HOME_BASE_LINES = {
  keys: "const NATIVE_KEYS: readonly FixedHomeKey[] = ['hero', 'categories', 'featured', 'new_arrivals', 'offers'];",
  ordered: 'const ordered = orderHomeKeys(config.sectionsOrder, []).filter((k): k is FixedHomeKey => NATIVE_KEYS.includes(k as FixedHomeKey));',
  natives: 'return ordered.map((k) => [k]);',
  feat: 'featured.slice(0, products.length < 24 ? 4 : 8)',
  freshFrom: 'const usable = newArrivals.filter((p) => mainImage(p) && !isSoldOut(p));',
  freshTo: 'return list.slice(0, list.length >= 5 ? 5 : list.length >= 3 ? 3 : list.length);',
  offers: 'offers.slice(0, 4)',
};

async function homeModules() {
  const src = gitShow(BASE, 'src/templates/atelier2/Home.tsx');
  for (const [k, line] of Object.entries(HOME_BASE_LINES)) assert.ok(src.includes(line), `base (${k}): ${line}`);
  const i = src.indexOf(HOME_BASE_LINES.freshFrom);
  const j = src.indexOf(HOME_BASE_LINES.freshTo, i) + HOME_BASE_LINES.freshTo.length;
  const oracle = `import { orderHomeKeys, type FixedHomeKey } from '@/lib/homeOrder';
${HOME_BASE_LINES.keys}
export function natives(sectionsOrder: string[]) { const config = { sectionsOrder }; ${HOME_BASE_LINES.ordered} ${HOME_BASE_LINES.natives} }
export function feat(featured: any[], products: any[]) { return ${HOME_BASE_LINES.feat}; }
export function fresh(newArrivals: any[], feat: any[], mainImage: (p: any) => any, isSoldOut: (p: any) => boolean) { ${src.slice(i, j)} }
export function offerRow(offers: any[]) { return ${HOME_BASE_LINES.offers}; }`;
  const base = await bundle('base-home-plan', oracle, repoRoot);
  const now = await currentModule('src/templates/core/home/plan.ts');
  const lib = await libModule(`export { mainImage } from './src/lib/utils';`);
  return { base, now, mainImage: lib.mainImage };
}

// Catálogo sintético de portada: con y sin foto (image_url, images), agotados, ids repetidos
// entre destacados y recién llegados, listas de 0 a 12 y catálogos alrededor del corte de 24.
function homeProducts(seed0, n) {
  let seed = seed0;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, (_, k) => {
    const r = rnd();
    return {
      id: `h${Math.floor(rnd() * 14)}`, // repetidos a propósito
      k,
      image_url: r < 0.55 ? `https://x/${k}.jpg` : r < 0.65 ? '' : null,
      images: r >= 0.55 && r < 0.62 ? [`https://x/${k}-g.jpg`] : r < 0.7 ? [] : null,
      soldOut: rnd() < 0.25,
    };
  });
}
const SECTION_ORDERS = [
  [],
  ['hero', 'trust_badges', 'categories', 'featured', 'new_arrivals', 'offers', 'outfits', 'reels', 'stories', 'social_proof', 'newsletter'],
  ['offers', 'new_arrivals', 'featured', 'categories', 'hero'],
  ['newsletter', 'featured'],
  ['custom:1', 'hero', 'custom:2', 'offers'],
  ['hero', 'hero', 'featured', 'featured'],
  ['desconocida', 'categories', '', 'trust_badges', 'stories'],
  ['outfits', 'reels', 'social_proof'],
];

test('C11 · A.6a · core/home/plan da lo mismo que la portada de Atelier 2 en la base (bloques, orden y cortes)', async () => {
  const m = await homeModules();
  const soldOut = (p) => p.soldOut;
  const usable = (p) => m.mainImage(p) && !soldOut(p);
  const ids = (xs) => xs.map((p) => `${p.id}#${p.k}`).join(',');
  for (const order of SECTION_ORDERS) assert.deepEqual(m.now.homeNativeOrder(order).map((k) => [k]), m.base.natives(order), `orden ${JSON.stringify(order)}`);
  let cases = 0;
  const shapes = { fresh: new Set(), feat: new Set() };
  for (const seed of [3, 17, 2026, 77, 501])
    for (const nf of [0, 1, 2, 3, 4, 5, 8, 9, 12])
      for (const nn of [0, 1, 2, 3, 4, 5, 6, 7, 12])
        for (const size of [0, 1, 23, 24, 25, 60]) {
          const featured = homeProducts(seed, nf);
          const newArrivals = homeProducts(seed * 7 + nf, nn);
          const products = Array.from({ length: size });
          const fb = m.base.feat(featured, products);
          const fn = m.now.homeFeatured(featured, size);
          assert.equal(ids(fn), ids(fb), `destacados ${seed}/${nf}/${size}`);
          assert.ok(fn.every((p, x) => p === fb[x]), 'mismos objetos');
          const rb = m.base.fresh(newArrivals, fb, m.mainImage, soldOut);
          const rn = m.now.homeFresh(newArrivals, fn, usable);
          assert.equal(ids(rn), ids(rb), `recién llegados ${seed}/${nf}/${nn}/${size}`);
          assert.ok(rn.every((p, x) => p === rb[x]), 'mismos objetos');
          assert.equal(ids(m.now.homeOffers(newArrivals)), ids(m.base.offerRow(newArrivals)));
          shapes.fresh.add(rn.length);
          shapes.feat.add(fn.length);
          cases++;
        }
  // La matriz no es trivial: aparecen todos los tamaños de recién llegados y los dos cortes de destacados.
  for (const n of [0, 1, 2, 3, 5]) assert.ok(shapes.fresh.has(n), `recién llegados con ${n}`);
  for (const n of [4, 8]) assert.ok(shapes.feat.has(n), `destacados con ${n}`);
  assert.ok(cases > 2000, `${cases} casos`);
});

test('C11 · A.6a/A.9 · Atelier 2 usa core/home/plan; la lógica ya no está en el kit y Classic queda como en la base', async () => {
  const { read } = await import('./lib.mjs');
  const home = read('src/templates/atelier2/Home.tsx');
  assert.match(home, /from '\.\.\/core\/home\/plan';/);
  const code = home.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\bNATIVE_KEYS\b|orderHomeKeys\(|\.slice\(0, (products\.length|4\)|list\.length)/, 'los cortes y el orden ya no están en el kit');
  // Lo que es del kit: qué producto se ve bien en «recién llegados» (la misma condición de la base).
  assert.match(home, /const freshUsable = \(p: Product\) => mainImage\(p\) && !isSoldOut\(p\);/);
  assert.match(code, /homeNativeOrder\(config\.sectionsOrder\)\.map\(\(k\) => \[k\]\)/);
  // A.9: la cantidad de cada sección es la del comercio (homeSectionCards, el corte de Classic);
  // recién llegados en grilla conserva la composición de Atelier 2 dentro de esa cantidad.
  assert.match(code, /const max = config\.sectionMaxItems;/);
  for (const k of ['featured', 'newArrivals', 'offers']) assert.match(code, new RegExp(`homeSectionCards\\(sections\\.${k}, max\\)\\.cards`), k);
  assert.match(code, /homeFresh\(newArrivals, feat, freshUsable\)/);
  const SAME = ['src/lib/homeOrder.ts', 'src/lib/homeSections.ts', 'src/pages/Home.tsx', 'src/hooks/useHomeSections.ts', 'src/hooks/useTopSelling.ts', 'src/components/Hero.tsx'];
  exactDesignDiff(BASE, SAME, [HERO]);
});

/**
 * Ajustes de Mostrador V2 (aprobado por Agus el 16/12/2026): StoreContent acepta UNA opción más,
 * `ownSection`, para que una plantilla pinte con sus piezas una sección del comercio. Todo lo
 * demás del archivo sigue congelado: quitando estos tres fragmentos exactos, tiene que quedar
 * idéntico, letra por letra, al de la base. [fragmento actual, lo que había en la base]
 */
const OWN_SECTION = [
  [
    `   * \`ownSection\`: la plantilla pinta con sus piezas una sección del comercio (devuelve el nodo) o la deja a
   * Classic (devuelve undefined). Mismo lugar, mismo orden y misma selección en el editor: sólo cambia el dibujo.
   * Sin la opción, todas las secciones quedan como siempre.
`,
    '',
  ],
  [
    `  opts: {
    testimonials?: 'classic' | 'template';
    newsletterInk?: TemplateInk;
    hideTrustBadges?: boolean;
    ownSection?: (cs: CustomSection) => ReactNode | undefined;
  } = {},
`,
    `  opts: { testimonials?: 'classic' | 'template'; newsletterInk?: TemplateInk; hideTrustBadges?: boolean } = {},
`,
  ],
  [
    `    const own = opts.ownSection?.(cs);
    const node = own !== undefined ? own : customSectionNode(adaptSectionToTemplate(cs, config.colorBackground));
`,
    `    const node = customSectionNode(adaptSectionToTemplate(cs, config.colorBackground));
`,
  ],
];
test('C11 · StoreContent queda como en la base, salvo la opción ownSection (y sólo la usa Mostrador)', async () => {
  const { files, read, stripComments } = await import('./lib.mjs');
  const lf = (s) => s.replace(/\r\n/g, '\n');
  const path = 'src/templates/shared/StoreContent.tsx';
  let now = lf(read(path));
  for (const [added, was] of OWN_SECTION) {
    assert.equal(now.split(added).length, 2, `el fragmento aprobado tiene que estar una sola vez y sin cambios:\n${added}`);
    now = now.replace(added, () => was);
  }
  assert.equal(now, lf(gitShow(BASE, path)), 'StoreContent cambió fuera de la opción ownSection');
  // Las demás plantillas no la pasan: sus secciones siguen saliendo del componente de Classic.
  const users = files('src').filter((f) => f !== path && /\bownSection\b/.test(stripComments(read(f))));
  assert.deepEqual(users, ['src/templates/mostrador/Home.tsx']);
});
