// ============================================================================
// «Elegí cómo comprar»: las alternativas de compra de una ficha en un solo lugar
// (escalones «Llevá N», promos por cantidad y combos), con el total y el ahorro
// de cada una.
//
// Puro, sin React ni Supabase. NO hay fórmulas comerciales propias: cada número
// sale de pasar un carrito hipotético por el MISMO camino que el carrito y el
// checkout (promos por cantidad → priceCartItems → combos → sumCartSubtotals), o
// de los escalones que ya calculó lib/tierPurchase. Lo que acá se decide es sólo
// qué opciones mostrar, en qué orden y con qué texto.
// ============================================================================
import { priceCartItems } from './cart';
import { sumCartSubtotals } from './cartAmounts';
import { noCombos } from './comboLines';
import type { ComboRow } from './comboTexts.mjs';
import { computeQuantityPromos, isQuantityPromo, promoAppliesToProduct, promoDiscountValue, type Promotion } from './promotions';
import { qtyPromoLines } from './qtyPromoLines';
import { resolvePricePair, type PricePair } from './utils';
import type { CartCombosOptions, CartCombosResult } from './cartCombos';
import type { QuantityTierOption } from '@/components/QuantityTierSelector';
import type { CartItem, StoreConfig, StoreType } from './types';

/** Lo que necesita resolvePricePair (la dupla contado / tarjeta de la tienda). */
export type PairConfig = Pick<StoreConfig, 'priceDisplay' | 'cashLabel'> & Partial<Pick<StoreConfig, 'priceEmphasis' | 'mercadopagoEnabled'>>;

/** Sólo la función del motor que hace falta (llega descargada aparte, por CombosContext). */
export interface ComboEngineLike {
  applyCartCombos: (priced: CartItem[], combos: ComboRow[] | null | undefined, opts: CartCombosOptions) => CartCombosResult;
}

export interface CartSimContext {
  promotions: Promotion[];
  storeType: StoreType;
  /** Combos a considerar (vacío = el carrito sin combos). */
  combos?: ComboRow[];
  /** El motor de combos; null = sin combos. */
  engine?: ComboEngineLike | null;
  accountMoneyAtCard?: boolean;
  categoriesByProduct?: Record<string, string[]>;
}

export interface CartSim {
  /** Las líneas valorizadas (promos por cantidad y combos aplicados). */
  items: CartItem[];
  cashSubtotal: number;
  cardSubtotal: number;
  combos: CartCombosResult;
}

export { qtyPromoLines };

/**
 * Un carrito por el mismo camino que el real (useCartPromos + useCartCoupon):
 * promos por cantidad, priceCartItems, combos y la suma de contado y tarjeta.
 */
export function simulateCart(items: CartItem[], ctx: CartSimContext): CartSim {
  const byLine = computeQuantityPromos(qtyPromoLines(items), ctx.promotions, ctx.storeType);
  const priced = priceCartItems(items, byLine, ctx.storeType);
  const combos =
    ctx.engine && ctx.combos && ctx.combos.length > 0
      ? ctx.engine.applyCartCombos(priced, ctx.combos, {
          storeType: ctx.storeType,
          accountMoneyAtCard: ctx.accountMoneyAtCard,
          rawItems: items,
          categoriesByProduct: ctx.categoriesByProduct,
        })
      : noCombos(priced);
  const { cashSubtotal, cardSubtotal } = sumCartSubtotals(combos.items);
  return { items: combos.items, cashSubtotal, cardSubtotal, combos };
}

// ── Textos ────────────────────────────────────────────────────────────────────

/**
 * Sustantivo en singular para contar unidades: «remera», «pantalón», «chomba».
 * Sale de la categoría del producto, que en el rubro se escribe en plural
 * («Remeras», «Pantalones»). Si no es UNA palabra en plural (varias palabras,
 * «Ropa», «Calzado», «Indumentaria»), devuelve null y el texto dice «unidad»:
 * mejor genérico que «2 ropas».
 */
