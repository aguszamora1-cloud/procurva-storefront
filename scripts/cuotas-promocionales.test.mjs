import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Montamos los dos componentes reales. Sólo sustituimos la entrada de los
// proveedores: las promociones, el formato, la jerarquía y LEG son los de src.
const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export {PriceStack} from './src/components/PriceStack';",
      "export {PriceView} from './src/templates/shared/Price';",
      "export {setOnlineCashAtCard} from './src/lib/onlineCash';",
      "export {buildSingleCartItem} from './src/lib/tierPurchase';",
      "export {sumCartSubtotals} from './src/lib/cartAmounts';",
      "export {getPriceInfo} from './src/lib/utils';",
      "export {getPromotionalPrice} from './src/lib/promotions';",
      "export {input} from 'test:input';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  packages: 'external',
  alias: { '@': root + 'src' },
  define: {
    'import.meta.env': JSON.stringify({
      VITE_SUPABASE_URL: 'http://127.0.0.1:9',
      VITE_SUPABASE_ANON_KEY: 'offline',
    }),
  },
  plugins: [
    {
      name: 'datos-controlados',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(test:input|@\/context\/(StoreProvider|PromotionsContext)|@\/hooks\/(useTypography|useLegComercial))$/,
          },
          () => ({ path: 'inputs', namespace: 'test' }),
        );
        b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
          resolveDir: root,
          contents: [
            "import {getPromotionalPrice} from './src/lib/promotions';",
            'export const input = {};',
            "export const useStoreStatus=()=>{throw Error('unexpected useStoreStatus')}, useDesignDraft=()=>{throw Error('unexpected useDesignDraft')}, useStoreType=()=>{throw Error('unexpected useStoreType')};",
            'export const useStore = () => input.config;',
            'export const useTypography = () => ({version:input.version});',
            'export const useLegComercial = () => input.leg;',
            "export const usePromotions = () => ({priceFor: (v,p,c) => getPromotionalPrice(v,p,input.promos,'retail',c)});",
          ].join('\n'),
        }));
      },
    },
  ],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(
  mod,
  mod.exports,
  createRequire(import.meta.url),
);
const api = mod.exports;
const config = {
  mercadopagoEnabled: true,
  installmentsExplicit: true,
  installmentsCount: 3,
  cardPaymentText: '',
  priceDisplay: 'all',
  priceEmphasis: 'card',
  cashLabel: 'transferencia',
};
const pulover = {
  id: 'p',
  name: 'Pulóver Trenza',
  retail_price_card: 99000,
  retail_price_transfer: 89100,
  categories: ['Tejidos'],
};
const remera = {
  id: 'r',
  name: 'Remera Isla',
  retail_price_card: 33000,
  retail_price_transfer: 29700,
  categories: ['Remeras'],
};
const promo = {
  id: 'oferta',
  name: 'Tejidos',
  channel: 'retail',
  scope: 'categories',
  promo_type: 'automatic',
  discount_type: 'percentage',
  discount_value_minorista: 10,
  ecommerce_promotion_items: [{ item_type: 'category', item_id: 'Tejidos' }],
};
const seleccion = {
  ...promo,
  scope: 'products',
  discount_value_minorista: 15,
  ecommerce_promotion_items: [{ item_type: 'product', item_id: 'r' }],
};
const text = (markup) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
function show(
  component,
  { product = pulover, promos = [promo], settings = {}, leg = null, version = 1, ...options } = {},
) {
  Object.assign(api.input, { config: { ...config, ...settings }, promos, leg, version });
  return text(
    renderToStaticMarkup(
      createElement(component, { product, cls: 'test', showInstallments: true, ...options }),
    ),
  );
}
const cuota = (view, amount, n = 3) =>
  assert.ok(view.includes(n + ' cuotas sin interés de $' + amount), view);
