// COMBOS de productos vistos desde el carrito de la tienda
// (src/lib/cartCombos.ts, sobre el motor espejo comboPromotions.mjs).
//
// Corre con `npm run test:combos`. Reglas comerciales: 1 remera + 1 short = un
// combo; dos remeras no forman ese combo; 2 remeras + 1 short = un combo y una
// remera sin descuento; 2 + 2 = dos combos; una unidad no participa dos veces; el
// descuento se aplica y se quita solo según lo que hay en el carrito. Y el
// contrato del pedido que verifica el servidor (combos.verificar_pedido).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/cart-combos-test');
mkdirSync(CACHE_DIR, { recursive: true });
// orders.ts crea el cliente de Supabase al importarse: acá no se usa.
const stub = resolve(CACHE_DIR, 'supabase-stub.mjs');
writeFileSync(stub, 'export const createClient = () => ({});\n');
const outfile = resolve(CACHE_DIR, `combos-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export { applyCartCombos, comboEligibleLine, comboBreakdown, comboNamesByLine, liveCombos } from './src/lib/cartCombos.ts';
      export { withComboRows } from './src/lib/cartComboRows.ts';
      export { cartAmountRows, sumCartSubtotals } from './src/lib/cartAmounts.ts';
      export { priceCartItems, cartLineKey, groupCartItems } from './src/lib/cart.ts';
      export { computeQuantityPromos } from './src/lib/promotions.ts';
      export { evaluateCouponForCart } from './src/lib/coupons.ts';
      export { buildWhatsappOrderWithCustomer } from './src/lib/checkout.ts';
      export { comboSavingsShown, groupCandidates, groupVariants, suggestionCompletable, takenUnits, stockLeft } from './src/lib/comboPick.ts';
      export { mapItems } from './src/lib/orders.ts';`,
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
  jsx: 'automatic',
});
const T = await import(pathToFileURL(outfile).href);

// ── Datos ─────────────────────────────────────────────────────────────────────
const fmt = (n) => '$' + Math.round(n).toLocaleString('es-AR');
const REMERA = 'aaaaaaaa-0000-4000-8000-000000000001';
const SHORT = 'aaaaaaaa-0000-4000-8000-000000000002';
const COMBO = 'cccccccc-0000-4000-8000-000000000001';