export function singularNoun(label: string | null | undefined): string | null {
  const w = String(label ?? '').trim().toLowerCase();
  if (!w || /\s/.test(w) || w.length < 4 || w.length > 24 || !/^[a-záéíóúñü]+s$/.test(w)) return null;
  if (w.endsWith('ones')) return `${w.slice(0, -4)}ón`; // pantalones, camisones, cinturones
  if (w.endsWith('ces')) return `${w.slice(0, -3)}z`; // lápices
  if (/[aeiouáéó]s$/.test(w) && !/[^aeiouáéó]es$/.test(w)) return w.slice(0, -1); // remeras, buzos, bikinis
  if (/[lrdn]es$/.test(w)) return w.slice(0, -2); // collares, suéteres
  if (/[^aeiouáéós]s$/.test(w)) return w.slice(0, -1); // shorts, jeans, sweaters, tops
  if (/tes$/.test(w)) return w.slice(0, -1); // lentes
  return null;
}

/** Sustantivo para contar, en singular y en plural. */
export interface Noun {
  one: string;
  many: string;
}

/**
 * Sustantivo a partir de la categoría («Remeras» → remera / remeras). El plural
 * es la misma categoría: singularNoun sólo acepta una palabra en plural.
 */
export function nounFromCategory(label: string | null | undefined): Noun | null {
  const one = singularNoun(label);
  return one ? { one, many: String(label).trim().toLowerCase() } : null;
}

/**
 * Sustantivo a partir de una etiqueta en singular («remera», la del grupo del
 * combo). Sólo los casos sin dudas (una palabra terminada en vocal sin tilde:
 * remera → remeras, buzo → buzos); lo demás cuenta «unidades».
 */
export function nounFromSingular(label: string | null | undefined): Noun | null {
  const w = String(label ?? '').trim().toLowerCase();
  return /^[a-zñ]{3,24}[aeo]$/.test(w) ? { one: w, many: `${w}s` } : null;
}

/** «1 remera», «2 remeras», «3 unidades» (sin sustantivo). */
export function unitsLabel(units: number, noun: Noun | null): string {
  if (!noun) return units === 1 ? '1 unidad' : `${units} unidades`;
  return units === 1 ? `1 ${noun.one}` : `${units} ${noun.many}`;
}

// ── Opciones ──────────────────────────────────────────────────────────────────

interface OptionBase {
  key: string;
  label: string;
  /** Totales de la opción, en cada modo de pago. */
  totalCash: number;
  totalCard: number;
  /** Lo que se muestra (resolvePricePair): grande, chico y etiquetas. */
  pair: PricePair;
  /** Precio de comprar lo mismo sin el beneficio, en el modo del precio grande. null = no se tacha. */
  strike: number | null;
  /** Ahorro real, en el modo del precio grande (0 = sin ahorro). */
  savings: number;
}

export interface UnitsOption extends OptionBase {
  kind: 'units';
  units: number;
  /** De dónde sale: escalón de la categoría o promo por cantidad. */
  source: 'tier' | 'quantity' | 'single';
}

export interface ComboOption extends OptionBase {
  kind: 'combo';
  combo: ComboRow;
  /** Grupo del combo que ocupa este producto. */
  ownGroupId: string;
  /** El total depende de la prenda que se elija: se muestra «desde». */
  totalFrom: boolean;
  /** El ahorro depende de la prenda que se elija: «hasta» el mayor. */
  savingsUpTo: boolean;
  /** Fotos de las prendas que completan el combo (para la miniatura). */
  thumbs: string[];
}

export type PurchaseOption = UnitsOption | ComboOption;

const bigOf = (cash: number, card: number, config: PairConfig): number => resolvePricePair(config, cash, card).big;

/** Precio de N unidades sin beneficio, en el modo del precio grande. */
function strikeFor(baseCash: number, baseCard: number, units: number, pair: PricePair): number {
  return pair.cardFirst || !pair.isCash ? baseCard * units : baseCash * units;
}

