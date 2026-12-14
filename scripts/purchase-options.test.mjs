// «Elegí cómo comprar» (src/lib/purchaseOptions.ts): las alternativas de compra
// de la ficha salen del MISMO camino que el carrito y el checkout. Casos con los
// números reales de Rosario Sportwear (remera y short a $25.000 de contado y
// $35.715 con tarjeta; escalones 2 al 15 % y 3 al 20 %; «PACK DICIEMBRE»
// remera + short por $35.000).
//
// Corre con `npm run test:purchase-options`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/purchase-options-test');
mkdirSync(CACHE_DIR, { recursive: true });
const stub = resolve(CACHE_DIR, 'supabase-stub.mjs');
writeFileSync(stub, 'export const createClient = () => ({});\n');
const outfile = resolve(CACHE_DIR, `po-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export * from './src/lib/purchaseOptions.ts';
      export * from './src/lib/comboPurchase.ts';
      export { applyCartCombos } from './src/lib/cartCombos.ts';
      export { buildTierOptions, tierCardsFor, buildSingleCartItem } from './src/lib/tierPurchase.ts';
      export { couponPreview } from './src/lib/couponPreview.ts';`,
    resolveDir: repoRoot,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  packages: 'external',
  alias: { '@': resolve(repoRoot, 'src'), '@supabase/supabase-js': stub },
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent',
});
const m = await import(pathToFileURL(outfile).href);