const combo = (extra = {}) => ({
  id: COMBO, company_id: 'c', name: 'Remera + short', slug: 'remera-short', description: null,
  groups: [
    { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
  ],
  benefit_type: 'price', benefit_value: 30000, benefit_target: 'all', benefit_group_id: null,
  channel: 'retail', payment_methods: null, stackable_with_promotions: false, stackable_with_coupons: true,
  starts_at: null, ends_at: null, is_active: true, apply_in_store: true,
  ...extra,
});
const remera = (extra = {}) => ({
  product_id: REMERA, variant_id: 'v-rem-m', name: 'Remera lisa', categories: ['Remeras'], size: 'M', color: 'Negro',
  unit_price: 20000, unit_price_cash: 18000, qty: 1, image_url: null, ...extra,
});
const short = (extra = {}) => ({
  product_id: SHORT, variant_id: 'v-sho-m', name: 'Short deportivo', categories: ['Shorts'], size: 'M', color: 'Azul',
  unit_price: 15000, unit_price_cash: 13500, qty: 1, image_url: null, ...extra,
});
const RETAIL = { storeType: 'retail', fmt };
const run = (items, combos = [combo()], opts = {}) => T.applyCartCombos(items, combos, { ...RETAIL, rawItems: items, ...opts });
const total = (items, mode = 'card') =>
  items.reduce((s, i) => s + (mode === 'cash' && typeof i.unit_price_cash === 'number' ? i.unit_price_cash : i.unit_price) * i.qty, 0);
const units = (items) => items.reduce((s, i) => s + i.qty, 0);

/**
 * Lo que comprueba el servidor por juego (combos.verificar_pedido, paso 3):
 * cantidades exactas por grupo y Σ(price × q) ≥ Σ(base × q) − beneficio, con el
 * porcentaje redondeado a peso entero. La base es la declarada (price_original).
 */
function serverCheck(lines, row) {
  const sets = new Map();
  for (const l of lines.filter((x) => x.combo_id === row.id)) {
    assert.equal(l.combo_sets.reduce((s, x) => s + x.q, 0), l.quantity, 'Σq = quantity');
    assert.equal(new Set(l.combo_sets.map((x) => x.s)).size, l.combo_sets.length, 'sin juegos repetidos en la línea');
    assert.equal(l.source, 'suelto');
    for (const { s, q } of l.combo_sets) {
      const set = sets.get(s) ?? sets.set(s, []).get(s);
      set.push({ g: l.combo_group, q, b: l.price_original, p: l.price });
    }
  }
  for (const [s, us] of sets) {
    for (const g of row.groups) {
      assert.equal(us.filter((u) => u.g === g.id).reduce((n, u) => n + u.q, 0), g.qty, `juego ${s}: grupo ${g.id} completo`);
    }
    const base = us.reduce((n, u) => n + u.b * u.q, 0);
    const paid = us.reduce((n, u) => n + u.p * u.q, 0);
    const obj =
      row.benefit_target === 'group'
        ? us.filter((u) => u.g === row.benefit_group_id).reduce((n, u) => n + u.b * u.q, 0)
        : row.benefit_target === 'cheapest'
          ? Math.min(...us.map((u) => u.b))
          : base;
    let desc = row.benefit_type === 'price' ? Math.max(0, base - row.benefit_value) : row.benefit_type === 'amount' ? row.benefit_value : Math.round((obj * row.benefit_value) / 100);
    desc = Math.min(desc, obj);
    assert.ok(paid >= base - desc, `juego ${s}: cobrado ${paid} ≥ mínimo ${base - desc}`);
  }
  return sets.size;
}

// ── Reglas de negocio ─────────────────────────────────────────────────────────
test('1 remera + 1 short = un combo, en tarjeta y en contado', () => {
  const r = run([remera(), short()]);
  assert.equal(total(r.items, 'card'), 30000);
  // Contado: la lista de contado suma $31.500, así que el combo también conviene.
  assert.equal(total(r.items, 'cash'), 30000);
  assert.equal(r.savingsCard, 5000);
  assert.equal(r.savingsCash, 1500);
  assert.equal(r.items.length, 2);
  assert.ok(r.items.every((i) => i.combo?.id === COMBO && i.combo.card && i.combo.cash));
  assert.deepEqual(r.items.map((i) => i.combo.group), ['g1', 'g2']);
  assert.deepEqual(r.applied, [
    { id: COMBO, name: 'Remera + short', slug: 'remera-short', setsCard: 1, setsCash: 1, discountCard: 5000, discountCash: 1500, coupons: true },
  ]);
  assert.deepEqual(r.suggestions, []);
});

test('dos remeras no forman el combo: precios intactos y se sugiere el short', () => {
  const items = [remera({ qty: 2 })];
  const r = run(items);
  assert.equal(r.items, items, 'las mismas líneas, sin tocar');
  assert.equal(r.applied.length, 0);
  assert.equal(r.suggestions.length, 1);
  assert.equal(r.suggestions[0].text, '¡Sumá un short y pagá $30.000 por el combo!');
  assert.deepEqual(r.suggestions[0].missing, [{ groupId: 'g2', qty: 1 }]);
  assert.equal(r.suggestions[0].combo.id, COMBO);
});

test('2 remeras + 1 short = un combo y una remera sin descuento (la línea se parte en tramos)', () => {
  const r = run([remera({ qty: 2 }), short()]);
  assert.equal(units(r.items), 3);
  const rem = r.items.filter((i) => i.product_id === REMERA);
  assert.equal(rem.length, 2, 'la línea de remeras queda en dos tramos de la misma variante');
  assert.ok(rem.every((i) => i.variant_id === 'v-rem-m' && i.qty === 1));
  const [enCombo, suelta] = rem;
  assert.ok(enCombo.combo);
  assert.equal(suelta.combo, undefined);
  assert.equal(suelta.unit_price, 20000);
  assert.equal(suelta.unit_price_cash, 18000);
  assert.equal(total(r.items), 30000 + 20000);
  assert.equal(r.applied[0].setsCard, 1);
  // Le falta un short para el segundo combo.
  assert.equal(r.suggestions[0]?.text, '¡Sumá un short y pagá $30.000 por el combo!');
  // Una sola fila en el carrito, con la suma de sus tramos.
  const rows = T.groupCartItems(r.items);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].units, 2);
  assert.equal(rows[0].lineTotal, total(rem));
});

test('2 + 2 = dos combos; ninguna unidad participa dos veces', () => {
  const r = run([remera({ qty: 2 }), short({ qty: 2 })]);
  assert.equal(total(r.items), 60000);
  assert.equal(r.applied[0].setsCard, 2);
  assert.equal(units(r.items), 4);
  const porJuego = new Map();
  for (const i of r.items) for (const { s, q } of i.combo.sets) porJuego.set(s, (porJuego.get(s) ?? 0) + q);
  assert.deepEqual([...porJuego.entries()].sort(), [[0, 2], [1, 2]]);
  assert.deepEqual(r.suggestions, []);
});

test('el descuento se va solo al quitar la prenda y vuelve al sumarla', () => {
  const con = run([remera(), short()]);
  assert.equal(total(con.items), 30000);
  const sin = run([remera()]);
  assert.equal(total(sin.items), 20000);
  assert.equal(sin.applied.length, 0);
  assert.equal(total(run([remera(), short()]).items), 30000);
});

