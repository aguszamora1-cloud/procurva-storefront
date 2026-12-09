/**
 * Precio por VARIANTE (talle x color) — ajuste sobre el precio de la ficha.
 *
 * ESPEJO EXACTO de procurva2/lib/sizePrice.ts (el ERP) y de la función SQL
 * public.storefront_size_price (migración 20260907), que es la que usa el
 * detector de precios del checkout. Los tres tienen que cambiar en el mismo
 * deploy: si el precio que arma esta tienda no coincide con el que recalcula el
 * SQL, cada pedido con un talle ajustado queda marcado como discrepancia.
 *
 * El comercio carga en la ficha un AJUSTE por variante, no un precio:
 *
 *   { "XL::Negro": { type: 'amount', value: 1500 }, "XXL": { type: 'percent', value: 10 } }
 *
 * DOS TIPOS DE CLAVE (20261204):
 *   · "TALLE::COLOR" -> una sola variante. Es lo que escribe la ficha hoy.
 *   · "TALLE"        -> todos los colores de ese talle (formato viejo, 20260907).
 *   Si están las dos, gana la de la variante.
 *
 * DÓNDE ENTRA EN LA CADENA (importa el orden):
 *
 *   precio de la ficha por medio de pago (getPriceInfo)  ->  AJUSTE POR TALLE
 *   ->  promociones  ->  escalón por categoría  ->  cupón
 *
 * Sólo aplica al canal MINORISTA y a la venta suelta: el mayorista se precia por
 * curvas y packs, que traen su propio precio por unidad.
 *
 * El talle y el color son texto libre (product_variants), así que la búsqueda
 * es tolerante a mayúsculas y espacios.
 */

export type SizeAdjustmentType = 'amount' | 'percent';

export interface SizePriceAdjustment {
  type: SizeAdjustmentType;
  /** Monto (`amount`) o porcentaje (`percent`). Puede ser negativo. */
  value: number;
}

export type SizePriceAdjustments = Record<string, SizePriceAdjustment>;

/** Lo mínimo que se le pide al producto. */
export interface HasSizeAdjustments {
  size_price_adjustments?: SizePriceAdjustments | Record<string, unknown> | null;
}

/** Redondeo a 2 decimales, para que un porcentaje no deje $22000.000000000004. */
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * A qué se le pide el precio: una variante ({ size, color }) o un talle suelto
 * (texto). Con el talle solo no se puede encontrar el precio cargado para UN
 * color, así que siempre que haya variante hay que pasarla entera.
 */
export type VariantRef = string | null | undefined | { size?: string | null; color?: string | null };

/** Comparación de talles (y colores) tolerante: es texto libre del comercio. */
export const normalizeSize = (size?: string | null): string =>
  String(size ?? '').trim().toLocaleUpperCase('es');

/** Separador de la clave por variante. Es el mismo en el ERP y en el SQL. */
export const VARIANT_KEY_SEPARATOR = '::';

const refSize = (ref: VariantRef): string => (ref && typeof ref === 'object' ? String(ref.size ?? '') : String(ref ?? ''));
const refColor = (ref: VariantRef): string => (ref && typeof ref === 'object' ? String(ref.color ?? '') : '');

/** Valida lo que venga de la base (jsonb: puede traer cualquier cosa). */
export function parseSizeAdjustments(raw: unknown): SizePriceAdjustments {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: SizePriceAdjustments = {};
  for (const [size, adj] of Object.entries(raw as Record<string, any>)) {
    if (!size || !adj || typeof adj !== 'object') continue;
    const type: SizeAdjustmentType = adj.type === 'percent' ? 'percent' : 'amount';
    const value = Number(adj.value);
    if (!Number.isFinite(value) || value === 0) continue;
    out[size] = { type, value };
  }
  return out;
}

/** ¿El producto tiene al menos una variante con precio distinto? */
export function hasSizeAdjustments(product?: HasSizeAdjustments | null): boolean {
  return Object.keys(parseSizeAdjustments(product?.size_price_adjustments)).length > 0;
}

/**
 * El ajuste de una variante (o de un talle), o null. Primero la clave de la
 * variante ("talle::color"); si no hay, la del talle.
 */
export function adjustmentForSize(
  product?: HasSizeAdjustments | null,
  ref?: VariantRef,
): SizePriceAdjustment | null {
  if (!product?.size_price_adjustments) return null;
  const size = refSize(ref);
  const color = refColor(ref);
  const sizeNorm = normalizeSize(size);
  if (!sizeNorm) return null;
  const adjustments = parseSizeAdjustments(product.size_price_adjustments);
  const entries = Object.entries(adjustments);
  if (normalizeSize(color)) {
    const target = `${sizeNorm}${VARIANT_KEY_SEPARATOR}${normalizeSize(color)}`;
    for (const [key, adj] of entries) {
      if (normalizeSize(key) === target) return adj;
    }
  }
  const direct = adjustments[size];
  if (direct) return direct;
  for (const [key, adj] of entries) {
    if (normalizeSize(key) === sizeNorm) return adj;
  }
  return null;
}

/** Aplica un ajuste a un precio. Nunca devuelve negativo. */
export function applySizeAdjustment(price: number, adj?: SizePriceAdjustment | null): number {
  const base = Number(price) || 0;
  if (!adj) return base;
  const value = Number(adj.value) || 0;
  const result = adj.type === 'percent' ? base * (1 + value / 100) : base + value;
  return Math.max(0, round2(result));
}

/**
 * El precio de UNA variante ({ size, color }). `price` ya tiene que venir resuelto por medio de pago.
 * Un precio en 0 o negativo se devuelve tal cual: no se inventa un precio donde
 * el comercio no cargó ninguno.
 */
export function priceForSize(
  price: number,
  product?: HasSizeAdjustments | null,
  ref?: VariantRef,
): number {
  const base = Number(price) || 0;
  if (base <= 0) return base;
  return applySizeAdjustment(base, adjustmentForSize(product, ref));
}

/** Igual que priceForSize pero preserva el null (para cashPrice/comparePrice). */
export function priceForSizeOrNull(
  price: number | null,
  product?: HasSizeAdjustments | null,
  ref?: VariantRef,
): number | null {
  if (price == null) return null;
  return priceForSize(price, product, ref);
}

/**
 * Rango de precios de un producto, para el "Desde $X" de las cards del listado,
 * donde todavía no se eligió la variante. `variants` son las variantes del
 * producto ({ size, color }). Sin ajustes devuelve el precio pelado.
 */
export function sizePriceRange(
  price: number,
  product?: HasSizeAdjustments | null,
  variants?: VariantRef[],
): { min: number; max: number; varies: boolean } {
  const base = Number(price) || 0;
  if (base <= 0 || !hasSizeAdjustments(product) || !variants?.length) {
    return { min: base, max: base, varies: false };
  }
  let min = Infinity;
  let max = -Infinity;
  for (const ref of variants) {
    const p = applySizeAdjustment(base, adjustmentForSize(product, ref));
    if (p < min) min = p;
    if (p > max) max = p;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: base, max: base, varies: false };
  return { min, max, varies: min !== max };
}