// ── Datos de Rosario ──────────────────────────────────────────────────────────
const CONFIG = { priceDisplay: 'all', cashLabel: 'efectivo o transferencia', priceEmphasis: 'cash', mercadopagoEnabled: true };
const CARD_FIRST = { ...CONFIG, priceEmphasis: 'card' };
const SOLO_TARJETA = { ...CONFIG, priceDisplay: 'card' };
const promo = (id, min, pct, extra = {}) => ({
  id, company_id: 'r', name: `Remeras ${min}x${pct}%`, description: null, promo_type: 'quantity', min_quantity: min, quantity_message: null,
  discount_base: 'method', discount_type: 'percentage', discount_value_minorista: pct, discount_value_mayorista: 0, channel: 'retail',
  scope: 'categories', starts_at: null, ends_at: null, stackable_with_coupons: true, min_purchase_amount: null, max_discount_amount: null,
  badge_text: null, badge_color: null, show_countdown: false, banner_image_url: null, is_active: true,
  ecommerce_promotion_items: [{ item_type: 'category', item_id: 'Remeras' }], ...extra,
});
const PROMOS = [promo('p2', 2, 15), promo('p3', 3, 20)];
const combo = (extra = {}) => ({
  id: 'k1', company_id: 'r', name: 'PACK DICIEMBRE', slug: 'pack-diciembre', description: null, badge_text: null, image_url: null,
  groups: [
    { id: 'g1', qty: 1, label: 'Remera', items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', qty: 1, label: 'Short', items: [{ type: 'category', id: 'Shorts y bermudas' }] },
  ],
  benefit_type: 'price', benefit_value: 35000, benefit_target: 'all', benefit_group_id: null, channel: 'retail', payment_methods: null,
  stackable_with_promotions: false, stackable_with_coupons: true, starts_at: null, ends_at: null, is_active: true, apply_in_store: true, apply_in_pos: true, revision: 1,
  ...extra,
});
const line = (id, cats, cash, card, extra = {}) => ({
  product_id: id, variant_id: `${id}-v`, name: id, categories: cats, size: 'M', color: 'Negro', unit_price: card, unit_price_cash: cash, qty: 1, image_url: null, ...extra,
});
const remera = line('remera', ['Remeras'], 25000, 35715);
const short = line('short', ['Shorts y bermudas'], 25000, 35715);
// Short con promo automática a $20.000 / $28.572 (lista $25.000 / $35.715).
const drifit = line('drifit', ['Shorts y bermudas'], 20000, 28572, {
  promo_id: 'auto', promo_name: 'Liquidación', unit_price_original: 35715, unit_price_cash_original: 25000, promo_stackable: true,
});
const REMERAS = { one: 'remera', many: 'remeras' };
const ctx = (extra = {}) => ({ promotions: PROMOS, storeType: 'retail', engine: { applyCartCombos: m.applyCartCombos }, combos: [combo()], ...extra });

// ── Textos ────────────────────────────────────────────────────────────────────
test('singularNoun: categorías en plural del rubro; lo dudoso queda en «unidad»', () => {
  const casos = {
    Remeras: 'remera', Pantalones: 'pantalón', Chombas: 'chomba', Buzos: 'buzo', Shorts: 'short', Jeans: 'jean',
    Camperas: 'campera', Collares: 'collar', Lentes: 'lente', Sweaters: 'sweater', Bikinis: 'bikini',
  };
  for (const [cat, esperado] of Object.entries(casos)) assert.equal(m.singularNoun(cat), esperado, cat);
  for (const dudoso of ['Shorts y bermudas', 'Ropa', 'Calzado', 'Indumentaria', 'Relojes', '', null, 'Sale 50%']) {
    assert.equal(m.singularNoun(dudoso), null, String(dudoso));
  }
});

test('unitsLabel: «1 remera», «2 remeras», sin sustantivo «unidades»', () => {
  assert.equal(m.unitsLabel(1, m.nounFromCategory('Remeras')), '1 remera');
  assert.equal(m.unitsLabel(3, m.nounFromCategory('Remeras')), '3 remeras');
  assert.equal(m.unitsLabel(2, m.nounFromCategory('Pantalones')), '2 pantalones');
  assert.equal(m.unitsLabel(2, m.nounFromCategory('Shorts')), '2 shorts');
  assert.equal(m.unitsLabel(1, null), '1 unidad');
  assert.equal(m.unitsLabel(4, null), '4 unidades');
});

test('nounFromSingular (etiqueta del grupo del combo): sólo lo que no tiene dudas', () => {
  assert.deepEqual(m.nounFromSingular('Remera'), { one: 'remera', many: 'remeras' });
  assert.deepEqual(m.nounFromSingular('buzo'), { one: 'buzo', many: 'buzos' });
  for (const dudoso of ['short', 'pantalón', 'jean', 'Remera oversize', '', null]) assert.equal(m.nounFromSingular(dudoso), null, String(dudoso));
});

// ── Escalones «Llevá N» ───────────────────────────────────────────────────────
const tiersRosario = () =>
  m.buildTierOptions({
    cards: m.tierCardsFor({ tiers: [{ minQuantity: 2, discountPct: 15, isFeatured: true }, { minQuantity: 3, discountPct: 20, isFeatured: false }] }),
    activeUnits: 1,
    finalPrice: 35715,
    finalCash: 25000,
    layout: 'list',
  });

test('escalones de Rosario: $25.000 · $42.500 ahorrás $7.500 · $60.000 ahorrás $15.000', () => {
  const opts = m.unitsOptionsFromTiers(tiersRosario(), REMERAS, CONFIG);
  assert.deepEqual(opts.map((o) => [o.label, o.pair.big, o.savings, o.strike]), [
    ['1 remera', 25000, 0, null],
    ['2 remeras', 42500, 7500, 50000],
    ['3 remeras', 60000, 15000, 75000],
  ]);
  assert.equal(opts[0].pair.small, 35715, 'la tarjeta va como renglón chico');
  assert.equal(opts[0].pair.smallLabel, 'con tarjeta');
});

test('escalones con la tarjeta como precio grande: el ahorro se mide en tarjeta', () => {
  const opts = m.unitsOptionsFromTiers(tiersRosario(), REMERAS, CARD_FIRST);
  const tres = opts.find((o) => o.units === 3);
  assert.equal(tres.pair.big, tres.totalCard);
  assert.equal(tres.savings, 35715 * 3 - tres.totalCard);
});

// ── Promos por cantidad (sin escalones) ───────────────────────────────────────
test('promos por cantidad: los totales salen del carrito simulado (iguales al checkout)', () => {
  const mins = m.quantityThresholds({ id: 'remera', categories: ['Remeras'] }, 'Negro', PROMOS, 'retail');
  assert.deepEqual(mins, [2, 3]);
  const opts = m.unitsOptionsFromQuantity(remera, mins, REMERAS, ctx(), CONFIG);
  assert.deepEqual(opts.map((o) => [o.label, o.totalCash, o.totalCard, o.savings]), [
    ['1 remera', 25000, 35715, 0],
    ['2 remeras', 42500, 60716, 7500],
    ['3 remeras', 60000, 85716, 15000],
  ]);
});

test('promo por cantidad de otra categoría o de mayorista: no genera opciones', () => {
  assert.deepEqual(m.quantityThresholds({ id: 'short', categories: ['Shorts y bermudas'] }, null, PROMOS, 'retail'), []);
  assert.deepEqual(m.quantityThresholds({ id: 'remera', categories: ['Remeras'] }, null, PROMOS, 'wholesale'), []);
  assert.deepEqual(m.unitsOptionsFromQuantity(remera, [], REMERAS, ctx(), CONFIG), []);
});

test('promo por cantidad con base tarjeta: el contado paga el menor (misma regla que el checkout)', () => {
  const card = [promo('pc', 2, 30, { discount_base: 'card' })];
  const [, dos] = m.unitsOptionsFromQuantity(remera, [2], REMERAS, ctx({ promotions: card }), CONFIG);
  // Tarjeta − 30 % = 25.000,5 → 25.001 por unidad; el contado ya era 25.000: queda 25.000.
  assert.equal(dos.totalCash, 50000);
  assert.equal(dos.totalCard, 50002);
  assert.equal(dos.savings, 0, 'de contado no ahorra nada: no se anuncia ahorro');
});

// ── Combos ────────────────────────────────────────────────────────────────────
test('combo de Rosario: «1 remera + 1 short» $35.000, ahorrás $15.000', () => {
  const o = m.comboOption({ combo: combo(), ownGroupId: 'g1', ownLine: remera, cheapest: [short], priciest: [short], thumbs: [], ctx: ctx(), config: CONFIG });
  assert.equal(o.label, '1 remera + 1 short');
  assert.equal(o.pair.big, 35000);
  assert.equal(o.strike, 50000);
  assert.equal(o.savings, 15000);
  assert.equal(o.totalFrom, false);
  assert.equal(o.savingsUpTo, false);
});

test('combo con un short en liquidación: el ahorro depende de la prenda («hasta»)', () => {
  // No acumulable con promos: con el short de $20.000 el combo cobra igual $35.000
  // desde la lista, pero contra $45.000 ahorra $10.000; con el de $25.000, $15.000.
  const o = m.comboOption({ combo: combo(), ownGroupId: 'g1', ownLine: remera, cheapest: [drifit], priciest: [short], thumbs: [], ctx: ctx(), config: CONFIG });
  assert.equal(o.pair.big, 35000);
  assert.equal(o.totalFrom, false);
  assert.equal(o.savings, 15000);
  assert.equal(o.savingsUpTo, true);
});

test('combo que no rinde (el producto ya está más barato): no se ofrece', () => {
  const barata = line('remera', ['Remeras'], 9000, 12000);
  const shortBarato = line('short', ['Shorts y bermudas'], 9000, 12000);
  assert.equal(m.comboOption({ combo: combo(), ownGroupId: 'g1', ownLine: barata, cheapest: [shortBarato], priciest: [shortBarato], thumbs: [], ctx: ctx(), config: CONFIG }), null);
});

test('combo vencido o de otro canal: el motor no lo aplica y no se ofrece', () => {
  for (const extra of [{ ends_at: '2020-01-01T00:00:00Z' }, { channel: 'wholesale' }, { is_active: false }]) {
    const o = m.comboOption({ combo: combo(extra), ownGroupId: 'g1', ownLine: remera, cheapest: [short], priciest: [short], thumbs: [], ctx: ctx({ combos: [combo(extra)] }), config: CONFIG });
    assert.equal(o, null, JSON.stringify(extra));
  }
});

test('combo sólo con tarjeta: con la tarjeta como único precio el total es $35.000', () => {
  const soloTarjeta = combo({ payment_methods: ['Tarjeta'] });
  const o = m.comboOption({ combo: soloTarjeta, ownGroupId: 'g1', ownLine: remera, cheapest: [short], priciest: [short], thumbs: [], ctx: ctx({ combos: [soloTarjeta] }), config: SOLO_TARJETA });
  assert.equal(o.pair.big, 35000);
  assert.equal(o.strike, 71430);
  assert.equal(o.savings, 36430);
});

test('combo por porcentaje: el total y el ahorro salen del motor', () => {
  const pct = combo({ benefit_type: 'percent', benefit_value: 20 });
  const o = m.comboOption({ combo: pct, ownGroupId: 'g1', ownLine: remera, cheapest: [short], priciest: [short], thumbs: [], ctx: ctx({ combos: [pct] }), config: CONFIG });
  assert.equal(o.pair.big, 40000);
  assert.equal(o.savings, 10000);
});

// ── Carrito: cuánto se paga de más ────────────────────────────────────────────
test('carrito con una remera: sumar un short cuesta $10.000 más y ahorra $15.000', () => {
  const r = m.extraToPay([remera], [short], ctx(), CONFIG);
  assert.equal(r.extra, 10000);
  assert.equal(r.savings, 15000);
});

test('carrito con dos remeras (promo 2×15 % activa): el combo se mide contra el carrito real', () => {
  // Con 2 remeras la promo por cantidad baja cada una a $21.250. Al sumar el short,
  // el combo (no acumulable) toma una remera a lista y el short: $35.000; la otra
  // remera queda sola, sin el 15 %. El cálculo no se inventa: es el del carrito.
  const r = m.extraToPay([{ ...remera, qty: 2 }], [short], ctx(), CONFIG);
  const antes = m.simulateCart([{ ...remera, qty: 2 }], ctx()).cashSubtotal;
  const despues = m.simulateCart([{ ...remera, qty: 2 }, short], ctx()).cashSubtotal;
  assert.equal(antes, 42500);
  assert.equal(r.extra, despues - antes);
  assert.ok(r.extra > 0);
});

test('simulateCart sin combos es el carrito de siempre (mismas líneas)', () => {
  const s = m.simulateCart([remera, short], { promotions: [], storeType: 'retail' });
  assert.equal(s.cashSubtotal, 50000);
  assert.equal(s.cardSubtotal, 71430);
  assert.equal(s.combos.applied.length, 0);
});

test('qtyPromoLines deja afuera las líneas de escalón', () => {
  const lines = m.qtyPromoLines([remera, { ...short, source: 'tier', tier_group_id: 'x' }]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].productId, 'remera');
});

