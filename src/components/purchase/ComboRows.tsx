import { useMemo, type ReactNode } from 'react';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { representativeVariant } from '@/hooks/usePurchaseOptions';
import { useComboLine } from '@/components/combo/useComboLine';
import type { ComboHint } from '@/components/combo/ComboProductHint';
import { groupCandidates, groupVariants, takenUnits } from '@/lib/comboPick';
import { comboOption } from '@/lib/comboPurchase';
import { lineBig, type ComboOption } from '@/lib/purchaseOptions';
import { getPriceInfo, productCategories } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';

/**
 * Opciones de combo de la ficha, con total y ahorro estimados con las prendas
 * reales que lo completan (la más barata y la más cara con stock). Usa el
 * catálogo y el selector de combos: este módulo se descarga aparte, sólo si el
 * producto participa de algún combo (una tienda sin combos no lo pide).
 */
export function useComboOptions(hints: ComboHint[], product: Product, variants: Variant[], color: string | null, size: string | null): ComboOption[] {
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { products } = useProducts();
  const { items } = useCart();
  const { engine, categoriesByProduct } = useCombos();
  const { promotions } = usePromotions();
  const buildLine = useComboLine();

  return useMemo(() => {
    if (!engine || hints.length === 0) return [];
    const taken = takenUnits(items);
    const categories = productCategories(product);
    const out: ComboOption[] = [];
    for (const { combo } of hints) {
      const own = combo.groups.find((g) =>
        color ? engine.lineMatchesComboGroup({ productId: product.id, categories, color }, g) : engine.productMatchesComboGroup({ id: product.id, categories }, g),
      );
      if (!own) continue;
      const ownV = representativeVariant(groupVariants(own, product, variants), color, size);
      if (!ownV) continue;
      const ownLine = buildLine(product, ownV);
      const cheapest: CartItem[] = [];
      const priciest: CartItem[] = [];
      const thumbs: string[] = [];
      let ok = true;
      for (const g of combo.groups) {
        const need = g.id === own.id ? g.qty - 1 : g.qty;
        if (need <= 0) continue;
        const lines = groupCandidates(g, products, taken)
          .filter((p) => getPriceInfo(p).mainPrice > 0)
          .map((p) => {
            const v = groupVariants(g, p, p.product_variants ?? []).find((x) => (x.stock ?? 0) > 0);
            return v ? { p, line: { ...buildLine(p, { ...v, id: v.id ?? '' } as Variant), qty: need } } : null;
          })
          .filter((x): x is { p: Product; line: CartItem } => !!x)
          .sort((a, b) => lineBig(a.line, config) - lineBig(b.line, config));
        if (lines.length === 0) {
          ok = false;
          break;
        }
        cheapest.push(lines[0].line);
        priciest.push(lines[lines.length - 1].line);
        if (lines[0].p.image_url) thumbs.push(lines[0].p.image_url);
      }
      if (!ok) continue;
      const opt = comboOption({
        combo,
        ownGroupId: own.id,
        ownLine,
        cheapest,
        priciest,
        thumbs: [ownV.image_url || product.image_url || '', ...thumbs].filter(Boolean).slice(0, 2),
        ctx: { promotions, storeType, combos: [combo], engine, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', categoriesByProduct },
        config,
      });
      if (opt) out.push(opt);
    }
    return out;
  }, [engine, hints, items, product, variants, color, size, products, promotions, storeType, config, categoriesByProduct, buildLine]);
}

export interface ComboRowsProps {
  hints: ComboHint[];
  product: Product;
  variants: Variant[];
  color: string | null;
  size: string | null;
  render: (o: ComboOption) => ReactNode;
}

/** Calcula las opciones de combo y las pinta con `render` (cada plantilla con lo suyo). */
export default function ComboRows({ hints, product, variants, color, size, render }: ComboRowsProps) {
  const options = useComboOptions(hints, product, variants, color, size);
  return <>{options.map(render)}</>;
}
