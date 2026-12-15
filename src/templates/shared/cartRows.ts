/**
 * Filas del carrito de las plantillas (P1.2-B0).
 *
 * Desde VIS-03.A.3 la implementación vive en el núcleo (core/cart/rows.ts) y este
 * archivo la reexporta con los mismos nombres, para que shared/ui.tsx, las
 * plantillas y sus pruebas (scripts/template-cart.test.mjs,
 * scripts/cart-amounts.test.mjs) no cambien.
 */
export type { CartAmount, CartGroupKind, CartRow, CartActions, CartTotals } from '../core/cart/rows';
export { autoPromoStrike, buildCartRows, cartTotals, unitsLabel } from '../core/cart/rows';