// ── Cupón en la ficha (src/lib/couponPreview.ts) ──────────────────────────────
const cupon = (extra = {}) => ({
  code: 'rosa10', discount_type: 'percent', discount_value: 10, min_subtotal: null, applies_to: 'all', applies_to_ids: [], sales_channel: 'ambos', ...extra,
});
const sinCombos = (extra = {}) => ({ promotions: PROMOS, storeType: 'retail', ...extra });

test('cupón: el precio con cupón va en el medio del precio grande (contado), y la tarjeta aparte', () => {
  const p = m.couponPreview(cupon(), m.simulateCart([remera], sinCombos()), CONFIG, 'retail');
  assert.equal(p.kind, 'ok');
  assert.equal(p.code, 'ROSA10');
  assert.equal(p.pair.big, 22500); // 25.000 de contado − 10 %
  assert.equal(p.pair.bigLabel, 'efectivo o transferencia');
  assert.equal(p.pair.small, 32143); // 35.715 − 3.572 (el descuento se redondea, como en el checkout)
  assert.equal(p.off, 2500);
});

test('cupón: con la tarjeta grande (card-first) el protagonista es el de tarjeta', () => {
  const p = m.couponPreview(cupon(), m.simulateCart([remera], sinCombos()), CARD_FIRST, 'retail');
  assert.equal(p.pair.big, 32143);
  assert.equal(p.pair.small, 22500);
});

