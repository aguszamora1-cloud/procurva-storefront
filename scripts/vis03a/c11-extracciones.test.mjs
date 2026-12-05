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
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BASE, git, gitShow, hasGit, repoRoot } from './lib.mjs';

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

test('C11 · la lib que usan las dos versiones es la de la base (contraste, carrito, montos, promos)', () => {
  // Si lib/ cambia, la comparación de arriba ya no aísla la extracción. Además: en A.3
  // ninguna regla de precio, promo, cupón ni carrito puede cambiar.
  const LIB = ['src/lib/contrast.ts', 'src/lib/theme.ts', 'src/lib/cart.ts', 'src/lib/cartAmounts.ts', 'src/lib/promotions.ts', 'src/lib/types.ts', 'src/lib/utils.ts', 'src/lib/tierPurchase.ts', 'src/lib/coupons.ts', 'src/hooks/useTierPurchase.ts', 'src/hooks/useCartPromos.ts', 'src/hooks/useCartCoupon.ts', 'src/context/CartContext.tsx', 'src/context/PromotionsContext.tsx'];
  assert.equal(git(['diff', '--name-only', BASE, '--', ...LIB]).trim(), '');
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

test('C11 · A.4 · Atelier 2 compra con useBuy (raíz en .a2-pdp); las v1 y lo comercial quedan como en la base', async () => {
  const { read } = await import('./lib.mjs');
  const product = read('src/templates/atelier2/Product.tsx');
  assert.match(product, /import \{ useBuy \} from '\.\.\/shared\/useBuy';/);
  assert.doesNotMatch(product, /\b(buyAction|tierBuyAction)\b/, 'Atelier 2 ya no usa los selectores globales');
  assert.match(product, /<div ref=\{rootRef\} className="a2-wrap a2-pdp">/, 'la raíz de la búsqueda es la ficha');
  assert.match(read('src/templates/shared/useBuy.ts'), /from '\.\.\/core\/pdp\/buy'/, 'la decisión es la del núcleo');
  // buyAction / tierBuyAction de las v1, el plan de la ficha y la capa comercial: idénticos a la base.
  const SAME = ['src/templates/shared/commerce.ts', 'src/templates/shared/TierPicker.tsx', 'src/lib/productLayoutPlan.ts', 'src/lib/productLayout.ts', 'src/pages/ProductDetail.tsx', 'src/pages/Checkout.tsx', 'src/hooks/useTierPurchase.ts', 'src/lib/tierPurchase.ts', 'src/context/CartContext.tsx'];
  assert.equal(git(['diff', '--name-only', BASE, '--', ...SAME]).trim(), '');
});
