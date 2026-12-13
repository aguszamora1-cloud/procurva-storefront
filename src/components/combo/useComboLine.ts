import { useCallback } from 'react';
import { usePromotions } from '@/context/PromotionsContext';
import { useStoreType } from '@/context/StoreProvider';
import { wholesaleUnitLine } from '@/lib/complementarios';
import { buildSingleCartItem } from '@/lib/tierPurchase';
import { getPriceInfo } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';

/**
 * Arma la línea del carrito de una unidad suelta, igual que la ficha del producto.
 * Aparte del selector (ComboGroupPicker): las filas de combo de la ficha lo usan
 * para estimar precios sin descargar el selector, que baja recién al abrir el panel.
 */
export function useComboLine(): (product: Product, variant: Variant) => CartItem {
  const { priceFor, promoForProduct } = usePromotions();
  const storeType = useStoreType() ?? 'retail';
  return useCallback(
    (product, variant) => {
      const categories = Array.isArray(product.categories) ? product.categories.filter(Boolean) : [];
      const img = product.image_url ?? null;
      if (storeType === 'wholesale') return { ...wholesaleUnitLine(product, variant, img), categories };
      const { mainPrice, cashPrice } = getPriceInfo(product, { size: variant.size, color: variant.color });
      return buildSingleCartItem({
        product,
        categories,
        variant,
        finalPrice: priceFor(mainPrice, product, variant.color).finalPrice,
        finalCash: cashPrice != null ? priceFor(cashPrice, product, variant.color).finalPrice : null,
        mainPrice,
        cashPrice,
        promo: promoForProduct(product, variant.color),
        fallbackImage: img,
      });
    },
    [priceFor, promoForProduct, storeType],
  );
}