// ── Modos de precio y medios de pago ──────────────────────────────────────────
test('porcentaje acumulable: tarjeta sobre el precio de tarjeta, contado sobre el de contado', () => {
  const c = combo({ benefit_type: 'percent', benefit_value: 20, stackable_with_promotions: true });
  const r = run([remera(), short()], [c]);
  assert.equal(total(r.items, 'card'), 35000 - 7000);
  assert.equal(total(r.items, 'cash'), 31500 - 6300);
  assert.equal(r.savingsCard, 7000);
  assert.equal(r.savingsCash, 6300);
  assert.ok(r.items.every((i) => Number.isInteger(i.unit_price) && Number.isInteger(i.unit_price_cash)));
});

test('combo sólo con transferencia: en el carrito baja el contado y no la tarjeta', () => {
  const c = combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true, payment_methods: ['Transferencia'] });
  const items = [remera(), short()];
  const carrito = run(items, [c]);
  assert.equal(total(carrito.items, 'card'), 35000);
  assert.equal(total(carrito.items, 'cash'), 31500 - 3150);
  assert.ok(carrito.items.every((i) => i.combo.cash && !i.combo.card));

  // Checkout con el medio elegido.
  const transferencia = run(items, [c], { payment: { label: 'Transferencia', mode: 'cash' } });
  assert.equal(total(transferencia.items, 'cash'), 28350);
  assert.equal(serverCheck(T.mapItems(transferencia.items, 'cash'), c), 1);

  const efectivo = run(items, [c], { payment: { label: 'Efectivo', mode: 'cash' } });
  assert.equal(efectivo.items, items, 'con efectivo el combo no vale');
  assert.ok(T.mapItems(efectivo.items, 'cash').every((l) => !('combo_id' in l)));

  const tarjeta = run(items, [c], { payment: { label: 'Tarjeta', mode: 'card' } });
  assert.equal(total(tarjeta.items, 'card'), 35000);
  const lineas = T.mapItems(tarjeta.items, 'card');
  assert.ok(lineas.every((l) => !('combo_id' in l)), 'pagando con tarjeta el pedido no declara el combo');
  assert.deepEqual(lineas.map((l) => l.price), [20000, 15000]);
});

test('«Dinero en cuenta» a precio de tarjeta habilita el modo tarjeta del combo', () => {
  const c = combo({ payment_methods: ['Dinero en cuenta'] });
  const items = [remera(), short()];
  assert.equal(total(run(items, [c]).items, 'card'), 35000);
  assert.equal(total(run(items, [c], { accountMoneyAtCard: true }).items, 'card'), 30000);
});

// ── Promociones ───────────────────────────────────────────────────────────────
const remeraEnPromo = () =>
  remera({ unit_price: 12000, unit_price_cash: 10800, unit_price_original: 20000, unit_price_cash_original: 18000, promo_id: 'p1', promo_name: 'Liquidación', promo_stackable: false });

test('combo NO acumulable con promos: sólo se aplica si conviene más que la promo', () => {
  // Vigente: 12.000 + 15.000 = 27.000. El combo a 30.000 (desde la lista) no conviene.
  const items = [remeraEnPromo(), short()];
  const caro = run(items);
  assert.equal(caro.items, items);
  assert.equal(caro.applied.length, 0);

  // A 25.000 sí: se cobra desde la lista y la promo deja de estar aplicada.
  const c = combo({ benefit_value: 25000 });
  const r = run(items, [c]);
  assert.equal(total(r.items, 'card'), 25000);
  assert.equal(r.savingsCard, 2000);
  const rem = r.items.find((i) => i.product_id === REMERA);
  assert.equal(rem.promo_id, undefined, 'la promo ya no está aplicada en ese tramo');
  assert.equal(rem.combo.base_card, 20000, 'la base es el precio de lista');
  assert.equal(rem.unit_price_original, 20000);
  assert.equal(serverCheck(T.mapItems(r.items, 'card'), c), 1);
  assert.ok(T.mapItems(r.items, 'card').every((l) => !('promotion_id' in l)));
});

test('combo acumulable con promos: descuenta sobre el precio vigente y conserva la promo', () => {
  const c = combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true });
  const r = run([remeraEnPromo(), short()], [c]);
  assert.equal(total(r.items, 'card'), 27000 - 2700);
  const rem = r.items.find((i) => i.product_id === REMERA);
  assert.equal(rem.promo_id, 'p1');
  assert.equal(rem.combo.base_card, 12000);
  const linea = T.mapItems(r.items, 'card').find((l) => l.product_id === REMERA);
  assert.equal(linea.promotion_id, 'p1');
  assert.equal(linea.price_original, 12000, 'price_original es la base del combo, no la lista de la promo');
});

