import { useMemo } from 'react';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { useCoupon } from '@/context/CouponContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useCartPromos } from '@/hooks/useCartPromos';
import { priceCartItems } from '@/lib/cart';
import { sumCartSubtotals } from '@/lib/cartAmounts';
import type { CartCombosResult } from '@/lib/cartCombos';
import { noCombos } from '@/lib/comboLines';
import { evaluateCouponForCart } from '@/lib/coupons';
import type { CartItem } from '@/lib/types';

export interface CartCouponValue {
  /** Items con las promos por cantidad y los combos ya aplicados (los mismos que usa el checkout). */
  pricedItems: CartItem[];
  /** Promo automática o combo NO acumulable en el carrito → bloquea el cupón. */
  hasNonStackablePromo: boolean;
  /** Subtotal de contado y de tarjeta, con promos por cantidad y combos, SIN cupón. */
  cashSubtotal: number;
  cardSubtotal: number;
  /** Descuento del cupón aplicado, por modo de pago (0 si no hay o no aplica). */
  discountCash: number;
  discountCard: number;
  /** Combos aplicados y sugeridos sobre el carrito (vacío si la tienda no tiene). */
  combos: CartCombosResult;
}

/**
 * Descuento del cupón aplicado sobre el carrito, calculado igual que el checkout
 * (priceCartItems + combos + evaluateCouponForCart), para que el carrito muestre
 * el total con el cupón y no el precio entero.
 */
export function useCartCoupon(): CartCouponValue {
  const { items } = useCart();
  const { byLine } = useCartPromos();
  const { savedCoupon, couponRecord } = useCoupon();
  const { combos: comboRows, engine, categoriesByProduct } = useCombos();
  const storeType = useStoreType() ?? 'retail';
  const accountMoneyAtCard = useStore().mpCuentaPriceMode === 'card';

  return useMemo(() => {
    const priced = priceCartItems(items, byLine, storeType);
    // Sin combos vigentes (o sin el motor todavía): las mismas líneas, sin cuentas.
    const combos =
      engine && comboRows.length > 0
        ? engine.applyCartCombos(priced, comboRows, { storeType, accountMoneyAtCard, rawItems: items, categoriesByProduct })
        : noCombos(priced);
    const pricedItems = combos.items;
    const promoBlocks = pricedItems.some((i) => i.promo_id && i.promo_stackable === false);
    const blocksCash = promoBlocks || combos.blocksCouponCash;
    const blocksCard = promoBlocks || combos.blocksCouponCard;
    const hasNonStackablePromo = blocksCash || blocksCard;
    const { cashSubtotal, cardSubtotal } = sumCartSubtotals(pricedItems);
    let discountCash = 0;
    let discountCard = 0;
    if (savedCoupon?.applied && couponRecord) {
      discountCash = evaluateCouponForCart(couponRecord, pricedItems, 'cash', storeType, blocksCash).discount;
      discountCard = evaluateCouponForCart(couponRecord, pricedItems, 'card', storeType, blocksCard).discount;
    }
    return { pricedItems, hasNonStackablePromo, cashSubtotal, cardSubtotal, discountCash, discountCard, combos };
  }, [items, byLine, storeType, savedCoupon?.applied, couponRecord, comboRows, engine, categoriesByProduct, accountMoneyAtCard]);
}
