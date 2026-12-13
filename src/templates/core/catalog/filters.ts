/**
 * Núcleo del catálogo (VIS-03.A.5b): filtros de color, marca, segmento y precio.
 *
 * Lógica pura, sin estado, DOM ni React. El adaptador de React es
 * shared/useCatalogFilters.ts y la hoja la dibuja cada plantilla.
 *
 * Reglas (aprobadas por Agus el 07/12, VIS-03A5B-PROPUESTA.md):
 *  - Y entre filtros, O dentro de cada uno. Color y marca admiten varios valores;
 *    segmento, uno solo.
 *  - Texto libre (color, marca, segmento): se agrupa con la regla de Classic
 *    (`groupFreeValues` de pages/ProductList.tsx): sin distinguir mayúsculas,
 *    tildes, espacios repetidos ni caracteres de ancho cero; la etiqueta es la
 *    grafía más usada. No hay ninguna otra fusión por parecido («Azul» y «Azul
 *    marino» son colores distintos).
 *  - Color: sólo variantes con stock (del color de la tarjeta, si es por color).
 *    Con talle elegido, color y talle tienen que estar en la MISMA variante.
 *  - Marca: sólo `brand`, nunca el proveedor. Segmento: `segment`.
 *  - Precio: el que recibe el núcleo como función (el de la lista, el mismo que
 *    usa el orden; C4.5: el núcleo no calcula precios).
 *  - Precio en la URL (A.10, como Classic, lib/listFilters): `?precio_min=` y
 *    `?precio_max=`, cada uno por su lado, validados con `priceParam` de Classic
 *    (número no negativo, admite decimales; cualquier otra cosa = sin tope). Se aplica
 *    siempre, aunque la vista no ofrezca el filtro de precio, como en Classic. Enlaces
 *    viejos: sin ninguno de los dos, se lee `?precio=min-max`; al escribir se pasa a
 *    los parámetros nuevos y `?precio=` se quita.
 *  - Opciones: salen de la vista (categoría y búsqueda). Un filtro con menos de
 *    2 opciones no se ofrece; los valores de la URL que no son opciones
 *    ofrecidas se ignoran.
 *  - Conteos: cada opción cuenta los productos que quedarían con los demás
 *    filtros activos (incluido el talle) más esa opción.
 */
import type { Product } from '@/lib/types';
import { catalogCount, catalogSizesInStock } from './view';
import { PRICE_MAX_PARAM, PRICE_MIN_PARAM, priceParam } from '@/lib/listFilters';

/** Rango de precio; un extremo puede faltar. */
export interface PriceRange {
  min: number | null;
  max: number | null;
}

/** Lo elegido: claves normalizadas (las de la URL), ordenadas y sin repetidos. */
export interface FilterSelection {
  colors: string[];
  brands: string[];
  segment: string | null;
  price: PriceRange | null;
}

export type FilterFacet = 'colors' | 'brands' | 'segment' | 'price';

export interface FilterOption {
  key: string;
  label: string;
  /** Productos de la vista con este valor (sin los demás filtros): ordena los colores. */
  n: number;
}

/** Opciones que ofrece la vista. Lista vacía o `price: null` = ese filtro no se ofrece. */
export interface FilterFacets {
  colors: FilterOption[];
  brands: FilterOption[];
  segments: FilterOption[];
  price: { min: number; max: number } | null;
}

/** Parámetros de la URL. `price` es el de antes (`min-max`): sólo se lee (A.10). */
export const FILTER_PARAMS = { colors: 'color', brands: 'marca', segment: 'segmento', price: 'precio' } as const;
/** Precio como Classic (A.10). */
export const PRICE_PARAMS = { min: PRICE_MIN_PARAM, max: PRICE_MAX_PARAM } as const;
/** Colores visibles antes de «Ver todos». */
export const FILTER_TOP_COLORS = 24;
/** Menos opciones que esto: el filtro no se ofrece. */
export const FILTER_MIN_OPTIONS = 2;

export const EMPTY_FILTERS: FilterSelection = { colors: [], brands: [], segment: null, price: null };