test('se aplica DESPUÉS de la promo por cantidad (priceCartItems)', () => {
  const promo = {
    id: 'q1', name: 'Llevá 2', promo_type: 'quantity', min_quantity: 2, discount_type: 'percentage', discount_value_minorista: 10,
    discount_value_mayorista: 10, channel: 'both', scope: 'all', is_active: true, stackable_with_coupons: true, max_discount_amount: null,
    ecommerce_promotion_items: [],
  };
  const items = [remera({ qty: 2 }), short()];
  const lines = items.map((it) => ({
    key: T.cartLineKey(it), productId: it.product_id, categories: it.categories, color: it.color, qty: it.qty,
    unitPriceBase: it.unit_price, unitPriceOriginal: it.unit_price_original ?? it.unit_price,
  }));
  const priced = T.priceCartItems(items, T.computeQuantityPromos(lines, [promo], 'retail'), 'retail');
  assert.equal(total(priced), 49500);
  const c = combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true });
  const r = T.applyCartCombos(priced, [c], { ...RETAIL, rawItems: items });
  // Un juego: remera 18.000 + short 13.500 = 31.500, 10 % = 3.150.
  assert.equal(total(r.items), 49500 - 3150);
  assert.equal(units(r.items), 3);
});

// ── Exclusiones ───────────────────────────────────────────────────────────────
test('sólo participan las líneas comunes: oferta antes de pagar, outfit, escalón, curva y pack quedan afuera', () => {
  const fuera = [
    short({ order_bump: true, variant_id: 'v-bump' }),
    short({ outfit_id: 'o1', variant_id: 'v-outfit' }),
    short({ source: 'tier', tierGroupId: 't1', variant_id: 'v-tier' }),
    short({ source: 'curva', curves: 1, variant_id: 'v-curva' }),
    short({ source: 'pack', packId: 'pk', variant_id: 'v-pack' }),
    short({ source: 'curva_surtida', lineId: 'l1', variant_id: 'v-surt' }),
  ];
  for (const f of fuera) {
    assert.equal(T.comboEligibleLine(f), false);
    const items = [remera(), f];
    const r = run(items);
    assert.equal(r.items, items, `${f.variant_id}: no arma combo`);
  }
  assert.equal(T.comboEligibleLine(short()), true);
  assert.equal(T.comboEligibleLine(short({ source: 'suelto' })), true);
});

test('la oferta antes de pagar puede repetir la variante de una línea sin romper nada', () => {
  const items = [remera(), short(), short({ order_bump: true, unit_price: 9000, unit_price_cash: 9000, unit_price_original: 15000 })];
  const r = run(items);
  assert.equal(total(r.items), 30000 + 9000);
  assert.equal(r.items[2], items[2]);
});

// ── Carritos viejos, vigencia y canal ─────────────────────────────────────────
test('carrito viejo sin categorías: no rompe, y se recupera con las categorías del producto', () => {
  const viejo = [remera({ categories: undefined }), short({ categories: null })];
  const sin = run(viejo);
  assert.equal(sin.items, viejo);
  assert.equal(sin.applied.length, 0);
  const con = run(viejo, [combo()], { categoriesByProduct: { [REMERA]: ['Remeras'], [SHORT]: ['Shorts'] } });
  assert.equal(total(con.items), 30000);
  // Un combo por producto no necesita categorías.
  const porProducto = combo({
    groups: [
      { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'product', id: REMERA }] },
      { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'product_color', id: SHORT, color: 'azul' }] },
    ],
  });
  assert.equal(total(run(viejo, [porProducto]).items), 30000);
  assert.equal(run([remera(), short({ color: 'Rojo' })], [porProducto]).applied.length, 0, 'otro color no entra');
});

test('combo vencido, apagado, de otro canal o roto: el carrito queda como estaba', () => {
  const items = [remera(), short()];
  const now = Date.parse('2026-12-11T12:00:00-03:00');
  for (const c of [
    combo({ ends_at: '2026-12-01T00:00:00-03:00' }),
    combo({ starts_at: '2027-01-01T00:00:00-03:00' }),
    combo({ is_active: false }),
    combo({ apply_in_store: false }),
    combo({ channel: 'wholesale' }),
    combo({ groups: [] }),
    combo({ benefit_type: 'cualquiera' }),
  ]) {
    const r = run(items, [c], { now });
    assert.equal(r.items, items);
    assert.deepEqual(r.suggestions, []);
  }
  assert.equal(run(items, null).items, items);
  assert.equal(run(items, []).items, items);
  assert.equal(T.liveCombos([combo(), combo({ id: 'x', channel: 'wholesale' })], 'retail').length, 1);
  assert.equal(total(T.applyCartCombos(items, [combo({ channel: 'both' })], { storeType: 'wholesale', fmt }).items), 30000);
});

