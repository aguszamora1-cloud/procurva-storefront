import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { PriceStack } from '@/components/PriceStack';
import { useCart } from '@/context/CartContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStoreType } from '@/context/StoreProvider';
import { useWholesalePricing } from '@/context/WholesalePricingContext';
import { useProducts } from '@/hooks/useProducts';
import { useProductVariants } from '@/hooks/useProductVariants';
import { groupCandidates, groupVariants, pickKey, stockLeft, takenUnits } from '@/lib/comboPick';
import { minUnitKind, wholesaleUnitLine } from '@/lib/complementarios';
import { comboGroupLabel, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { applyStockOverrides } from '@/lib/productStatus';
import { buildSingleCartItem } from '@/lib/tierPurchase';
import { formatPrice, getPriceInfo, sortSizes } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';

/** Arma la línea del carrito de una unidad suelta, igual que la ficha del producto. */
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

/**
 * Productos de la tienda que se pueden sumar sueltos a un grupo del combo, con
 * stock. En mayorista quedan afuera los que sólo se venden por curva o pack.
 */
export function useComboCandidates(group: ComboRowGroup | null, reserved?: Record<string, number>): { candidates: Product[]; taken: Map<string, number>; isLoading: boolean } {
  const { items } = useCart();
  const { products, isLoading } = useProducts();
  const storeType = useStoreType() ?? 'retail';
  const { curveTiers, curveDistributions, productPacks } = useWholesalePricing();
  const taken = useMemo(() => takenUnits(items, reserved), [items, reserved]);
  const candidates = useMemo(() => {
    if (!group) return [];
    const list = groupCandidates(group, products, taken);
    if (storeType !== 'wholesale') return list.filter((p) => getPriceInfo(p).mainPrice > 0);
    return list.filter(
      (p) =>
        (p.wholesale_price ?? 0) > 0 &&
        minUnitKind(p, { tiers: curveTiers[p.id] ?? [], dist: curveDistributions[p.id] ?? [], packs: productPacks[p.id] ?? [] }) === 'unit',
    );
  }, [group, products, taken, storeType, curveTiers, curveDistributions, productPacks]);
  return { candidates, taken, isLoading };
}

interface Props {
  group: ComboRowGroup;
  groupIndex: number;
  /** Unidades ya elegidas en pantalla (página del combo), por pickKey. */
  reserved?: Record<string, number>;
  /** Texto del botón. Sin `onAdd` no hay botón: la elección se informa con `onChange`. */
  cta?: string;
  onAdd?: (line: CartItem) => void;
  onChange?: (line: CartItem | null) => void;
  /** Cuántos productos mostrar antes de «Ver más». */
  pageSize?: number;
}

const chip = (on: boolean, off: boolean): string =>
  `inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-button border px-3 text-[calc(13px_*_var(--font-scale,1))] font-semibold transition-colors ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-line text-text hover:border-text'
  } ${off ? 'cursor-not-allowed opacity-40 line-through' : ''}`;

/**
 * Elegir una prenda de un grupo del combo: producto, color y talle, con el stock
 * que queda de verdad (el de la tienda menos lo que ya está en el carrito). No
 * navega ni abre otra pantalla.
 */
export function ComboGroupPicker({ group, groupIndex, reserved, cta, onAdd, onChange, pageSize = 4 }: Props) {
  const storeType = useStoreType() ?? 'retail';
  const { candidates, taken, isLoading } = useComboCandidates(group, reserved);
  const buildLine = useComboLine();
  const [productId, setProductId] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const product = candidates.find((p) => p.id === productId) ?? (candidates.length === 1 ? candidates[0] : null);
  const ids = useMemo(() => (product ? [product.id] : []), [product?.id]);
  const { variantsByProduct, isLoading: loadingVariants } = useProductVariants(ids);

  // Variantes completas (con id) del producto elegido, acotadas a los colores del grupo.
  const variants = useMemo(() => {
    if (!product) return [];
    const fetched = variantsByProduct[product.id] ?? [];
    const full = applyStockOverrides({ ...product, product_variants: fetched });
    return groupVariants(group, product, full.product_variants as Variant[]);
  }, [product, variantsByProduct, group]);

  const left = (v: Variant) => (product ? stockLeft(product.id, v, taken) : 0);
  const colors = useMemo(() => Array.from(new Set(variants.filter((v) => v.color).map((v) => v.color as string))), [variants]);
  const colorsLeft = colors.filter((c) => variants.some((v) => v.color === c && left(v) > 0));
  const effColor = colors.length === 0 ? null : colorsLeft.length === 1 ? colorsLeft[0] : color != null && colors.includes(color) ? color : null;
  const ofColor = variants.filter((v) => colors.length === 0 || v.color === effColor);
  const sizes = sortSizes(Array.from(new Set(ofColor.filter((v) => v.size).map((v) => v.size as string))));
  const sizesLeft = sizes.filter((s) => ofColor.some((v) => v.size === s && left(v) > 0));
  const effSize = sizes.length === 0 ? null : sizesLeft.length === 1 ? sizesLeft[0] : size != null && sizes.includes(size) ? size : null;
  const variant =
    product && (colors.length === 0 || effColor != null) && (sizes.length === 0 || effSize != null)
      ? (ofColor.find((v) => (sizes.length === 0 || v.size === effSize) && left(v) > 0) ?? null)
      : null;

  const line = useMemo(() => (product && variant ? buildLine(product, variant) : null), [product, variant, buildLine]);
  const lineKey = line ? pickKey(line.product_id, line.color, line.size) : '';
  useEffect(() => {
    onChange?.(line);
    // Sólo cuando cambia la variante elegida (la línea se rearma en cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey]);

  const label = comboGroupLabel(group, groupIndex);
  if (isLoading && candidates.length === 0) {
    return <p className="py-3 text-[calc(13px_*_var(--font-scale,1))] text-subtle" aria-busy="true">Buscando opciones…</p>;
  }
  if (candidates.length === 0) {
    return <p className="py-3 text-[calc(13px_*_var(--font-scale,1))] text-subtle">Por ahora no hay stock de {label} para este combo.</p>;
  }

  const shown = showAll ? candidates : candidates.slice(0, pageSize);
  const missing = !product
    ? 'Elegí un producto'
    : loadingVariants && variants.length === 0
      ? 'Cargando talles…'
      : colors.length > 0 && effColor == null
        ? 'Elegí un color'
        : sizes.length > 0 && effSize == null
          ? 'Elegí un talle'
          : !variant
            ? 'Sin stock'
            : null;

  return (
    <div className="space-y-3" data-combo-picker={group.id}>
      {candidates.length > 1 && (
        <div>
          <ul className="space-y-1.5">
            {shown.map((p) => {
              const on = product?.id === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setProductId(p.id);
                      setColor(null);
                      setSize(null);
                    }}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors ${
                      on ? 'border-text' : 'border-line hover:border-text'
                    }`}
                  >
                    {p.image_url ? (
                      <FotoMiniatura src={p.image_url} alt="" className="h-11 w-11 flex-shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="h-11 w-11 flex-shrink-0 rounded-md bg-secondary" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text">{p.name}</span>
                      {storeType === 'wholesale' ? (
                        <span className="block text-[calc(12px_*_var(--font-scale,1))] font-semibold text-text">{formatPrice(p.wholesale_price ?? 0)}</span>
                      ) : (
                        <PriceStack product={p} variant="compact" />
                      )}
                    </span>
                    {on && <Check className="h-4 w-4 flex-shrink-0 text-text" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {candidates.length > pageSize && !showAll && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="mt-1 min-h-[44px] text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text underline underline-offset-4"
            >
              Ver las {candidates.length} opciones
            </button>
          )}
        </div>
      )}

      {candidates.length === 1 && product && (
        <div className="flex items-center gap-3">
          {product.image_url ? (
            <FotoMiniatura src={product.image_url} alt="" className="h-11 w-11 flex-shrink-0 rounded-md object-cover" />
          ) : (
            <span className="h-11 w-11 flex-shrink-0 rounded-md bg-secondary" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text">{product.name}</span>
            {storeType === 'wholesale' ? (
              <span className="block text-[calc(12px_*_var(--font-scale,1))] font-semibold text-text">{formatPrice(product.wholesale_price ?? 0)}</span>
            ) : (
              <PriceStack product={product} variant="compact" />
            )}
          </span>
        </div>
      )}

      {product && colors.length > 1 && (
        <div role="group" aria-label="Color" className="flex flex-wrap gap-2">
          {colors.map((c) => {
            const off = !colorsLeft.includes(c);
            return (
              <button
                key={c}
                type="button"
                disabled={off}
                aria-pressed={effColor === c}
                onClick={() => {
                  setColor(c);
                  setSize(null);
                }}
                className={chip(effColor === c, off)}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}

      {product && sizes.length > 1 && (colors.length === 0 || effColor != null) && (
        <div role="group" aria-label="Talle" className="flex flex-wrap gap-2">
          {sizes.map((s) => {
            const off = !sizesLeft.includes(s);
            return (
              <button key={s} type="button" disabled={off} aria-pressed={effSize === s} onClick={() => setSize(s)} className={chip(effSize === s, off)}>
                {s}
              </button>
            );
          })}
        </div>
      )}

      {onAdd && (
        <button
          type="button"
          disabled={!line}
          onClick={() => line && onAdd(line)}
          className="min-h-[48px] w-full rounded-button bg-primary px-4 text-[calc(14px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {missing ?? cta ?? 'Sumar al carrito'}
        </button>
      )}
    </div>
  );
}
