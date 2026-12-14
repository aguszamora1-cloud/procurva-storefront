/**
 * VIS-03.A · C4 · Igualdad de precios en el carrito (ESTRICTA, parte estática).
 *
 * Toda plantilla tiene que agregar al carrito exactamente la misma línea que la
 * ficha de Classic: mismo precio de lista por talle, misma promo por color, mismo
 * contado, mismas categorías y misma foto de respaldo. Hoy lo garantiza que las
 * dos fichas llaman a las mismas funciones con los mismos argumentos; esta prueba
 * lo deja fijado:
 *  1. en src/templates, `addItem(` y `buildSingleCartItem(` aparecen sólo en
 *     shared/commerce.ts (usePdp.add), una vez cada uno;
 *  2. las expresiones de precio de usePdp son las de ProductDetail (normalizando
 *     los nombres de variables: selectedSize→size, selectedColor→color);
 *  3. los argumentos de buildSingleCartItem son el mismo conjunto, y categorías y
 *     foto de respaldo salen de expresiones equivalentes;
 *  4. los escalones usan el mismo hook (useTierPurchase) con colores y talles
 *     calculados igual, y la foto de respaldo es la misma (images[0]);
 *  5. ningún archivo de src/templates arma precios por su cuenta: no llama a
 *     getPromotionalPrice/priceFor/getPriceInfo fuera de shared/commerce.ts y
 *     shared/Price.tsx.
 * La comparación en el navegador (misma selección en Classic y en la plantilla →
 * misma línea en localStorage) está en scripts/vis03a/atelier2-identidad.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, read, stripComments } from './lib.mjs';

const norm = (s) => stripComments(s).replace(/\s+/g, ' ');
const CLASSIC = norm(read('src/pages/ProductDetail.tsx'));
const TPL = norm(read('src/templates/shared/commerce.ts'));
const count = (s, re) => (s.match(new RegExp(re, 'g')) || []).length;

test('C4.1 · en las plantillas, sólo usePdp agrega al carrito', () => {
  const where = { addItem: [], build: [] };
  for (const f of files('src/templates', /\.tsx?$/)) {
    const src = norm(read(f));
    if (/\baddItem\s*\(/.test(src)) where.addItem.push(`${f}×${count(src, '\\baddItem\\s*\\(')}`);
    if (/\bbuildSingleCartItem\s*\(/.test(src)) where.build.push(`${f}×${count(src, '\\bbuildSingleCartItem\\s*\\(')}`);
  }
  assert.deepEqual(where.addItem, ['src/templates/shared/commerce.ts×1']);
  assert.deepEqual(where.build, ['src/templates/shared/commerce.ts×1']);
});

test('C4.2 · mismas expresiones de precio que la ficha de Classic', () => {
  const pairs = [
    // Precio por variante (main, PR #40): Classic y usePdp pasan talle Y color.
    ['const { mainPrice, cashPrice } = getPriceInfo(product, { size: selectedSize, color: selectedColor });', 'const { mainPrice, cashPrice } = getPriceInfo(product, { size, color });'],
    ['const finalPrice = priceFor(mainPrice, product, selectedColor).finalPrice;', 'const finalPrice = priceFor(mainPrice, product, color).finalPrice;'],
    ['const finalCash = cashPrice != null ? priceFor(cashPrice, product, selectedColor).finalPrice : null;', 'const finalCash = cashPrice != null ? priceFor(cashPrice, product, color).finalPrice : null;'],
    ['const promo = promoForProduct(product, selectedColor);', 'promo: promoForProduct(product, color),'],
    // Main #62 (14/12): con N unidades de una promo por cantidad, el talle tiene que tener las N
    // (usePdp guarda las unidades, que arrancan en 1: Math.max(1, units) = units).
    ['const canAdd = Boolean(variant && (variant.stock ?? 0) >= units && displayPrice > 0);', 'const canAdd = Boolean(variant && (variant.stock ?? 0) >= Math.max(1, units) && finalPrice > 0);'],
    ['const displayPrice = finalPrice;', null],
  ];
  for (const [classic, tpl] of pairs) {
    assert.ok(CLASSIC.includes(classic), `Classic cambió: «${classic}» (revisar C4 y la plantilla)`);
    if (tpl) assert.ok(TPL.includes(tpl), `la plantilla no usa «${tpl}»`);
  }
});

/** Claves del objeto pasado a buildSingleCartItem({ ... }). */
function buildArgs(src) {
  const i = src.indexOf('buildSingleCartItem({');
  assert.ok(i >= 0);
  const body = src.slice(i + 'buildSingleCartItem({'.length, src.indexOf('})', i));
  // Comas de primer nivel (no las de llamadas como promoForProduct(product, color)).
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of body) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts.map((s) => s.trim().split(':')[0].trim()).filter(Boolean).sort();
}