test('líneas sin precio de contado (mayorista): un solo precio, sin inventar el de contado', () => {
  const items = [remera({ unit_price_cash: undefined, source: 'suelto' }), short({ unit_price_cash: undefined, source: 'suelto' })];
  delete items[0].unit_price_cash;
  delete items[1].unit_price_cash;
  const r = T.applyCartCombos(items, [combo({ channel: 'both' })], { storeType: 'wholesale', fmt });
  assert.equal(total(r.items), 30000);
  assert.ok(r.items.every((i) => !('unit_price_cash' in i)));
  const lineas = T.mapItems(r.items, 'cash');
  assert.equal(lineas.reduce((s, l) => s + l.price * l.quantity, 0), 30000);
  assert.ok(lineas.every((l) => l.price_original > 0));
});

// ── Pedido ────────────────────────────────────────────────────────────────────
test('mapItems: contrato del pedido con líneas partidas (Σq = quantity, combo_sets, price_original)', () => {
  const c = combo();
  const r = run([remera({ qty: 3 }), short({ qty: 2 })], [c], { payment: { label: 'Tarjeta', mode: 'card' } });
  const lineas = T.mapItems(r.items, 'card');
  assert.equal(lineas.reduce((s, l) => s + l.quantity, 0), 5);
  assert.equal(serverCheck(lineas, c), 2);
  const rem = lineas.filter((l) => l.product_id === REMERA);
  assert.equal(rem.length, 2, 'remeras: un tramo de combo y otro común');
  const [enCombo, comun] = rem;
  assert.equal(enCombo.variant_id, comun.variant_id, 'misma variante, sin SKU ficticio');
  assert.equal(enCombo.quantity, 2);
  assert.equal(enCombo.combo_id, COMBO);
  assert.equal(enCombo.combo_group, 'g1');
  assert.deepEqual(enCombo.combo_sets, [{ s: 0, q: 1 }, { s: 1, q: 1 }]);
  assert.equal(enCombo.price_original, 20000);
  assert.equal(enCombo.price_card, enCombo.price);
  assert.equal(enCombo.source, 'suelto');
  // El tramo común sale EXACTAMENTE como una línea de siempre.
  assert.deepEqual(comun, T.mapItems([remera({ qty: 1 })], 'card')[0]);
  assert.equal(lineas.reduce((s, l) => s + l.price * l.quantity, 0), 60000 + 20000);

  // Contado: price en contado, price_card en tarjeta, base de contado.
  const rc = run([remera(), short()], [c], { payment: { label: 'Transferencia', mode: 'cash' } });
  const cash = T.mapItems(rc.items, 'cash');
  assert.equal(cash.reduce((s, l) => s + l.price, 0), 30000);
  assert.deepEqual(cash.map((l) => l.price_original), [18000, 13500]);
  assert.deepEqual(cash.map((l) => l.price_card), rc.items.map((i) => i.unit_price));
  assert.equal(serverCheck(cash, c), 1);
});

test('mapItems: beneficios por porcentaje, monto, prenda más barata y grupo cierran con el servidor', () => {
  const casos = [
    combo({ benefit_type: 'percent', benefit_value: 15, stackable_with_promotions: true }),
    combo({ benefit_type: 'percent', benefit_value: 33.33, stackable_with_promotions: true }),
    combo({ benefit_type: 'amount', benefit_value: 4999, stackable_with_promotions: true }),
    combo({ benefit_type: 'percent', benefit_value: 50, benefit_target: 'cheapest', stackable_with_promotions: true }),
    combo({ benefit_type: 'percent', benefit_value: 25, benefit_target: 'group', benefit_group_id: 'g2', stackable_with_promotions: true }),
    combo({ benefit_type: 'price', benefit_value: 29999 }),
  ];
  for (const c of casos) {
    for (const [label, mode] of [['Tarjeta', 'card'], ['Transferencia', 'cash']]) {
      const items = [remera({ qty: 2, unit_price: 20001, unit_price_cash: 17777 }), short({ qty: 3, unit_price: 14999, unit_price_cash: 13333 })];
      const r = run(items, [c], { payment: { label, mode } });
      const lineas = T.mapItems(r.items, mode);
      assert.equal(serverCheck(lineas, c), 2, `${c.benefit_type}/${c.benefit_target}/${mode}`);
      assert.equal(lineas.reduce((s, l) => s + l.quantity, 0), 5);
      assert.ok(lineas.every((l) => Number.isInteger(l.price)), 'pesos enteros');
      assert.equal(lineas.reduce((s, l) => s + l.price * l.quantity, 0), total(r.items, mode));
    }
  }
});

