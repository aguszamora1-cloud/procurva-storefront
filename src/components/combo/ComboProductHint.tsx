import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Layers } from 'lucide-react';
import { useCombos } from '@/context/CombosContext';
import { lineMatchesComboGroup, productMatchesComboGroup } from '@/lib/comboPromotions.mjs';
import { comboProductHint, type ComboRow } from '@/lib/comboTexts.mjs';
import { formatPrice } from '@/lib/utils';
import type { Product } from '@/lib/types';

/** Cuántos combos se anuncian en una ficha. */
const MAX_HINTS = 2;

export interface ComboHint {
  combo: ComboRow;
  text: string;
}

/**
 * Combos vigentes de los que participa el producto, con el texto del cartel. Con
 * un color elegido sólo cuentan los grupos que aceptan ese color.
 */
export function useComboHints(product: Pick<Product, 'id' | 'categories'> | null | undefined, color?: string | null): ComboHint[] {
  const { combos } = useCombos();
  return useMemo(() => {
    if (!product || combos.length === 0) return [];
    const categories = Array.isArray(product.categories) ? product.categories.filter(Boolean) : [];
    const out: ComboHint[] = [];
    for (const combo of combos) {
      const own = (combo.groups ?? []).find((g) =>
        color ? lineMatchesComboGroup({ productId: product.id, categories, color }, g) : productMatchesComboGroup({ id: product.id, categories }, g),
      );
      if (!own) continue;
      const text = comboProductHint(combo, own.id, formatPrice);
      if (text) out.push({ combo, text });
      if (out.length >= MAX_HINTS) break;
    }
    return out;
  }, [combos, product?.id, product?.categories, color]);
}

/**
 * Cartel de la ficha: «Llevalo con un short y pagá $30.000 por el combo», con el
 * enlace a la página del combo. No cambia el precio de la ficha: el descuento se
 * aplica en el carrito cuando el combo queda completo.
 */
export function ComboProductHint({ product, color, className = '' }: { product: Pick<Product, 'id' | 'categories'>; color?: string | null; className?: string }) {
  const hints = useComboHints(product, color);
  if (hints.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {hints.map(({ combo, text }) => (
        <Link
          key={combo.id}
          to={`/combo/${combo.slug}`}
          data-combo-hint={combo.slug}
          className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 text-text transition-colors hover:border-text"
        >
          <Layers className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-[calc(13px_*_var(--font-scale,1))] font-semibold leading-snug">{text}</span>
          <span className="flex shrink-0 items-center gap-0.5 text-[calc(12px_*_var(--font-scale,1))] text-subtle">
            Ver combo
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </Link>
      ))}
    </div>
  );
}
