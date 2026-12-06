// FIN0 · Correcciones visuales de Atelier, Distrito y Momentum (25/11).
//
// Corre con `npm run test:template-fin0`. Mismo patrón que template-app.test.mjs:
// se empaqueta con el esbuild de Vite y se importa.
//
// Lo que garantizan:
//   1. logoWeight: el peso óptico del logo respeta la proporción (cuadrado 1,
//      apaisado < 1, vertical > 1), está acotado y no explota con medidas raras.
//   2. merchantPurchaseSteps: «Así funciona tu compra» en una plantilla sólo con
//      los pasos que escribió el comercio; los de fábrica (promesas fijas) no.
//   3. Guardas estáticas: las plantillas no montan PurchaseFlow de Classic (que
//      marca etapas como hechas), las reseñas de la ficha exigen reseñas
//      verificadas, el carrusel de testimonios no avanza solo ni inventa
//      estrellas, y Classic (componentes y páginas) no se tocó.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/template-fin0-test');

async function load(name, contents) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = resolve(CACHE_DIR, `${name}-${process.pid}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'ts', sourcefile: `${name}.entry.ts` },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    packages: 'external',
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}' },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const { logoWeight, merchantPurchaseSteps, DEFAULT_PURCHASE_FLOW } = await load(
  'facts',
  `export * from './src/templates/shared/storeFacts.ts'; export { DEFAULT_PURCHASE_FLOW } from './src/lib/storeConfig.ts';`,
);

const src = (p) => readFileSync(resolve(repoRoot, p), 'utf8');
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// ── 1. Logo ───────────────────────────────────────────────────────────────────
test('logoWeight: cuadrado 1, apaisado menos, vertical más', () => {
  assert.equal(logoWeight(1500, 1500), 1);
  assert.equal(logoWeight(1200, 800), 0.816); // 3:2 (Desde Abajo)
  assert.equal(logoWeight(4800, 1280), 0.516); // 3,75:1 (ELEVEL)
  assert.ok(logoWeight(600, 1200) > 1.4); // vertical 1:2
});

test('logoWeight: acotado y sin medidas válidas da 1', () => {
  assert.equal(logoWeight(10000, 100), logoWeight(600, 100)); // tope 6:1
  assert.equal(logoWeight(100, 10000), logoWeight(40, 100)); // tope 0,4
  for (const [w, h] of [[0, 100], [100, 0], [NaN, 100], [-5, 10], [undefined, undefined]]) assert.equal(logoWeight(w, h), 1);
});

// ── 2. Pasos de compra ────────────────────────────────────────────────────────
test('merchantPurchaseSteps: los pasos de fábrica no se muestran', () => {
  assert.deepEqual(merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: DEFAULT_PURCHASE_FLOW }), []);
  // CLASSIC-FIX-01 (H9, aprobado por Agus 29/11/2026): una COPIA idéntica
  // tampoco. El editor del ERP guarda los cuatro de fábrica en cuanto el
  // comercio toca cualquier paso, así que guardados no quiere decir escritos.
  const copia = DEFAULT_PURCHASE_FLOW.map((s) => ({ ...s }));
  assert.deepEqual(merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: copia }), []);
  // Con otro estado u orden siguen siendo los de fábrica.
  const reordenada = [...copia].reverse().map((s) => ({ ...s, state: 'pending' }));
  assert.deepEqual(merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: reordenada }), []);
});

test('merchantPurchaseSteps: lo escrito por el comercio va tal cual; lo de fábrica, sin la promesa', () => {
  const mezcla = [
    { ...DEFAULT_PURCHASE_FLOW[0], detail: 'Transferencia o Mercado Pago' },
    { ...DEFAULT_PURCHASE_FLOW[1] },
    { ...DEFAULT_PURCHASE_FLOW[2], detail: '  envío GRATIS · 2-5 días al interior ' },
    { name: 'Retirás en el local', detail: 'Lunes a viernes de 10 a 18', state: 'pending' },
  ];
  assert.deepEqual(merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: mezcla }), [
    { ...DEFAULT_PURCHASE_FLOW[0], detail: 'Transferencia o Mercado Pago' },
    { ...DEFAULT_PURCHASE_FLOW[1], detail: '' },
    { ...DEFAULT_PURCHASE_FLOW[2], detail: '' },
    { name: 'Retirás en el local', detail: 'Lunes a viernes de 10 a 18', state: 'pending' },
  ]);
  // Ningún detalle de fábrica sobrevive en la salida.
  const promesas = DEFAULT_PURCHASE_FLOW.map((s) => s.detail);
  for (const s of merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: mezcla })) assert.ok(!promesas.includes(s.detail), s.detail);
});

test('merchantPurchaseSteps: apagado no muestra nada; nombres vacíos afuera', () => {
  const propios = [
    { name: 'Comprás online', detail: '', state: 'done' },
    { name: '  ', detail: 'x', state: 'pending' },
    { name: 'Te lo enviamos', detail: 'Por cadete', state: 'current' },
  ];
  assert.deepEqual(merchantPurchaseSteps({ purchaseFlowEnabled: false, purchaseFlowSteps: propios }), []);
  assert.deepEqual(
    merchantPurchaseSteps({ purchaseFlowEnabled: true, purchaseFlowSteps: propios }).map((s) => s.name),
    ['Comprás online', 'Te lo enviamos'],
  );
});

// ── 3. Guardas estáticas ──────────────────────────────────────────────────────
const TPL = ['atelier/Atelier.tsx', 'distrito/Distrito.tsx', 'momentum/Momentum.tsx'].map((f) => `src/templates/${f}`);

test('las plantillas no montan PurchaseFlow ni el estado de los pasos', () => {
  for (const f of [...TPL, 'src/templates/shared/ClassicExtras.tsx']) {
    assert.doesNotMatch(code(f), /PurchaseFlow\b(?!Step)/, f);
  }
  const extras = code('src/templates/shared/ClassicExtras.tsx');
  assert.match(extras, /merchantPurchaseSteps\(config\)/);
  assert.doesNotMatch(extras, /step\.state|s\.state/);
});

test('reseñas de la ficha: sólo con reseñas verificadas del producto', () => {
  const extras = code('src/templates/shared/ClassicExtras.tsx');
  assert.match(extras, /useProductReviews\(/);
  assert.match(extras, /reviews\.length === 0\) return null/);
});

test('testimonios de las plantillas: sin avance automático ni estrellas inventadas', () => {
  const t = code('src/templates/shared/Testimonials.tsx');
  assert.doesNotMatch(t, /requestAnimationFrame|setInterval|setTimeout/);
  assert.doesNotMatch(t, /rating \?\? 5|\?\? 5/);
  assert.match(t, /t\.rating != null && t\.rating > 0/);
  assert.match(t, /useTestimonials\(\)/); // mismos datos que Classic
  // Sólo Distrito lo pide; las otras siguen con la sección de Classic.
  assert.match(code('src/templates/distrito/Distrito.tsx'), /testimonials: 'template'/);
  for (const f of [TPL[0], TPL[2]]) assert.doesNotMatch(code(f), /testimonials: 'template'/, f);
});

/**
 * Únicos cambios aprobados en Classic desde la base, cada uno con su contenido
 * EXACTO (SHA-256 del texto con saltos de línea \n). Cualquier otro archivo, o
 * cualquier cambio en estos, vuelve a fallar. No excluye carpetas.
 *  - PR #28 de main («Dinero en cuenta» a precio de tarjeta, 5bf0b4c): llega al
 *    integrar P1.1 sobre main. El diff de cada archivo desde la base es
 *    idéntico, línea por línea, al de PR #28 (storeConfig.ts +3, types.ts +8,
 *    Checkout.tsx +7/−4). Aprobado por Agus el 26/11/2026.
 *  - Orden de la ficha compartido con las plantillas (lib/productLayoutPlan.ts):
 *    ProductDetail.tsx recorre el plan; el comportamiento es idéntico
 *    (scripts/product-layout-plan.test.mjs). Aprobado por Agus el 26/11/2026.
 *  - Cuotas confirmadas (installmentsExplicit): storeConfig agrega un campo;
 *    installmentsCount y el resto de la configuración son idénticos a la base
 *    (scripts/installments-explicit.test.mjs). Aprobado por Agus el 26/11/2026.
 *  - Promesa de envío guardada (shippingPromiseTitleExplicit): otro campo, con
 *    el mismo criterio (scripts/shipping-promise-explicit.test.mjs). Aprobado
 *    por Agus el 26/11/2026.
 *  storeConfig.ts y types.ts llevan a la vez PR #28 y los dos campos de las
 *  plantillas: su diff contra main es exactamente el de Atelier 2 (7 y 16 líneas).
 *  - CLASSIC-FIX-01, Bloque A (medios de pago y cuotas desde una regla,
 *    lib/payMethods.ts): Footer, Checkout, utils, shipping y los dos archivos
 *    nuevos. El checkout ofrece la misma lista que antes en las 16
 *    combinaciones (scripts/pay-methods.test.mjs). Aprobado por Agus el
 *    29/11/2026, como cambio de Classic para todos los comercios.
 *  - CLASSIC-FIX-01, Bloque B: links del comercio en la misma pestaña
 *    (SectionLink + lib/storeLink.ts, banners y portada), alto de la portada en
 *    escritorio (Hero + hooks/useHeroOffset.ts) y Destacados sin la volanta
 *    «Lo más buscado» (storeConfig: sólo esa línea; installments-explicit y
 *    shipping-promise-explicit lo comprueban). scripts/classic-fix-01-b.test.mjs
 *    y e2e/classic-fix-01/visual.mjs. Aprobado por Agus el 29/11/2026.
 *  - CLASSIC-FIX-01, Bloque C: sellos con respaldo (TrustBadges), precio con
 *    tarjeta sólo con tarjeta en el checkout (utils.resolvePricePair, PriceStack,
 *    precios por cantidad en ProductDetail) y la regla en payMethods. Sólo
 *    presentación: los archivos de cobro no cambian (classic-fix-01-c.test.mjs).
 *    Aprobado por Agus el 29/11/2026.
 *  - CLASSIC-FIX-01, Bloque D: «Así funciona tu compra» con la regla de las
 *    plantillas (PurchaseFlow → merchantPurchaseSteps), sin «Más elegido» en los
 *    precios por cantidad (useTierPurchase: sólo el destacado) y «Compra
 *    protegida» sólo si todo se cobra por Mercado Pago (payMethods +
 *    useStorePayments). Cobros, pedidos y precios sin cambios
 *    (classic-fix-01-d.test.mjs). Aprobado por Agus el 29/11/2026.
 *  - De main, al integrar CLASSIC-FIX-01 con origin/main (617354b). Estos cambios
 *    entraron a main sin actualizar esta lista, y la guarda ya fallaba en main
 *    con los mismos 28 archivos. Se reconcilian uno por uno, no se regeneran:
 *     · PR #33, Clarity apagado (commits 3e79d53, 4d605a5, c2772ed, 78f7e1c,
 *       b93adcd y d8de86a), 27 archivos: lib/clarity/*,
 *       AvisoPrivacidad*, ClarityLoader, App, main, StoreProvider (llave),
 *       NewsletterPopup (espera el aviso), WholesalePurchasePanel y
 *       ProductDetail (navegarSeguro), y data-clarity-mask en CouponChip,
 *       ShippingCalculator, SizeFinder, VirtualTryOn, SearchPanel y
 *       ProductList. Fuera de los hosts del piloto no instala nada y
 *       navegarSeguro llama al navigate normal. Footer suma el enlace
 *       «Preferencias de privacidad», sólo en esos hosts;
 *     · PR #34 (832f44f), Checkout: «Con tu saldo de Mercado Pago» y la
 *       aclaración de Transferencia por MP. Mismo ruteo de cobro.
 *    Verificado al integrar: los 25 archivos que la rama no toca son idénticos
 *    a origin/main, y en Footer, Checkout y ProductDetail el contenido es main
 *    más SÓLO los cambios aprobados de A–D (mismas líneas +/−). Los PR #33 y
 *    #34 los aprobó Agus al integrarlos a main (29/11/2026).
 *  - Categorías editoriales (feat/categorias-editoriales): la sección
 *    personalizada «Categorías» suma `content.layout` ('stripes' | 'editorial').
 *    Sin layout o con un valor desconocido pinta la grilla de siempre, literal
 *    (scripts/category-layouts.test.mjs lo compara con main). types.ts suma el
 *    campo (+5); CustomCategoriesSection.tsx suma el desvío (+19) y los cuatro
 *    archivos nuevos (lib/categoryLayouts.ts, CategoryFeatureTile,
 *    CategoryStripes, CategoryEditorial) sólo se usan con un layout nuevo. La
 *    sección fija de Categorías no cambia. Aprobado por Agus el 30/11/2026, tras
 *    la revisión visual en Classic, Atelier, Atelier 2 y Distrito.
 *  - Categorías en Diseño › Categorías (feat/categorias-fijas-diseno): la sección
 *    FIJA suma settings.categories_section.layout. storeConfig sólo agrega la
 *    clave con Franjas / Editorial (en grilla la config queda idéntica: golden de
 *    store-templates); CategoriesSection desvía a CategoriesFeatureSection ANTES
 *    de la grilla, que queda byte a byte como en main (category-layouts.test).
 *    Aprobado por Agus el 30/11/2026, tras la revisión visual de las 5 plantillas.
 */
const CLASSIC_APPROVED = {
  // Categorías en Diseño › Categorías (30/11/2026): + la clave layout sólo si no es grilla.
  'src/lib/storeConfig.ts': '2e8a2df1e424264d5a570f7b2779688afbc4c6502dae9e32c94cb4f78c0f44a1',
  'src/components/Hero.tsx': 'a0dd94666e6f7d4900030cbfeee0e97ed15d36112a648968ab8ee80cf727e473',
  'src/components/SectionLink.tsx': '7156247cbb512108b7f8bee531d1fbf2a01128d3a978e4f1cee12c4eefb3caa9',
  'src/components/home/CustomBannerSection.tsx': '4357b7d78ea851ab71ae59108db26171ba8e515dd8acd75b2b8f7724adb6a8c9',
  'src/lib/storeLink.ts': '6f733edbdc3c21000debc1e45dbdd74b0eadb729ebe6cedef46d97c9ac227699',
  'src/hooks/useHeroOffset.ts': '3f250dfaf6340567614478b3fe192e41d3f2b1b68a4d19e53ccbc89efb279651',
  // Categorías editoriales (30/11/2026): main 6fbc53d5…a079d2 + `layout` (+5) en la
  // sección personalizada y + `layout` en categories_section / categoriesSection.
  'src/lib/types.ts': 'd9ff88d0f3268529e72af7da0d73bfb576ad9e1f809d0e155cfce992f14de138',
  'src/pages/Checkout.tsx': '319d2f12bf9432bbc73dcd25cc3a8c55f28d764b2791df80676fd157762914d8',
  'src/components/Footer.tsx': 'ed5f8514109f8623145357b7d51d51310da2e120a119550ac192bb0550e6604d',
  'src/lib/shipping.ts': 'a477a26c4384461753097f41a7c3aba1c628daed828bff40f3301061af680d62',
  'src/lib/utils.ts': 'f9111fcddc60fb030acda4f957fd684d5815f64ffb34e005379df253c4d21e86',
  'src/lib/payMethods.ts': '375ca2dca824a3a8eef1781945c5008339a4dbe349e7893053631796bf57a64e',
  'src/hooks/useStorePayments.ts': 'e58853b88d89988a93e9b03215141efb6f28274705e632f4afae17573b39233d',
  'src/components/PurchaseFlow.tsx': '6236a4ed4498bbdc8757e4b81d68b6e8d608a8d3cb7c5e2d4d315ee17abd130c',
  'src/hooks/useTierPurchase.ts': '632a694984076a9af213bc1c79e0a66e407fd4f5492c2bc7e3c4636dbd017187',
  'src/pages/ProductDetail.tsx': 'e364f648878526ac90f65ca12bd3c6ff6f85531f53f2d5fd7ef8d29bd96067e6',
  'src/components/TrustBadges.tsx': '0bba8e56b7e46a565830feb59ca727e9382d3396a4a85f373fc5cda2f8e5bc6c',
  'src/components/PriceStack.tsx': '9b0b8e925cb2c209d99f0f76fcab71a26184e8a2e5120de61d47d3031c686fe9',
  'src/lib/productLayoutPlan.ts': '73978dd8a5bfc76a4ccc60d32bec893d4bed1d514b1271f1d5628a93ecd87617',
  // De main (PR #33 Clarity y #34), idénticos a origin/main 617354b.
  'src/App.tsx': '5747f11c704643373a4e6abd20647d347e7e6ae4ea98fb497e1ccaf1f9da165d',
  'src/main.tsx': '748b669eab8ff66706b38a47641e262bd32bb6392ef02e59ba4ea296a11d8b9f',
  'src/components/AvisoPrivacidad.tsx': '04927b94690eeb3fc92494007d08e29d5ac7464122252e9ea0c986a2dbd94298',
  'src/components/AvisoPrivacidadGestor.tsx': 'fd3bf008d27f27d1e54490323fdca566e81c7506875083690757bc56c9d308cb',
  'src/components/AvisoPrivacidadTarjeta.tsx': 'f0b1ee55c1d0c7180e721ad94a04d618c0a789e92ba20a15257a97482a2f6a33',
  'src/components/ClarityLoader.tsx': '63a47474c76f9455c1ba836ba514f6956db208d3275c5e87a8ac9c0f9d060efd',
  'src/components/CouponChip.tsx': '2b9d8cbda1f7a7fc0214904c863175987d9c57afb30ced59b57024bf4016ded3',
  'src/components/NewsletterPopup.tsx': 'de4b51fa44fd04d141daa22ef2ed375fe24e2c1f9fdf3cb358fdffa34f2aff64',
  'src/components/ShippingCalculator.tsx': '2a6589740df9d70e0cdc2a29404d0473a6f3167e015d767f798e091a86e1b128',
  'src/components/SizeFinder.tsx': 'd976973b30bc5e92860083abf54374e6447ffda394022e91b88c64d4f2ec87b3',
  'src/components/VirtualTryOn.tsx': '18a30e4d280f49e692a36f21f014d797f6494389b8a9a7310b58acfa30278c7c',
  'src/components/WholesalePurchasePanel.tsx': 'd6e7fd6b877769c2548bc38724a7d0cbccd34a56486bc8004532a9b768890178',
  'src/components/header/SearchPanel.tsx': 'fbf0868846ad188b91aedd37b0e68ab7753ee201153d0fec7f15cfeb0ffbf732',
  'src/context/StoreProvider.tsx': '609d8808c5c35d8a72e29f296436dc79644db2533c8ffef6abc5f4f6d11806c5',
  'src/lib/clarity/avisoPrivacidad.ts': 'd88af83882b8309aa2c1d04e799e7d9ecdf03ccd8184466d036e5fdf2a649e6b',
  'src/lib/clarity/cargador.ts': 'ea2589cf4c8deb5b84df0992447489c33a5b507cb0ff1be04b97ed5ac3346a2b',
  'src/lib/clarity/config.ts': '37738e521f6de8146b12ab4ea3268c68bdcdc0bb8c57a72218c44cdc36620bca',
  'src/lib/clarity/consentimiento.ts': 'dd2a8da242f89ad47af89b2e88098076d4081204644ee7114389eaa26b9918f9',
  'src/lib/clarity/elegibilidad.ts': 'acf5a58973242dd4b6d5f682fbeb3a91e235b08a9ceaf5900eb0adfd5aedd1b7',
  'src/lib/clarity/etiquetas.ts': '1b11f6fa039c1a4c0fdf2ee36cd96ccc3881137e5d5d86877f7556a21eab9a41',
  'src/lib/clarity/index.ts': 'd92e77b81caf9d4e9e9d2fa463c0dea38c0a0d495a25c36490239a75fcd8fef6',
  'src/lib/clarity/llave.ts': 'ae509c96af11c73fc5db463e49996d5bfd7a0ebade6e2a8ea0d99b961705cd78',
  'src/lib/clarity/navegacionSegura.ts': '54c0ed680b2533f0d7fe190c9ad4966cfcc8837d6c1cff66d22d9553fa73aa3c',
  'src/lib/clarity/rutas.ts': 'db14fdfb1e17a0c189fac84a6650ad0a45580eeb8ef8b86b254a0f1023a7f891',
  'src/pages/ProductList.tsx': 'f8d1544ef65f1a767edb46f5b539050531539961f19830d16b2a9e302c5dbff0',
  // Categorías editoriales (30/11/2026).
  'src/components/home/CustomCategoriesSection.tsx': '1fe0d509ef34cf20cfe4ae11998ffac12fdf70584fdbfbfb66ca5c99ef4adba2',
  'src/lib/categoryLayouts.ts': '1c5ec31ac45f0e7529312068f0598261343db0d3257e2a5bedeaf400ee1909ba',
  'src/components/home/CategoryFeatureTile.tsx': '7598ef91dc0f2406baf0b652bec2619c8a99d74b56a8ddf5e85c3370feb16f66',
  'src/components/home/CategoryStripes.tsx': '6fd27cd67bb91ddb215368bc46bb71ec70cc00d142db0b1da2f7bf42972a32b3',
  'src/components/home/CategoryEditorial.tsx': 'b6de1119460c0ad32e332e7c1bf5633d84b677f046fe078fa90f8fb95ceaad21',
  // Categorías en Diseño › Categorías (30/11/2026): la sección fija suma Franjas y Editorial.
  'src/components/home/CategoriesSection.tsx': '4211106f87ad59962926fcc275cf09f97864398c3dc94f1bc6b5a77f015b3007',
  'src/components/home/CategoriesFeatureSection.tsx': 'd37932f9a5744d295eac01398e201420c3f8dcbeb33a65a8ea4b43f72930d8e3',
  // R16-b (05/12/2026): única diferencia con la base, desempate .order('id') después
  // de created_at descendente (scripts/products-order.test.mjs). Aprobado por Agus.
  'src/hooks/useProducts.ts': 'e0338be91da93dbd1d79241b6b772156aa81d4d4d9f01f92e060ee1acc362bd6',
};
const contentHash = (file) =>
  createHash('sha256').update(readFileSync(resolve(repoRoot, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex');

test('Classic no cambia: componentes, páginas, lib y contextos intactos', () => {
  const base = process.env.FIN0_BASE || '6feaeac';
  let changed;
  try {
    changed = execFileSync('git', ['diff', '--name-only', base, '--', 'src/components', 'src/pages', 'src/lib', 'src/context', 'src/hooks', 'src/App.tsx', 'src/main.tsx'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
  } catch {
    return; // sin git (copia suelta): la guarda no aplica
  }
  const notApproved = changed
    .split('\n')
    .filter(Boolean)
    .filter((f) => !(f in CLASSIC_APPROVED && contentHash(f) === CLASSIC_APPROVED[f]));
  assert.equal(notApproved.join('\n'), '', `archivos de Classic cambiados desde ${base} (fuera de lo aprobado o con otro contenido):\n${notApproved.join('\n')}`);
});