test('un carrito SIN combos produce exactamente el mismo pedido que antes', () => {
  const items = [
    remera({ qty: 2 }),
    remeraEnPromo(),
    short({ order_bump: true, unit_price: 9000, unit_price_cash: 9000, unit_price_original: 15000 }),
    { ...short({ source: 'curva', curves: 2, variant_id: 'v-c' }) },
    { ...short({ source: 'pack', packId: 'pk', packLabel: 'Pack x6', packs: 1, variant_id: 'v-p' }) },
    { ...short({ source: 'curva_surtida', curves: 1, curve_price_per_unit: 4500, lineId: 'l1', variant_id: 'x' }) },
  ];
  // La forma de siempre, escrita a mano (la de antes de los combos).
  const esperado = [
    { name: 'Remera lisa', product_id: REMERA, variant_id: 'v-rem-m', image_url: null, size: 'M', color: 'Negro', quantity: 2, price: 18000, price_card: 20000, source: 'suelto' },
    { name: 'Remera lisa', product_id: REMERA, variant_id: 'v-rem-m', image_url: null, size: 'M', color: 'Negro', quantity: 1, price: 10800, price_card: 12000, source: 'suelto', promotion_id: 'p1', promotion_name: 'Liquidación', price_original: 20000 },
    { name: 'Short deportivo', product_id: SHORT, variant_id: 'v-sho-m', image_url: null, size: 'M', color: 'Azul', quantity: 1, price: 9000, price_card: 9000, source: 'suelto', order_bump: true, price_original: 15000 },
    { name: 'Short deportivo', product_id: SHORT, variant_id: 'v-c', image_url: null, size: 'M', color: 'Azul', quantity: 1, price: 13500, price_card: 15000, source: 'curva', curves: 2 },
    { name: 'Short deportivo', product_id: SHORT, variant_id: 'v-p', image_url: null, size: 'M', color: 'Azul', quantity: 1, price: 13500, price_card: 15000, source: 'pack', pack_id: 'pk', pack_label: 'Pack x6', packs: 1 },
    { name: 'Short deportivo', product_id: SHORT, variant_id: null, image_url: null, size: 'M', color: 'Azul', quantity: 1, price: 13500, price_card: 15000, source: 'curva_surtida', curves: 1, curve_price_per_unit: 4500 },
  ];
  assert.deepEqual(T.mapItems(items, 'cash'), esperado);
  // Sin combos cargados, con combos que no aplican y con un combo vencido: idéntico.
  for (const combos of [[], null, [combo({ channel: 'wholesale' })], [combo({ is_active: false })], [combo({ groups: [{ id: 'g1', qty: 2, items: [{ type: 'category', id: 'Camperas' }] }] })]]) {
    const r = run(items, combos, { payment: { label: 'Transferencia', mode: 'cash' } });
    assert.equal(r.items, items);
    assert.deepEqual(T.mapItems(r.items, 'cash'), esperado);
    assert.deepEqual(T.mapItems(r.items, 'card'), T.mapItems(items, 'card'));
  }
});

// ── Cupón, desglose y carrito ─────────────────────────────────────────────────
test('combo no acumulable con cupones: avisa por modo de pago; el cupón se mide con los precios del combo', () => {
  const r = run([remera(), short()], [combo({ stackable_with_coupons: false })]);
  assert.equal(r.blocksCouponCard, true);
  assert.equal(r.blocksCouponCash, true);
  assert.equal(run([remera(), short()]).blocksCouponCard, false);
  assert.equal(run([remera({ qty: 2 })], [combo({ stackable_with_coupons: false })]).blocksCouponCard, false, 'sin combo aplicado no bloquea');

  const cupon = { code: 'DIEZ', discount_type: 'percent', discount_value: 10, min_subtotal: 32000, applies_to: 'all', applies_to_ids: [], sales_channel: 'ambos' };
  const conCombo = run([remera(), short()]);
  // El carrito vale $30.000 con el combo: no llega al mínimo de $32.000.
  assert.equal(T.evaluateCouponForCart(cupon, conCombo.items, 'card', 'retail', false).reason, 'min');
  assert.equal(T.evaluateCouponForCart({ ...cupon, min_subtotal: null }, conCombo.items, 'card', 'retail', false).discount, 3000);
  assert.equal(T.evaluateCouponForCart({ ...cupon, min_subtotal: null }, r.items, 'card', 'retail', r.blocksCouponCard).reason, 'nonstackable');
});

test('desglose de combos por modo de pago', () => {
  const c = combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true, payment_methods: ['Transferencia'] });
  const r = run([remera({ qty: 2 }), short({ qty: 2 })], [c]);
  assert.deepEqual(T.comboBreakdown(r.applied, 'cash'), [{ combo_id: COMBO, name: 'Remera + short', sets: 2, discount: 6300 }]);
  assert.deepEqual(T.comboBreakdown(r.applied, 'card'), []);
});

