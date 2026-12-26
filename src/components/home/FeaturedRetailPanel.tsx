import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShoppingCart, Tag } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore } from '@/context/StoreProvider';
import { useInk } from '@/hooks/useInk';
import { useMetaPixel } from '@/hooks/useMetaPixel';
import { usePurchaseOptions } from '@/hooks/usePurchaseOptions';
import { useTierPurchase } from '@/hooks/useTierPurchase';
import { ColorSelector } from '@/components/ColorSelector';
import { SizeSelector } from '@/components/SizeSelector';
import { UnitVariantRows } from '@/components/UnitVariantRows';
import { PurchaseOptions } from '@/components/purchase/PurchaseOptions';
import { buildSingleCartItem } from '@/lib/tierPurchase';
import { getPriceInfo, productCategories, sortSizes } from '@/lib/utils';
import { navegarSeguro } from '@/lib/clarity/navegacionSegura';
import type { Product } from '@/lib/types';

interface Props {
  product: Product;
  images: string[];
  /** Color y talle viven en la sección: también mueven la foto y el precio. */
  color: string | null;
  size: string | null;
  onColor: (c: string | null) => void;
  onSize: (s: string | null) => void;
}

/**
 * Compra MINORISTA del producto destacado del inicio: color, talle, «Elegí cómo
 * comprar» (escalones, promos por cantidad y combos), agregar al carrito y
 * comprar ahora, sin pasar por la ficha.
 *
 * No hay reglas propias: mismos selectores, hooks y línea de carrito que
 * pages/ProductDetail.tsx (buildSingleCartItem, useTierPurchase,
 * usePurchaseOptions), así el precio es el mismo se compre donde se compre. Lo
 * único que no hace es registrar una visita a la ficha: acá no se abrió.
 */
