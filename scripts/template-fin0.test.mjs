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
 */
const CLASSIC_APPROVED = {
  'src/lib/storeConfig.ts': 'f1fc7f3f90713c9e371c964aacc582a1ba954bed2c7cf0a925c96de7d8e86879',
  'src/components/Hero.tsx': 'a0dd94666e6f7d4900030cbfeee0e97ed15d36112a648968ab8ee80cf727e473',
  'src/components/SectionLink.tsx': '7156247cbb512108b7f8bee531d1fbf2a01128d3a978e4f1cee12c4eefb3caa9',
  'src/components/home/CustomBannerSection.tsx': '4357b7d78ea851ab71ae59108db26171ba8e515dd8acd75b2b8f7724adb6a8c9',
  'src/lib/storeLink.ts': '6f733edbdc3c21000debc1e45dbdd74b0eadb729ebe6cedef46d97c9ac227699',
  'src/hooks/useHeroOffset.ts': '3f250dfaf6340567614478b3fe192e41d3f2b1b68a4d19e53ccbc89efb279651',
  'src/lib/types.ts': '6fbc53d5a7dba1389cf5cfc8ce1f9633b97655adeb1a5cf4af34c38b5fa079d2',
  'src/pages/Checkout.tsx': '38d99714f83b69956e0f4e0dbf541e5a24491fc9ef1eae1af06453ed9387b4bc',
  'src/components/Footer.tsx': '572658529fca905a4f9f0043b9f527fa20f16a1fb90bfca2b43882e382c4b42e',
  'src/lib/shipping.ts': 'a477a26c4384461753097f41a7c3aba1c628daed828bff40f3301061af680d62',
  'src/lib/utils.ts': 'f9111fcddc60fb030acda4f957fd684d5815f64ffb34e005379df253c4d21e86',
  'src/lib/payMethods.ts': '375ca2dca824a3a8eef1781945c5008339a4dbe349e7893053631796bf57a64e',
  'src/hooks/useStorePayments.ts': 'e58853b88d89988a93e9b03215141efb6f28274705e632f4afae17573b39233d',
  'src/components/PurchaseFlow.tsx': '6236a4ed4498bbdc8757e4b81d68b6e8d608a8d3cb7c5e2d4d315ee17abd130c',
  'src/hooks/useTierPurchase.ts': '632a694984076a9af213bc1c79e0a66e407fd4f5492c2bc7e3c4636dbd017187',
  'src/pages/ProductDetail.tsx': '76d880995e7eef9617e39ec727af1e0725491b67d96eeb37334b54b665bd5e9f',
  'src/components/TrustBadges.tsx': '0bba8e56b7e46a565830feb59ca727e9382d3396a4a85f373fc5cda2f8e5bc6c',
  'src/components/PriceStack.tsx': '9b0b8e925cb2c209d99f0f76fcab71a26184e8a2e5120de61d47d3031c686fe9',
  'src/lib/productLayoutPlan.ts': '73978dd8a5bfc76a4ccc60d32bec893d4bed1d514b1271f1d5628a93ecd87617',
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
