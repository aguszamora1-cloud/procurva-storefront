/**
 * Núcleo del catálogo, filtros con la regla de Classic (VIS-03 · H6, Mostrador V2).
 *
 * Decisión de Agus (13/12): en la primera versión de Mostrador los filtros se comportan
 * como los de Classic (pages/ProductList.tsx), no como los de Atelier 2 (filters.ts, que
 * no cambia). Diferencias con filters.ts, todas a favor de Classic:
 *  - se filtra el PRODUCTO, antes de separarlo en tarjetas por color: un producto con
 *    talle M en cualquier color pasa, y se ven todas sus tarjetas de color (colores
 *    hermanos), igual que en Classic;
 *  - talle, color, marca y segmento admiten varios valores (O dentro de cada uno, Y
 *    entre filtros), sin distinguir mayúsculas, tildes ni espacios (`resolveFilterValues`);
 *  - las opciones salen del conjunto base (todo el catálogo o la sección), no de la
 *    categoría elegida: la categoría es un filtro más;
 *  - el precio es el de la lista (lo recibe como función: C4.5, el núcleo no calcula
 *    precios) y cada extremo vale por su lado (`priceParam`).
 *
 * Mismos parámetros que Classic (lib/listFilters): `categoria`, `segmento`, `marca`,
 * `talle`, `color`, `precio_min`, `precio_max`, `q`, `orden`. El orden de Classic
 * (`destacados`, `nuevos`, `precio_asc`, `precio_desc`, `az`, `seccion`) se traduce al
 * del núcleo y se escribe con los nombres de Classic, así un enlace sirve en las dos.
 *
 * Lógica pura, sin estado, DOM ni React. Equivalencia: scripts/vis03a/c17-mostrador.test.mjs.
 */
import type { Product } from '@/lib/types';
import { availableColors, availableSizes, productCategories, sortSizes } from '@/lib/utils';
import { FILTER_PARAMS, PRICE_MAX_PARAM, PRICE_MIN_PARAM, groupKey, norm, priceParam, resolveFilterValues } from '@/lib/listFilters';
import type { CatalogSort } from './view';

/** Valores libres agrupados como Classic (`groupFreeValues`): etiquetas y clave → etiqueta. */
export interface ClassicGroups {
  labels: string[];
  labelByKey: Map<string, string>;
}

/**
 * La misma regla que `groupFreeValues` de pages/ProductList.tsx: se agrupa por groupKey y
 * la etiqueta es la grafía más usada; a igualdad, la que no está toda en mayúsculas y
 * después el orden alfabético.
 */
export function classicGroups(values: ReadonlyArray<string | null | undefined>): ClassicGroups {
  const counts = new Map<string, Map<string, number>>();
  values.forEach((raw) => {
    const v = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!v) return;
    const key = groupKey(v);
    const spellings = counts.get(key) ?? new Map<string, number>();
    spellings.set(v, (spellings.get(v) ?? 0) + 1);
    counts.set(key, spellings);
  });
  const labelByKey = new Map<string, string>();
  counts.forEach((spellings, key) => {
    const best = Array.from(spellings.entries()).sort(([a, ca], [b, cb]) => {
      if (cb !== ca) return cb - ca;
      const aUpper = a === a.toUpperCase();
      const bUpper = b === b.toUpperCase();
      if (aUpper !== bUpper) return aUpper ? 1 : -1;
      return a.localeCompare(b, 'es');
    })[0][0];
    labelByKey.set(key, best);
  });
  const labels = Array.from(labelByKey.values()).sort((a, b) => a.localeCompare(b, 'es'));
  return { labels, labelByKey };
}

/** Opciones que ofrece el conjunto base, como Classic. */
export interface ClassicOptions {
  sizes: string[];
  colors: string[];
  segments: ClassicGroups;
  brands: ClassicGroups;
  /** Precios extremos de la lista (0 y 0 = sin precios). */
  price: { min: number; max: number };
}

export function classicOptions(base: readonly Product[], price: (p: Product) => number): ClassicOptions {
  const sizes = new Set<string>();
  const colors = new Set<string>();
  base.forEach((p) => {
    availableSizes(p).forEach((s) => sizes.add(s));
    availableColors(p).forEach((c) => colors.add(c));
  });
  const prices = base.map(price).filter((n) => n > 0);
  return {
    sizes: sortSizes(Array.from(sizes)),
    colors: Array.from(colors).sort((a, b) => a.localeCompare(b, 'es')),
    segments: classicGroups(base.map((p) => p.segment)),
    brands: classicGroups(base.map((p) => p.brand)),
    price: prices.length ? { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) } : { min: 0, max: 0 },
  };
}

