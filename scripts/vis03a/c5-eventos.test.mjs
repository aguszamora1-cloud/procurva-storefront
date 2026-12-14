/**
 * VIS-03.A · C5 · Eventos de analítica (ESTRICTA, parte estática).
 *
 *  1. Un único lugar dispara eventos en las plantillas: shared/commerce.ts
 *     (ViewContent + product_view una vez por producto, AddToCart con el precio
 *     agregado). Piezas, recetas y kits no llaman a fbq, track ni al píxel.
 *  2. Mismos valores que la ficha de Classic: ViewContent con el precio de lista
 *     sin talle (getPriceInfo(product).mainPrice), product_view con product_id,
 *     AddToCart con finalPrice. Los escalones usan el trackAddToCart de usePdp
 *     (el mismo hook que Classic).
 *  3. El montaje monta Analytics, MetaPixelPageView y StorefrontAnalytics una
 *     sola vez y nunca en la vista previa de desarrollo.
 *  4. Checkout, InitiateCheckout y Purchase son los de Classic (páginas de
 *     Classic dentro del montaje).
 * La secuencia en el navegador (Classic vs plantilla, con fbq simulado) está en
 * scripts/vis03a/atelier2-identidad.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, read, stripComments } from './lib.mjs';

const norm = (s) => stripComments(s).replace(/\s+/g, ' ');
const CLASSIC = norm(read('src/pages/ProductDetail.tsx'));
const TPL = norm(read('src/templates/shared/commerce.ts'));
const HOST = norm(read('src/templates/TemplateApp.tsx'));

test('C5.1 · sólo shared/commerce.ts dispara eventos en las plantillas', () => {
  const bad = [];
  for (const f of files('src/templates', /\.tsx?$/)) {
    if (f === 'src/templates/shared/commerce.ts') continue;
    const src = norm(read(f));
    for (const re of [/\bfbq\s*\(/, /\btrack\s*\(/, /\btrackViewContent\s*\(/, /\btrackAddToCart\s*\(/, /\bsendServerEvent\s*\(/, /\btrackInitiateCheckout\s*\(/, /\btrackPurchase\s*\(/]) {
      if (re.test(src)) bad.push(`${f}: ${re.source}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('C5.2 · mismos valores que la ficha de Classic', () => {
  assert.ok(CLASSIC.includes('const { mainPrice } = getPriceInfo(product); trackViewContent({ contentId: product.id, name: product.name, value: mainPrice });'));
  assert.ok(TPL.includes('trackViewContent({ contentId: product.id, name: product.name, value: getPriceInfo(product).mainPrice });'));
  const productView = "track('product_view', { product_id: product.id });";
  assert.ok(CLASSIC.includes(productView), `Classic: ${productView}`);
  assert.ok(TPL.includes(productView), `plantilla: ${productView}`);
  // Main #62 (14/12): AddToCart vale el precio por las unidades agregadas (promo por cantidad).
  // En usePdp qty = Math.max(1, units), las mismas unidades que Classic.
  const addClassic = 'trackAddToCart({ contentId: product.id, name: product.name, value: finalPrice * units });';
  // TPL está normalizado (norm): se pide la secuencia «qty = unidades; addItem con qty; AddToCart × qty».
  assert.ok(CLASSIC.includes(addClassic), `Classic: ${addClassic}`);
  assert.match(TPL, /const qty = Math\.max\(1, units\); addItem\(\{ \.\.\.item, qty \}\);[^]*?trackAddToCart\(\{ contentId: product\.id, name: product\.name, value: finalPrice \* qty \}\);/, 'plantilla: AddToCart con finalPrice × las unidades agregadas');
  // Una vez por producto (marca por id).
  assert.match(TPL, /if \(viewedFor\.current === product\.id\) return; viewedFor\.current = product\.id;/);
  assert.ok(TPL.includes('trackAddToCart: pdp.trackAddToCart,'), 'los escalones usan el AddToCart del mismo hook');
});

// A.7b: el host de recetas es el segundo montaje y cumple lo mismo.
const HOSTS = { 'TemplateApp.tsx': HOST, 'host/RecipeApp.tsx': norm(read('src/templates/host/RecipeApp.tsx')) };

test('C5.3 · cada montaje monta la analítica una vez y no en la vista previa de desarrollo', () => {
  for (const [name, host] of Object.entries(HOSTS)) {
    for (const tag of ['<Analytics />', '<MetaPixelPageView />', '<StorefrontAnalytics />']) {
      assert.equal(host.split(tag).length - 1, 1, `${name}: ${tag} una sola vez`);
    }
    assert.match(host, /\{!devPreview && \( <> <Analytics \/> <MetaPixelPageView \/> <StorefrontAnalytics \/> <\/> \)\}/, name);
  }
});

test('C5.4 · checkout y resultados son las páginas de Classic', () => {
  for (const [name, host] of Object.entries(HOSTS)) {
    for (const p of ["import('@/pages/Checkout')", "import('@/pages/CheckoutResult')"]) assert.ok(host.includes(p), `${name}: ${p}`);
    for (const r of ['path="/checkout"', 'path="/checkout/success"', 'path="/checkout/failure"', 'path="/checkout/pending"']) assert.ok(host.includes(r), `${name}: ${r}`);
  }
});
