// Tienda online a precio de lista con todos los medios (online_cash_price_mode,
// src/lib/onlineCash.ts). Pedido de LAS POPAS (14/12/2026): el 20 % por
// transferencia queda sólo para el showroom (POS) y en la tienda online pagan
// precio entero con cualquier medio.
//
// Números de ejemplo: $25.000 de contado y $35.715 con tarjeta.
//
// Corre con `npm run test:online-cash`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/online-cash-test');
mkdirSync(CACHE_DIR, { recursive: true });
const stub = resolve(CACHE_DIR, 'supabase-stub.mjs');
writeFileSync(stub, 'export const createClient = () => ({});\n');
const outfile = resolve(CACHE_DIR, `oc-${process.pid}.mjs`);
// Un solo bundle: el singleton de lib/onlineCash es el mismo para todos.
await build({
  stdin: {
    contents: `export * from './src/lib/onlineCash.ts';
      export { getPriceInfo, listPriceInfo, resolvePricePair } from './src/lib/utils.ts';
      export { comboPayLabels } from './src/lib/comboPurchase.ts';
      export { normalizeStoreConfig } from './src/lib/storeConfig.ts';
      export { recoverCashOriginal } from './src/lib/cartCashRecovery.ts';`,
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
const code = (p) => readFileSync(resolve(repoRoot, p), 'utf8');

const PRODUCT = { retail_price: 35715, retail_price_card: 35715, retail_price_transfer: 25000, compare_at_price: null };
const CONFIG = { priceDisplay: 'all', cashLabel: 'efectivo o transferencia', priceEmphasis: 'cash', mercadopagoEnabled: true };
const PAGOS = { ...CONFIG, whatsapp: '5491100000000', transferAccount: null, gocuotasEnabled: false, mpCuentaPriceMode: 'cash' };
const COMBO = { id: 'k1', payment_methods: null };

/** Corre `fn` con el modo prendido y lo apaga siempre al salir. */
const conModo = (fn) => {
  m.setOnlineCashAtCard(true);
  try {
    return fn();
  } finally {
    m.setOnlineCashAtCard(false);
  }
};

// ── Normalización ─────────────────────────────────────────────────────────────
const resolved = (settings) => ({ company_id: 'c1', name: 'Tienda', slug: 'tienda', plan: 'TIENDA', store_type: 'retail', settings });

test('normalización: sin la clave, o con un valor desconocido, es "cash" (las tiendas no cambian)', () => {
  for (const v of [undefined, null, '', 'CARD', 'tarjeta', true, 1]) {
    const c = m.normalizeStoreConfig(resolved(v === undefined ? {} : { online_cash_price_mode: v }));
    assert.equal(c.onlineCashPriceMode, 'cash', String(v));
  }
});

test('normalización: sólo el valor exacto "card" lo prende', () => {
  const c = m.normalizeStoreConfig(resolved({ online_cash_price_mode: 'card' }));
  assert.equal(c.onlineCashPriceMode, 'card');
});

// ── Apagado: lo de siempre ────────────────────────────────────────────────────
test('apagado: la ficha muestra el contado con su %', () => {
  assert.equal(m.onlineCashAtCard(), false);
  const info = m.getPriceInfo(PRODUCT);
  assert.equal(info.cashPrice, 25000);
  assert.equal(info.cashDiscountPct, 30);
  const pair = m.resolvePricePair(CONFIG, 25000, 35715);
  assert.equal(pair.isCash, true);
  assert.equal(pair.big, 25000);
  assert.equal(pair.small, 35715);
});

// ── Prendido ──────────────────────────────────────────────────────────────────
test('prendido: la ficha no informa precio de contado ni su %', () =>
  conModo(() => {
    const info = m.getPriceInfo(PRODUCT);
    assert.equal(info.cashPrice, null);
    assert.equal(info.cashDiscountPct, 0);
    assert.equal(info.mainPrice, 35715);
    assert.equal(info.cardPrice, 35715);
    const list = m.listPriceInfo({ ...PRODUCT, product_variants: [] });
    assert.equal(list.cashPrice, null);
    assert.equal(list.cashDiscountPct, 0);
  }));

test('prendido: un solo precio, el de lista, aunque la línea del carrito traiga contado', () =>
  conModo(() => {
    // Una línea guardada antes de prender el modo trae unit_price_cash = 25000.
    for (const cfg of [CONFIG, { ...CONFIG, priceEmphasis: 'card' }, { ...CONFIG, priceDisplay: 'contado' }]) {
      const pair = m.resolvePricePair(cfg, 25000, 35715);
      assert.equal(pair.isCash, false, JSON.stringify(cfg));
      assert.equal(pair.big, 35715);
      assert.equal(pair.small, null);
      assert.equal(pair.cardLine, null);
    }
  }));

test('prendido: la oferta (precio tachado) sigue igual', () =>
  conModo(() => {
    const info = m.getPriceInfo({ ...PRODUCT, compare_at_price: 50000 });
    assert.equal(info.comparePrice, 50000);
    assert.equal(info.compareDiscountPct, 29);
  }));

test('prendido: el combo se paga con cualquier medio al mismo precio', () =>
  conModo(() => {
    const pair = m.resolvePricePair(PAGOS, 25000, 35715);
    const l = m.comboPayLabels(pair, 25000, 35715, PAGOS, COMBO);
    assert.equal(l.big, 'Con tarjeta, transferencia, efectivo o dinero en cuenta de Mercado Pago');
    assert.equal(l.small, null);
  }));

test('prendido: el combo que vale sólo con transferencia lo dice', () =>
  conModo(() => {
    const pair = m.resolvePricePair(PAGOS, 25000, 35715);
    const l = m.comboPayLabels(pair, 25000, 35715, PAGOS, { ...COMBO, payment_methods: ['Transferencia'] });
    assert.equal(l.big, 'Con transferencia');
  }));

test('prendido: el rescate de contado del carrito no toca las líneas viejas', () =>
  conModo(() => {
    const line = {
      product_id: 'p1', variant_id: 'v1', name: 'Remera', size: 'M', color: 'Negro', qty: 1,
      unit_price: 35715, unit_price_cash: 25000, unit_price_original: 35715, categories: [],
    };
    const product = { ...PRODUCT, id: 'p1', categories: [], product_variants: [{ id: 'v1', size: 'M', color: 'Negro' }] };
    assert.equal(m.recoverCashOriginal(line, product, []), null);
  }));

// ── Checkout y caché (lectura del código) ─────────────────────────────────────
test('checkout: con el modo prendido todo medio cobra a precio de tarjeta', () => {
  const src = code('src/pages/Checkout.tsx');
  const def = src.slice(src.indexOf('const cardPricedMethod'), src.indexOf("const priceMode: 'cash' | 'card'"));
  assert.match(def, /config\.onlineCashPriceMode === 'card' \|\|/);
  assert.match(src, /const priceMode: 'cash' \| 'card' = cardPricedMethod\(payMethod\) \? 'card' : 'cash';/);
  // El "% off" de cada medio sale de cardPricedMethod: con el modo prendido no hay medios de contado.
  assert.match(src, /const isCash = !cardPricedMethod\(m\);/);
});

test('el singleton se fija en applyConfig, también con la config cacheada', () => {
  const src = code('src/context/StoreProvider.tsx');
  const body = src.slice(src.indexOf('function applyConfig'), src.indexOf('export function StoreProvider'));
  assert.match(body, /setOnlineCashAtCard\(config\.onlineCashPriceMode === 'card'\);/);
});