test('filas del carrito: una fila por línea, con el nombre del combo y el precio de antes tachado', () => {
  const items = [remera({ qty: 2 }), short()];
  const r = run(items);
  const cfg = { priceDisplay: 'card', cashLabel: 'en efectivo' };
  const rows = T.withComboRows(T.cartAmountRows(items, r.items, new Map(), cfg), r.items, cfg);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((x) => x.combo), ['Remera + short', 'Remera + short']);
  assert.equal(rows[0].price.big + rows[1].price.big, 50000);
  assert.equal(rows[0].price.strike, 40000);
  assert.equal(rows[1].price.strike, 15000);
  // Sin combos: las filas de siempre, sin tachado inventado.
  const sin = T.withComboRows(T.cartAmountRows(items, items, new Map(), cfg), items, cfg);
  assert.deepEqual(sin.map((x) => [x.combo, x.price.strike, x.price.big]), [[null, null, 40000], [null, null, 15000]]);
  assert.deepEqual(T.sumCartSubtotals(r.items), { cardSubtotal: 50000, cashSubtotal: total(r.items, 'cash') });
  assert.equal(T.comboNamesByLine(items).size, 0);
});

test('mensaje de WhatsApp: una línea partida se lee como una sola, con su total', () => {
  const r = run([remera({ qty: 2 }), short()], [combo()], { payment: { label: 'Efectivo', mode: 'cash' } });
  const href = T.buildWhatsappOrderWithCustomer({ whatsapp: '5493415550000', name: 'Tienda' }, r.items, 48000, { name: 'Ana', phone: '341', email: '' }, 'Efectivo');
  const texto = decodeURIComponent(href.split('text=')[1]);
  const lineas = texto.split('\n').filter((l) => l.startsWith('•'));
  assert.equal(lineas.length, 2);
  assert.match(lineas[0], /^• 2x Remera lisa \(Negro \/ M\) — /);
  assert.match(lineas[1], /^• 1x Short deportivo/);
});

test('varios combos: cada unidad entra en uno solo y se sugieren a lo sumo los que tienen algo en el carrito', () => {
  const otro = combo({
    id: 'cccccccc-0000-4000-8000-000000000002', name: '2 remeras', slug: 'dos-remeras',
    groups: [{ id: 'g1', label: 'Remera', qty: 2, items: [{ type: 'category', id: 'Remeras' }] }],
    benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true,
  });
  const r = run([remera({ qty: 3 }), short()], [combo(), otro]);
  assert.equal(units(r.items), 4);
  const usadas = r.items.filter((i) => i.combo).reduce((s, i) => s + i.qty, 0);
  assert.equal(usadas, 4, 'un combo remera + short y un combo de 2 remeras');
  for (const a of r.applied) assert.equal(a.setsCard, 1);
  const lineas = T.mapItems(r.items, 'card');
  assert.equal(serverCheck(lineas, combo()), 1);
  assert.equal(serverCheck(lineas, otro), 1);
  // Carrito sin nada del combo: no se sugiere.
  assert.deepEqual(run([{ ...short(), categories: ['Medias'] }]).suggestions, []);
});

// ── Sugerencias: stock real y ahorro que se muestra ───────────────────────────
test('selector: sólo productos del grupo con stock, descontando lo que ya está en el carrito', () => {
  const grupo = combo().groups[1];
  const shortP = {
    id: SHORT, categories: ['Shorts'],
    product_variants: [
      { size: 'M', color: 'Azul', stock: 2 },
      { size: 'L', color: 'Azul', stock: 0 },
      { size: 'M', color: 'Rojo', stock: 1 },
    ],
  };
  const otro = { id: 'x', categories: ['Medias'], product_variants: [{ size: 'U', color: null, stock: 9 }] };
  const agotado = { id: 'y', categories: ['Shorts'], product_variants: [{ size: 'M', color: 'Azul', stock: 0 }] };
  const libre = T.takenUnits([]);
  assert.deepEqual(T.groupCandidates(grupo, [shortP, otro, agotado, shortP], libre).map((p) => p.id), [SHORT]);
  // Dos azules M en el carrito: de ese talle no queda; del rojo, uno.
  const taken = T.takenUnits([short({ qty: 2 })]);
  assert.equal(T.stockLeft(SHORT, shortP.product_variants[0], taken), 0);
  assert.equal(T.stockLeft(SHORT, shortP.product_variants[2], taken), 1);
  assert.equal(T.groupCandidates(grupo, [shortP], T.takenUnits([short({ qty: 2 }), short({ color: 'Rojo', variant_id: 'v-r' })])).length, 0);
  // Lo reservado en pantalla (página del combo) también cuenta.
  assert.equal(T.stockLeft(SHORT, shortP.product_variants[2], T.takenUnits([], { [`${SHORT}|rojo|m`]: 1 })), 0);
  // Grupo acotado a un color: sólo esas variantes.
  const soloRojo = { id: 'g', qty: 1, items: [{ type: 'product_color', id: SHORT, color: 'rojo' }] };
  assert.deepEqual(T.groupVariants(soloRojo, shortP, shortP.product_variants).map((v) => v.color), ['Rojo']);

  // Un combo que no se puede completar con el stock que queda no se sugiere.
  const s = run([remera()]).suggestions[0];
  assert.equal(T.suggestionCompletable(s, [shortP], libre), true);
  assert.equal(T.suggestionCompletable(s, [agotado, otro], libre), false);
  assert.equal(T.suggestionCompletable(s, [shortP], T.takenUnits([short({ qty: 2 }), short({ color: 'Rojo' })])), false);
});

