/**
 * Núcleo del catálogo (VIS-03.A.5a): qué productos muestra la vista y en qué orden.
 *
 * Lógica pura, sin estado, DOM ni React: la misma que `useCatalog` de
 * shared/commerce.ts (que siguen usando las v1, sin cambios). El adaptador de
 * React es shared/useCatalogView.ts. C11 compara las dos versiones.
 *
 * Reglas (las de siempre):
 *  - categoría por la ruta (/categoria/:name) o por `?cat`; búsqueda `?q` por
 *    nombre y marca; talle `?talle`; orden `?orden` (relevancia = el de la consulta);
 *  - el filtro de talle se ofrece dentro de una categoría, o si todo el catálogo
 *    tiene 12 talles o menos;
 *  - sólo cuentan los talles con stock (del color de la tarjeta, si es por color).
 */
import type { Product } from '@/lib/types';
import { productCategories, sortSizes, toCatalogCards } from '@/lib/utils';

export type CatalogSort = 'relevancia' | 'nuevos' | 'menor' | 'mayor';

export interface CatalogParams {
  category: string | null;
  query: string;
  sort: CatalogSort;
  size: string | null;
}

/** Más de esta cantidad de talles en el catálogo entero (sin categoría) no se ofrece el filtro. */
export const CATALOG_MAX_SIZES = 12;

/** Lee la vista desde la ruta y los parámetros de la URL. */
export function catalogParams(routeName: string | undefined, get: (key: string) => string | null): CatalogParams {
  const category = routeName ? decodeURIComponent(routeName) : get('cat');
  const query = (get('q') ?? '').trim();
  const sort = (['nuevos', 'menor', 'mayor'].includes(get('orden') ?? '') ? get('orden') : 'relevancia') as CatalogSort;
  return { category, query, sort, size: get('talle') };
}

/** Talles con stock, en orden canónico (los del color de la tarjeta, si es por color). */
export function catalogSizesInStock(p: Product): string[] {
  const vs = (p.product_variants ?? []).filter(
    (v) => v.size && (v.stock ?? 0) > 0 && (!p.variant_color || v.color === p.variant_color),
  );
  return sortSizes(Array.from(new Set(vs.map((v) => v.size as string))));
}

/** Productos de la categoría y la búsqueda, como tarjetas del catálogo. */
export function catalogBase(raw: Product[], category: string | null, query: string): Product[] {
  let list = raw;
  if (category) list = list.filter((p) => productCategories(p).includes(category));
  if (query) {
    const q = query.toLocaleLowerCase('es');
    list = list.filter((p) => p.name.toLocaleLowerCase('es').includes(q) || (p.brand ?? '').toLocaleLowerCase('es').includes(q));
  }
  return toCatalogCards(list);
}

/** Talles que ofrece el filtro (vacío = sin filtro de talle). */
export function catalogSizes(base: Product[], category: string | null): string[] {
  const all = sortSizes(Array.from(new Set(base.flatMap((p) => catalogSizesInStock(p)))));
  return category || all.length <= CATALOG_MAX_SIZES ? all : [];
}

/**
 * Filtro de talle y orden. Los órdenes son estables: los empates quedan como vienen.
 * `price`: el precio por el que se ordena; lo calcula shared/Price.tsx (catalogSortPrice),
 * el núcleo no calcula precios (C4.5).
 */
export function catalogList(base: Product[], size: string | null, sort: CatalogSort, price: (p: Product) => number): Product[] {
  let list = size ? base.filter((p) => catalogSizesInStock(p).includes(size)) : base;
  if (sort === 'menor') list = [...list].sort((a, b) => price(a) - price(b));
  if (sort === 'mayor') list = [...list].sort((a, b) => price(b) - price(a));
  if (sort === 'nuevos') list = [...list].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return list;
}

/** Productos distintos en la vista (las tarjetas por color no suman). */
export function catalogCount(list: Product[]): number {
  return new Set(list.map((p) => p.id)).size;
}

/** Parámetros nuevos de la URL al cambiar uno (sin valor = se quita). */
export function catalogParamsWith(params: URLSearchParams, key: string, value: string | null): URLSearchParams {
  const next = new URLSearchParams(params);
  if (value) next.set(key, value);
  else next.delete(key);
  return next;
}
