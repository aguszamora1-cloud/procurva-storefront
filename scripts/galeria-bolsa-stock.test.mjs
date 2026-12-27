// Regresión del contrato de useProducts: el catálogo liviano no incluye v.id.
// Monta la bolsa real con React SSR. Los proveedores dan datos en memoria y
// las secciones ajenas al stock se omiten. Los cálculos del carrito son reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const { outputFiles } = await build({
  entryPoints: ['src/templates/galeria/Cart.tsx'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  packages: 'external',
  alias: { '@': resolve('src') },
  define: { 'import.meta.env': '{}' },
  plugins: [{
    name: 'proveedores-locales',
    setup(b) {
      b.onResolve({ filter: /.*/ }, ({ importer, path }) => {
        if (importer !== resolve('src/templates/galeria/Cart.tsx')) return;
        if (path.startsWith('react/') || path === 'react') return;
        if (path.startsWith('@/lib/') && path !== '@/lib/catalogoTienda') return;
        return { path: 'fixture', external: true };
      });
    },
  }],
});
const require = createRequire(import.meta.url);
function bolsa({ drawer, stock, qty = 1, reservadas = 0, completa = false, color = 'Azul', size = 'S',
  combos = { savingsCash: 0, savingsCard: 0 }, cashLabel = 'transferencia', revisar }) {
  const item = { product_id: 'p', variant_id: 'az-s', color, size, qty, name: 'Camisa', unit_price: 100 };
  const items = [item];
  if (reservadas) items.push({ ...item, qty: reservadas, source: 'tier', tierGroupId: 'otros' });
  const subtotal = (qty + reservadas) * 100;
  const products = [
    { id: 'p', product_variants: [
      { color: 'Negro', size: 'S', stock: 99 },
      { color: 'Azul', size: 'M', stock: 99 },
      { ...(completa ? { id: item.variant_id } : {}), color, size, stock },
    ] },
    { id: 'otro', product_variants: [{ color, size, stock: 99 }] },
  ];
  const empty = () => null;
  const fixture = {
    useStore: () => ({ priceDisplay: 'tarjeta', cashLabel }),
    useStoreType: () => 'retail',
    useStyle: () => ({}),
    useProducts: () => ({ products, isLoading: false }),
    useCartCoupon: () => ({ pricedItems: items, cashSubtotal: subtotal, cardSubtotal: subtotal, combos }),
    useCartPromos: () => ({ adjustedSubtotal: subtotal, nudges: [] }),
    useCartPanel: () => ({
      rows: [{ key: 'line', name: item.name, productId: item.product_id, item, units: qty,
        qty: { inc: empty, dec: empty }, price: { big: subtotal } }],
      itemCount: qty + reservadas,
    }),
    Link: ({ to, children }) => createElement('a', { href: to }, children),
    StoreSurface: empty, ComboSavingsRow: empty, FreeShippingProgress: empty, CouponCartBox: empty,
  };
  const module = { exports: {} };
  new Function('require', 'module', outputFiles[0].text)(id => id === 'fixture' ? fixture : require(id), module);
  const html = renderToStaticMarkup(createElement(module.exports.Cart, { drawer }));
  revisar?.(html);
  const sumar = html.match(/<button[^>]+aria-label="Sumar Camisa"[^>]*>/)?.[0];
  assert.ok(sumar);
  return [sumar.includes('disabled'), html.includes('role="alert"'), html.includes('href="/checkout"')];
}

for (const drawer of [false, true]) {
  const view = drawer ? 'bolsa lateral' : 'carrito';
  test(view + ' · los ahorros por medio son alternativos y no se descuentan otra vez', () => {
    for (const cashLabel of ['efectivo', 'transferencia', 'efectivo o transferencia']) {
      bolsa({ drawer, stock: 2, cashLabel, combos: { savingsCard: 28, savingsCash: 13 }, revisar(html) {
        assert.ok(html.includes('$28 si pagás con tarjeta'));
        assert.ok(html.includes('$13 si pagás con ' + cashLabel));
        assert.ok(html.includes('Subtotal <strong>$100</strong>'));
      } });
    }
    for (const [savingsCard, savingsCash] of [[0,0],[10,10],[10,0],[0,10]]) {
      bolsa({ drawer, stock: 2, combos: { savingsCard, savingsCash }, revisar(html) {
        assert.doesNotMatch(html, /si pagás con/);
      } });
    }
  });
  test(view + ' · reserva exacta del catálogo sin id por producto, color y talle', () => {
    assert.deepEqual(bolsa({ drawer, stock: 2 }), [false, false, true]);
    assert.deepEqual(bolsa({ drawer, stock: 1 }), [true, false, true]);
    assert.deepEqual(bolsa({ drawer, stock: 0 }), [true, true, false]);
    assert.deepEqual(bolsa({ drawer, stock: 1, qty: 2 }), [true, true, false]);
  });
  test(view + ' · stock compartido entre renglones, sin talle y con variante completa', () => {
    assert.deepEqual(bolsa({ drawer, stock: 2, reservadas: 1 }), [true, false, true]);
    assert.deepEqual(bolsa({ drawer, stock: 2, reservadas: 2 }), [true, true, false]);
    assert.deepEqual(bolsa({ drawer, stock: 1, size: null, color: null }), [true, false, true]);
    assert.deepEqual(bolsa({ drawer, stock: 1, completa: true }), [true, false, true]);
  });
}