/** Clave de agrupación de texto libre (la de Classic). */
export function filterKey(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[​-‍﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const cleanText = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
// Dos claves distintas nunca tienen la misma etiqueta: el orden alfabético alcanza para que sea estable.
const byLabel = (a: FilterOption, b: FilterOption) => a.label.localeCompare(b.label, 'es');

/**
 * Agrupa valores de texto libre. `perProduct`: los valores de cada producto (uno
 * para marca o segmento, varios para color); cada producto suma una vez por grafía.
 * Etiqueta: la grafía más usada; a igualdad, la que no está toda en mayúsculas y
 * después el orden alfabético (la regla de Classic).
 */
export function groupOptions(perProduct: Array<Array<string | null | undefined>>): FilterOption[] {
  const groups = new Map<string, { spellings: Map<string, number>; n: number }>();
  for (const values of perProduct) {
    const seenKeys = new Set<string>();
    for (const spelling of new Set(values.map(cleanText))) {
      const key = filterKey(spelling);
      if (!key) continue;
      const g = groups.get(key) ?? { spellings: new Map<string, number>(), n: 0 };
      g.spellings.set(spelling, (g.spellings.get(spelling) ?? 0) + 1);
      if (!seenKeys.has(key)) {
        g.n++;
        seenKeys.add(key);
      }
      groups.set(key, g);
    }
  }
  const out: FilterOption[] = [];
  groups.forEach((g, key) => {
    const label = Array.from(g.spellings.entries()).sort(([a, ca], [b, cb]) => {
      if (cb !== ca) return cb - ca;
      const aUpper = a === a.toUpperCase();
      const bUpper = b === b.toUpperCase();
      if (aUpper !== bUpper) return aUpper ? 1 : -1;
      return a.localeCompare(b, 'es');
    })[0][0];
    out.push({ key, label, n: g.n });
  });
  return out.sort(byLabel);
}

/** Colores con stock de una tarjeta (los de su color, si es por color). Con `size`, sólo los de ese talle. */
export function productColors(p: Product, size: string | null = null): string[] {
  return (p.product_variants ?? [])
    .filter((v) => v.color && (v.stock ?? 0) > 0 && (!p.variant_color || v.color === p.variant_color) && (!size || v.size === size))
    .map((v) => v.color as string);
}

/** Opciones de la vista (`base` = tarjetas de la categoría y la búsqueda). */
export function catalogFacets(base: Product[], price: (p: Product) => number): FilterFacets {
  const offered = (opts: FilterOption[]) => (opts.length >= FILTER_MIN_OPTIONS ? opts : []);
  // Colores: los más frecuentes primero; a igualdad, alfabético.
  const colors = groupOptions(base.map((p) => productColors(p))).sort((a, b) => b.n - a.n || byLabel(a, b));
  const prices = base.map(price).filter((x) => Number.isFinite(x) && x > 0);
  const lo = prices.length ? Math.floor(Math.min(...prices)) : 0;
  const hi = prices.length ? Math.ceil(Math.max(...prices)) : 0;
  return {
    colors: offered(colors),
    brands: offered(groupOptions(base.map((p) => [p.brand]))),
    segments: offered(groupOptions(base.map((p) => [p.segment]))),
    price: hi > lo ? { min: lo, max: hi } : null,
  };
}

const uniqSorted = (xs: string[]) => Array.from(new Set(xs.map(filterKey).filter(Boolean))).sort();

/** Precio de la URL: `min-max`, `-max` o `min-`, enteros. Cualquier otra cosa (o min > max) = sin rango. */
export function parsePriceRange(raw: string | null): PriceRange | null {
  const m = /^(\d{0,9})-(\d{0,9})$/.exec((raw ?? '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  const min = m[1] ? Number(m[1]) : null;
  const max = m[2] ? Number(m[2]) : null;
  if (min !== null && max !== null && min > max) return null;
  return { min, max };
}

export function formatPriceRange(r: PriceRange | null): string | null {
  if (!r || (r.min === null && r.max === null)) return null;
  return `${r.min ?? ''}-${r.max ?? ''}`;
}

/**
 * Precio de la URL (A.10): `precio_min`/`precio_max` como Classic (primer valor de cada
 * uno, `priceParam`); si no viene ninguno válido, el `precio=min-max` de antes.
 */
export function readPrice(getAll: (key: string) => string[]): PriceRange | null {
  const lo = priceParam(getAll(PRICE_PARAMS.min)[0] ?? null);
  const hi = priceParam(getAll(PRICE_PARAMS.max)[0] ?? null);
  if (lo !== '' || hi !== '') return { min: lo === '' ? null : Number(lo), max: hi === '' ? null : Number(hi) };
  return parsePriceRange(getAll(FILTER_PARAMS.price)[0] ?? null);
}

/** Lo elegido según la URL (sin validar contra la vista). */
export function readFilters(getAll: (key: string) => string[]): FilterSelection {
  const seg = uniqSorted(getAll(FILTER_PARAMS.segment));
  return {
    colors: uniqSorted(getAll(FILTER_PARAMS.colors)),
    brands: uniqSorted(getAll(FILTER_PARAMS.brands)),
    segment: seg.length === 1 ? seg[0] : null,
    price: readPrice(getAll),
  };
}

/** Parámetros nuevos de la URL con lo elegido (el resto de los parámetros queda igual). */
export function writeFilters(params: URLSearchParams, sel: FilterSelection): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const k of [...Object.values(FILTER_PARAMS), ...Object.values(PRICE_PARAMS)]) next.delete(k);
  for (const c of uniqSorted(sel.colors)) next.append(FILTER_PARAMS.colors, c);
  for (const b of uniqSorted(sel.brands)) next.append(FILTER_PARAMS.brands, b);
  const seg = sel.segment ? filterKey(sel.segment) : '';
  if (seg) next.set(FILTER_PARAMS.segment, seg);
  if (sel.price?.min != null) next.set(PRICE_PARAMS.min, String(sel.price.min));
  if (sel.price?.max != null) next.set(PRICE_PARAMS.max, String(sel.price.max));
  return next;
}

/** Lo elegido que aplica a la vista: valores que no son opciones ofrecidas se ignoran. */
export function effectiveFilters(sel: FilterSelection, facets: FilterFacets): FilterSelection {
  const keep = (xs: string[], opts: FilterOption[]) => xs.filter((x) => opts.some((o) => o.key === x));
  return {
    colors: keep(sel.colors, facets.colors),
    brands: keep(sel.brands, facets.brands),
    segment: sel.segment && facets.segments.some((o) => o.key === sel.segment) ? sel.segment : null,
    // A.10: como Classic, el precio de la URL se aplica aunque la vista no ofrezca el filtro.
    price: sel.price,
  };
}

/** Cantidad de valores elegidos (cada color o marca suma uno). */
export function activeFilterCount(sel: FilterSelection): number {
  return sel.colors.length + sel.brands.length + (sel.segment ? 1 : 0) + (sel.price ? 1 : 0);
}

/** ¿La tarjeta cumple lo elegido? `skip`: un filtro que no se evalúa (para los conteos). */
export function matchesFilters(p: Product, sel: FilterSelection, size: string | null, price: (p: Product) => number, skip?: FilterFacet): boolean {
  if (skip !== 'colors' && sel.colors.length) {
    const keys = productColors(p, size).map(filterKey);
    if (!sel.colors.some((c) => keys.includes(c))) return false;
  }
  if (skip !== 'brands' && sel.brands.length && !sel.brands.includes(filterKey(p.brand))) return false;
  if (skip !== 'segment' && sel.segment && filterKey(p.segment) !== sel.segment) return false;
  if (skip !== 'price' && sel.price) {
    const x = price(p);
    if (sel.price.min !== null && x < sel.price.min) return false;
    if (sel.price.max !== null && x > sel.price.max) return false;
  }
  return true;
}

/** Tarjetas de la vista que cumplen lo elegido, en el mismo orden. */
export function applyFilters(base: Product[], sel: FilterSelection, size: string | null, price: (p: Product) => number): Product[] {
  return activeFilterCount(sel) ? base.filter((p) => matchesFilters(p, sel, size, price)) : base;
}

/**
 * Conteo de cada opción con los demás filtros activos (incluido el talle) más esa
 * opción. Productos distintos, como el contador del catálogo.
 */
export function facetCounts(
  base: Product[],
  facets: FilterFacets,
  sel: FilterSelection,
  size: string | null,
  price: (p: Product) => number,
): { colors: Map<string, number>; brands: Map<string, number>; segments: Map<string, number> } {
  const inSize = (p: Product) => !size || catalogSizesInStock(p).includes(size);
  const count = (facet: FilterFacet, opts: FilterOption[], has: (p: Product, key: string) => boolean) => {
    const pool = base.filter((p) => inSize(p) && matchesFilters(p, sel, size, price, facet));
    return new Map(opts.map((o) => [o.key, catalogCount(pool.filter((p) => has(p, o.key)))]));
  };
  return {
    colors: count('colors', facets.colors, (p, k) => productColors(p, size).map(filterKey).includes(k)),
    brands: count('brands', facets.brands, (p, k) => filterKey(p.brand) === k),
    segments: count('segment', facets.segments, (p, k) => filterKey(p.segment) === k),
  };
}

/**
 * Colores a mostrar antes de «Ver todos»: los `limit` más frecuentes y, además,
 * los elegidos que hayan quedado fuera (siempre se ven), en el orden de las opciones.
 */
export function topColors(opts: FilterOption[], selected: string[], limit = FILTER_TOP_COLORS): FilterOption[] {
  return opts.filter((o, i) => i < limit || selected.includes(o.key));
}

/** Opciones cuya etiqueta contiene el texto (sin mayúsculas ni tildes), en el mismo orden. */
export function searchOptions(opts: FilterOption[], text: string): FilterOption[] {
  const q = filterKey(text);
  return q ? opts.filter((o) => filterKey(o.label).includes(q)) : opts;
}

/** Alterna un valor en una lista de claves (para color y marca). */
export function toggleKey(xs: string[], key: string): string[] {
  return xs.includes(key) ? xs.filter((x) => x !== key) : [...xs, key].sort();
}