/** Lo elegido, ya traducido a las opciones reales (como lo resuelve Classic). */
export interface ClassicSelection {
  categories: Set<string>;
  segments: Set<string>;
  brands: Set<string>;
  sizes: Set<string>;
  colors: Set<string>;
  /** Extremos de precio tal como vienen en la URL, validados ('' = sin tope). */
  priceMin: string;
  priceMax: string;
}

/**
 * Lee lo elegido de la URL. `categoryNames`: las categorías de la tienda (useCategories);
 * la categoría conserva el valor aunque no esté entre ellas, como en Classic.
 */
export function classicSelection(
  getAll: (key: string) => string[],
  get: (key: string) => string | null,
  options: ClassicOptions,
  categoryNames: readonly string[],
): ClassicSelection {
  return {
    categories: resolveFilterValues(getAll(FILTER_PARAMS.cats), categoryNames, true),
    segments: resolveFilterValues(getAll(FILTER_PARAMS.segments), options.segments.labels),
    brands: resolveFilterValues(getAll(FILTER_PARAMS.brands), options.brands.labels),
    sizes: resolveFilterValues(getAll(FILTER_PARAMS.sizes), options.sizes),
    colors: resolveFilterValues(getAll(FILTER_PARAMS.colors), options.colors),
    priceMin: priceParam(get(PRICE_MIN_PARAM)),
    priceMax: priceParam(get(PRICE_MAX_PARAM)),
  };
}

const bound = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/**
 * ¿El producto pasa? El mismo filtro que Classic, en el mismo orden: búsqueda, categorías,
 * segmento, marca, talle (cualquier color con stock), color (con stock) y precio.
 */
export function classicMatches(p: Product, sel: ClassicSelection, options: ClassicOptions, query: string, price: (p: Product) => number): boolean {
  if (query) {
    const nq = norm(query);
    const hay = norm([p.name, (p as { sku?: string }).sku, p.brand, (p as { description?: string }).description].filter(Boolean).join(' '));
    if (!hay.includes(nq)) return false;
  }
  if (sel.categories.size > 0 && !productCategories(p).some((c) => sel.categories.has(c))) return false;
  if (sel.segments.size > 0 && !sel.segments.has(options.segments.labelByKey.get(groupKey(p.segment ?? '')) ?? '')) return false;
  if (sel.brands.size > 0 && !sel.brands.has(options.brands.labelByKey.get(groupKey(p.brand ?? '')) ?? '')) return false;
  if (sel.sizes.size > 0 && !availableSizes(p).some((s) => sel.sizes.has(s))) return false;
  if (sel.colors.size > 0 && !availableColors(p).some((c) => sel.colors.has(c))) return false;
  const min = bound(sel.priceMin);
  const max = bound(sel.priceMax);
  const value = price(p);
  if (min != null && !Number.isNaN(min) && value < min) return false;
  if (max != null && !Number.isNaN(max) && value > max) return false;
  return true;
}

/** Productos que pasan, en el orden en que vienen. */
export function classicFilter(base: readonly Product[], sel: ClassicSelection, options: ClassicOptions, query: string, price: (p: Product) => number): Product[] {
  return base.filter((p) => classicMatches(p, sel, options, query, price));
}

/** Cantidad de filtros elegidos, contada como Classic (el precio suma uno). */
export function classicActiveCount(sel: ClassicSelection): number {
  return sel.categories.size + sel.segments.size + sel.brands.size + sel.sizes.size + sel.colors.size + (sel.priceMin !== '' || sel.priceMax !== '' ? 1 : 0);
}

/** Orden de la URL: acepta los nombres de Classic y los del núcleo. */
const FROM_URL: Record<string, CatalogSort> = {
  destacados: 'relevancia',
  relevancia: 'relevancia',
  nuevos: 'nuevos',
  precio_asc: 'menor',
  menor: 'menor',
  precio_desc: 'mayor',
  mayor: 'mayor',
  az: 'az',
  seccion: 'seccion',
};

/** Nombre de Classic de cada orden (el que se escribe en la URL). */
export const CLASSIC_SORT_PARAM: Record<CatalogSort, string> = {
  relevancia: 'destacados',
  nuevos: 'nuevos',
  menor: 'precio_asc',
  mayor: 'precio_desc',
  az: 'az',
  seccion: 'seccion',
};

/** Orden pedido: el de Classic o el del núcleo; desconocido = el implícito. «seccion» sólo dentro de una sección. */
export function classicSort(value: string | null, inSection: boolean): CatalogSort {
  const s = value ? FROM_URL[value] : undefined;
  if (!s || (s === 'seccion' && !inSection)) return inSection ? 'seccion' : 'relevancia';
  return s;
}
