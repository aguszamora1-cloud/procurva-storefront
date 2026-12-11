/**
 * Filas del carrito con el dato del combo (sólo presentación; sin React).
 *
 * Los precios de la fila ya vienen bien de lib/cartAmounts (los tramos de una
 * línea se suman en groupCartItems). Acá se agrega lo que falta para mostrarlo:
 * el nombre del combo de la fila y el tachado con el precio de antes, en la misma
 * base que el número grande (contado contra contado, tarjeta contra tarjeta).
 */
import { comboNamesByLine } from './cartCombos';
import { resolvePricePair } from './utils';
import type { CartAmountRow, CartPriceConfig } from './cartAmounts';
import type { CartItem } from './types';

export interface CartComboRow extends CartAmountRow {
  /** Nombre del combo (o combos) que alcanza a la fila; null si no participa. */
  combo: string | null;
}

/**
 * `rows` = cartAmountRows(items, pricedItems, …); `pricedItems` = los de
 * useCartCoupon, con los combos aplicados. Sin combos devuelve las mismas filas
 * con `combo: null`.
 */
export function withComboRows(rows: CartAmountRow[], pricedItems: CartItem[], config: CartPriceConfig): CartComboRow[] {
  const names = comboNamesByLine(pricedItems);
  if (names.size === 0) return rows.map((r) => ({ ...r, combo: null }));
  return rows.map((r) => {
    const combo = r.row.source === 'suelto' ? (names.get(r.row.key) ?? null) : null;
    if (!combo || r.price.strike != null) return { ...r, combo };
    // `r.row` es la fila de ANTES de promos por cantidad y combos.
    const before = resolvePricePair(config, r.row.cashTotal, r.row.lineTotal);
    const sameBase = before.isCash === r.price.isCash;
    const strike = sameBase && before.big > r.price.big ? before.big : null;
    return { ...r, price: { ...r.price, strike }, combo };
  });
}
