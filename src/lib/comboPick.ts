// ============================================================================
// Elegir una prenda para completar un combo (carrito y página del combo).
// Puro, sin React: qué productos entran en un grupo, con qué colores, y cuánto
// stock REAL queda de cada talle descontando lo que ya está en el carrito.
// El criterio de qué entra en un grupo es el del motor (comboPromotions.mjs).
// ============================================================================
import { comboGroupColorsForProduct, productMatchesComboGroup } from './comboPromotions.mjs';
import type { ComboRowGroup } from './comboTexts.mjs';
import { resolvePricePair } from './utils';
import type { CartPriceConfig } from './cartAmounts';
import type { CartCombosResult, CartComboSuggestion } from './cartCombos';
import type { CartItem, Product } from './types';

const norm = (s: string | null | undefined): string => (s ?? '').trim().toLowerCase();

/** Clave de una variante por producto, color y talle (las cards no traen el id de la variante). */
export const pickKey = (productId: string, color: string | null | undefined, size: string | null | undefined): string =>
  `${productId}|${norm(color)}|${norm(size)}`;

type StockVariant = { size: string | null; color: string | null; stock?: number | null };
type PickProduct = Pick<Product, 'id' | 'categories'> & { product_variants?: StockVariant[] | null };

/** Unidades de cada variante ya comprometidas: las del carrito más las reservadas en pantalla. */
export function takenUnits(cart: CartItem[], reserved?: Record<string, number>): Map<string, number> {
  const taken = new Map<string, number>(Object.entries(reserved ?? {}));
  for (const it of cart) {
    const k = pickKey(it.product_id, it.color, it.size);
    taken.set(k, (taken.get(k) ?? 0) + (Number(it.qty) || 0));
  }
  return taken;
}

/** Stock que queda de una variante después de lo comprometido. */
export function stockLeft(productId: string, v: StockVariant, taken: Map<string, number>): number {
  return Math.max(0, (v.stock ?? 0) - (taken.get(pickKey(productId, v.color, v.size)) ?? 0));
}

/**
 * Colores del producto que valen para el grupo: null = todos; si el grupo lo
 * acota a algunos colores, sólo esos (en minúsculas y sin espacios).
 */
export function groupColorFilter(group: ComboRowGroup, product: Pick<Product, 'id' | 'categories'>): Set<string> | null {
  const colors = comboGroupColorsForProduct(group, product.id, product.categories ?? []);
  return colors.length ? new Set(colors.map(norm)) : null;
}

/** Variantes del producto que entran en el grupo (por color). */
export function groupVariants<V extends StockVariant>(group: ComboRowGroup, product: Pick<Product, 'id' | 'categories'>, variants: V[]): V[] {
  const filter = groupColorFilter(group, product);
  return filter ? variants.filter((v) => filter.has(norm(v.color))) : variants;
}

/** Unidades con stock que quedan de un producto para el grupo. */
export function groupUnitsLeft(group: ComboRowGroup, product: PickProduct, taken: Map<string, number>): number {
  return groupVariants(group, product, product.product_variants ?? []).reduce((n, v) => n + stockLeft(product.id, v, taken), 0);
}

/** Productos de la tienda que entran en el grupo y todavía tienen stock para sumar. */
export function groupCandidates<P extends PickProduct>(group: ComboRowGroup, products: P[], taken: Map<string, number>): P[] {
  const seen = new Set<string>();
  return products.filter((p) => {
    if (seen.has(p.id) || !productMatchesComboGroup(p, group)) return false;
    seen.add(p.id);
    return groupUnitsLeft(group, p, taken) > 0;
  });
}

/**
 * ¿Lo que le falta al combo se puede completar con el stock que queda? Un combo
 * que no se puede terminar no se sugiere.
 */
export function suggestionCompletable(s: CartComboSuggestion, products: PickProduct[], taken: Map<string, number>): boolean {
  return s.missing.every((m) => {
    const group = s.combo.groups.find((g) => g.id === m.groupId);
    if (!group) return false;
    let left = 0;
    for (const p of products) {
      if (!productMatchesComboGroup(p, group)) continue;
      left += groupUnitsLeft(group, p, taken);
      if (left >= m.qty) return true;
    }
    return false;
  });
}

/**
 * Ahorro por combos que muestra el carrito, que todavía no sabe el medio de pago.
 *  - Si el subtotal muestra contado y tarjeta por separado: el de la base del
 *    número grande (contado contra contado, tarjeta contra tarjeta).
 *  - Si el combo deja un solo precio: el MENOR de los dos ahorros, que es el que
 *    se cumple con cualquier medio (nunca se promete más de lo que se descuenta).
 *  - Si descuenta en un solo medio de pago, ese importe con su aclaración.
 */
export function comboSavingsShown(
  combos: Pick<CartCombosResult, 'savingsCard' | 'savingsCash'>,
  sums: { cashSubtotal: number; cardSubtotal: number },
  config: CartPriceConfig,
): { amount: number; note: string } | null {
  const { savingsCard: card, savingsCash: cash } = combos;
  if (card <= 0 && cash <= 0) return null;
  if (cash <= 0) return { amount: card, note: 'con tarjeta' };
  if (card <= 0) return { amount: cash, note: config.cashLabel };
  const pair = resolvePricePair(config, sums.cashSubtotal, sums.cardSubtotal);
  if (!pair.isCash) return { amount: Math.min(card, cash), note: '' };
  return { amount: pair.cardFirst ? card : cash, note: '' };
}