export function FeaturedRetailPanel({ product, images, color, size, onColor, onSize }: Props) {
  const config = useStore();
  const ink = useInk();
  const { addItem, close: closeCart } = useCart();
  const navigate = useNavigate();
  const { trackAddToCart } = useMetaPixel();
  const { priceFor, promoForProduct, quantityPromoFor, quantityMessageFor } = usePromotions();

  const variants = useMemo(() => product.product_variants ?? [], [product]);
  const colors = useMemo(() => Array.from(new Set(variants.filter((v) => v.color).map((v) => v.color as string))), [variants]);
  const sizes = useMemo(() => sortSizes(Array.from(new Set(variants.filter((v) => v.size).map((v) => v.size as string)))), [variants]);
  const inStock = (v: { stock?: number | null }) => (v.stock ?? 0) > 0;
  const variant =
    variants.find((v) => (colors.length === 0 || v.color === color) && (sizes.length === 0 || v.size === size)) ?? null;

  const sizeDisabled = (s: string) =>
    !variants.some((v) => v.size === s && (colors.length === 0 || !color || v.color === color) && inStock(v));
  const colorDisabled = (c: string) => !variants.some((v) => v.color === c && inStock(v));

  // «Ocultar talles y colores sin stock»: igual que la ficha.
  const hideVariants = config.hideOutOfStockVariants && variants.some(inStock);
  const shownColors = hideVariants ? colors.filter((c) => !colorDisabled(c)) : colors;
  const shownSizes = hideVariants ? sizes.filter((s) => !sizeDisabled(s)) : sizes;
  const shownSizesAnyColor = hideVariants ? sizes.filter((s) => variants.some((v) => v.size === s && inStock(v))) : sizes;

  // Color de entrada, una vez por producto: el único que hay, o el de la foto
  // principal si tiene stock (es el que el cliente está viendo).
  const colorAppliedFor = useRef<string | null>(null);
  useEffect(() => {
    if (colorAppliedFor.current === product.id) return;
    colorAppliedFor.current = product.id;
    if (color) return;
    if (shownColors.length === 1) return onColor(shownColors[0]);
    const photoColor = variants.find((v) => v.color && v.image_url && v.image_url === images[0])?.color ?? null;
    if (photoColor && shownColors.includes(photoColor) && !colorDisabled(photoColor)) onColor(photoColor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Talle único con stock: queda elegido.
  const onlySize = shownSizes.length === 1 && !sizeDisabled(shownSizes[0]) ? shownSizes[0] : null;
  useEffect(() => {
    if (onlySize && !size) onSize(onlySize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlySize, size]);

  const tier = useTierPurchase({
    product,
    variants,
    colors,
    sizes,
    selectedSize: size,
    selectedColor: color,
    setSelectedSize: onSize,
    setSelectedColor: onColor,
    images,
    trackAddToCart,
  });
  const purchase = usePurchaseOptions({ product, variants, selectedColor: color, selectedSize: size, tier });

  const { mainPrice, cashPrice } = getPriceInfo(product, { size, color });
  const finalPrice = priceFor(mainPrice, product, color).finalPrice;
  const finalCash = cashPrice != null ? priceFor(cashPrice, product, color).finalPrice : null;
  const qtyPromo = quantityPromoFor(product, color);
  const qtyPromoMsg = quantityMessageFor(product, color);

  const units = purchase.quantityMode ? purchase.activeUnits : 1;
  const stock = variant?.stock ?? 0;
  const canAdd = Boolean(variant && stock >= units && finalPrice > 0);
  const outOfStock = variants.length > 0 && !variants.some(inStock);

  const singleLabel = () => {
    if (outOfStock) return 'SIN STOCK';
    if (!variant) {
      if (colors.length > 0 && !color) return sizes.length > 0 && !size ? 'ELEGÍ COLOR Y TALLE' : 'ELEGÍ UN COLOR';
      return 'ELEGÍ UN TALLE';
    }
    if (stock <= 0) return 'SIN STOCK';
    if (stock < units) return `QUEDAN ${stock} EN ESTE TALLE`;
    return units > 1 ? `AGREGAR ${units} AL CARRITO` : 'AGREGAR AL CARRITO';
  };

  const addSingle = () => {
    if (!variant || !canAdd) return;
    addItem({
      ...buildSingleCartItem({
        product,
        categories: productCategories(product),
        variant,
        finalPrice,
        finalCash,
        mainPrice,
        cashPrice,
        promo: promoForProduct(product, color),
        fallbackImage: images[0] ?? null,
      }),
      qty: units,
    });
    trackAddToCart({ contentId: product.id, name: product.name, value: finalPrice * units });
    if (units > 1) purchase.selectUnits(1);
  };

  const add = tier.inTierMode ? tier.handleAddTier : addSingle;
  const disabled = tier.inTierMode ? !tier.tierValid : !canAdd;
  const label = tier.inTierMode ? tier.tierCtaLabel : singleLabel();
  const buyNow = () => {
    if (disabled) return;
    add();
    closeCart();
    navegarSeguro(navigate, '/checkout');
  };

  const promoColor = qtyPromo?.badge_color || '#16a34a';

  return (
    <div className="flex flex-col gap-4" data-destacado-compra>
      {!purchase.show && qtyPromo && qtyPromoMsg && (
        <p
          className="flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[calc(13px_*_var(--font-scale,1))] font-semibold"
          style={{ borderColor: ink.tint(promoColor, 25), backgroundColor: ink.tint(promoColor, 7), color: ink.text(promoColor) }}
        >
          <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
          {qtyPromoMsg}
        </p>
      )}
      {purchase.show && (
        <PurchaseOptions
          state={purchase}
          product={product}
          variants={variants}
          color={color}
          size={size}
          onColor={onColor}
          onSize={onSize}
          showSavings={config.quantityTiersShowSavings !== false}
        />
      )}

      {tier.perUnitOpen ? (
        <UnitVariantRows
          selections={tier.tierSelections}
          sizes={shownSizesAnyColor}
          colors={shownColors}
          sizeDisabledFor={tier.sizeDisabledFor}
          colorDisabled={colorDisabled}
          onChange={tier.updateTierUnit}
        />
      ) : (
        <>
          <ColorSelector
            colors={shownColors}
            selected={color}
            isDisabled={colorDisabled}
            onSelect={(c) => {
              onColor(c);
              // El talle se conserva si existe con stock en el color nuevo.
              if (size && !variants.some((v) => v.size === size && v.color === c && inStock(v))) onSize(null);
            }}
          />
          <SizeSelector sizes={shownSizes} selected={size} isDisabled={sizeDisabled} onSelect={onSize} />
        </>
      )}

      <div className="flex flex-col gap-2.5 pt-1">
        <button
          type="button"
          onClick={add}
          disabled={disabled}
          className="inline-flex w-full items-center justify-center gap-2 rounded-button bg-primary px-6 py-[16px] text-[calc(15px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ShoppingCart className="h-[18px] w-[18px]" aria-hidden="true" />
          {label}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={disabled}
          className="w-full rounded-button border border-line bg-transparent px-6 py-[14px] text-center text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
        >
          Comprar ahora
        </button>
      </div>
    </div>
  );
}
