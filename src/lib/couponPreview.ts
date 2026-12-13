// ============================================================================
// Vista previa del cupón guardado en la ficha: cuánto pagarías con el cupón, en
// cada medio de pago, por lo que estás por llevar.
//
// Puro. Usa las MISMAS reglas que el carrito y el checkout (useCartCoupon):
// evaluateCouponForCart por modo de pago, sobre líneas ya valorizadas por
// simulateCart (promos por cantidad + combos), y el bloqueo por promo no
// acumulable igual que ahí (línea con promo_stackable false, o combo que no se
// suma al cupón en ese modo). No hay fórmulas nuevas: sólo qué mostrar.
// ============================================================================
import { computeDiscount, evaluateCouponForCart, type CouponRecord } from './coupons';
import { resolvePricePair, type PricePair } from './utils';
import type { CartSim, PairConfig } from './purchaseOptions';
import type { StoreType } from './types';

export type CouponPreview =
  | {
      kind: 'ok';
      code: string;
      /** Totales con el cupón, en el formato de precios de la tienda. */
      pair: PricePair;
      /** Lo que se ahorra con el cupón, en el modo del precio grande. */
      off: number;
      /** Falta la compra mínima: el número es informativo («en compras desde $X»). */
      minSubtotal: number | null;
    }
  | {
      /** El cupón no se suma a la promo de lo elegido: se dice, sin precio. */
      kind: 'blocked';
      code: string;
    };

/**
 * `sim` es el carrito hipotético de lo elegido en la ficha (simulateCart). Devuelve
 * null cuando no hay nada que decir: canal equivocado, el cupón no alcanza a este
 * producto o no descuenta nada.
 */
export function couponPreview(coupon: CouponRecord, sim: CartSim, config: PairConfig, storeType: StoreType): CouponPreview | null {
  const promoBlocks = sim.items.some((i) => i.promo_id && i.promo_stackable === false);
  const blocksCash = promoBlocks || sim.combos.blocksCouponCash;
  const blocksCard = promoBlocks || sim.combos.blocksCouponCard;
  const evCash = evaluateCouponForCart(coupon, sim.items, 'cash', storeType, blocksCash);
  const evCard = evaluateCouponForCart(coupon, sim.items, 'card', storeType, blocksCard);
  if (!evCard.channelOk) return null;
  const code = coupon.code.toUpperCase();
  const hidden = (r: string | undefined) => r === 'scope' || r === 'nodiscount';
  if (hidden(evCard.reason) && hidden(evCash.reason)) return null;

  // Descuento de cada modo. Con el mínimo sin alcanzar, el monto se muestra igual
  // (con la nota del mínimo): es lo que pagaría al llegar a esa compra.
  const offFor = (ev: typeof evCash, blocked: boolean) =>
    blocked || hidden(ev.reason) ? 0 : ev.reason === 'min' ? Math.round(computeDiscount(coupon, ev.eligible)) : ev.discount;
  const offCash = offFor(evCash, blocksCash);
  const offCard = offFor(evCard, blocksCard);
  if (offCash <= 0 && offCard <= 0) return blocksCash || blocksCard ? { kind: 'blocked', code } : null;

  const before = resolvePricePair(config, sim.cashSubtotal, sim.cardSubtotal);
  const pair = resolvePricePair(config, sim.cashSubtotal - offCash, sim.cardSubtotal - offCard);
  const off = Math.max(0, before.big - pair.big);
  // Si en el modo del precio grande el cupón no descuenta (p. ej. bloqueado sólo
  // en contado), no se muestra un «precio con cupón» que no lo es.
  if (off <= 0) return blocksCash || blocksCard ? { kind: 'blocked', code } : null;
  const minSubtotal = evCard.reason === 'min' && (coupon.min_subtotal ?? 0) > 0 ? (coupon.min_subtotal as number) : null;
  return { kind: 'ok', code, pair, off, minSubtotal };
}