test('C4.3 · mismos argumentos de la línea; categorías y foto equivalentes', () => {
  assert.deepEqual(buildArgs(TPL), buildArgs(CLASSIC));
  assert.deepEqual(buildArgs(TPL), ['cashPrice', 'categories', 'fallbackImage', 'finalCash', 'finalPrice', 'mainPrice', 'product', 'promo', 'variant']);
  // Categorías: Classic filtra product.categories; la plantilla usa productCategories, que hace lo mismo.
  assert.ok(CLASSIC.includes('const cats = Array.isArray(product.categories) ? product.categories.filter(Boolean) : [];'));
  assert.ok(CLASSIC.includes('categories: cats,'));
  assert.ok(TPL.includes('categories: productCategories(product),'));
  assert.match(norm(read('src/lib/utils.ts')), /export function productCategories\(product: Pick<Product, 'categories'>\): string\[\] \{ if \(Array\.isArray\(product\.categories\)\) return product\.categories\.filter\(Boolean\); return \[\]; \}/);
  // Foto de respaldo: la primera de productImages(product) en los dos.
  assert.ok(CLASSIC.includes('const images = product ? productImages(product) : [];') && CLASSIC.includes('fallbackImage: images[0] ?? null,'));
  assert.ok(TPL.includes('const baseImages = productImages(product);') && TPL.includes('fallbackImage: baseImages[0] ?? null,'));
});

test('C4.4 · escalones: mismo hook, mismos colores y talles, misma foto de respaldo', () => {
  const tiers = norm(read('src/hooks/useTierPurchase.ts'));
  assert.match(tiers, /fallbackImage: images\[0\] \?\? null,/);
  assert.equal(count(tiers, '\\bimages\\b'), 3, 'useTierPurchase sólo usa images[0] (si cambia, revisar que la plantilla pase la galería completa)');
  for (const expr of [
    'Array.from(new Set(variants.filter((v) => v.color).map((v) => v.color as string)))',
    'sortSizes(Array.from(new Set(variants.filter((v) => v.size).map((v) => v.size as string))))',
  ]) {
    assert.ok(CLASSIC.includes(expr), `Classic: ${expr}`);
    assert.ok(TPL.includes(expr), `plantilla: ${expr}`);
  }
  assert.ok(TPL.includes('colors: pdp.allColors,') && TPL.includes('sizes: pdp.allSizes,'));
  assert.ok(TPL.includes('images: pdp.firstImage ? [pdp.firstImage] : [],') && TPL.includes('firstImage: baseImages[0] ?? null,'));
});

test('C4.5 · ninguna plantilla calcula precios fuera de shared/commerce.ts y shared/Price.tsx', () => {
  const allowed = new Set(['src/templates/shared/commerce.ts', 'src/templates/shared/Price.tsx']);
  const bad = [];
  for (const f of files('src/templates', /\.tsx?$/)) {
    if (allowed.has(f)) continue;
    const src = norm(read(f));
    for (const fn of ['getPromotionalPrice', 'priceFor', 'getPriceInfo', 'listPriceInfo', 'resolvePricePair', 'buildTierCartItems', 'priceCartItems']) {
      if (new RegExp(`\\b${fn}\\s*\\(`).test(src)) bad.push(`${f}: ${fn}(`);
    }
  }
  assert.deepEqual(bad, []);
});