test('cupón: con 2 remeras se calcula sobre el total ya con la promo por cantidad', () => {
  const p = m.couponPreview(cupon(), m.simulateCart([{ ...remera, qty: 2 }], sinCombos()), CONFIG, 'retail');
  assert.equal(p.pair.big, 38250); // 42.500 − 10 %
});

test('cupón: promo no acumulable → se avisa sin precio (nunca dos descuentos sumados)', () => {
  const noSuma = PROMOS.map((x) => ({ ...x, stackable_with_coupons: false }));
  const p = m.couponPreview(cupon(), m.simulateCart([{ ...remera, qty: 2 }], sinCombos({ promotions: noSuma })), CONFIG, 'retail');
  assert.deepEqual(p, { kind: 'blocked', code: 'ROSA10' });
  // Con 1 unidad la promo no aplica: el cupón sí.
  const uno = m.couponPreview(cupon(), m.simulateCart([remera], sinCombos({ promotions: noSuma })), CONFIG, 'retail');
  assert.equal(uno.kind, 'ok');
  // Promo automática del producto no acumulable.
  const auto = m.couponPreview(cupon(), m.simulateCart([{ ...drifit, promo_stackable: false }], sinCombos()), CONFIG, 'retail');
  assert.equal(auto.kind, 'blocked');
});

test('cupón: otro canal, otro alcance o sin descuento → nada', () => {
  const sim = m.simulateCart([remera], sinCombos());
  assert.equal(m.couponPreview(cupon({ sales_channel: 'mayorista' }), sim, CONFIG, 'retail'), null);
  assert.equal(m.couponPreview(cupon({ applies_to: 'categories', applies_to_ids: ['Buzos'] }), sim, CONFIG, 'retail'), null);
  assert.equal(m.couponPreview(cupon({ discount_value: 0 }), sim, CONFIG, 'retail'), null);
});

