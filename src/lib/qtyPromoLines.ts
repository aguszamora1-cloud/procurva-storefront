import { cartLineKey } from './cart';
import type { QtyPromoCartLine } from './promotions';
import type { CartItem } from './types';

/**
 * Líneas del carrito que entran a las promos por cantidad: todas menos las de
 * escalón «Llevá N» (`source: 'tier'`). Las de escalón tienen su precio propio,
 * resuelto por category_volume_tiers al agregarlas; son dos sistemas separados y
 * pasarlas por las dos sería doble descuento.
 *
 * Una sola entrada para el carrito (useCartPromos) y para los carritos simulados
 * de «Elegí cómo comprar» (lib/purchaseOptions): los dos ven las mismas promos.
 */
export function qtyPromoLines(items: CartItem[]): QtyPromoCartLine[] {
  return items
    .filter((it) => it.source !== 'tier')
    .map((it) => ({
      key: cartLineKey(it),
      productId: it.product_id,
      categories: Array.isArray(it.categories) ? (it.categories.filter(Boolean) as string[]) : [],
      // Color de la línea: lo necesitan las promos acotadas a un color.
      color: it.color ?? null,
      qty: it.qty,
      unitPriceBase: it.unit_price,
      unitPriceOriginal: it.unit_price_original ?? it.unit_price,
    }));
}
