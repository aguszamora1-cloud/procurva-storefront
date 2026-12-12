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
 *  - A.9: `?categoria=` (el parámetro del listado de Classic, lib/listFilters) también
 *    elige la categoría cuando no hay ruta ni `?cat`; Classic acepta varias, la vista
 *    de la plantilla muestra una: la primera. Como en Classic (resolveFilterValues),
 *    el valor se resuelve contra las categorías reales sin distinguir tildes,
 *    mayúsculas ni espacios (`groupKey`); si no coincide con ninguna queda tal cual. Orden «A-Z» (`?orden=az`, el de Classic:
 *    nombre con localeCompare 'es') y, dentro de una sección de la portada
 *    (`?seccion=`), el orden de la sección, que es el implícito ahí, como en Classic;
 *  - el filtro de talle se ofrece dentro de una categoría, o si todo el catálogo
 *    tiene 12 talles o menos;
 *  - sólo cuentan los talles con stock (del color de la tarjeta, si es por color).
 */
import type { Product } from '@/lib/types';
import { hasStock, productCategories, sortSizes, toCatalogCards } from '@/lib/utils';
import { groupKey } from '@/lib/listFilters';

export type CatalogSort = 'relevancia' | 'nuevos' | 'menor' | 'mayor' | 'az' | 'seccion';

/** Órdenes que se pueden pedir por `?orden=`. 'seccion' sólo vale dentro de una sección. */
const SORTS: readonly CatalogSort[] = ['nuevos', 'menor', 'mayor', 'az'];

export interface CatalogParams {
  category: string | null;
  query: string;
  sort: CatalogSort;
  size: string | null;
}

/** Más de esta cantidad de talles en el catálogo entero (sin categoría) no se ofrece el filtro. */
export const CATALOG_MAX_SIZES = 12;

/**
 * Lee la vista desde la ruta y los parámetros de la URL. `inSection`: la vista es el
 * conjunto de una sección de la portada; ahí el orden implícito es el de la sección.
 */
export function catalogParams(routeName: string | undefined, get: (key: string) => string | null, inSection = false): CatalogParams {
  const category = routeName ? decodeURIComponent(routeName) : get('cat') ?? get('categoria');
  const query = (get('q') ?? '').trim();
  const asked = (get('orden') ?? '') as CatalogSort;
  const sort: CatalogSort = SORTS.includes(asked) || (inSection && asked === 'seccion') ? asked : catalogDefaultSort(inSection);
  return { category, query, sort, size: get('talle') };
}

/**
 * Nombre real de la categoría que pide `?categoria=` (A.9): el exacto si existe; si no, el
 * primero que coincide por `groupKey` de Classic («remeras», «Remeras » y «remerás» son
 * «Remeras»). Sin coincidencia, el pedido tal cual (Classic también lo conserva).
 */
export function catalogResolveCategory(asked: string, products: Product[]): string {
  const names = new Set<string>();
  for (const p of products) for (const c of productCategories(p)) names.add(c);
  if (names.has(asked)) return asked;
  const k = groupKey(asked);
  for (const n of names) if (groupKey(n) === k) return n;
  return asked;
}

/** Órdenes que ofrece la vista: dentro de una sección, el de la sección en lugar de «relevancia». */
export function catalogSorts(inSection: boolean): CatalogSort[] {
  return [catalogDefaultSort(inSection), 'nuevos', 'menor', 'mayor', 'az'];
}

/** Orden implícito: no viaja en la URL. */
export function catalogDefaultSort(inSection: boolean): CatalogSort {
  return inSection ? 'seccion' : 'relevancia';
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
/** Nombre del producto sin el « - Color» que le suma la tarjeta por color. */
export function catalogBaseName(p: Product): string {
  const tail = p.variant_color ? ` - ${p.variant_color}` : '';
  return tail && p.name.endsWith(tail) ? p.name.slice(0, -tail.length) : p.name;
}

export function catalogList(base: Product[], size: string | null, sort: CatalogSort, price: (p: Product) => number): Product[] {
  let list = size ? base.filter((p) => catalogSizesInStock(p).includes(size)) : base;
  if (sort === 'menor') list = [...list].sort((a, b) => price(a) - price(b));
  if (sort === 'mayor') list = [...list].sort((a, b) => price(b) - price(a));
  if (sort === 'nuevos') list = [...list].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  // A.9: como Classic, A-Z ordena por el nombre del producto; los colores de una tarjeta por
  // color quedan en el orden de sus variantes (sort estable), no por el nombre del color.
  if (sort === 'az') list = [...list].sort((a, b) => catalogBaseName(a).localeCompare(catalogBaseName(b), 'es'));
  // A.9: como en Classic (ProductGrid → toCatalogCards), las agotadas van al fondo
  // después de ordenar; sort estable, no altera el orden dentro de cada grupo.
  return [...list].sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));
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
