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
 *  - De main, regularización del 05/12/2026 (fix/classic-guardia-regularizar). Entraron a main sin
 *    actualizar esta lista y la guarda ya fallaba en main (38e8be1) con 21 archivos. Se auditaron uno por
 *    uno, no se regeneraron: la versión anterior a cada commit es EXACTAMENTE la aprobada acá y la
 *    posterior es la de main, sin cambios agregados en los merges.
 *     · PR #38, Clarity V1 multiempresa (a4fa5f5 y 7fc1a58), 10 archivos: lib/clarity/{cargador, config,
 *       elegibilidad, index, llave, navegacionSegura, useDisponible}, AvisoPrivacidad, Footer y
 *       StoreProvider. Sólo decide por host si se carga Clarity; sin VITE_CLARITY_ENABLED no consulta nada.
 *     · PR #40, precio por variante (c9e7c8c), 11 archivos: sizePrice, utils.getPriceInfo/listPriceInfo y
 *       quienes los llaman (CouponChip, OrderBumpOffer, PriceStack, OutfitsSection, useTierPurchase,
 *       cartCashRecovery, complementarios, tierPurchase, ProductDetail) pasan { size, color }. La clave
 *       vieja por talle sigue valiendo. Checkout, cobros y pedidos no cambian.
 *    PR #41 no toca Classic. Los PR #38 y #40 los integró Agus a main; la regularización la autorizó el
 *    05/12/2026 con la condición de auditar cada diferencia y no regenerar los hashes.
 *  - De main, regularización del 06/12/2026 (fix/pruebas-main-clarity43-contraste), autorizada por Agus con la
 *    misma condición. PR #43, Clarity: el aviso de privacidad y el enlace del pie esperan al primer pintado
 *    (un solo commit, ef66fe0). Toca 2 archivos de Classic:
 *     · lib/clarity/useDisponible.ts: la versión anterior es EXACTAMENTE la aprobada en #38 (8243c774…) y la de
 *       main es la de ef66fe0, sin cambios agregados en los merges (#43 ni #44).
 *     · lib/clarity/primerPintado.ts: nuevo en ef66fe0. Sólo demora lo que se ve (aviso y enlace del pie); no
 *       decide si Clarity carga, no toca el consentimiento y en una tienda sin Clarity no instala nada.
 *  - Combos de productos (feat/promociones-combos, 11/12/2026). REGISTRO PEDIDO por Agus («revisar y actualizar
 *    justificadamente la guarda, preservando todas las protecciones»), SUJETO A SU REVISIÓN: TODAVÍA NO ESTÁ
 *    APROBADO. La justificación archivo por archivo, con la prueba que respalda a cada uno, está en
 *    docs/combos/GUARDA-TEMPLATE-FIN0.md. Son 20 archivos, todos con la marca «combos» más abajo:
 *     · 4 que ya estaban en la lista y la rama modifica (App, CartDrawer, Cart, ProductDetail): la versión
 *       anterior es EXACTAMENTE la aprobada acá (misma huella en 1e14c36, la base de la rama) y la nueva es
 *       esa más sólo las líneas de combos (+6, +8/−2, +8/−2 y +3);
 *     · 2 de Classic que no estaban en la lista porque no habían cambiado desde la base de la guarda
 *       (useCartCoupon.ts y cart.ts): idénticos a 6feaeac hasta esta rama;
 *     · 14 archivos nuevos, que sólo se usan si la tienda tiene combos vigentes.
 *    Sin combos vigentes Classic queda igual: mismo pedido y mismo texto que main (e2e/combos/paridad.mjs y
 *    e2e/combos/interruptores.mjs) y el motor ni se descarga (e2e/combos/rendimiento.mjs).
 *    A PROPÓSITO NO se registran src/lib/orders.ts, src/lib/types.ts ni src/pages/Checkout.tsx, que la rama
 *    también toca: ya estaban fuera de lo aprobado en main por el PR #51 (pack de modelos surtidos) y anotar
 *    su huella completa aprobaría de paso ese cambio, que es de otro frente y se regulariza aparte
 *    (fix/template-fin0-hashes). Hasta entonces la guarda sigue en rojo por los mismos 15 archivos que en
 *    1e14c36, y por ninguno de combos. El aporte de combos a orders.ts y Checkout.tsx queda controlado línea
 *    por línea por classic-fix-01-cobros.mjs (ciclo «Combos de productos»).
 */
const CLASSIC_APPROVED = {
  // Categorías en Diseño › Categorías (30/11/2026): + la clave layout sólo si no es grilla.
  'src/lib/storeConfig.ts': 'aa15eef0b552dc6359e6fdbdb5dd216b8e66acb7f81c51c0f19b44ca2b5377d3', // main 9d480f9, #50 #56 (powered-by 3/3; controles-grupo-b #56); H9: + templateRef solo con una referencia válida que no es de las v1 (+4/−1) · da8cbb4: #66 #67 (online-cash, pay-methods, installments, shipping-promise)
  'src/components/Hero.tsx': 'd1ffd2d792567eaa50e7143663cf11711d0fae9c559671250113eb1b8c471348', // main 9d480f9, #56 (controles-grupo-b #56)
  'src/components/SectionLink.tsx': '7156247cbb512108b7f8bee531d1fbf2a01128d3a978e4f1cee12c4eefb3caa9',
  'src/components/home/CustomBannerSection.tsx': '4357b7d78ea851ab71ae59108db26171ba8e515dd8acd75b2b8f7724adb6a8c9',
  'src/lib/storeLink.ts': '6f733edbdc3c21000debc1e45dbdd74b0eadb729ebe6cedef46d97c9ac227699',
  'src/hooks/useHeroOffset.ts': '3f250dfaf6340567614478b3fe192e41d3f2b1b68a4d19e53ccbc89efb279651',
  // Categorías editoriales (30/11/2026): main 6fbc53d5…a079d2 + `layout` (+5) en la
  // sección personalizada y + `layout` en categories_section / categoriesSection.
  'src/lib/types.ts': 'a9706597fdcc20e9e360582dd9f0b60b4c2aacdcdc6f153f0519dc9fc45788a2', // main 9d480f9, #51 #52 #55 #56 #60 (controles-grupo-b #51; controles-grupo-b #52/#55; controles-grupo-b #56; cart-combos, combo-engine); H9: + campo opcional templateRef (+7) · da8cbb4: #66 #67 (online-cash, pay-methods)
  'src/components/Footer.tsx': '87d8bf64a84d82178ff78c7bfa129d50a91fa179709bb055b0af3570e44def59', // 05/12: a110134 + a4fa5f5 (#38)
  'src/lib/shipping.ts': 'a477a26c4384461753097f41a7c3aba1c628daed828bff40f3301061af680d62',
  'src/lib/utils.ts': '681e530ea89ba32518eb68a579fa4246e1a8e8bda11a6e0fd04d56b69dc98015', // 05/12: bd6af7e + c9e7c8c (#40) · da8cbb4: #66 (online-cash)
  'src/lib/payMethods.ts': '132283586274d8f472b3abd13d16f242e9cd70ac2fc57ca1db3eed33ebdccf4c',
  'src/hooks/useStorePayments.ts': 'e58853b88d89988a93e9b03215141efb6f28274705e632f4afae17573b39233d',
  'src/components/PurchaseFlow.tsx': '6236a4ed4498bbdc8757e4b81d68b6e8d608a8d3cb7c5e2d4d315ee17abd130c',
  'src/hooks/useTierPurchase.ts': '3dcb410a9350160ddd8f28b9a9cd7927dc794cfde510d7617d1de5552a894638', // 05/12: 75b23ce + c9e7c8c (#40)
  // combos (11/12/2026, sujeto a revisión de Agus): +3, el cartel del combo (ComboProductHint) al final del bloque de promos; sin combos no pinta nada.
  // Antes 50812144…9355bc (05/12: a110134 + c9e7c8c (#40)).
  'src/pages/ProductDetail.tsx': 'badd49d4b6d7837b07d05f1f7fe16fb45c31a33fd15fb8c7d050aedf4836861a', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/components/TrustBadges.tsx': '0bba8e56b7e46a565830feb59ca727e9382d3396a4a85f373fc5cda2f8e5bc6c',
  // 05/12: bd6af7e + c9e7c8c (#40) // + LEG-6 (pendiente de aprobación)
  // F (28/12): sólo la base promocional de cuotas de a8306f0. SHA-256 LF anterior: aa9d4234f3e3ef7172776ef31143853e49088f9900547476b24b2475be14baf1
  'src/components/PriceStack.tsx': '36f9023fd41b99f6d3a0292d51aec1284dbe7e55a36bf1490579c38d0e4a713c',
  'src/lib/productLayoutPlan.ts': '73978dd8a5bfc76a4ccc60d32bec893d4bed1d514b1271f1d5628a93ecd87617',
  // De main (PR #33 Clarity y #34), idénticos a origin/main 617354b.
  // combos (11/12/2026, sujeto a revisión de Agus): +6, CombosProvider alrededor de la tienda y la ruta /combo/:slug (página en diferido).
  // Antes 5747f11c…da165d.
  'src/App.tsx': '0813298b00be3ee5f7bf48cb1f92be040f9fee5947f05f00f047b7b5739dcd47', // H9: + carga diferida de RecipeStoreApp y montaje solo con interruptor y templateRef (+17) · da8cbb4: #65 monta CatalogoFrescoEnCarrito (catalog-store)
  // Integración de main da8cbb4 (#64–#67), aprobada por Agus: archivos nuevos de esos PR.
  'src/components/CatalogoFrescoEnCarrito.tsx': 'dbc0bc861d9448d3f78bd9219548da6638ccf05b9ecb2743c9f93740646719dc', // main da8cbb4, #65 (catalog-store), nuevo
  'src/lib/catalogStore.ts': 'c4029d97164d70fda4ae1b7260fe2339f5a55455781600748e5e9239ec608467', // main da8cbb4, #65 (catalog-store), nuevo
  'src/lib/catalogoTienda.ts': 'ca111a19375cf0a75d6b8045ba24aa8f23d56d97b5eae181d943d4aa903c6044', // main da8cbb4, #65 (catalog-store), nuevo
  'src/lib/onlineCash.ts': 'a84fc575956467cfc4b15ac0822694fa25f9ed061f3572de76cc8c479129df85', // main da8cbb4, #66 (online-cash), nuevo
  'src/main.tsx': '748b669eab8ff66706b38a47641e262bd32bb6392ef02e59ba4ea296a11d8b9f',
  'src/components/AvisoPrivacidad.tsx': '09c161c99db219ab5012eaf36e3e270b5f5193d11cd9bdc011321799a8ed2b43', // 05/12: 78f7e1c + a4fa5f5 (#38)
  'src/components/AvisoPrivacidadGestor.tsx': 'fd3bf008d27f27d1e54490323fdca566e81c7506875083690757bc56c9d308cb',
  'src/components/AvisoPrivacidadTarjeta.tsx': 'f0b1ee55c1d0c7180e721ad94a04d618c0a789e92ba20a15257a97482a2f6a33',
  'src/components/ClarityLoader.tsx': '63a47474c76f9455c1ba836ba514f6956db208d3275c5e87a8ac9c0f9d060efd',
  'src/components/CouponChip.tsx': '9cf98c251b0c7951f865024b4c17e1585994519bc319acaba0a17a76d79b7e17', // 05/12: 3e79d53 + c9e7c8c (#40)
  'src/components/NewsletterPopup.tsx': '1446b26bf86724336fd689b914061029b835eaa323770744d63b51e413d4b553', // + LEG-6 (pendiente de aprobación)
  'src/components/ShippingCalculator.tsx': '2a6589740df9d70e0cdc2a29404d0473a6f3167e015d767f798e091a86e1b128',
  'src/components/SizeFinder.tsx': 'd976973b30bc5e92860083abf54374e6447ffda394022e91b88c64d4f2ec87b3',
  'src/components/VirtualTryOn.tsx': '18a30e4d280f49e692a36f21f014d797f6494389b8a9a7310b58acfa30278c7c',
  'src/components/WholesalePurchasePanel.tsx': '560931188dc1c9eb44dca9cc24f298c44c6b6f9561f24bd691746b2493912df7', // main 9d480f9, #51 (controles-grupo-b #51)
  'src/components/header/SearchPanel.tsx': 'fbf0868846ad188b91aedd37b0e68ab7753ee201153d0fec7f15cfeb0ffbf732',
  'src/context/StoreProvider.tsx': '065c998f3a6669a5162773f017404f1ca8ae0292fa6c4cfc60ae67642fd13794', // H9: caché de config v24 → v25 (sessionStorage) · da8cbb4: #66 caché v25 (online-cash, template-app); H9 pasa a v26
  'src/lib/clarity/avisoPrivacidad.ts': 'd88af83882b8309aa2c1d04e799e7d9ecdf03ccd8184466d036e5fdf2a649e6b',
  'src/lib/clarity/cargador.ts': '6955938d7441d517a77693939e8b1b07e3a70423d16ef17d988ec4e5e69e9682', // 05/12: 4d605a5 + a4fa5f5 (#38)
  'src/lib/clarity/config.ts': '25d0cef9f938effb1adac83493c221a4b5c3feb39ac2f9df61a011c61b87be1a', // 05/12: 3e79d53 + a4fa5f5 (#38)
  'src/lib/clarity/consentimiento.ts': 'dd2a8da242f89ad47af89b2e88098076d4081204644ee7114389eaa26b9918f9',
  'src/lib/clarity/elegibilidad.ts': 'a21f7146b4c7bc9d259b741143457140808452edb3c9a3a8ab05f03937a812d1', // 05/12: 3e79d53 + a4fa5f5 (#38)
  'src/lib/clarity/etiquetas.ts': '1b11f6fa039c1a4c0fdf2ee36cd96ccc3881137e5d5d86877f7556a21eab9a41',
  'src/lib/clarity/index.ts': 'bcd553fb4a8b706c32759eeb347290ef7226b6b38d5772d5509ab2a103c89fc1', // bcee992, vigencia y acuse LEG
  'src/lib/clarity/llave.ts': 'cbebc0303c22a2d5a61f122d01665797f1af78c4c11f335dd401bbdc4e167ca6', // 05/12: d8de86a + a4fa5f5 (#38)
  'src/lib/clarity/navegacionSegura.ts': 'f3a67ad0362e34a78e8a28e6373e786d70eaf16c0b7122c9e679b0bd10f4bb45', // bcee992, protección de fragmentos
  'src/lib/clarity/rutas.ts': 'db14fdfb1e17a0c189fac84a6650ad0a45580eeb8ef8b86b254a0f1023a7f891',
  'src/pages/ProductList.tsx': 'fe1823a7b4dc645d2be4bc7bd735faaf0a8115ca46e0d39016bfbeda13d7a496', // main 9d480f9, #59 (list-filters)
  // Categorías editoriales (30/11/2026).
  'src/components/home/CustomCategoriesSection.tsx': '1fe0d509ef34cf20cfe4ae11998ffac12fdf70584fdbfbfb66ca5c99ef4adba2',
  'src/lib/categoryLayouts.ts': '1c5ec31ac45f0e7529312068f0598261343db0d3257e2a5bedeaf400ee1909ba',
  'src/components/home/CategoryFeatureTile.tsx': '95f5e44341bebc6cb3e4f4ffbe21e9f37c2595e99318dad07a91c34dda0e2a63',
  'src/components/home/CategoryStripes.tsx': '6fd27cd67bb91ddb215368bc46bb71ec70cc00d142db0b1da2f7bf42972a32b3',
  'src/components/home/CategoryEditorial.tsx': 'e73841595850cfc72495ea9a219c62deff0866ef9994017765f4474397cc6a2a',
  // Categorías en Diseño › Categorías (30/11/2026): la sección fija suma Franjas y Editorial.
  'src/components/home/CategoriesSection.tsx': 'b234d97e17acb3acd72ea7862cf412e763cafcecf3fa1157c40076aa2527e938',
  'src/components/home/CategoriesFeatureSection.tsx': 'd37932f9a5744d295eac01398e201420c3f8dcbeb33a65a8ea4b43f72930d8e3',
  // De main (PR #38 Clarity V1 y PR #40 precio por variante), regularizados el 05/12/2026: cada archivo es su
  // versión aprobada más SÓLO los commits indicados (auditado blob por blob contra main 38e8be1).
  'src/lib/clarity/useDisponible.ts': '9711aefa23ff143ea8c11072afa6ae25179a7181ce252253d6dd259448162879', // a4fa5f5 (#38) + ef66fe0 (#43)
  'src/lib/clarity/primerPintado.ts': 'b864668ba7b84d0c75ba5f0b4d936eaf5a99f0df1d1d987371be06ed9b58b83f', // nuevo en ef66fe0 (#43)
  'src/components/home/OutfitsSection.tsx': 'f0d62d4aedce15561283e09ed9b8927f1237fd4bf26be3c20444a576709d5eb5', // 6feaeac + c9e7c8c (#40)
  'src/lib/cartCashRecovery.ts': 'd9c9b6b268e9e0719a719330659d8f60bdbb0955abeb51612644723e82f9ae92', // 6feaeac + c9e7c8c (#40)
  'src/lib/complementarios.ts': 'c7ce2d8c2b4ed39e2372756fe612ae5aa927749d91aeb6e7a07c5b284be22d81', // 6feaeac + c9e7c8c (#40); main 9d480f9, #51 (controles-grupo-b #51)
  'src/lib/sizePrice.ts': 'f32832756a066e524d3e2b30fb3eceae8a499d359617aa02b1b864932233728f', // 6feaeac + c9e7c8c (#40)
  'src/lib/tierPurchase.ts': 'bcb80901a14828dc233ef4ab332ea4ecdc1e767ced9725d496da6e0c30ac4513', // 6feaeac + c9e7c8c (#40)
  // VIS-02 F2 a F2.2, lector de copias livianas de fotos con la bandera VITE_IMG_VARIANTS apagada por omisión
  // (aprobado por Agus el 05/12/2026). Apagada, cada vista es idéntica a lo publicado (f2-validacion: 32 de 32 y
  // checkout 6 de 6). Los que ya estaban arriba (categorías, ProductList, StoreProvider, Checkout) se actualizaron
  // ahí. OrderBumpOffer y StoreProvider llevan además el contenido de main al 38e8be1.
  // combos (11/12/2026, sujeto a revisión de Agus) + LEG-6 (aprobado por Agus el 08/12/2026), unidos al integrar main en integ/leg-tienda
  // el 13/12/2026: la leyenda de LEG-6 queda arriba del renglón de combos. Combinación APROBADA por Agus el 14/12/2026 (huella exacta de b189602).
  // Antes: LEG-6 sola fd3ed92a…; combos sola dbf64e23….
  'src/components/CartDrawer.tsx': '3bb2c86eb51363872dee885ff9714b9caa50cb9135b1dc4fe0a7f56017ed88a5',
  'src/components/ComplementaryBlock.tsx': 'c5691641c9a429878d2d299709c81e9b94d62fcfb66b874424eb4cfd638be284',
  'src/components/FotoMiniatura.tsx': 'cfe71c43934fc77d055a08cf60075ee3f5838767bc5bc0659e077a3c44fba4a3',
  'src/components/OrderBumpOffer.tsx': '74b49c06cc52b39caa8d358ae56b57c5be42c4463ee7cdd03b6ba4408c299a5b',
  'src/components/OtherColorsBlock.tsx': '576cf6a852f4e74763e3b9aee17d92cb7342582db8a92cee12608e50400abc8b',
  'src/components/OutfitForProductBlock.tsx': '829328fdc452bc81ad548c2820e50223128ba98973a55da4ce4f4a0f48f6d47c',
  'src/components/ProductCard.tsx': 'cdad2693a483daf83cd06af9f35991e74a23aa49d0c36fa65775bb2f88c1b4e2',
  'src/components/ProductGallery.tsx': '5b1107f9b3e53c15b84539ec9efff3d19a362cefdfe0eab5ffed066c9a97c958', // main 9d480f9, #48 #49 (foto-contrato)
  'src/components/ProductGrid.tsx': '24205e2c8c708ef963df46d8ad56ecf33e0c664c108a2c713ab1da8c82135c31',
  'src/components/RecommendedProducts.tsx': '12c64bad1df173226be8f0eaba1e37b95b294a30b47955d80c0327687ff64a9a',
  'src/components/RelatedProducts.tsx': 'a9b35981473698a8407cc17028179006bdfb7746a65ec528b2b63a81bfe97b62',
  'src/components/StoreImage.tsx': 'ffb6099e07d431296c2def27c81bd67ede32e325c3972339973a9bd0654f4a61', // main 9d480f9, #48 (foto-contrato)
  'src/components/home/ProductsSection.tsx': '66c2103a45ba5f75e415f05752823e33e3104bc4c97e21d158685df314aa7e05',
  'src/components/home/customSectionNode.tsx': '532e22ef5a0760c7efadbaea0b1bba73ccfb859ad82eaf91fd50de894d378b0b', // main 9d480f9, #52 #56 (controles-grupo-b #52/#55; controles-grupo-b #56)
  // VIS-02 AUTOMÁTICO (12/12/2026): contrato revisión 3 (product-images y la marca cede el ancho que declara el
  // índice); las fotos con marca también esperan el índice. Pruebas: test:foto-contrato.
  'src/hooks/useFotoResuelta.ts': '95c7573eaf681810f85d28c966fc5dc641be13e9ba8625db2911f3cf3e59c02b',
  'src/lib/fotoBandera.ts': '2c0850c79629a590d3e099b08c1b580d5c01e6f8d5dadea0db986821f089af3f',
  'src/lib/fotoContrato.ts': '1683739c64fec77258a64f17e33a56f44accc6fcd7d34ccd88172196ce781369',
  'src/lib/fotoIndice.ts': '3458b42d7e94351b19ed3f55341dab631197fac787f8a7746ba23005d7dd1320',
  'src/lib/fotoTamanos.ts': 'dc31380e53019c30dd33b3974777b7b7413079e3a01a403641b76cd0e833f940',
  // combos (11/12/2026, sujeto a revisión de Agus): +8/−2, lo mismo que CartDrawer en la página del carrito.
  // Antes ca69a9ba…9acdab.
  'src/pages/Cart.tsx': '07bfb99aeb6bad21917131eaeedc82f8a3295f1f56968d79d6b083ff3d46e117', // da8cbb4: #65 (catalog-store)
  'src/pages/CategoriesIndex.tsx': '9aa5a2627d0114380327076c4241bee6c90d1b2f9d56f69d12e7e45982dc6bf7',
  // combos · Combos de productos (11/12/2026). Registro pedido por Agus, SUJETO A SU REVISIÓN (no aprobado
  // todavía); detalle por archivo en docs/combos/GUARDA-TEMPLATE-FIN0.md. Los cuatro que ya estaban en la
  // lista (App, CartDrawer, Cart, ProductDetail) se actualizaron en su lugar.
  // combos · Classic que no había cambiado desde la base de la guarda (idénticos a 6feaeac hasta la rama):
  'src/hooks/useCartCoupon.ts': '0991fce1f24a3431b27ff1ebd7ced0e92ce77d77c3d657d7dc2ebc8b598295e8', // +28/−12: suma los combos después de las promos; sin combos devuelve las mismas líneas (noCombos)
  'src/lib/cart.ts': 'ad5118405967fc1ae5cbc42097b4bdf023f460492989562cc21772bd426e0c98', // +21: groupCartItems junta los tramos de un combo en una fila; sin `combo` no entra; main 9d480f9, #61 (cart-pricing)
  // combos · archivos nuevos. Livianos, van en la carga inicial y no hacen cuentas:
  'src/context/CombosContext.tsx': '753873e9b70280e15366d2ce94f1dbb86584f9b00cd972b69cd77fd6453cef94', // una lectura; el motor se pide sólo si vino algún combo
  'src/lib/comboLines.ts': '747fe3d620a4462d25962c645c308b32b6b4cd6bde1161f25429eb00afa321de', // lee lo que el motor dejó en cada línea; noCombos()
  'src/lib/cartComboRows.ts': '379bbcbf046101e39f39e35c099acada64e09ccaff670678f5046908fe3c44b0', // nombre del combo y tachado por fila (presentación)
  'src/components/combo/ComboProductHint.tsx': '2223c3b55b407b15e87cdbaa3e073b3e155a3e67d0ec53faa071f0420f4c8d57', // cartel de la ficha
  'src/components/combo/ComboCartSuggestions.tsx': '8f513c8dbb6b7aa57a5f7e86f7a6fb9dcba1e6950b8145f9b6aee14446c9d25e', // sugerencias (en diferido) y renglón «Combos»
  // combos · archivos nuevos que se descargan aparte, sólo con combos vigentes:
  'src/lib/cartCombos.ts': 'd4fea8498c1b3a511bf1b07f4b4b5bb5b889dd22bc769a5df8220ad9b0e7ee09', // capa del carrito sobre el motor
  'src/lib/comboPromotions.mjs': 'e96554ef81710564e498ee9080c68ad5a3e37c251d8ec23605f71159b695d292', // motor, espejo byte a byte del ERP (check-combo-engine-mirror)
  'src/lib/comboPromotions.d.mts': '1f4b8e2ca29343a795b035b41f9dadcb2766f4a08014e1985a2ff6d8b937fe6c', // tipos del motor (espejo)
  'src/lib/comboTexts.mjs': '2a542ab0259451f645b09ca4a3bafefd1ab8b0d93e904d53483fa667b38d642c', // textos de combos (espejo)
  'src/lib/comboTexts.d.mts': '1c1556fd9a7d232c437722c0df105e5cb5eb7cb5ea0c99814e4e897ad6789453', // tipos de los textos (espejo)
  'src/lib/comboPick.ts': '3fd2f966178d15b3b25903ba8fc6f68e9cb9309975a222ad18409280729884ae', // qué prendas completan un grupo, con stock real
  'src/components/combo/ComboSuggestionList.tsx': '5cae89ab0b42d8f29887684e1cfbffd2665242dd72789383a568a28ed10477e1', // lista de combos a completar; main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/components/combo/ComboGroupPicker.tsx': '493ad3b12db14e592dc68cee8d2464ec5909ba0e84222d99c8ffd3d1e439a840', // selector de producto, color y talle; main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d) · da8cbb4: #64 (purchase-options)
  'src/pages/ComboPage.tsx': '238f026e5bdd358990bcd32ae3be553181fad35bbe738599f5c102dc3b9f5ddc', // /combo/:slug; main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d) · da8cbb4: #64 (purchase-options)
  // LEG A1 (aprobado por Agus el 06/12/2026): datos del comprador en el navegador sólo
  // con «Recordar mis datos» (casilla desmarcada), copia de la pestaña para la compra en
  // curso y limpieza del formato anterior. Checkout = main d2ba6e9 + la casilla y el
  // guardado condicionado (antes 06f2fc5c…cb47625); CartContext = + limpieza diferida.
  // Revisión de Agus (06/12): datos viejos sólo con compra en curso comprobable, vencidos
  // fuera, visitar no renueva. Pruebas: test:datos-recordados (12/12), e2e/leg-a1 (90/90).
  'src/pages/Checkout.tsx': '581c9370ecf2b986b4fc194d40347e61a5954767dd2f010ca51ae51212c2b2ef', // A1 + una línea de B1 (enlaces legales) + LEG-6, unido a combos de main (14e63d2) el 13/12; revisado 14/12: el diff main → integrada es sólo LEG. Antes 21f1aeeb…. Combinación APROBADA por Agus el 14/12/2026 (huella exacta de b189602)
  'src/pages/Checkout.tsx': '60d9947c6c60ec97c0017e253b7b8a7742186b17ec1b583f21c828426240e668', // main 9d480f9, #51 #60 (controles-grupo-b #51; cart-combos, combo-engine) · da8cbb4: #66 #67 (online-cash, pay-methods)
  'src/context/CartContext.tsx': '174e8d650d7b815c2f79222a9f17699a3e66ced77a01d69b2b7851d4e901ab0e',
  'src/components/RecordarDatos.tsx': '7afffb74363007a2ce970dfc2247c6723ca98aee1d7ffe31c38036b8f61e56f0',
  'src/lib/datosRecordados.ts': '957b8c475b6aa961217609c71d6b29f58d5acec8d8c35190ae2b8b8e224b6e5d',
  // R16-b (05/12/2026): única diferencia con la base, desempate .order('id') después
  // de created_at descendente (scripts/products-order.test.mjs). Aprobado por Agus.
  'src/hooks/useProducts.ts': 'e0338be91da93dbd1d79241b6b772156aa81d4d4d9f01f92e060ee1acc362bd6',
  // LEG B0 + B1 (autorizado por Agus el 07/12/2026, finalización integral de LEG): capa de
  // privacidad común (App monta <CapaPrivacidad>, la misma que las plantillas), pieza legal
  // del pie (<PieLegal>), rutas /legal/*, /arrepentimiento, /privacidad/solicitud y
  // /solicitudes/verificar, enlaces informativos del checkout (Checkout = A1 + una línea, sin
  // casillas) y RPC legales de lectura en la guarda. Todo detrás de VITE_LEG_TIENDA (apagado).
  // Incluye /baja (contrato LEG-4). Pruebas: test:legal (30/30), e2e/leg-b1 (321/321), e2e/leg-a1 (90/90).
  // App.tsx: B0+B1 (aprobado 08/12) unido al App.tsx de main (combos el 13/12; CatalogoFrescoEnCarrito de #65 el 14/12/2026).
  // Revisado el 14/12: el diff main → integrada es sólo lo de LEG aprobado el 08/12 (CapaPrivacidad en lugar de
  // ClarityLoader + AvisoPrivacidad, y rutasLegales()). Antes 33a2df46… (13/12) y 0b46a891… (LEG sola).
  // Combinación APROBADA por Agus el 14/12/2026 (huella exacta de b189602).
  'src/App.tsx': 'eb78b67462d0b42a9c3524fa399a4d1008ca7c7273bf6e1a0ef839fb8b99f89e',
  'src/main.tsx': '520c2de2453bc4c1f4f8934b959187fe0170d0c49b7f60edde88df33d3c13bbe',
  'src/components/Footer.tsx': '59cb33f65ba6c1c2f86cdb492633594fcc9a5915605cf43186b3d1ea15639b7b',
  'src/lib/writeGuard.ts': 'c42503bee3dab163998f999fa807a94903171228b0e087f7232f712890a5a77b',
  'src/components/legal/CapaPrivacidad.tsx': 'be63de6d5f426f1d571831f873aa42d24e5e2730cb9606cab4404da3a3fb6413',
  'src/components/legal/EnlacesLegalesCheckout.tsx': '79ab67ec8d769a3c312cbf6dedf4ba22a5f286f87662a899fbc04c5638d97d06',
  'src/components/legal/legal.css': '34ed8854238fabe5786dd843c1948b518a3e82c85146f641945ef405176041f5',
  'src/components/legal/PieLegal.tsx': '6df3e9ea93cd3d6a47be9eff8014ae2208a3e7fcd16296daf45af61a7e535106',
  'src/components/legal/PieLegalContenido.tsx': 'f1de20978cd1b6a17c66d4f20b84c72ac08efe667849e936379da22b95ebc9f4',
  'src/components/legal/rutasLegales.tsx': '92f53c25409039181971f84f19c6cf7b0642b413812a041ec0122865b7f6eb62',
  'src/lib/legal/bajas.ts': 'c4284887d51e75fec78881eb3551c87db101ecbcc7fe6655b0fd6dfaf1c55bfb',
  'src/lib/legal/bandera.ts': '2241f1881f445ec83fbef6d4211157d3dd00322f36762f2f29b7cde895999496',
  'src/lib/legal/consulta.ts': 'ae2058e3a7b83e7714fe13b0319b4733f4664210acc923d0362b42aca09e9982',
  'src/lib/legal/datos.ts': '8a0a93d6deb8dbcfaaa54b36f1f74cde3be33d9cc3e3a7712b08d89150d84436',
  'src/lib/legal/fuente.ts': 'bd529ad478f1cc66059ab4b50f75cbb241a7913664ecbebbf9115fa1c5468a99',
  'src/lib/legal/registroPie.ts': '8c9e343b8f726b26c6f079adcaed9a407864426eb109c6068ace569312c4d43b',
  'src/lib/legal/solicitudes.ts': 'e9bfcce4f5c3967d2d8a1e8b18aadea4aa71374a23c21df439f6dc9635b3230d',
  'src/lib/legal/tokenVerificacion.ts': '633e19350bde1a63d4ed8849d48548cd83fc6b1765fde2cc4a1d3673a6783f39',
  'src/pages/legal/Baja.tsx': '3e30956600b7939fe19baf20d06fe4612a9884dd11c27d45d54110a83e0df2b8',
  'src/pages/legal/comun.tsx': '2879323595be6d7236c99aeaf1b755323eee83ee9df084980b2ed1cd24110773',
  'src/pages/legal/DocumentoLegal.tsx': 'e2019cea419f834f35eab1fb16c1ab1a5fce307c2d5da05b04eb0acecf9c120a',
  'src/pages/legal/Solicitudes.tsx': '1f71d96a0d1eb571f8685d9e3acee82bc7a7cb0c0f8eab653fe6c119060cc844',
  // LEG B2 · gestor universal de consentimiento (trabajo autorizado por Agus, directiva del 08/12/2026;
  // la revisión de cada diferencia queda para el PR). Todo detrás de VITE_LEG_CONSENT (apagado): con la
  // llave apagada la tienda se comporta igual que B0 + B1 (e2e/leg-b2, paridad P9). Reemplaza los hashes
  // de arriba de los archivos que B2 vuelve a tocar (la última clave es la que vale):
  //  · Analytics, metaPixel, googleTag, tracking, serverEvents, attribution: cada emisor consulta
  //    lib/consent antes de emitir; con el gestor apagado o en sombra hacen lo de siempre.
  //  · clarity/consentimiento: lee los formatos 1 y 2 de pc_consent y no degrada el 2 (test:clarity 52/52).
  //  · clarity/rutas: los formularios legales quedan fuera de Clarity.
  //  · CapaPrivacidad, PieLegal, Footer, AvisoPrivacidadTarjeta: una sola capa (gestor o aviso de Clarity).
  //  · orders: una llamada aparte, después de crear el pedido (vínculo con el consentimiento); CheckoutResult
  //    la reintenta. main: inicia el consentimiento antes de la atribución. tokenVerificacion: acepta token y t.
  // Pruebas: test:consent (72/72), e2e/leg-b2 (454/454), test:clarity (52/52), test:legal (30/30).
  'src/components/Analytics.tsx': '694f49794099b03541f94e513780d665ec235531cc3a1d913b3f28601e3d2e36',
  'src/components/AvisoPrivacidadTarjeta.tsx': '4a93af7d531cea9fc7d0d58590ae8776f2e9f69dae5ae5169c0fbe00f8722451',
  'src/components/Footer.tsx': '2e922cc7bad690f1b9f939ae3df36d850a87ba5fe9cf65c79c45707b0f6f6ac6',
  'src/components/consent/GestorConsentimiento.tsx': '9d4063282ba954e359abf7b218d9f61b9b3fd5a11d78764006b248f0a0f4650b',
  'src/components/consent/GestorConsentimientoPanel.tsx': 'd816a25a59828052171e94c17a3aff9f0d7944bd404f4e48891fb73c49eb4401',
  'src/components/consent/textos.ts': '4cf9fecd9a6b439fb18d0761b5a7d222cd44739716022c1d6aad1ac23e2ec2e6',
  'src/components/legal/CapaPrivacidad.tsx': '88a6ea911fffb9972e97c46b439df84582d5fb037fc30d90c39ce49bc9258594',
  'src/components/legal/PieLegal.tsx': '7cf450f3b6662b9a57d2c5b5cbce3744d9ac4ad59ccd9b8abb4a0010f3eecb4a',
  'src/lib/attribution.ts': '0505e9e15f3b162db2b3eea23e024b73f3e2a98db1aad12726dcd395deb5b334',
  'src/lib/clarity/consentimiento.ts': 'cee446447043b03cf38abe308ef00e5f22473ac5de2841a578824079ce3c1bf0',
  'src/lib/clarity/rutas.ts': '12f4321147e01db2a9af7e4568dc0a46c6e93b438b38541f3f0453abd23b47f1',
  'src/lib/consent/bandera.ts': '024b5ee70994d44f95f67a9f3ed6550eed75b10a0bba2e05ce6077e2a7d0b614',
  'src/lib/consent/estado.ts': '952109005a925ab73eecb66c18035b4ce5e76a0a4ae6b4ef7c50b10adb7baa03',
  'src/lib/consent/limpieza.ts': 'cc250c16d04a3c8c782f38119fe85526a8fa3e019d77e79dfee8e598ee33dc35',
  'src/lib/googleTag.ts': 'fbc5b62561362c7261239a0df9b53ace38ea113f7b2b20f78a11558ecaab7749',
  'src/lib/legal/tokenVerificacion.ts': '3280c3cf1818b51955f973ee6723eb0b483fbaab5ba7f2df66e8795e15778672',
  // LEG B2 · 21/12/2026. Sin pendiente de conversión al pagar sin permiso.
  'src/lib/metaPixel.ts': 'b33b62493095a974a237868fe949455a6e5aa6d01d1f004c1afaf27d1d3880ce',
  'src/lib/orders.ts': '4448e2779eb99f7457e24873d569c359634a07a22bc971a26c9dc3646fbbc313', // B2 + combos de main (14e63d2); revisado 14/12: el diff main → integrada es sólo la llamada de B2. Antes 85a6b6b1…. APROBADA por Agus el 14/12/2026 (huella exacta de b189602)
  'src/lib/serverEvents.ts': '2d783167e2a946c125c06e845785cfd0a733f959bfd2089068462301bfa2efd4',
  'src/lib/tracking.ts': '1fefe61b459ab5073f4cafa6378c4ba14acdae40c2fe70e753b93139e4c4026e',
  'src/main.tsx': 'c165ac69be9316518fdce3a4c94ec94de72611b8c0b85d4d4a917b388ba589e2',
  'src/pages/CheckoutResult.tsx': '10ba7164bcb759c7fad4e4222debb8a43ed9ffa213b0e90924b6b860ca7792dd',
  // fin LEG B2
  // LEG-6 (07/12/2026), aprobado por Agus el 08/12/2026: leyenda del precio sin impuestos,
  // CFT/TEA junto a las cuotas y casilla aparte de novedades. Todo detrás de VITE_LEG_COMERCIAL (apagada) y
  // del interruptor del servidor: apagado, el marcado es idéntico a main (e2e/leg-6: 16 comparaciones contra
  // una copia limpia de main). Los archivos que ya estaban arriba (CartDrawer, NewsletterPopup, PriceStack,
  // Checkout) llevan su huella actualizada ahí. Pruebas: test:leg-comercial 15/15, e2e/leg-6 92/92.
  'src/components/home/NewsletterSection.tsx': '6b185b73e6bc8b0d617e41801b66fe2449ef7fc9ac960ec448ea3bc3f93d5e18',
  'src/components/LegComercial.tsx': 'd66a7699bd46985e9bb60ba709173d5aa095d23d48c63a5eeacbedb479e1aa81',
  'src/hooks/useLegComercial.ts': 'b4c0ddb6198216c0c00f6a8bb9b722a6dfc7b373e8ab236de1607cf4c7144969',
  'src/lib/legComercial.ts': '7d5d223f126a9e038cae454a27c3282a1f6ff8a090945a97ca9906c2f0a92fac',
  // Integración LEG (integ/leg-tienda, 08/12/2026), aprobado por Agus el 08/12/2026: lo que cambia al
  // juntar B0 + B1, B2 y LEG-6. Reemplaza las huellas de arriba de los archivos que vuelve a tocar:
  //  · hostTienda (nuevo): una sola definición del host que se manda a las RPC legales; fuente, consent/estado
  //    y legComercial la usan (LEG-6 mandaba hostname; ahora las tres etapas mandan lo mismo).
  //  · writeGuard: en una vista previa se pueden LEER leg_comercial_tienda y leg_consent_config; registrar la
  //    aceptación de novedades, la elección de consentimiento y su vínculo con un pedido siguen cortados.
  //  · GestorConsentimientoPanel: si el build no trae Clarity, el aviso no espera 2,5 s su respuesta (medido:
  //    el aviso era el elemento más grande de la pantalla y llegaba a los 3,7 s). Con Clarity en el build, igual que antes.
  //    Segunda vuelta: el aviso entra transparente un cuadro (como el resto de la tienda), así el navegador
  //    no lo puede tomar como el elemento más grande de la página (LCP). El corte de emisiones no depende de él.
  //  · legComercial (tercera vuelta): copia de la respuesta por host en sessionStorage, sólo con la llave prendida.
  //    Tercera vuelta: la leyenda llegaba con la tienda ya pintada y empujaba 48 px (CLS 0,007 en la ficha);
  //    con la copia sale en el primer cuadro desde la segunda página. La lectura diferida no cambia.
  // Pruebas: test:leg-contratos (4/4 con LEG_ERP_DIR), test:legal, test:consent, test:leg-comercial, e2e/leg-integ.
  'src/lib/hostTienda.ts': '3768962dd8fbee3eef848d4863d2fecb21a23e8d98151a661cd004f9d9311f76',
  'src/lib/legal/fuente.ts': '3bf970214f225a151d245d747c665d671f8f541f099362453638132507966a50',
  'src/lib/consent/estado.ts': '2fcc983148d73d09fde6c0a908e6266a539780564a9cb20fa0d1821a7bbec2fb',
  'src/lib/legComercial.ts': '83e328896302020af5985a8d361686fa601b8097852d9fc1eec70850e6e540e9',
  'src/lib/writeGuard.ts': 'bb06bc243cc19a925294c0cb5b5215f2a0da8fcf54f432e26af00ef3cacdb4ae',
  'src/components/consent/GestorConsentimientoPanel.tsx': '84a8bfcff89b8a1181fa24f7c6eedf9a961a04fcbfce171d72e1aff2a0301e50',
  // fin integración LEG
  'src/hooks/useProducts.ts': '0c7e24677d2de0e77aaf38507560a2022bab3f8599aff5588e8dcd4009c68579', // main 9d480f9, #53 (controles-grupo-b #53) · da8cbb4: #65 (catalog-store)
  // VIS-03 · fin0 grupo A (aprobado por Agus 14/12): archivos que main 9d480f9 cambió por PR con
  // pruebas propias (#48 #49 #59 #61 #62), sin commits directos ni merges con contenido propio y
  // con la rama idéntica a main. Evidencia: scripts/vis03a/piloto/huellas/.
  'src/components/CouponPdpLine.tsx': '892f458a780d24d7366c8c1a21d5e53a076f807cbc81711dc01540e2bff14397', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/components/combo/ComboSheet.tsx': 'b2641bc0467638df3abe3e264dfca9db4cd74d014c973c99079ff5e902276c3a', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d) · da8cbb4: #64 (purchase-options)
  'src/components/combo/useComboLine.ts': '4f06209b3ee0af5b4188c6b2f210b6d95104616ff8775cf9f8a603396fbac3e4', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/components/purchase/ComboRows.tsx': 'b7c409df80124578083c53f7b8937b5e48acd04f093fcfc6b6d8b52e9aa810bf', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/components/purchase/PurchaseOptions.tsx': 'ac024fc0539b61e1a9f234e9514017a4221d5f75670e08e8fc0b5635420db1f4', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d) · da8cbb4: #64 (purchase-options)
  'src/hooks/useCartPromos.ts': '0fd2630625009c097c3f904cf5f1830c86537673d035cb310d1fe421ddbc3b61', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/hooks/usePurchaseOptions.ts': '49db647469a1020214be4376423acae25c5af5e4799e1ed539c0eb2cdc4f4bd7', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/lib/comboPurchase.ts': '77d45f71b1357bfb88b533043666433ac983be77795b284d01a6c7530ac16612', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d) · da8cbb4: #64 #66 (purchase-options, online-cash)
  'src/lib/couponPreview.ts': 'd34f48ba3996b053c7da91dcc6d25b681b370a781f49943b72d450dea42806d9', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/lib/listFilters.ts': '59d613133d836e1e2f281df8d5651e984b8e1e5ae1910f16d85115eb5b070ba6', // main 9d480f9, #59 (list-filters)
  'src/lib/promotions.ts': 'd262e880661b1ceff134167188628e90d577184d3ba78f25e8aa99568bdef728', // main 9d480f9, #61 (cart-pricing)
  'src/lib/purchaseOptions.ts': 'f49064e81f3287d49f6344b3a3753271a2f75a4b70382ba753df91c197538fbe', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  'src/lib/qtyPromoLines.ts': '51047c068fd5891653800b429d2db447aac91395118e35834b18497980181dc0', // main 9d480f9, #62 (purchase-options, cart-combos, classic-fix-01-c/d)
  // VIS-03 · fin0 grupo B (aprobado por Agus 14/12 tras revisión): archivos de los PR #50–#58, que
  // no trajeron pruebas propias. Diff revisado archivo por archivo y controles específicos en
  // scripts/vis03a/piloto/huellas/controles-grupo-b.test.mjs (10/10). Sin cambios injustificados.
  'src/components/header/useHeaderNav.ts': '753877aa223b5ab21e27cde10d404ca9fe06e1ebf76f5515deae4203b693568d', // main 9d480f9, #53 (controles-grupo-b #53)
  'src/components/home/ChristmasSnow.tsx': '620568ab0b92c929922cf257cb2d42d77e04f129efd544132909fc18f3ddfdd9', // main 9d480f9, #56 #58 (controles-grupo-b #56; controles-grupo-b #56-58)
  // Pedido de Agus 25/12/2026: el destacado minorista se compra en el inicio (color, talle y carrito),
  // con las piezas de la ficha. Prueba: e2e/destacado/compra.mjs. Antes fb271be8….
  'src/components/home/FeaturedRetailPanel.tsx': 'b74e7f062de8df1b3a645082c90ee589bb3a53fe0e9ae912550b30960d41c04e', // nuevo
  'src/components/home/CustomFeaturedProductSection.tsx': 'fa4ecc8d4ce70d361a06bb1facc49225e3f254c633bd7ebb8f7a204f54df7565', // main 9d480f9, #52 #55 (controles-grupo-b #52/#55)
  'src/components/home/christmasSnow.css': '67d2a02dd34062e25827d72c3d7989cf93bede37133ce2ff1325f19386a4e5ae', // main 9d480f9, #56 #57 #58 (controles-grupo-b #56; controles-grupo-b #56-58)
  'src/context/WholesalePricingContext.tsx': '4358d1eebf4be99714502fcef99c59d391aff51c6d7a824c52c5cb7fa9a4961a', // main 9d480f9, #51 (controles-grupo-b #51)
  'src/lib/christmasSnow.ts': 'e60da9419ad01a836c8b1e0c1a5b60ca33fb647492c9eb9ae61999ca5f033155', // main 9d480f9, #56 (controles-grupo-b #56)
  'src/lib/orders.ts': 'fd1827b46994dfd6056b8cab1cac1ba175eac4d6d1c75de5e0d59ca5d271ea5f', // main 9d480f9, #51 #60 (controles-grupo-b #51; cart-combos, combo-engine)
  'src/lib/packs.ts': 'bafe1481c11eb78322b30f0aa2b3e2c0697c534c66302cc6fcec980859ff54ac', // main 9d480f9, #51 #54 (controles-grupo-b #51; controles-grupo-b #54)
  'src/lib/productFilter.ts': 'f9c175a28bad5318dc6272ac1d76c3cd075c23bbb03cd3ba025bd56f84fa414d', // main 9d480f9, #53 (controles-grupo-b #53)
  // VIS-03 · H9 (aprobado por Agus 14/12, parche 08): las huellas de App.tsx, StoreProvider.tsx,
  // storeConfig.ts y types.ts (arriba, nota «H9») incluyen la conexión de Mostrador detrás de
  // VITE_TEMPLATE_APPS. Con el interruptor apagado el build no la contiene.
  // LEG + main ef9c901 (#66 contado online, #67 ocultar transferencia, #68 Mostrador), integrado el
  // 15/12/2026 en integ/leg-tienda (0f10050). Va al final: estas claves pisan las de arriba.
  // Revisado: el diff main → integrada de los tres archivos es sólo LEG (ya aprobado).
  //  · App.tsx: B0 + B1 (CapaPrivacidad en lugar de ClarityLoader + AvisoPrivacidad, rutasLegales())
  //    sobre el App de main con la conexión H9. APROBADA por Agus el 15/12/2026.
  //  · Checkout.tsx: A1 + B1 + LEG-6 sobre el Checkout de main con #66 y #67. APROBADA por Agus el 15/12/2026.
  //  · orders.ts: la misma huella que Agus aprobó el 14/12 (b189602); main no lo cambió después.
  'src/App.tsx': 'b1d3869844fa40ea8f46c94ba29848c1e1aa521c0f92a506ad3a86f5e64d2f7d',
  'src/pages/Checkout.tsx': 'f50545cb77dc124313eb2f1ed4b5c3add9ec210399c24b79cc91ac617de1eb6c',
  'src/lib/orders.ts': '4448e2779eb99f7457e24873d569c359634a07a22bc971a26c9dc3646fbbc313',
  // LEG en Mostrador (15/12/2026, decisión de Agus: integrar LEG en Mostrador en este PR): la única
  // diferencia es la variante 'mostrador' en el tipo PlantillaPie. PENDIENTE de OK de Agus.
  'src/components/legal/PieLegal.tsx': 'fa2a59a0cfd34f1451f54dbc7815700f230f2055bf8cc57a04f367fc22b1368f',
  // VIS-03 · L2 (15/12/2026, rama feat/mostrador-v2-lanzamiento): la vista previa del diseñador
  // reconoce las plantillas del catálogo nuevo y la guarda de escrituras las cubre. Todo detrás de
  // VITE_TEMPLATE_APPS: el build apagado es idéntico al de main (C8 en main y en la rama).
  // Pruebas: test:templates (L2), C16 RG-7, C3.1. APROBADOS por Agus el 15/12/2026, con la condición
  // verificada de que no cambian el comportamiento habitual de Classic.
  'src/lib/templatePreview.ts': '340093ca32c2ea66f3e7c466dc0544693d3fbe924b28f6f94a619360c8f19910',
  'src/lib/templatePreviewGuard.ts': 'ba591a3c14941947daf9b2ecd35d5dbf9494fa4294165233e2ed04ec2d1aad60',
  // STOREFRONT-PERF-01 etapa 1 (16/12/2026, rama feat/storefront-perf-01, base main 78bb179). Sólo
  // rendimiento: pedido temprano de la tienda (StoreProvider + lib/tiendaTemprana, nuevo), precarga
  // del chunk de la página de entrada (App.tsx) y fade del gate desde opacidad 0,01 en vez de 0
  // (FirstPaintContext, para que Chrome mida el LCP). Mismo texto visible, mismas lecturas, sin
  // errores ni parpadeos, medido en vivo (docs/perf/GUARDAS-STOREFRONT-PERF-01.md). App.tsx parte de
  // b1d38698… y StoreProvider de 065c998f…, las dos aprobadas arriba; estas entradas las reemplazan.
  // APROBADO por Agus el 16/12/2026, sólo estos 4 archivos (ComboGroupPicker.tsx sigue en su frente).
  'src/App.tsx': '381ca5788146d7feca56c6f69d54931b526d3a08999ded3e12e432dfd6e284c9',
  'src/context/FirstPaintContext.tsx': 'f9f8cd76c61f96500a4df82bee1b2bb56ec0a59343938d6945e5b67af04d77e2',
  'src/context/StoreProvider.tsx': 'c7116beba5258fee5d52d0240e1f702452930c36a4dded6c1a1886617e1a85af',
  'src/lib/tiendaTemprana.ts': 'd28124dd50be0c9eb137660e8476ce064580795c201d4dea3fb8b5d5badc40e0',
  // Integración local 20/12/2026. SHA-256 LF individuales revisados contra
  // 6feaeac, su última aprobación efectiva y main 79b5b60. Ver informe de cierre.
  // Selector y disponibilidad de la variante, sin cambios de precio (a6a67c3).
  // Aprobaciones individuales 21/12/2026 · main 520faf4 · #79 y #78.
  'src/components/combo/ComboGroupPicker.tsx': '039304fb096486cc00e973cbc9fa75e361b30804d0b1ea70fe4c6f2a8c7a9565',
  'src/components/PriceHierarchy.tsx': '157d9b4c603d83764ddc11a1da866fd2ae32685114e388265da6b051b8d72ce1',
  'src/components/combo/ComboSheet.tsx': 'a955f5bd3c7898e01ccf8b50b890939bd0ec0d6497e73c2fec6be7621b0b863c',
  'src/pages/ComboPage.tsx': '7bdea9448d14d5355872e98f4a8e426cf312aa438a195427bbc2e8b350c70b66',
  // Montaje autorizado y presentación del diseño.
  'src/App.tsx': 'd843be7b79e7f254eaf7335c80547c64b63fd1fcb064e2059404b278e2257f78',
  'src/components/Hero.tsx': 'b7929af48aca012b333a6d79c54848f6a239731987d2fe1defc804216b55c8bb',
  'src/components/PreviewSection.tsx': 'e418c3c1d04bc165467d01c7d877d2294814692cf365d108b2612d9317cd8b26',
  'src/components/header/useHeaderNav.ts': 'e2636c1dbe277127b55d35c34c4e6a51bc4ea70d65b456c1d40d5d317be642b3',
  'src/components/home/CustomProductsSection.tsx': '12d98cdc30b892387b9d2c3e3e577282708dc19ff508ba25a21ea818bd4ef369',
  'src/context/StoreProvider.tsx': '68b75a912641d8f2c805a42eb8e7f7aedb3b3c68bd91d5a12bdf16290dce533d',
  'src/hooks/useBanners.ts': 'eba3fb47a566da369ee5cfa5a29fa797fee0b4af0b06e4c70448e50b7fada7d9',
  'src/hooks/useCategories.ts': 'b18691e74bac50377ae1ec35b45dad16c8ed374328d1cc7eb1cfde180eeab107',
  'src/hooks/useCustomSections.ts': '5e09061208b81f1a9700b04b0463784d603cfcd5080590178e4c3820b486900b',
  // Aislamiento de comparación y guardas de lectura.
  'src/context/CartContext.tsx': '869bed91dbf746000f8dfdef0f3abfef44306ee8a48772671cbd1d7aa27d7f3c',
  'src/context/CouponContext.tsx': '4be29c06dbfb31ef8a7035d0b255815d92cf3b87dff3588d377f437139fe7f55',
  'src/lib/datosRecordados.ts': '67fa10ad81ee171bf759551be2faca574f7ea679f2fe2b16efd1396639edafc8',
  'src/lib/previewChannel.ts': '3f89a68a970044d0f5ee2df4f301ef6fc546b9d48087d75b3004224511bcbea3',
  'src/lib/templatePreviewGuard.ts': '516efdd768f9ec46de84d0710ca09e52e7b01e00ef1dd2258b5943920c8175d7',
  'src/lib/writeGuard.ts': '7f6349bff361f644eb2886205e1a3dadaef48a870e80dd89d69424d76b6bbe46',
  // LEG y Clarity, bcee992. Se incorporan al control el aviso y las protecciones de vista previa.
  'src/components/consent/AvisoClarity.tsx': '2b698879c94f3aeb786434f9052dbd50466282ecbbb5c392f6721596f0cc3ad3',
  'src/lib/legPreviewGuard.ts': 'e6ba6a507fe98d81d5a709433b7834bdf1698d0e0d3fd67990afd3f15faead4c',
  'src/lib/previewMode.ts': '03e676cef2937e98310808f2585950188065cdfed3e9f92f7e683842f9e05f20',
  // LEG · 21/12/2026. Autorización individual del titular sobre 5be3033 frente a 520faf4.
  // Sólo estas ocho rutas. No incluye las diferencias de combos y precios de main.
  'src/components/Footer.tsx': 'b9540f37c0b1b404408d1657ad3aa9589ee4eb7254280a4a532aef956e1ec0df',
  'src/components/legal/PieLegalContenido.tsx': '2fbc5e6c01df5ea6ab664071aec4382eab739b09720ef4478b63e7cbeef4ef4d',
  'src/context/FirstPaintContext.tsx': '4e3a20c97edc6a33e22e2ead8dccfa87e4f390a4a3dcccd57677e5fd052fa020',
  'src/lib/legal/bandera.ts': '30b2e09bd1d2c59833edc14d53ce2b6c370dfe4803987f1ac8e13b399255f347',
  'src/lib/legal/datos.ts': '5d6077fa00b42dddce16e7de7a9ed4ded36683b593d4cbc235eb582445b9417e',
  'src/lib/legal/fuente.ts': '8e312fff48f369d1d2914b2eb2c7c9aca553116451ff3717fea404443a0ac9ce',
  'src/pages/legal/DocumentoLegal.tsx': '5e49b151d095ca80d5ef38d8bc92a2a687835baa5436080bbc72cafe7d96a007',
  'src/pages/legal/Solicitudes.tsx': '0928823537bc0acbbbb49b394d3024d751c680d1d5896a6d2af43af08bfa35fc',
  // Pedido de Agus 30/12/2026: volanta del destacado con estilo propio (texto de color, letras, barrido,
  // cinta) y etiquetas de las tarjetas arriba del nombre. Sin elegir nada, el marcado es el de siempre.
  // Prueba: e2e/destacado/etiqueta.mjs. APROBADAS por Agus el 30/12/2026.
  'src/components/ProductCard.tsx': 'b266217f3d277b8c3a16356731261f28a87e612896e62542dde97ab9f84ed2a8',
  'src/components/home/CustomFeaturedProductSection.tsx': '354eeb67ed5af27d326ab39169ca32d4c4ce1401d9ffa100a031b8d9835b9413',
  'src/components/home/FeaturedLabel.tsx': 'dfff3a491dccc179f3a57e21edbf16d4c90e5b7b8d5bd36601601b779db0a007',
  'src/components/home/featuredLabel.css': 'c42191a63e10006ea6b461434c803817e251e25b7e94f859c234fa6dcb0fa5c1',
  'src/hooks/useProductBadges.tsx': '4b67bb012ac7b5ec9b55ec9894c5c88212eab7cd6c4b433b93bb0bc9bf47a34b',
  'src/lib/storeConfig.ts': 'b346a214a58fb7941ec66d564ff7d2aecea07f57ca4ad3d8cc09ba380b2ffc21',
  'src/lib/types.ts': '043653b0a9a50b306d4a6c407524ad36b40787a2e2c360be473c923aaae9241f',
  // Pedido de Agus 30/12/2026: ocultar en el producto las cantidades y los combos; el carrito descuenta
  // igual. Prendido por defecto. Prueba: e2e/destacado/ocultar.mjs. HUELLAS APROBADAS por Agus el 30/12/2026.
  'src/components/combo/ComboProductHint.tsx': '3a19172e4165e5ee626f717f0345eb6efcc213bcb0540ed99a0da1e063620cec',
  'src/context/PromotionsContext.tsx': 'a2fe79f1d91f973a0fe0de9ae581b7a8914cf9eb82e4641cda83bb6f6d5e1763',
  'src/hooks/usePurchaseOptions.ts': 'a813aafc06e217693ee7964663b423d0efe16bff1958a442eb4dfda89e316454',
  'src/lib/storeConfig.ts': '01d37762c0d08c395a5a63747cd769b9e4065795a3d25aaa0db779f4792c272e',
  'src/lib/types.ts': 'b596464527f67c6de44f3f99346c66a98d948bc442f558d9c8534fc0df025dcf',
};
const contentHash = (file) =>
  createHash('sha256').update(readFileSync(resolve(repoRoot, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex');

test('Classic no cambia: componentes, páginas, lib y contextos intactos', () => {
  // La referencia opcional es adicional. Nunca sustituye la histórica.
  const bases = new Set(['6feaeac', process.env.FIN0_BASE].filter(Boolean));
  const paths = ['src/components', 'src/pages', 'src/lib', 'src/context', 'src/hooks', 'src/App.tsx', 'src/main.tsx'];
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
  // También detectar una reversión al contenido histórico de un archivo aprobado.
  const files = new Set(Object.keys(CLASSIC_APPROVED));
  for (const base of bases) {
    assert.ok(!base.startsWith('-'), 'referencia Git inválida');
    const changed = git('diff', '--name-only', base, '--', ...paths);
    for (const f of changed.split('\n').filter(Boolean)) files.add(f);
  }
  const untracked = git('ls-files', '--others', '--exclude-standard', '--', ...paths);
  for (const f of untracked.split('\n').filter(Boolean)) files.add(f);
  const notApproved = [...files].filter((f) => !(Object.hasOwn(CLASSIC_APPROVED, f) && contentHash(f) === CLASSIC_APPROVED[f]));
  assert.equal(notApproved.join('\n'), '', `archivos de Classic cambiados desde ${[...bases].join(', ')} (fuera de lo aprobado o con otro contenido):\n${notApproved.join('\n')}`);
});