test('«Combos −$X» del carrito: nunca promete más de lo que se descuenta', () => {
  const cfg = { priceDisplay: 'both', cashLabel: 'en efectivo' };
  // Un solo precio después del combo: el menor de los dos ahorros.
  assert.deepEqual(T.comboSavingsShown({ savingsCard: 5000, savingsCash: 1500 }, { cashSubtotal: 30000, cardSubtotal: 30000 }, cfg), { amount: 1500, note: '' });
  // Contado y tarjeta distintos: la base del número grande.
  assert.deepEqual(T.comboSavingsShown({ savingsCard: 7000, savingsCash: 6300 }, { cashSubtotal: 25200, cardSubtotal: 28000 }, cfg), { amount: 6300, note: '' });
  assert.deepEqual(T.comboSavingsShown({ savingsCard: 7000, savingsCash: 6300 }, { cashSubtotal: 25200, cardSubtotal: 28000 }, { ...cfg, priceEmphasis: 'card' }), { amount: 7000, note: '' });
  // Descuenta en un solo medio: se aclara cuál.
  assert.deepEqual(T.comboSavingsShown({ savingsCard: 0, savingsCash: 3150 }, { cashSubtotal: 28350, cardSubtotal: 35000 }, cfg), { amount: 3150, note: 'en efectivo' });
  assert.deepEqual(T.comboSavingsShown({ savingsCard: 3500, savingsCash: 0 }, { cashSubtotal: 31500, cardSubtotal: 31500 }, cfg), { amount: 3500, note: 'con tarjeta' });
  assert.equal(T.comboSavingsShown({ savingsCard: 0, savingsCash: 0 }, { cashSubtotal: 1, cardSubtotal: 1 }, cfg), null);
});

test('rendimiento: el mismo carrito visto por varios componentes corre el motor una sola vez', () => {
  const opts = { storeType: 'retail' };
  // Cada componente tiene SU copia de las líneas valorizadas: mismo contenido, otra referencia.
  const a = T.applyCartCombos([remera(), short()], [combo()], { ...opts });
  const b = T.applyCartCombos([remera(), short()], [combo()], { ...opts });
  assert.equal(b, a, 'mismo contenido: se reusa el resultado');
  assert.equal(total(a.items), 30000);
  // Cualquier cambio (carrito, combo, medio de pago) vuelve a calcular.
  const c = T.applyCartCombos([remera({ qty: 2 }), short()], [combo()], { ...opts });
  assert.notEqual(c, a);
  assert.equal(total(c.items), 50000);
  const d = T.applyCartCombos([remera(), short()], [combo({ benefit_value: 28000 })], { ...opts });
  assert.equal(total(d.items), 28000);
  const e = T.applyCartCombos([remera(), short()], [combo({ payment_methods: ['Transferencia'] })], { ...opts, payment: { label: 'Tarjeta', mode: 'card' } });
  assert.equal(total(e.items), 35000, 'con tarjeta ese combo no vale');
  // Y el resultado reusado es el mismo que da la cuenta directa.
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(run([remera(), short()], [combo()], { fmt: undefined, now: Date.now() }))));
});

test('sin combos, el carrito agrupa igual que siempre: sólo se juntan tramos de combo', () => {
  // Dos líneas comunes con la misma clave y sin `combo` NO se juntan (como antes de combos).
  const sueltas = T.groupCartItems([remera(), remera()]);
  assert.equal(sueltas.length, 2);
  assert.deepEqual(sueltas.map((r) => r.units), [1, 1]);
  // Los tramos que deja un combo sí: 2 remeras + 1 short = una fila de remera con 2 unidades.
  const r = run([remera({ qty: 2 }), short()]);
  assert.equal(r.items.length, 3, 'la remera se parte en dos tramos');
  const filas = T.groupCartItems(r.items);
  assert.equal(filas.length, 2);
  assert.deepEqual(filas.map((f) => f.units), [2, 1]);
  assert.equal(filas[0].lineTotal + filas[1].lineTotal, 50000);
});