test('cupón: mínimo sin alcanzar → precio informativo con la nota del mínimo', () => {
  const p = m.couponPreview(cupon({ min_subtotal: 100000 }), m.simulateCart([remera], sinCombos()), CONFIG, 'retail');
  assert.equal(p.kind, 'ok');
  assert.equal(p.pair.big, 22500);
  assert.equal(p.minSubtotal, 100000);
});

test('cupón: monto fijo, tienda sólo tarjeta', () => {
  const p = m.couponPreview(cupon({ discount_type: 'fixed', discount_value: 5000 }), m.simulateCart([remera], sinCombos()), SOLO_TARJETA, 'retail');
  assert.equal(p.pair.big, 30715);
  assert.equal(p.pair.small, null);
});

// ── Medios de pago del precio final del combo (comboPayLabels) ───────────────
const PAGOS = { ...CONFIG, whatsapp: '5491100000000', transferAccount: null, gocuotasEnabled: false, mpCuentaPriceMode: 'cash' };

test('medios de pago: contado y tarjeta, sin restricción del combo', () => {
  const pair = { primary: 25000, cardLine: 35715, cashLabel: 'efectivo o transferencia', isCash: true, cardFirst: false, big: 25000, bigLabel: 'efectivo o transferencia', small: 35715, smallLabel: 'con tarjeta' };
  const l = m.comboPayLabels(pair, 25000, 35715, PAGOS, combo());
  assert.equal(l.big, 'Con transferencia, efectivo o dinero en cuenta de Mercado Pago');
  assert.equal(l.small, 'con tarjeta');
});

test('medios de pago: dinero en cuenta a precio de tarjeta y GoCuotas', () => {
  const pair = { primary: 25000, cardLine: 35715, cashLabel: 'x', isCash: true, cardFirst: false, big: 25000, bigLabel: 'x', small: 35715, smallLabel: 'con tarjeta' };
  const l = m.comboPayLabels(pair, 25000, 35715, { ...PAGOS, mpCuentaPriceMode: 'card', gocuotasEnabled: true }, combo());
  assert.equal(l.big, 'Con transferencia, efectivo o GoCuotas');
  assert.equal(l.small, 'con tarjeta o dinero en cuenta de Mercado Pago');
});

test('medios de pago: el combo vale sólo con transferencia (configurado en el ERP)', () => {
  const pair = { primary: 30000, cardLine: 35000, cashLabel: 'x', isCash: true, cardFirst: false, big: 30000, bigLabel: 'x', small: 35000, smallLabel: 'con tarjeta' };
  const l = m.comboPayLabels(pair, 30000, 35000, PAGOS, combo({ payment_methods: ['Transferencia'] }));
  assert.equal(l.big, 'Con transferencia');
  // El precio de tarjeta es el de siempre (el combo no vale ahí): se paga con tarjeta.
  assert.equal(l.small, 'con tarjeta');
});

test('medios de pago: mismo precio en los dos modos', () => {
  const pair = { primary: 35000, cardLine: null, cashLabel: '', isCash: false, cardFirst: false, big: 35000, bigLabel: '', small: null, smallLabel: '' };
  assert.equal(m.comboPayLabels(pair, 35000, 35000, PAGOS, combo()).big, 'Mismo precio con cualquier medio de pago');
  assert.equal(m.comboPayLabels(pair, 35000, 35000, PAGOS, combo({ payment_methods: ['Tarjeta', 'Transferencia'] })).big, 'Con transferencia o tarjeta');
});

test('medios de pago: sin Mercado Pago no se anuncia tarjeta', () => {
  const pair = { primary: 25000, cardLine: null, cashLabel: 'x', isCash: true, cardFirst: false, big: 25000, bigLabel: 'x', small: null, smallLabel: '' };
  const l = m.comboPayLabels(pair, 25000, 35715, { ...PAGOS, mercadopagoEnabled: false }, combo());
  assert.equal(l.big, 'Con transferencia o efectivo');
  assert.equal(l.small, null);
});

test('medios de pago: tarjeta adelante (priceEmphasis card)', () => {
  const pair = { primary: 25000, cardLine: 35715, cashLabel: 'x', isCash: true, cardFirst: true, big: 35715, bigLabel: '', small: 25000, smallLabel: 'x' };
  const l = m.comboPayLabels(pair, 25000, 35715, PAGOS, combo());
  assert.equal(l.big, 'Con tarjeta');
  assert.equal(l.small, 'con transferencia, efectivo o dinero en cuenta de Mercado Pago');
});