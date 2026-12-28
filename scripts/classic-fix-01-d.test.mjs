/**
 * CLASSIC-FIX-01 · Bloque D: pasos de compra (H9), sin «Más elegido» (H10) y
 * revisión final de coherencia comercial. Corre con `npm run test:classic-fix-d`.
 * En navegador: e2e/classic-fix-01/cierre.mjs.
 *
 *  1. merchantPurchaseSteps: sin pasos propios no hay sección; lo de fábrica no
 *     promete nada; lo escrito por el comercio va tal cual. Classic usa la misma
 *     regla que las plantillas.
 *  2. Ningún escalón se anuncia como «Más elegido» (Classic y plantillas).
 *  3. Revisión final: marcas, cuotas sin interés, GoCuotas, «Compra protegida».
 *  4. La lógica de cobros, pedidos, descuentos y precios NO cambió en el bloque.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { baseMain, cambiosPorArchivo, cicloAprobado, commitsPropios, hashCompleto, motivoSalteo, sinCambiosEnProtegidos } from './classic-fix-01-cobros.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/classic-fix-01-d-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export * from './src/lib/payMethods.ts';
      export { merchantPurchaseSteps } from './src/templates/shared/storeFacts.ts';
      export { DEFAULT_PURCHASE_FLOW, normalizeStoreConfig } from './src/lib/storeConfig.ts';`,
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
const store = (settings) => M.normalizeStoreConfig({ company_id: 'c', name: 'T', slug: 't', plan: 'TIENDA', store_type: 'retail', settings });

// ── 1. Pasos de compra (H9) ───────────────────────────────────────────────────
test('1a. sin pasos guardados no hay sección (ni «24hs», ni «Envío gratis», ni medios)', () => {
  assert.deepEqual(M.merchantPurchaseSteps(store({})), []);
  assert.deepEqual(M.merchantPurchaseSteps(store({ purchase_flow_steps: [] })), []);
  assert.deepEqual(M.merchantPurchaseSteps(store({ purchase_flow_enabled: false, purchase_flow_steps: [{ name: 'Propio', detail: 'x' }] })), []);
});

test('1b. los cuatro de fábrica guardados tal cual (con otro estado) tampoco', () => {
  const guardados = M.DEFAULT_PURCHASE_FLOW.map((s) => ({ ...s, state: 'pending' }));
  assert.deepEqual(M.merchantPurchaseSteps(store({ purchase_flow_steps: guardados })), []);
});

test('1c. lo que escribió el comercio va tal cual; lo de fábrica, sólo el nombre', () => {
  const pasos = [
    { name: 'Comprás online', detail: 'Pagás con transferencia', state: 'done' },
    { name: 'Preparamos tu pedido', detail: 'En 24hs hábiles', state: 'done' },
    { name: 'Te lo enviamos', detail: 'Envío gratis · 2-5 días al interior', state: 'current' },
    { name: 'Recibís en tu casa', detail: 'Con seguimiento en tiempo real', state: 'pending' },
  ];
  const out = M.merchantPurchaseSteps(store({ purchase_flow_steps: pasos }));
  assert.deepEqual(out.map((s) => [s.name, s.detail]), [
    ['Comprás online', 'Pagás con transferencia'],
    ['Preparamos tu pedido', ''],
    ['Te lo enviamos', ''],
    ['Recibís en tu casa', ''],
  ]);
  const texto = JSON.stringify(out).toLowerCase();
  for (const promesa of ['24hs', 'envío gratis', 'seguimiento', 'tarjeta']) assert.ok(!texto.includes(promesa), promesa);
});

test('1d. un texto propio que promete algo es responsabilidad del comercio: no se reinterpreta', () => {
  const pasos = [{ name: 'Te lo enviamos', detail: 'Envío gratis en Rosario', state: 'current' }];
  assert.deepEqual(M.merchantPurchaseSteps(store({ purchase_flow_steps: pasos })).map((s) => s.detail), ['Envío gratis en Rosario']);
});

test('1e. Classic usa la misma regla que las plantillas', () => {
  const pf = code('src/components/PurchaseFlow.tsx');
  assert.match(pf, /merchantPurchaseSteps\(config\)/);
  assert.doesNotMatch(pf, /\{\s*purchaseFlowEnabled\s*,\s*purchaseFlowSteps\s*\}\s*=\s*useStore/);
  // DEFAULT_PURCHASE_FLOW no se pinta en ningún lado: sólo lo definen y lo comparan.
  const usos = execFileSync('git', ['grep', '-l', 'DEFAULT_PURCHASE_FLOW', '--', 'src'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(usos, ['src/lib/storeConfig.ts', 'src/templates/shared/storeFacts.ts']);
});

// ── 2. Sin «Más elegido» (H10) ────────────────────────────────────────────────
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) ? [p] : [];
  });

test('2a. ningún escalón llega destacado a la presentación', () => {
  const hook = code('src/hooks/useTierPurchase.ts');
  assert.match(hook, /buildTierOptions\(\{[\s\S]*?\}\)\.map\(\(o\) => \(\{ \.\.\.o, isFeatured: false \}\)\)/);
  // Classic: «Elegí cómo comprar» arma las cantidades SÓLO con las opciones del
  // hook (unitsOptionsFromTiers no lleva «destacado»).
  const pd = code('src/pages/ProductDetail.tsx');
  assert.equal((pd.match(/<PurchaseOptions\b/g) ?? []).length, 1);
  assert.doesNotMatch(pd, /buildTierOptions\(/);
  const po = code('src/hooks/usePurchaseOptions.ts');
  assert.match(po, /unitsOptionsFromTiers\(tier\.tierOptions,/);
  assert.doesNotMatch(code('src/lib/purchaseOptions.ts'), /isFeatured/);
});

test('2b. el texto «Más elegido» sólo queda en el componente espejado con el ERP y en envíos', () => {
  const con = walk(resolve(repoRoot, 'src'))
    .filter((f) => /M[aá]s elegido/i.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
    .map((f) => relative(repoRoot, f).replace(/\\/g, '/'))
    .sort();
  // QuantityTierSelector: byte-idéntico al del ERP (check:mirrors); nunca recibe
  // isFeatured=true (2a). FeaturedShippingTag: envío que marca el comercio, fuera de H10.
  assert.deepEqual(con, ['src/components/FeaturedShippingTag.tsx', 'src/components/QuantityTierSelector.tsx']);
  assert.doesNotMatch(code('src/templates/shared/TierPicker.tsx'), /isFeatured|data-featured|tier__badge/);
});

test('2c. ningún título de fábrica afirma popularidad (los destacados los elige el comercio)', () => {
  const fallbacks = walk(resolve(repoRoot, 'src/templates'))
    .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/useHeading\('\w+',\s*'([^']*)'\)/g)].map((m) => m[1]));
  assert.ok(fallbacks.length >= 9, `títulos encontrados: ${fallbacks.length}`);
  for (const t of fallbacks) assert.doesNotMatch(t, /m[aá]s (elegid|vendid|buscad|pedid|popular)|best ?seller|top ventas/i, t);
  // Classic: el título de fábrica de los destacados también es neutro.
  assert.equal(store({}).sectionHeadings.featured.title, 'Destacados');
});

// ── 3. Revisión final de coherencia comercial ─────────────────────────────────
const facts = (o = {}) => ({ methods: [], cash: 'none', transferViaMp: false, installments: false, shippingPromiseExplicit: false, defaultShippingTitle: M.DEFAULT_SHIPPING_PROMISE_TITLE, ...o });
const MP = M.storePayMethods({ mercadopagoEnabled: true, gocuotasEnabled: false, whatsapp: '', transferAccount: null });

test('3a. con Mercado Pago solo, ninguna marca de tarjeta se anuncia', () => {
  const pie = M.footerPayments(MP, 'none', []);
  assert.ok(pie.includes('Tarjeta'));
  for (const marca of ['Visa', 'Mastercard', 'American Express', 'Naranja X']) assert.ok(!pie.includes(marca), marca);
  // La marca la elige el comercio y sólo vale si hay tarjeta.
  assert.deepEqual(M.footerPayments(['transferencia'], 'none', ['visa', 'transferencia']), ['Transferencia']);
});

test('3b. un número de cuotas no vuelve «sin interés» nada por sí solo', () => {
  const base = { mercadopagoEnabled: true, cardPaymentText: '' };
  assert.equal(M.installmentsOffer({ ...base, installmentsCount: 3, installmentsExplicit: false }), null, 'el 3 por defecto');
  assert.equal(M.installmentsOffer({ ...base, installmentsCount: 6, installmentsExplicit: false }), null);
  assert.equal(M.installmentsOffer({ ...base, installmentsCount: 1, installmentsExplicit: true }), null, '1 cuota no es una oferta');
  assert.equal(M.installmentsOffer({ ...base, mercadopagoEnabled: false, installmentsCount: 6, installmentsExplicit: true }), null);
  assert.deepEqual(M.installmentsOffer({ ...base, installmentsCount: 6, installmentsExplicit: true }), { count: 6, text: '' });
  // El número sólo se anuncia por installmentsOffer (campo «Cuotas sin interés»).
  // core/facts/facts.ts (installmentsBacked) es un filtro PREVIO: decide si
  // PriceView pide las cuotas, y PriceView las toma de installmentsLabel, que
  // vuelve a pasar por installmentsOffer (con Mercado Pago).
  // VIS-03.A.2 (autorizado por Agus el 04/12): installmentsBacked pasó de
  // atelier2/facts.ts al núcleo de plantillas; atelier2/facts.ts la reexporta.
  const usos = execFileSync('git', ['grep', '-l', 'installmentsCount', '--', 'src'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(usos, ['src/lib/payMethods.ts', 'src/lib/storeConfig.ts', 'src/lib/types.ts', 'src/templates/core/facts/facts.ts']);
  // Atelier 2 sigue usando exactamente esa regla (reexportación, sin copia propia).
  assert.match(code('src/templates/atelier2/facts.ts'), /export \{[^}]*\binstallmentsBacked\b[^}]*\} from '\.\.\/core\/facts\/facts';/);
  // La misma habilitación. Sólo una promoción aplicada puede cambiar la base de tarjeta.
  const commerce = code('src/templates/shared/commerce.ts');
  assert.match(commerce, /const onPromo = Boolean\(promo\.promo\);/);
  assert.match(commerce, /const card = onPromo \? promo\.finalPrice : info\.mainPrice;/);
  assert.match(commerce, /installments: info\.hasCard \? installmentsLabel\(config, onPromo \? card : info\.cardPrice\) : ''/);
  assert.match(code('src/lib/utils.ts'), /installmentsOffer\(/);
});

test('3c. GoCuotas: sólo con GoCuotas habilitado y sin número de cuotas inventado', () => {
  assert.ok(!M.storePayMethods({ mercadopagoEnabled: true, gocuotasEnabled: false, whatsapp: 'x', transferAccount: null }).includes('gocuotas'));
  assert.deepEqual(M.footerPayments(['gocuotas'], 'none', []), ['GoCuotas']);
  // El texto de la opción en el checkout describe el producto, sin número.
  const co = code('src/pages/Checkout.tsx');
  assert.match(co, /'Cuotas sin interés con tarjeta de débito'/);
  assert.doesNotMatch(co, /\d+\s*cuotas[^'"`]*d[eé]bito/i);
});

test('3d. «Compra protegida» sólo si todo lo que ofrece el checkout se cobra por Mercado Pago', () => {
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: MP, transferViaMp: true })), true);
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: MP, transferViaMp: false })), false, 'transferencia directa a una cuenta');
  const conWa = M.storePayMethods({ mercadopagoEnabled: true, gocuotasEnabled: false, whatsapp: 'x', transferAccount: null });
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: conWa, transferViaMp: true, cash: 'pickup' })), false, 'efectivo');
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: conWa, transferViaMp: true, cash: 'none' })), true, 'ninguna entrega acepta efectivo');
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: conWa, transferViaMp: true, cash: null })), null);
  assert.equal(M.trustBadgeBacked('Compra protegida', facts({ methods: [...MP, 'gocuotas'], transferViaMp: true })), false, 'GoCuotas');
  // «Pagás como quieras» no cambia: alcanza con tarjeta.
  assert.equal(M.trustBadgeBacked('Pagás como quieras', facts({ methods: conWa, cash: 'all' })), true);
});

test('3e. transferViaMercadoPago sigue el ruteo del checkout', () => {
  assert.equal(M.transferViaMercadoPago({ mercadopagoEnabled: true, transferAccount: null }), true);
  assert.equal(M.transferViaMercadoPago({ mercadopagoEnabled: true, transferAccount: { cbu: 'x' } }), false);
  assert.equal(M.transferViaMercadoPago({ mercadopagoEnabled: false, transferAccount: null }), false);
  const co = code('src/pages/Checkout.tsx');
  assert.match(co, /const transferManual = payMethod === 'transferencia' && Boolean\(transferAccount\);/);
  assert.match(co, /: transferManual\s*\? 'wa'\s*: payMethod === 'transferencia' && mpEnabled\s*\? 'mp'/);
  assert.match(code('src/hooks/useStorePayments.ts'), /transferViaMp = transferViaMercadoPago\(config\)/);
});

// ── 4. Cobros, pedidos, descuentos y precios sin cambios ──────────────────────
// Sólo lo que CLASSIC-FIX-01 introduce respecto de main (ver classic-fix-01-cobros.mjs):
// los únicos commits propios que tocan estos 17 archivos son A (25ff01a) y C
// (bd6af7e), y el aporte neto de la rama sobre main es exactamente el de A–C.
test('4. la lógica de cobros, pedidos, descuentos y precios no cambió en el Bloque D', { skip: motivoSalteo(repoRoot, ['d5d53aa', '25ff01a', 'bd6af7e', '75b23ce']) }, (t) => {
  const archivos = [
    'src/pages/Checkout.tsx', 'src/lib/cart.ts', 'src/lib/cartAmounts.ts', 'src/lib/cartCashLine.ts', 'src/lib/cartCashRecovery.ts',
    'src/lib/orders.ts', 'src/lib/checkout.ts', 'src/lib/coupons.ts', 'src/lib/shipping.ts', 'src/lib/promotions.ts',
    'src/lib/categoryTiers.ts', 'src/lib/tierPurchase.ts', 'src/lib/sizePrice.ts', 'src/lib/utils.ts',
    'src/context/CartContext.tsx', 'src/context/PromotionsContext.tsx', 'src/components/QuantityTierSelector.tsx',
  ];
  // Rama que no toca ninguno de los 17 ni useTierPurchase (historial y resultado): no hay aporte que comparar.
  const tier = 'src/hooks/useTierPurchase.ts';
  if (sinCambiosEnProtegidos(repoRoot, [...archivos, tier])) return t.diagnostic('la rama no toca los archivos protegidos');
  // Integración de diseño: se admite un único commit y sólo para aislar el
  // almacenamiento del carrito. Mantener la comparación de todo el árbol,
  // índice incluido, para detectar cambios locales posteriores y merges.
  const isolation = 'e1f6b5e41656405ed4e8040b41cf0eade5da7d06';
  const history = commitsPropios(repoRoot, [...archivos, tier]);
  if (history.includes(isolation)) {
    assert.deepEqual(history, [isolation], 'ningún otro commit de cobros en esta rama');
    const expected = {
      'src/context/CartContext.tsx': [
        "+import { comparisonFrame } from '@/design/comparisonFrame';",
        '+  if (comparisonFrame) return [];',
        '-    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));',
        '+    if (!comparisonFrame) window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));',
        '+    if (comparisonFrame) return;',
      ],
    };
    const paths = [...archivos, tier];
    assert.deepEqual(cambiosPorArchivo(repoRoot, baseMain(repoRoot), null, paths), expected);
    const diff = (ref, list) => execFileSync('git', ['diff', '--no-ext-diff', '--exit-code', ref, '--', ...list],
      { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(diff(isolation, paths), '', 'contenido, posición y modo exactos de los 18 archivos');
    assert.equal(diff('05b4ca97698438c8ae37e854dd294c193a11b7d6', ['src/design/comparisonFrame.ts']), '',
      'el aislamiento sigue condicionado al piloto enmarcado y la consulta de comparación');
    return t.diagnostic('Aislamiento verificado. No cambia el cálculo de las líneas ni el pago.');
  }
  // Otro ciclo aprobado (classic-fix-01-cobros.mjs, CICLOS_APROBADOS): su aporte exacto ya se comprobó, y no toca
  // useTierPurchase.
  const ciclo = cicloAprobado(repoRoot, archivos);
  if (ciclo) {
    assert.deepEqual(cambiosPorArchivo(repoRoot, baseMain(repoRoot), null, [tier]), {});
    return t.diagnostic(`ciclo aprobado: ${ciclo}`);
  }
  const permitidos = ['25ff01a', 'bd6af7e'].map((c) => hashCompleto(repoRoot, c));
  const propios = commitsPropios(repoRoot, archivos).filter((c) => !permitidos.includes(c));
  assert.deepEqual(propios, [], `commits de la rama que tocan archivos protegidos: ${propios.join(', ')}`);
  assert.deepEqual(
    cambiosPorArchivo(repoRoot, baseMain(repoRoot), null, archivos),
    cambiosPorArchivo(repoRoot, 'd5d53aa', 'bd6af7e', archivos),
    'el aporte de la rama a los archivos protegidos no es el aprobado en A–C',
  );
  // useTierPurchase: sólo D lo toca y el único cambio es el destacado; precios y carrito, iguales.
  assert.deepEqual(commitsPropios(repoRoot, [tier]), [hashCompleto(repoRoot, '75b23ce')]);
  const cambios = (cambiosPorArchivo(repoRoot, baseMain(repoRoot), null, [tier])[tier] ?? [])
    .map((l) => l.slice(1).trim()).filter((l) => l && !l.startsWith('//'));
  assert.deepEqual(cambios, ['});', '}).map((o) => ({ ...o, isFeatured: false }));']);
});