for (const component of [api.PriceStack, api.PriceView]) {
  const tag = component === api.PriceStack ? 'Classic' : 'PriceView';
  test(
    tag + ' · categoría y producto: las cuotas coinciden con tarjeta, no con lista ni transferencia',
    () => {
      const trenza = show(component);
      cuota(trenza, '29.700');
      assert.doesNotMatch(trenza, /cuotas sin interés de \$(33\.000|26\.730)/);
      assert.match(trenza, /\$89\.100/);
      assert.match(trenza, /\$80\.190/);
      const isla = show(component, { product: remera, promos: [seleccion], variant: 'detail', version: 2 });
      cuota(isla, '9.350');
      assert.doesNotMatch(isla, /cuotas sin interés de \$11\.000/);
      assert.match(isla, /\$28\.050/);
      assert.match(isla, /\$25\.245/);
    },
  );
  test(tag + ' · contado protagonista y precio único no cambian lo financiado', () => {
    cuota(show(component, { settings: { priceEmphasis: 'cash' } }), '29.700');
    cuota(show(component, { settings: { priceDisplay: 'card', installmentsCount: 6 } }), '14.850', 6);
    api.setOnlineCashAtCard(true);
    try {
      const line = show(component);
      cuota(line, '29.700');
      assert.doesNotMatch(line, /80\.190/);
    } finally {
      api.setOnlineCashAtCard(false);
    }
  });
  test(tag + ' · ajuste por talle y color antes de la promoción. El color excluido no recibe oferta', () => {
    const product = {
      ...pulover,
      product_variants: [
        { size: 'S', color: 'Negro' },
        { size: 'XL', color: 'Negro' },
      ],
      size_price_adjustments: {
        'XL::Negro': { type: 'amount', value: 6000 },
        S: { type: 'amount', value: -3000 },
      },
    };
    const promos = [
      {
        ...promo,
        scope: 'products',
        ecommerce_promotion_items: [{ item_type: 'product_color', item_id: 'p|Negro' }],
      },
    ];
    cuota(show(component, { product, promos, size: 'XL', color: 'Negro' }), '31.500');
    cuota(show(component, { product, promos, color: 'Negro' }), '28.800');
    cuota(show(component, { product: pulover, promos, color: 'Azul' }), '33.000');
  });
  test(tag + ' · fijo, tope y competencia entre promociones sin aplicar descuentos dos veces', () => {
    cuota(
      show(component, { promos: [{ ...promo, discount_type: 'fixed', discount_value_minorista: 9000 }] }),
      '30.000',
    );
    cuota(show(component, { promos: [{ ...promo, max_discount_amount: 3000 }] }), '32.000');
    cuota(show(component, { promos: [promo, { ...promo, discount_value_minorista: 20 }] }), '26.400');
  });
  test(
    tag + ' · conserva el redondeo y la declaración de efectivo al financiar un importe no divisible',
    () => {
      const line = show(component, {
        product: remera,
        promos: [seleccion],
        settings: { installmentsCount: 12, cashLabel: 'efectivo', priceEmphasis: 'cash' },
      });
      cuota(line, '2.338', 12);
      assert.match(line, /\$25\.245 efectivo/);
      assert.match(line, /\$28\.050/);
    },
  );
  test(tag + ' · sin promo, otra categoría, otro canal, compare_at_price y descuento por cantidad', () => {
    for (const promos of [
      [],
      [seleccion],
      [{ ...promo, channel: 'wholesale' }],
      [{ ...promo, promo_type: 'quantity', min_quantity: 2 }],
    ]) {
      cuota(show(component, { product: { ...pulover, compare_at_price: 120000 }, promos }), '33.000');
    }
  });
  test(tag + ' · no anticipa descuentos de carrito ni traslada beneficios de contado a tarjeta', () => {
    const product = { ...pulover, retail_price_transfer: 60000 };
    const quantity = { ...promo, promo_type: 'quantity', min_quantity: 2, discount_value_minorista: 40 };
    for (const discount_base of ['card', 'method', null]) {
      const onlyCart = { ...quantity, discount_base };
      cuota(show(component, { product, promos: [onlyCart] }), '33.000');
      cuota(show(component, { product, promos: [onlyCart, promo] }), '29.700');
    }
    const wholesaleOnly = { ...promo, discount_value_minorista: 0, discount_value_mayorista: 50 };
    cuota(show(component, { product, promos: [wholesaleOnly] }), '33.000');
    const cash = show(component, { product, promos: [], settings: { priceEmphasis: 'cash' } });
    assert.match(cash, /\$60\.000/);
    cuota(cash, '33.000');
  });
  test(tag + ' · no inventar financiación ni reconstruir el texto del comercio', () => {
    for (const settings of [
      { mercadopagoEnabled: false, gocuotasEnabled: true },
      { installmentsExplicit: false },
      { installmentsCount: 0, cardPaymentText: '3 cuotas' },
      { installmentsCount: 0 },
      { installmentsCount: 1 },
    ]) {
      assert.doesNotMatch(show(component, { settings }), /cuotas/);
    }
    assert.doesNotMatch(show(component, { product: { ...pulover, retail_price_card: 0 } }), /cuotas/);
    assert.doesNotMatch(show(component, { promos: [{ ...promo, discount_value_minorista: 100 }] }), /cuotas/);
    const custom = show(component, { settings: { cardPaymentText: 'Consultá las condiciones del banco' } });
    assert.match(custom, /Consultá las condiciones del banco/);
    assert.doesNotMatch(custom, /cuotas sin interés/);
    const withCost = show(component, { leg: { financiacion: { sinInteres: false, cftPct: 12, teaPct: 9 } } });
    assert.doesNotMatch(withCost, /sin interés/);
    assert.match(withCost, /3 cuotas de \$29\.700/);
  });
}
test('Las filas compactas y las tarjetas que no solicitan cuotas siguen sin mostrarlas', () => {
  assert.doesNotMatch(show(api.PriceStack, { variant: 'compact' }), /cuotas/);
  assert.doesNotMatch(show(api.PriceStack, { settings: { priceDisplay: 'contado' } }), /cuotas/);
  assert.doesNotMatch(show(api.PriceView, { showInstallments: false }), /cuotas/);
});
test('Conciliación con la construcción de líneas y subtotales del checkout antes del envío', () => {
  for (const [product, offer, expected, transfer] of [
    [pulover, promo, 89100, 80190],
    [remera, seleccion, 28050, 25245],
  ]) {
    const info = api.getPriceInfo(product);
    const price = (n) => api.getPromotionalPrice(n, product, [offer], 'retail');
    const line = api.buildSingleCartItem({
      product,
      categories: product.categories,
      variant: { id: 'v', size: 'M', color: 'Crudo' },
      mainPrice: info.mainPrice,
      cashPrice: info.cashPrice,
      finalPrice: price(info.mainPrice).finalPrice,
      finalCash: price(info.cashPrice).finalPrice,
      promo: offer,
      fallbackImage: null,
    });
    for (const qty of [1, 2, 5])
      assert.deepEqual(api.sumCartSubtotals([{ ...line, qty }]), {
        cardSubtotal: expected * qty,
        cashSubtotal: transfer * qty,
      });
    for (const component of [api.PriceStack, api.PriceView]) {
      const rendered = show(component, { product, promos: [offer] });
      const match = rendered.match(/3 cuotas sin interés de \$([\d.]+)/);
      assert.ok(match, rendered);
      assert.equal(Number(match[1].replaceAll('.', '')) * 3, line.unit_price);
    }
  }
});
