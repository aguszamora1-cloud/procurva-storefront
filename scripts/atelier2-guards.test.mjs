/**
 * Guardas de Atelier 2 (A4c). Las plantillas no llaman al carrito directo: leen
 * la bolsa con useCartView (shared/ui), que no expone updateQty, removeItem ni
 * los ítems crudos. Mismo criterio que template-cart.test.mjs aplica a Atelier
 * 1, Distrito y Momentum, extendido a todos los archivos de atelier2/.
 *
 * VIS-03.A.3 (D1 aprobada): el núcleo (src/templates/core) se controla por sus
 * DEPENDENCIAS reales, no por nombres. Puede recibir acciones del carrito como
 * parámetros (p. ej. `CartActions { updateQty, removeItem }`, inyectadas por
 * useCartView), pero no puede llegar al carrito ni a estado de React por su
 * cuenta: sin React, sin hooks, sin contexts, sin hooks de la tienda, sin
 * CartContext/useCart, sin navegador, sin JSX y sin CSS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/templates/atelier2');
const kitOnly = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f));
const coreDir = resolve(dir, '../core');
const coreOnly = existsSync(coreDir)
  ? readdirSync(coreDir, { recursive: true }).map(String).filter((f) => /\.[a-z0-9]+$/i.test(f)).map((f) => resolve(coreDir, f))
  : [];

/** Sin comentarios: un comentario que nombra useCartCoupon no es una dependencia. */
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** Especificadores de import/export … from, import '…' e import('…'). */
const importsOf = (s) => [...s.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);

/**
 * Dependencias prohibidas en el núcleo. Devuelve la lista de motivos (vacía = ok).
 * Se exporta la lógica a una función para poder probarla con ejemplos (abajo).
 */
function coreViolations(file, raw) {
  const out = [];
  if (!/\.ts$/.test(file) || /\.d\.ts$/.test(file)) {
    out.push('el núcleo sólo tiene .ts (sin .tsx/JSX, CSS ni recursos)');
    return out;
  }
  const src = stripComments(raw);
  for (const spec of importsOf(src)) {
    if (/^react(-dom)?(\/|$)/.test(spec)) out.push(`importa ${spec} (sin React ni JSX en el núcleo)`);
    if (/(^@\/|\/)context\//.test(spec) || /CartContext/.test(spec)) out.push(`importa ${spec} (contexts de la tienda: estado)`);
    if (/(^@\/|\/)hooks\//.test(spec)) out.push(`importa ${spec} (hooks de la tienda: estado)`);
    if (/\.css$/.test(spec)) out.push(`importa ${spec} (CSS)`);
  }
  if (/\buseCart\s*\(/.test(src)) out.push('llama a useCart()');
  if (/\bCartContext\b/.test(src)) out.push('nombra CartContext');
  // Cualquier hook (useState, React.useReducer, useCartView(), useMemo…): el núcleo no tiene estado.
  if (/(?<![\w$])(?:React\.)?use[A-Z]\w*\s*\(/.test(src)) out.push('llama a un hook');
  if (/\bReact\./.test(src)) out.push('usa React');
  if (/\b(createElement|jsx|jsxs)\s*\(/.test(src)) out.push('arma elementos (JSX)');
  if (/\b(window|document|localStorage|sessionStorage|navigator)\s*[.[]/.test(src)) out.push('usa el navegador');
  return out;
}

test('Atelier 2 tiene archivos para revisar', () => {
  assert.ok(kitOnly.length >= 5, `sólo ${kitOnly.length} archivos en ${dir}`);
});

test('Atelier 2 no usa el carrito directo (useCart, updateQty, removeItem, CartContext)', () => {
  for (const f of kitOnly.map((x) => resolve(dir, x))) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /\buseCart\s*\(/, `${f}: usar useCartView() de shared/ui`);
    // sessionStorage/localStorage.removeItem es del navegador, no del carrito.
    assert.doesNotMatch(src, /(?<!Storage\.)\b(updateQty|removeItem)\b/, `${f}: la bolsa se edita con las acciones de cada fila (useCartView)`);
    assert.doesNotMatch(src, /from\s+['"]@\/context\/CartContext['"]/, `${f}: no importar CartContext`);
  }
});

test('el núcleo (core/) no depende del carrito, de estado de React, del navegador, de JSX ni de CSS', () => {
  const bad = coreOnly.flatMap((f) => coreViolations(f, readFileSync(f, 'utf8')).map((m) => `${f}: ${m}`));
  assert.deepEqual(bad, []);
});

test('la guarda del núcleo distingue dependencias reales de nombres de parámetros', () => {
  const ok = (src, file = 'core/x/y.ts') => assert.deepEqual(coreViolations(file, src), [], src);
  const ko = (src, file = 'core/x/y.ts') => assert.notDeepEqual(coreViolations(file, src), [], src);
  // Legítimo: acciones inyectadas con los nombres del carrito, tipos y comentarios.
  ok("export interface CartActions { updateQty: (k: string, q: number) => void; removeItem: (k: string) => void }\nexport const f = ({ updateQty, removeItem }: CartActions) => { updateQty('a', 1); removeItem('a'); };");
  ok("import type { CartItem } from '@/lib/types';\nimport { cartAmountRows } from '@/lib/cartAmounts';\n// useCartPromos y useCartCoupon arman estos montos (comentario)\n/* useCart() no se usa */\nexport const g = (x: Map<string, CartItem>) => x.size;");
  ok("export const s = (store: { removeItem(k: string): void }) => store.removeItem('k');");
  // Prohibido: dependencias reales.
  ko("import { useCart } from '@/context/CartContext';");
  ko("import { usePromotions } from '../../../context/PromotionsContext';");
  ko("import { useCartCoupon } from '@/hooks/useCartCoupon';");
  ko("export const h = () => useCart();");
  ko("import { useState } from 'react';\nexport const k = () => useState(0);");
  ko("export const k = () => React.useReducer((a: number) => a, 0);");
  ko("export const k = () => useCartView();");
  ko("import { jsx } from 'react/jsx-runtime';");
  ko("export const e = (c: unknown) => createElement('div', null, c);");
  ko("import './x.css';");
  ko("export const w = () => window.localStorage;");
  ko("export const a = 1;", 'core/x/y.tsx');
  ko('.x { color: red }', 'core/x/y.css');
});
