// ============================================================================
// Total, ahorro y «pagás de más» de un COMBO, con el motor de verdad.
//
// Separado de lib/purchaseOptions para que una tienda sin combos no lo descargue
// (usa los textos de combos): lo importan sólo el panel del combo, la página del
// combo, la sugerencia del carrito y las filas de combo de «Elegí cómo comprar»,
// que se descargan recién cuando el producto o el carrito participan de un combo.
// Puro, sin React ni Supabase: los números salen de simulateCart.
// ============================================================================
import { comboRequirementText, type ComboRow } from './comboTexts.mjs';
import { isCardMode, simulateCart, type CartSimContext, type ComboOption, type PairConfig } from './purchaseOptions';
import { resolvePricePair, type PricePair } from './utils';
import type { CartItem } from './types';

/**
 * Total y ahorro de un combo para un juego concreto (la prenda de la ficha más una
 * de cada grupo que falta), con el motor de verdad. `before` es lo mismo sin el
 * combo: las mismas líneas con sus promos.
 */
export function comboTotals(lines: CartItem[], combo: ComboRow, ctx: CartSimContext, config: PairConfig): { cash: number; card: number; pair: PricePair; full: number; savings: number; applies: boolean } {
  const before = simulateCart(lines, { ...ctx, combos: [], engine: null });
  const after = simulateCart(lines, { ...ctx, combos: [combo] });
  const pair = resolvePricePair(config, after.cashSubtotal, after.cardSubtotal);
  const pairBefore = resolvePricePair(config, before.cashSubtotal, before.cardSubtotal);
  // Se compara en el modo del precio de REFERENCIA (el grande sin el combo). Un
  // combo a precio fijo deja contado = tarjeta y el par «después» pasa a un solo
  // precio: el ahorro se mide igual en contado, que es lo que el cliente veía.
  const cardMode = isCardMode(pairBefore);
  const full = cardMode ? before.cardSubtotal : before.cashSubtotal;
  const final = cardMode ? after.cardSubtotal : after.cashSubtotal;
  const applies = after.combos.applied.some((a) => a.id === combo.id);
  return { cash: after.cashSubtotal, card: after.cardSubtotal, pair, full, savings: Math.max(0, full - final), applies };
}

/**
 * Opción de combo para la ficha. Se estima con las prendas que completan el combo
 * a menor y a mayor precio: el total se muestra «desde» si cambia según la prenda
 * y el ahorro «hasta» el mayor. Null si el combo no se aplica con ninguna (por
 * ejemplo, no rinde frente a la promo que ya tiene el producto).
 */
export function comboOption(args: {
  combo: ComboRow;
  ownGroupId: string;
  ownLine: CartItem;
  /** Prendas que completan el combo, la más barata y la más cara (pueden ser iguales). */
  cheapest: CartItem[];
  priciest: CartItem[];
  thumbs: string[];
  ctx: CartSimContext;
  config: PairConfig;
}): ComboOption | null {
  const { combo, ownGroupId, ownLine, cheapest, priciest, thumbs, ctx, config } = args;
  const low = comboTotals([{ ...ownLine, qty: 1 }, ...cheapest], combo, ctx, config);
  if (!low.applies || low.savings <= 0) return null;
  const high = comboTotals([{ ...ownLine, qty: 1 }, ...priciest], combo, ctx, config);
  const savings = high.applies ? Math.max(low.savings, high.savings) : low.savings;
  return {
    kind: 'combo',
    key: `c:${combo.id}`,
    label: comboRequirementText(combo),
    combo,
    ownGroupId,
    totalCash: low.cash,
    totalCard: low.card,
    pair: low.pair,
    strike: low.full,
    savings,
    totalFrom: high.applies && high.pair.big !== low.pair.big,
    savingsUpTo: high.applies && high.savings !== low.savings,
    thumbs,
  };
}

/**
 * Lo que se suma pagando de más: total del carrito con la prenda nueva menos el
 * de ahora, en el modo del precio grande. Para el carrito («pagás $X más»).
 */
export function extraToPay(current: CartItem[], added: CartItem[], ctx: CartSimContext, config: PairConfig): { extra: number; savings: number; pair: PricePair } {
  const now = simulateCart(current, ctx);
  const next = simulateCart([...current, ...added], ctx);
  const noCombo = simulateCart([...current, ...added], { ...ctx, combos: [], engine: null });
  const nowNoCombo = simulateCart(current, { ...ctx, combos: [], engine: null });
  // Todo en el modo de referencia: el del precio grande de la prenda sumada sola
  // (un combo a precio fijo iguala contado y tarjeta, no cambia la referencia).
  const ref = resolvePricePair(config, noCombo.cashSubtotal - nowNoCombo.cashSubtotal, noCombo.cardSubtotal - nowNoCombo.cardSubtotal);
  const pick = (s: { cashSubtotal: number; cardSubtotal: number }) => (isCardMode(ref) ? s.cardSubtotal : s.cashSubtotal);
  const extra = Math.max(0, pick(next) - pick(now));
  // Ahorro del paso: lo que costaría sumar la prenda sin combos menos lo que se paga de más.
  const plainExtra = pick(noCombo) - pick(nowNoCombo);
  return { extra, savings: Math.max(0, plainExtra - extra), pair: resolvePricePair(config, next.cashSubtotal, next.cardSubtotal) };
}
