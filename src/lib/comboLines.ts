// ============================================================================
// COMBOS de productos · lo que se necesita SIEMPRE, haya o no combos.
//
// Módulo liviano a propósito: sin el motor (comboPromotions.mjs) ni sus textos.
// Lo importan el carrito, el checkout y el armado del pedido, que viajan en la
// carga inicial de la tienda. El motor y la capa que lo usa (lib/cartCombos.ts)
// se descargan aparte y sólo si la tienda tiene combos vigentes (CombosContext).
//
// Acá sólo se LEE lo que el motor dejó en cada línea (`combo`): no hay ninguna
// fórmula comercial.
// ============================================================================
import { cartLineKey } from './cart';
import { resolvePricePair } from './utils';
import type { CartPriceConfig } from './cartAmounts';
import type { AppliedCombo, CartCombosResult } from './cartCombos';
import type { CartItem, CartItemCombo } from './types';

/** Resultado de «no hay combos»: las mismas líneas (misma referencia) y nada más. */
export function noCombos(items: CartItem[]): CartCombosResult {
  return { items, applied: [], suggestions: [], savingsCard: 0, savingsCash: 0, blocksCouponCard: false, blocksCouponCash: false };
}

/** ¿El tramo es de combo pagando en este modo? (lo que se declara en el pedido). */
export function comboInMode(it: CartItem, mode: 'cash' | 'card'): CartItemCombo | null {
  const c = it.combo;
  if (!c) return null;
  return (mode === 'cash' ? c.cash : c.card) ? c : null;
}

/**
 * Campos del contrato del pedido para un tramo de combo (los verifica el
 * servidor: combos.verificar_pedido). Vacío si la línea no es de combo en el modo
 * de pago elegido: va como línea común, igual que siempre.
 *  - combo_id / combo_group: el combo y el grupo que ocupa el tramo;
 *  - combo_sets: [{ s: índice del juego, q: unidades }], Σq = quantity;
 *  - price_original: precio unitario sobre el que se calculó el combo, en el modo.
 */
export function comboOrderFields(
  it: CartItem,
  mode: 'cash' | 'card',
): { combo_id: string; combo_group: string; combo_sets: { s: number; q: number }[]; price_original: number } | Record<string, never> {
  const c = comboInMode(it, mode);
  if (!c) return {};
  return {
    combo_id: c.id,
    combo_group: c.group,
    combo_sets: c.sets.map(({ s, q }) => ({ s, q })),
    price_original: mode === 'cash' ? c.base_cash : c.base_card,
  };
}

/** Combos aplicados en el modo de pago elegido, para `price_breakdown.combos`. */
export function comboBreakdown(
  applied: AppliedCombo[],
  mode: 'cash' | 'card',
): { combo_id: string; name: string; sets: number; discount: number }[] {
  return applied
    .map((a) => ({
      combo_id: a.id,
      name: a.name,
      sets: mode === 'cash' ? a.setsCash : a.setsCard,
      discount: mode === 'cash' ? a.discountCash : a.discountCard,
    }))
    .filter((c) => c.sets > 0);
}

/** Nombre del combo (o combos) de cada línea del carrito, por clave de línea. */
export function comboNamesByLine(items: CartItem[]): Map<string, string> {
  const names = new Map<string, string[]>();
  for (const it of items) {
    if (!it.combo) continue;
    const key = cartLineKey(it);
    const list = names.get(key) ?? (names.set(key, []).get(key) as string[]);
    if (!list.includes(it.combo.name)) list.push(it.combo.name);
  }
  return new Map(Array.from(names, ([k, v]) => [k, v.join(' · ')]));
}

/**
 * Ahorro por combos que muestra el carrito, que todavía no sabe el medio de pago.
 *  - Si el subtotal muestra contado y tarjeta por separado: el de la base del
 *    número grande (contado contra contado, tarjeta contra tarjeta).
 *  - Si el combo deja un solo precio: el MENOR de los dos ahorros, que es el que
 *    se cumple con cualquier medio (nunca se promete más de lo que se descuenta).
 *  - Si descuenta en un solo medio de pago, ese importe con su aclaración.
 */
export function comboSavingsShown(
  combos: Pick<CartCombosResult, 'savingsCard' | 'savingsCash'>,
  sums: { cashSubtotal: number; cardSubtotal: number },
  config: CartPriceConfig,
): { amount: number; note: string } | null {
  const { savingsCard: card, savingsCash: cash } = combos;
  if (card <= 0 && cash <= 0) return null;
  if (cash <= 0) return { amount: card, note: 'con tarjeta' };
  if (card <= 0) return { amount: cash, note: config.cashLabel };
  const pair = resolvePricePair(config, sums.cashSubtotal, sums.cardSubtotal);
  if (!pair.isCash) return { amount: Math.min(card, cash), note: '' };
  return { amount: pair.cardFirst ? card : cash, note: '' };
}
