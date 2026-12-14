/**
 * Adaptador de React del catálogo con los filtros de Classic (VIS-03 · H6, Mostrador V2).
 *
 * Reglas en core/catalog/classic.ts (filtro) y core/catalog/view.ts (tarjetas por color,
 * órdenes con fijados, agotadas al fondo). Acá, el router y las lecturas: las MISMAS que
 * el listado de Classic (useProducts, useCategories, useFeaturedSections y, con
 * `?seccion=`, el conjunto de la sección que arma la portada: useCatalogSection).
 *
 *  - Base: todo el catálogo o la sección. Las opciones de cada filtro salen de la base,
 *    como en Classic.
 *  - Categoría: `/categoria/X` (la ruta) fija esa categoría y el orden de la consulta, como
 *    pages/Category.tsx; `?categoria=` (varias, como Classic) y el `?cat=` de las v1 filtran
 *    el listado.
 *  - Filtros: talle, color, marca y segmento (varios valores) y precio por extremo, en los
 *    parámetros de Classic; se escriben con `replace`, así «atrás» desde la ficha vuelve al
 *    listado como estaba y el historial no se llena.
 *  - Orden: acepta `?orden=` de Classic y del núcleo; escribe el de Classic.
 *
 * Los filtros funcionan en la tienda real: no dependen de ninguna marca de desarrollo.
 */
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { useFeaturedSections } from '@/hooks/useFeaturedSections';
import type { Product } from '@/lib/types';
import type { HomeSectionKey } from '@/lib/homeSections';
import { FILTER_PARAMS, PRICE_MAX_PARAM, PRICE_MIN_PARAM, priceParam, toggleFilterValue, withFilterValues, withoutFilters } from '@/lib/listFilters';
import { catalogBase, catalogCount, catalogDefaultSort, catalogList, catalogSorts, type CatalogSort } from '../core/catalog/view';
import { CLASSIC_SORT_PARAM, classicActiveCount, classicFilter, classicOptions, classicSelection, classicSort, type ClassicOptions, type ClassicSelection } from '../core/catalog/classic';
import { catalogSortPrice } from './Price';
import { useCatalogSection } from './useCatalogSection';

/** Filtros de valores (los que admiten varios). */
export type ClassicFacet = 'categories' | 'sizes' | 'colors' | 'brands' | 'segments';

const PARAM: Record<ClassicFacet, string> = {
  categories: FILTER_PARAMS.cats,
  sizes: FILTER_PARAMS.sizes,
  colors: FILTER_PARAMS.colors,
  brands: FILTER_PARAMS.brands,
  segments: FILTER_PARAMS.segments,
};

const noop = () => {};

export interface ClassicCatalog {
  /** Tarjetas filtradas y ordenadas. */
  products: Product[];
  /** Productos distintos en la vista (las tarjetas por color no suman). */
  count: number;
  categories: ReturnType<typeof useCategories>['categories'];
  /** Categoría de la ruta (`/categoria/X`) o del `?cat=` de las v1. */
  routeCategory: string | null;
  /** Categorías elegidas (la de la ruta, o los `?categoria=` resueltos). */
  selectedCategories: string[];
  query: string;
  sort: CatalogSort;
  sorts: CatalogSort[];
  setSort: (s: CatalogSort) => void;
  options: ClassicOptions;
  selection: ClassicSelection;
  /** Filtros elegidos, contados como Classic (sin la categoría de la ruta). */
  active: number;
  toggle: (facet: ClassicFacet, value: string) => void;
  /** Una sola categoría en `?categoria=` (o ninguna). */
  setCategory: (name: string | null) => void;
  setPrice: (min: string, max: string) => void;
  /** Quita todos los filtros (deja búsqueda, orden y sección), como «Limpiar filtros» de Classic. */
  clear: () => void;
  section: HomeSectionKey | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

export function useClassicCatalog(): ClassicCatalog {
  const { name } = useParams<{ name?: string }>();
  const [params, setParams] = useSearchParams();
  const { products: all, isLoading, error, reload } = useProducts();
  const { categories, isLoading: categoriesLoading } = useCategories(all);
  const fs = useFeaturedSections();
  const section = useCatalogSection();
  const inSection = section !== null;
  const base = section ? section.products : all;
  const search = params.toString();

  const routeCategory = name ? decodeURIComponent(name) : params.get('cat');
  const query = (params.get('q') ?? '').trim();
  const sort = classicSort(params.get('orden'), inSection);
  const names = useMemo(() => categories.map((c) => c.name), [categories]);
  const options = useMemo(() => classicOptions(base, catalogSortPrice), [base]);
  const selection = useMemo(() => {
    const sp = new URLSearchParams(search);
    const sel = classicSelection((k) => sp.getAll(k), (k) => sp.get(k), options, names);
    // La ruta manda: /categoria/X es esa categoría (como pages/Category.tsx).
    return routeCategory ? { ...sel, categories: new Set([routeCategory]) } : sel;
  }, [search, options, names, routeCategory]);
  const pins = useMemo(() => ({ featured: fs.featured, newArrivals: fs.newArrivals }), [fs.featured, fs.newArrivals]);
  const listing = !name;
  const needsPins = sort === 'nuevos' || (sort === 'relevancia' && listing);

  const products = useMemo(() => {
    const filtered = classicFilter(base, selection, options, query, catalogSortPrice);
    // Tarjetas por color DESPUÉS de filtrar (como ProductGrid de Classic) y el orden del núcleo.
    return catalogList(catalogBase(filtered, null, ''), null, sort, catalogSortPrice, pins, listing);
  }, [base, selection, options, query, sort, pins, listing]);

  const write = (next: URLSearchParams) => setParams(next, { replace: true });
  const routeOwnsCategory = routeCategory != null && name != null;

  return {
    products,
    count: catalogCount(products),
    categories,
    routeCategory,
    selectedCategories: [...selection.categories],
    query,
    sort,
    sorts: catalogSorts(inSection),
    setSort: (s) => {
      const next = new URLSearchParams(params);
      if (s === catalogDefaultSort(inSection)) next.delete('orden');
      else next.set('orden', CLASSIC_SORT_PARAM[s]);
      write(next);
    },
    options,
    selection,
    active: classicActiveCount(selection) - (routeOwnsCategory ? 1 : 0),
    toggle: (facet, value) => write(toggleFilterValue(params, PARAM[facet], selection[facet], value)),
    setCategory: (cat) => {
      const next = withFilterValues(params, FILTER_PARAMS.cats, cat ? [cat] : []);
      next.delete('cat');
      write(next);
    },
    setPrice: (min, max) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of [[PRICE_MIN_PARAM, min], [PRICE_MAX_PARAM, max]] as const) {
        if (priceParam(value) === '') next.delete(key);
        else next.set(key, value.trim());
      }
      write(next);
    },
    clear: () => write(withoutFilters(params)),
    section: section ? section.key : null,
    isLoading: isLoading || categoriesLoading || (needsPins && fs.loading),
    error: error || null,
    reload: reload ?? noop,
  };
}
