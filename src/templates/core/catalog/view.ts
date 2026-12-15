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
 *  - A.10: `?categoria=` (el parámetro del listado de Classic, lib/listFilters) filtra
 *    cuando no hay ruta ni `?cat`, como en Classic: se puede repetir (O entre las
 *    categorías) y cada valor se resuelve con `resolveFilterValues` de Classic contra
 *    las categorías de la tienda (sin tildes, mayúsculas ni espacios; uno que no
 *    coincide queda tal cual). Orden «A-Z» (`?orden=az`, el de Classic) y, dentro de
 *    una sección de la portada (`?seccion=`), el orden de la sección, que es el
 *    implícito ahí, como en Classic;
 *  - A.10: en el listado (`/productos`, sin ruta de categoría) el orden implícito es el
 *    «destacados» de Classic (fijados por el comercio, después `is_featured`, después
 *    los más nuevos) y «nuevos» es el de Classic (fijados de nuevos ingresos, después
 *    `is_new_arrival`, después los más nuevos). En /categoria/X el implícito sigue siendo
 *    el de la consulta, como la página de categoría de Classic;
 *  - A.10: la búsqueda `?q` es la de Classic: sin tildes ni mayúsculas, en nombre, SKU,
 *    marca y descripción;
 *  - el filtro de talle se ofrece dentro de una categoría, o si todo el catálogo
 *    tiene 12 talles o menos;
 *  - sólo cuentan los talles con stock (del color de la tarjeta, si es por color).
 */
import type { Product } from '@/lib/types';
import { hasStock, productCategories, sortSizes, toCatalogCards } from '@/lib/utils';
import { norm, resolveFilterValues } from '@/lib/listFilters';

export type CatalogSort = 'relevancia' | 'nuevos' | 'menor' | 'mayor' | 'az' | 'seccion';

/** Órdenes que se pueden pedir por `?orden=`. 'seccion' sólo vale dentro de una sección. */
const SORTS: readonly CatalogSort[] = ['nuevos', 'menor', 'mayor', 'az'];

export interface CatalogParams {
  category: string | null;
  /** A.10: categorías pedidas: la de la ruta o `?cat` (una), o todos los `?categoria=`. */
  categories: string[];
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
export function catalogParams(
  routeName: string | undefined,
  get: (key: string) => string | null,
  inSection = false,
  getAll: (key: string) => string[] = (key) => { const v = get(key); return v == null ? [] : [v]; },
): CatalogParams {
  const single = routeName ? decodeURIComponent(routeName) : get('cat');
  const category = single ?? get('categoria');
  const categories = single != null ? [single] : getAll('categoria');
  const query = (get('q') ?? '').trim();
  const asked = (get('orden') ?? '') as CatalogSort;
  const sort: CatalogSort = SORTS.includes(asked) || (inSection && asked === 'seccion') ? asked : catalogDefaultSort(inSection);
  return { category, categories, query, sort, size: get('talle') };
}

/**
 * Categorías reales que pide `?categoria=` (A.10): la MISMA función que Classic
 * (pages/ProductList.tsx: `resolveFilterValues(getAll('categoria'), categoryNames, true)`),
 * contra los nombres de `useCategories`, en su orden. Sin repetidos.
 */
export function catalogResolveCategories(asked: readonly string[], names: readonly string[]): string[] {
  return Array.from(resolveFilterValues(asked, names, true));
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

/**
 * Productos de la categoría (o de cualquiera de las categorías, A.10) y la búsqueda, como
 * tarjetas del catálogo. Búsqueda (A.10): la de Classic, sin tildes ni mayúsculas, en
 * nombre, SKU, marca y descripción.
 */
export function catalogBase(raw: Product[], category: string | readonly string[] | null, query: string): Product[] {
  let list = raw;
  const cats = category == null ? [] : typeof category === 'string' ? [category] : category;
  if (cats.length) {
    const set = new Set(cats);
    list = list.filter((p) => productCategories(p).some((c) => set.has(c)));
  }
  if (query) {
    const q = norm(query);
    list = list.filter((p) => norm([p.name, (p as { sku?: string }).sku, p.brand, (p as { description?: string }).description].filter(Boolean).join(' ')).includes(q));
  }
  return toCatalogCards(list);
}

/** Fijados del comercio por sección (useFeaturedSections), para los órdenes de Classic. */
export interface CatalogPins {
  featured: readonly string[];
  newArrivals: readonly string[];
}

/**
 * Orden de Classic con fijados (pages/ProductList.tsx, «destacados» y «nuevos»): primero los
 * fijados en su posición, después los que tienen la marca, después el resto; a igualdad,
 * los más nuevos. Sort estable: las tarjetas por color de un producto quedan juntas.
 */
function pinnedSort(list: Product[], pins: readonly string[], flag: (p: Product) => boolean): Product[] {
  const rank = new Map(pins.map((id, i) => [id, i] as const));
  const r = (p: Product) => (rank.has(p.id) ? (rank.get(p.id) as number) : flag(p) ? pins.length : Infinity);
  return [...list].sort((a, b) => {
    const ra = r(a);
    const rb = r(b);
    return ra !== rb ? ra - rb : (b.created_at ?? '').localeCompare(a.created_at ?? '');
  });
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

/**
 * `pins` (A.10): con fijados, «nuevos» es el de Classic y, si `listing` (`/productos`, sin
 * ruta de categoría), también la relevancia («destacados» de Classic). Sin `pins`, como antes.
 */
export function catalogList(
  base: Product[],
  size: string | null,
  sort: CatalogSort,
  price: (p: Product) => number,
  pins: CatalogPins | null = null,
  listing = false,
): Product[] {
  let list = size ? base.filter((p) => catalogSizesInStock(p).includes(size)) : base;
  if (pins && sort === 'relevancia' && listing) list = pinnedSort(list, pins.featured, (p) => !!p.is_featured);
  if (sort === 'menor') list = [...list].sort((a, b) => price(a) - price(b));
  if (sort === 'mayor') list = [...list].sort((a, b) => price(b) - price(a));
  if (sort === 'nuevos') list = pins ? pinnedSort(list, pins.newArrivals, (p) => !!p.is_new_arrival) : [...list].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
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
