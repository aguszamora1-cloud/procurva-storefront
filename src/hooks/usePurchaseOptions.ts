import { useMemo, useState, useEffect } from 'react';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { useComboHints, type ComboHint } from '@/components/combo/ComboProductHint';
import { buildSingleCartItem } from '@/lib/tierPurchase';
import { getPriceInfo, productCategories } from '@/lib/utils';
import { cardAvailable } from '@/lib/payMethods';
import {
  quantityThresholds,
  nounFromCategory,
  nounFromSingular,
  unitsLabel,
  unitsOptionsFromQuantity,
  unitsOptionsFromTiers,
  type Noun,
  type UnitsOption,
} from '@/lib/purchaseOptions';
import { resolvePricePair } from '@/lib/utils';
import type { TierPurchase } from '@/hooks/useTierPurchase';
import type { CartItem, Product, Variant } from '@/lib/types';

export interface PurchaseOptionsState {
  /** Hay algo para elegir (más de una cantidad o algún combo). */
  show: boolean;
  /** Opciones por unidades: «1 remera», «2 remeras»… (vacío si sólo hay combos y la base). */
  units: UnitsOption[];
  /** Las cantidades salen de promos por cantidad (no de escalones): se agrega N de la misma variante. */
  quantityMode: boolean;
  /** Unidades elegidas (1 = la compra suelta de siempre). */
  activeUnits: number;
  selectUnits: (n: number) => void;
  /** Combos de los que participa el producto (con el color elegido). */
  comboHints: ComboHint[];
  /** Sustantivo para contar («remera»), o null («unidad»). */
  noun: Noun | null;
  /** Mostrar el precio de tarjeta como renglón chico. */
  showCardLine: boolean;
  /** Totales del escalón elegido (más de 1 unidad), para la vista previa del cupón. */
  activeTierTotals: { cash: number; card: number } | null;
}

/** Variante que representa al producto para estimar precios: la elegida o la primera con stock. */
export function representativeVariant(variants: Variant[], color: string | null, size: string | null): Variant | null {
  const ok = (v: Variant) => (v.stock ?? 0) > 0;
  return (
    variants.find((v) => (!color || v.color === color) && (!size || v.size === size) && ok(v)) ??
    variants.find((v) => (!color || v.color === color) && ok(v)) ??
    variants.find(ok) ??
    variants[0] ??
    null
  );
}

/**
 * «Elegí cómo comprar» en la ficha: junta los escalones «Llevá N», las promos
 * por cantidad y los combos del producto. Los escalones siguen viviendo en
 * useTierPurchase (estado, filas por unidad y agregado); acá sólo se traducen a
 * opciones con total y ahorro. Sin escalones, las promos por cantidad pasan a
 * ser opciones (se agregan N unidades de la variante elegida y el carrito aplica
 * la promo sola, como siempre).
 */
export function usePurchaseOptions(args: {
  product: Product | null;
  variants: Variant[];
  selectedColor: string | null;
  selectedSize: string | null;
  tier: TierPurchase;
  /** Unidades de la promo por cantidad, si las guarda otro (la ficha de las plantillas). */
  units?: { value: number; set: (n: number) => void };
}): PurchaseOptionsState {
  const { product, variants, selectedColor, selectedSize, tier } = args;
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { promotions, priceFor, promoForProduct } = usePromotions();
  const comboHints = useComboHints(storeType === 'wholesale' ? null : product, selectedColor);
  const [ownUnits, setOwnUnits] = useState(1);
  useEffect(() => setOwnUnits(1), [product?.id]);
  const qtyUnits = args.units?.value ?? ownUnits;
  const setQtyUnits = args.units?.set ?? setOwnUnits;

  const categories = product ? productCategories(product) : [];
  const ownGroupLabel = comboHints[0]?.combo.groups.find((g) => g.items.some((i) => i.type === 'category' && categories.includes(i.id)))?.label ?? null;
  const firstCategory = categories[0];
  const noun = useMemo(() => nounFromCategory(firstCategory) ?? nounFromSingular(ownGroupLabel), [firstCategory, ownGroupLabel]);

  // Línea suelta de la variante elegida (o la que representa al producto), con el
  // precio de la ficha: la base de las opciones por promo por cantidad.
  const line = useMemo<CartItem | null>(() => {
    if (!product) return null;
    const v = representativeVariant(variants, selectedColor, selectedSize);
    if (!v) return null;
    const { mainPrice, cashPrice } = getPriceInfo(product, { size: v.size, color: v.color });
    return buildSingleCartItem({
      product,
      categories,
      variant: v,
      finalPrice: priceFor(mainPrice, product, v.color).finalPrice,
      finalCash: cashPrice != null ? priceFor(cashPrice, product, v.color).finalPrice : null,
      mainPrice,
      cashPrice,
      promo: promoForProduct(product, v.color),
      fallbackImage: product.image_url ?? null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, variants, selectedColor, selectedSize, priceFor, promoForProduct]);

  const quantity = useMemo(() => {
    if (!product || !line || tier.hasTiers || storeType === 'wholesale' || !config.showQuantityOnProduct) return [] as UnitsOption[];
    const mins = quantityThresholds(product, selectedColor, promotions, storeType);
    return unitsOptionsFromQuantity(line, mins, noun, { promotions, storeType }, config);
  }, [product, line, tier.hasTiers, selectedColor, promotions, storeType, noun, config]);

  const tiers = useMemo(
    () => (tier.hasTiers ? unitsOptionsFromTiers(tier.tierOptions, noun, config) : []),
    // tierOptions se rearma en cada render: alcanza con sus números.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tier.hasTiers, JSON.stringify(tier.tierOptions), noun, config],
  );

  const quantityMode = !tier.hasTiers && quantity.length > 1;
  let units: UnitsOption[] = tier.hasTiers ? tiers : quantity;
  // Sólo combos: la compra suelta va como primera opción, elegida por defecto.
  if (units.length === 0 && comboHints.length > 0 && line) {
    const cash = typeof line.unit_price_cash === 'number' ? line.unit_price_cash : line.unit_price;
    units = [
      {
        kind: 'units', key: 'u1', label: unitsLabel(1, noun), units: 1, source: 'single',
        totalCash: cash, totalCard: line.unit_price, pair: resolvePricePair(config, cash, line.unit_price), strike: null, savings: 0,
      },
    ];
  }
  const activeUnits = tier.hasTiers ? tier.tierUnits : quantityMode ? qtyUnits : 1;
  const activeTier = tier.hasTiers && activeUnits > 1 ? tiers.find((o) => o.units === activeUnits) : undefined;
  return {
    activeTierTotals: activeTier ? { cash: activeTier.totalCash, card: activeTier.totalCard } : null,
    show: units.length > 1 || comboHints.length > 0,
    units,
    quantityMode,
    activeUnits,
    selectUnits: (n) => (tier.hasTiers ? tier.setTierUnits(n) : setQtyUnits(n)),
    comboHints,
    noun,
    showCardLine: !!config.quantityTiersShowCardPrice && cardAvailable(config),
  };
}