/**
 * Opciones por unidades a partir de los escalones «Llevá N» ya calculados
 * (buildTierOptions). Totales = precio por unidad × unidades, que es como se
 * agregan las líneas del escalón.
 */
export function unitsOptionsFromTiers(tiers: QuantityTierOption[], noun: Noun | null, config: PairConfig): UnitsOption[] {
  const base = tiers.find((t) => t.units === 1) ?? tiers[0];
  if (!base) return [];
  const baseCash = base.unitPrice;
  const baseCard = base.cardPrice ?? base.unitPrice;
  return tiers.map((t) => {
    const cash = t.unitPrice * t.units;
    const card = (t.cardPrice ?? t.unitPrice) * t.units;
    const pair = resolvePricePair(config, cash, card);
    const full = strikeFor(baseCash, baseCard, t.units, pair);
    const savings = Math.max(0, full - pair.big);
    return {
      kind: 'units' as const,
      key: `u${t.units}`,
      label: unitsLabel(t.units, noun),
      units: t.units,
      source: t.units === 1 ? ('single' as const) : ('tier' as const),
      totalCash: cash,
      totalCard: card,
      pair,
      strike: savings > 0 ? full : null,
      savings,
    };
  });
}

/** Mínimos de las promos por cantidad que alcanzan a este producto (ordenados, sin repetir). */
export function quantityThresholds(
  product: { id: string; categories?: string[] | null },
  color: string | null,
  promotions: Promotion[],
  storeType: StoreType,
  max = 3,
): number[] {
  const mins = new Set<number>();
  for (const p of promotions) {
    if (!isQuantityPromo(p) || promoDiscountValue(p, storeType) <= 0) continue;
    if (!promoAppliesToProduct(p, { id: product.id, categories: product.categories ?? null }, storeType, color)) continue;
    const m = Math.max(2, Math.floor(Number(p.min_quantity ?? 2)));
    if (m <= 30) mins.add(m);
  }
  return Array.from(mins).sort((a, b) => a - b).slice(0, max);
}

/**
 * Opciones por unidades a partir de las promos por cantidad: «1», y cada mínimo.
 * Cada total sale de simular N unidades de la línea en el carrito, así que es
 * exactamente lo que va a cobrar el checkout (incluida la base tarjeta y el tope
 * de descuento de cada promo).
 */
export function unitsOptionsFromQuantity(line: CartItem, thresholds: number[], noun: Noun | null, ctx: CartSimContext, config: PairConfig): UnitsOption[] {
  if (thresholds.length === 0) return [];
  const one = simulateCart([{ ...line, qty: 1 }], { ...ctx, combos: [], engine: null });
  return [1, ...thresholds].map((units) => {
    const sim = units === 1 ? one : simulateCart([{ ...line, qty: units }], { ...ctx, combos: [], engine: null });
    const pair = resolvePricePair(config, sim.cashSubtotal, sim.cardSubtotal);
    const full = strikeFor(one.cashSubtotal, one.cardSubtotal, units, pair);
    const savings = Math.max(0, full - pair.big);
    return {
      kind: 'units' as const,
      key: `u${units}`,
      label: unitsLabel(units, noun),
      units,
      source: units === 1 ? ('single' as const) : ('quantity' as const),
      totalCash: sim.cashSubtotal,
      totalCard: sim.cardSubtotal,
      pair,
      strike: savings > 0 ? full : null,
      savings,
    };
  });
}

/** ¿El precio grande de este par es el de tarjeta? */
export const isCardMode = (p: PricePair): boolean => p.cardFirst || !p.isCash;

// Total, ahorro y «pagás de más» de un combo: en lib/comboPurchase (descarga aparte).

/** Precio grande de una línea suelta (para elegir la prenda más barata y la más cara). */
export function lineBig(line: CartItem, config: PairConfig): number {
  return bigOf(typeof line.unit_price_cash === 'number' ? line.unit_price_cash : line.unit_price, line.unit_price, config);
}
