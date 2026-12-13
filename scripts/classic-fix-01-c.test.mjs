/**
 * CLASSIC-FIX-01 · Bloque C: sellos con respaldo (H7) y precio con tarjeta sólo
 * si la tarjeta se puede pagar (H8). Corre con `npm run test:classic-fix-c`.
 * En navegador: e2e/classic-fix-01/sellos.mjs.
 *
 *  1. trustBadgeBacked: sellos de fábrica y textos propios contra lo que cobra
 *     el checkout (cuotas, marcas, efectivo, Mercado Pago, transferencia).
 *  2. effectivePriceDisplay / resolvePricePair: sin tarjeta, «Todos los precios»
 *     se muestra como «Solo contado»; con tarjeta, igual que antes.
 *  3. La lógica de cobro NO cambió en este bloque (checkout, carrito, pedidos).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { baseMain, cambiosPorArchivo, cicloAprobado, commitsPropios, hashCompleto, motivoSalteo, sinCambiosEnProtegidos } from './classic-fix-01-cobros.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/classic-fix-01-c-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export * from './src/lib/payMethods.ts';
      export { resolvePricePair } from './src/lib/utils.ts';
      export { normalizeStoreConfig } from './src/lib/storeConfig.ts';`,
    resolveDir: repoRoot,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  alias: { '@': resolve(repoRoot, 'src') },
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent',
  outfile,
});
const M = await import(pathToFileURL(outfile).href);
const code = (f) => readFileSync(resolve(repoRoot, f), 'utf8');

const facts = (o = {}) => ({
  methods: [],
  cash: 'none',
  transferViaMp: false,
  installments: false,
  shippingPromiseExplicit: false,
  defaultShippingTitle: M.DEFAULT_SHIPPING_PROMISE_TITLE,
  ...o,
});
const SOLO_WA = { methods: ['transferencia', 'efectivo'] };
// Mercado Pago sin cuenta bancaria cargada: la transferencia también va por MP
// (Bloque D agrega el dato a los hechos; es lo que da storePayMethods({ MP })).
const CON_MP = { methods: ['transferencia', 'mp_cuenta', 'tarjeta'], transferViaMp: true };

test('0. el título de fábrica de la promesa de envío coincide con storeConfig', () => {
  const c = M.normalizeStoreConfig({ company_id: 'c', name: 'T', slug: 't', plan: 'TIENDA', store_type: 'retail', settings: {} });
  assert.equal(M.DEFAULT_SHIPPING_PROMISE_TITLE, c.shippingPromiseTitle);
  // Y los cuatro sellos de fábrica son los que valida trustBadgeBacked.
  assert.deepEqual(c.trustBadgeLabels, ['Envío rápido', 'Abonás al recibir', 'Pagás como quieras', 'Compra protegida']);
});

test('1a. sellos de fábrica: tienda sin medios → ninguno', () => {
  for (const t of ['Envío rápido', 'Abonás al recibir', 'Pagás como quieras', 'Compra protegida']) assert.equal(M.trustBadgeBacked(t, facts()), false, t);
});

test('1b. «Abonás al recibir» sólo con efectivo en TODAS las entregas', () => {
  assert.equal(M.trustBadgeBacked('Abonás al recibir', facts({ ...SOLO_WA, cash: 'all' })), true);
  assert.equal(M.trustBadgeBacked('Abonás al recibir', facts({ ...SOLO_WA, cash: 'pickup' })), false);
  assert.equal(M.trustBadgeBacked('Abonás al recibir', facts({ ...SOLO_WA, cash: 'some' })), false);
  assert.equal(M.trustBadgeBacked('Abonás al recibir', facts({ ...SOLO_WA, cash: null })), null, 'pendiente mientras se leen las entregas');
  assert.equal(M.trustBadgeBacked('abonas al recibir.', facts({ ...SOLO_WA, cash: 'all' })), true, 'sin tildes ni punto');
});

test('1c. «Compra protegida» y «Pagás como quieras» sólo con Mercado Pago', () => {
  assert.equal(M.trustBadgeBacked('Compra protegida', facts(CON_MP)), true);
  assert.equal(M.trustBadgeBacked('Pagás como quieras', facts(CON_MP)), true);
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ ...SOLO_WA, cash: 'all' })), false);
  assert.equal(M.trustBadgeBacked('Pagás como quieras', facts({ methods: ['transferencia', 'efectivo', 'gocuotas'], cash: 'all' })), false);
});

test('1d. «Envío rápido» de fábrica sólo si el comercio guardó la promesa de envío', () => {
  assert.equal(M.trustBadgeBacked('Envío rápido', facts()), false);
  assert.equal(M.trustBadgeBacked('Envío rápido', facts({ shippingPromiseExplicit: true })), true);
});

test('1e. texto propio: se muestra salvo que nombre un medio que no se cobra', () => {
  assert.equal(M.trustBadgeBacked('Hecho en Rosario', facts()), true);
  assert.equal(M.trustBadgeBacked('Cambios sin cargo', facts()), true);
  // Cuotas.
  assert.equal(M.trustBadgeBacked('6 cuotas sin interés', facts(CON_MP)), false, 'MP sin cuotas guardadas');
  assert.equal(M.trustBadgeBacked('6 cuotas sin interés', facts({ ...CON_MP, installments: true })), true);
  assert.equal(M.trustBadgeBacked('Cuotas sin interés con débito', facts({ methods: ['gocuotas'] })), true, 'GoCuotas');
  // Marcas y tarjeta.
  assert.equal(M.trustBadgeBacked('Aceptamos Visa y Mastercard', facts({ ...SOLO_WA, cash: 'all' })), false);
  assert.equal(M.trustBadgeBacked('Aceptamos Visa y Mastercard', facts(CON_MP)), true);
  assert.equal(M.trustBadgeBacked('Tarjetas de crédito', facts({ methods: ['transferencia'] })), false);
  // Mercado Pago, transferencia, efectivo.
  assert.equal(M.trustBadgeBacked('Pagá con Mercado Pago', facts({ methods: ['transferencia'] })), false);
  assert.equal(M.trustBadgeBacked('10% off por transferencia', facts({ methods: ['transferencia'] })), true);
  assert.equal(M.trustBadgeBacked('Pagá en efectivo', facts({ ...SOLO_WA, cash: 'pickup' })), true, 'efectivo en alguna entrega');
  assert.equal(M.trustBadgeBacked('Pagá en efectivo', facts({ ...SOLO_WA, cash: 'none' })), false);
  assert.equal(M.trustBadgeBacked('Pago contra entrega', facts({ ...SOLO_WA, cash: 'pickup' })), false, 'contra entrega = todas');
  assert.equal(M.trustBadgeBacked('Pagá en efectivo', facts({ ...SOLO_WA, cash: null })), null);
  assert.equal(M.trustBadgeBacked('', facts()), false);
});

const cfg = (o) => ({ priceDisplay: 'all', cashLabel: 'efectivo o transferencia', priceEmphasis: 'cash', ...o });

test('2a. sin tarjeta, «Todos los precios» se muestra como «Solo contado»', () => {
  assert.equal(M.effectivePriceDisplay({ priceDisplay: 'all', mercadopagoEnabled: false }), 'contado');
  assert.equal(M.effectivePriceDisplay({ priceDisplay: 'all', mercadopagoEnabled: true }), 'all');
  assert.equal(M.effectivePriceDisplay({ priceDisplay: 'contado', mercadopagoEnabled: true }), 'contado');
  assert.equal(M.effectivePriceDisplay({ priceDisplay: 'card', mercadopagoEnabled: false }), 'contado', '«Solo tarjeta» sin tarjeta mostraba un precio que nadie paga');
  assert.equal(M.effectivePriceDisplay({ priceDisplay: 'card', mercadopagoEnabled: true }), 'card', 'con tarjeta se respeta la elección');
  const soloTarjetaSinMp = M.resolvePricePair(cfg({ priceDisplay: 'card', mercadopagoEnabled: false }), 27000, 30000);
  assert.equal(soloTarjetaSinMp.big, 27000, 'se muestra lo que cobra el checkout');
  const sinMp = M.resolvePricePair(cfg({ mercadopagoEnabled: false }), 27000, 30000);
  assert.equal(sinMp.cardLine, null);
  assert.equal(sinMp.small, null);
  assert.equal(sinMp.big, 27000, 'el grande es el contado, que es lo que se cobra');
  const conMp = M.resolvePricePair(cfg({ mercadopagoEnabled: true }), 27000, 30000);
  assert.equal(conMp.cardLine, 30000);
  assert.equal(conMp.smallLabel, 'con tarjeta');
});

test('2b. con «Primero tarjeta» y sin tarjeta, el contado pasa a ser el grande', () => {
  const p = M.resolvePricePair(cfg({ priceEmphasis: 'card', mercadopagoEnabled: false }), 27000, 30000);
  assert.equal(p.cardFirst, false);
  assert.equal(p.big, 27000);
});

test('2c. sin mercadopagoEnabled en la config (llamador parcial) no cambia nada', () => {
  const p = M.resolvePricePair(cfg({}), 27000, 30000);
  assert.equal(p.cardLine, 30000);
});

test('2d. guardas: Classic, plantillas y precios por cantidad usan la regla', () => {
  assert.match(code('src/components/PriceStack.tsx'), /priceDisplay=\{effectivePriceDisplay\(config\)\}/);
  // Classic: «Elegí cómo comprar» (y el cupón de la ficha) muestran la tarjeta con la misma regla.
  assert.match(code('src/hooks/usePurchaseOptions.ts'), /showCardLine: !!config\.quantityTiersShowCardPrice && cardAvailable\(config\)/);
  assert.match(code('src/components/CouponPdpLine.tsx'), /!!config\.quantityTiersShowCardPrice && cardAvailable\(config\)/);
  assert.match(code('src/templates/shared/TierPicker.tsx'), /config\.quantityTiersShowCardPrice && cardAvailable\(config\)/);
  // Todas las llamadas a resolvePricePair, salvo PriceHierarchy (recibe el modo
  // ya resuelto de PriceStack), pasan la config entera de la tienda.
  for (const [f, re] of [
    ['src/templates/shared/commerce.ts', /resolvePricePair\(config,/],
    ['src/pages/ProductDetail.tsx', /resolvePricePair\(config,/],
    ['src/components/OutfitForProductBlock.tsx', /resolvePricePair\(config,/],
    ['src/lib/cartAmounts.ts', /resolvePricePair\(config,/],
  ])
    assert.match(code(f), re, f);
  const tb = code('src/components/TrustBadges.tsx');
  assert.match(tb, /trustBadgeBacked\(labels\[i\], facts\)/);
  assert.match(tb, /useFirstPaintGate\(gateKey, pending\)/);
});

// Sólo lo que CLASSIC-FIX-01 introduce respecto de main (ver classic-fix-01-cobros.mjs):
// el único commit propio que toca estos archivos es el Bloque A (25ff01a), y el
// aporte neto de la rama sobre main es exactamente el de A + B (d5d53aa → dbad8ec).
const COBRO_C = ['src/pages/Checkout.tsx', 'src/lib/cart.ts', 'src/lib/cartAmounts.ts', 'src/lib/orders.ts', 'src/lib/checkout.ts', 'src/lib/tierPurchase.ts', 'src/lib/coupons.ts', 'src/lib/shipping.ts'];
test('3. la lógica de cobro no cambió en el Bloque C', { skip: motivoSalteo(repoRoot, ['d5d53aa', '25ff01a', 'dbad8ec']) }, (t) => {
  // Rama que no toca cobros (ni en su historial ni en el resultado): no hay aporte que comparar con A + B.
  if (sinCambiosEnProtegidos(repoRoot, COBRO_C)) return t.diagnostic('la rama no toca los archivos de cobro');
  // Otro ciclo aprobado (classic-fix-01-cobros.mjs, CICLOS_APROBADOS): su aporte exacto ya se comprobó.
  const ciclo = cicloAprobado(repoRoot, COBRO_C);
  if (ciclo) return t.diagnostic(`ciclo aprobado: ${ciclo}`);
  const permitidos = [hashCompleto(repoRoot, '25ff01a')];
  const propios = commitsPropios(repoRoot, COBRO_C).filter((c) => !permitidos.includes(c));
  assert.deepEqual(propios, [], `commits de la rama que tocan archivos de cobro: ${propios.join(', ')}`);
  assert.deepEqual(
    cambiosPorArchivo(repoRoot, baseMain(repoRoot), null, COBRO_C),
    cambiosPorArchivo(repoRoot, 'd5d53aa', 'dbad8ec', COBRO_C),
    'el aporte de la rama a los archivos de cobro no es el aprobado en A y B',
  );
});
