/**
 * Adaptador de React del catálogo (VIS-03.A.5a) para Atelier 2.
 *
 * Mismo contrato y mismo resultado que `useCatalog` de shared/commerce.ts (que
 * siguen usando las v1 y queda igual): router y productos acá, reglas en
 * core/catalog/view.ts.
 *
 * A.9:
 *  - `error` y `reload` de la MISMA lectura de `useProducts` (no se consulta otra
 *    vez), para que la página pinte «Reintentar» (core/states/page);
 *  - `section` (opcional, de useCatalogSection): el conjunto de una sección de la
 *    portada (`?seccion=`), el mismo que arma la portada. Sin sección, la vista es
 *    exactamente la de siempre;
 *  - `sorts`: los órdenes que ofrece la vista (A-Z y, en una sección, el de la sección).
 *
 * A.10:
 *  - `selectedCategories`: todos los `?categoria=` resueltos como Classic (filtro con O);
 *    `category` queda con la categoría sólo cuando hay una;
 *  - fijados del comercio (useFeaturedSections, la misma lectura que usa el listado de
 *    Classic) para los órdenes «destacados» y «nuevos» de Classic. Mientras llegan, la
 *    vista está cargando (Classic también espera para pintar el listado).
 */
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { useFeaturedSections } from '@/hooks/useFeaturedSections';
import type { Product } from '@/lib/types';
import type { HomeSectionKey } from '@/lib/homeSections';
import { catalogBase, catalogCount, catalogDefaultSort, catalogList, catalogParams, catalogParamsWith, catalogResolveCategories, catalogSizes, catalogSorts, type CatalogPins, type CatalogSort } from '../core/catalog/view';
import { catalogSortPrice } from './Price';
import type { CatalogView } from './commerce';

/** Conjunto de una sección de la portada (`?seccion=`). */
export interface CatalogSection {
  key: HomeSectionKey;
  products: Product[];
}

export interface CoreCatalogView extends Omit<CatalogView, 'sort' | 'setSort'> {
  sort: CatalogSort;
  setSort: (s: CatalogSort) => void;
  /** Órdenes que ofrece la vista, el implícito primero. */
  sorts: CatalogSort[];
  /** Mensaje del error de la lectura de productos, si hubo. */
  error: string | null;
  /** Vuelve a pedir los productos («Reintentar»). */
  reload: () => void;
  section: HomeSectionKey | null;
  /** A.10: categorías elegidas (la de la ruta o `?cat`, o todos los `?categoria=` resueltos). */
  selectedCategories: string[];
  /** A.10: fijados del comercio y si es el listado (`/productos`): los filtros ordenan igual. */
  pins: CatalogPins;
  listing: boolean;
}

const noop = () => {};

export function useCatalogView(section: CatalogSection | null = null): CoreCatalogView {
  const { name } = useParams<{ name?: string }>();
  const [params, setParams] = useSearchParams();
  const { products: all, isLoading, error, reload } = useProducts();
  const { categories } = useCategories(all);
  const fs = useFeaturedSections();
  const inSection = section !== null;
  const raw = section ? section.products : all;
  const search = params.toString();
  const { categories: asked, query, sort, size } = catalogParams(name, (key) => params.get(key), inSection, (key) => params.getAll(key));
  // Sólo `?categoria=` (el parámetro de Classic) se resuelve como Classic; la ruta y `?cat` quedan como siempre.
  const loose = !name && params.get('cat') == null;
  const names = useMemo(() => categories.map((c) => c.name), [categories]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `asked` sale de `search`
  const selected = useMemo(() => (loose ? catalogResolveCategories(asked, names) : asked), [loose, search, name, names]);
  const category = selected.length === 1 ? selected[0] : null;
  const pins = useMemo(() => ({ featured: fs.featured, newArrivals: fs.newArrivals }), [fs.featured, fs.newArrivals]);
  // Los fijados sólo cambian el orden implícito del listado y «nuevos».
  const needsPins = sort === 'nuevos' || (sort === 'relevancia' && !name);

  const base = useMemo(() => catalogBase(raw, selected, query), [raw, selected, query]);
  const sizes = useMemo(() => catalogSizes(base, selected.length ? selected[0] : null), [base, selected]);
  const products = useMemo(() => catalogList(base, size, sort, catalogSortPrice, pins, !name), [base, size, sort, pins, name]);

  const update = (key: string, value: string | null) => setParams(catalogParamsWith(params, key, value), { replace: true });

  return {
    products,
    count: catalogCount(products),
    all: raw,
    categories,
    category,
    query,
    sort,
    setSort: (s) => update('orden', s === catalogDefaultSort(inSection) ? null : s),
    sorts: catalogSorts(inSection),
    sizes,
    size,
    setSize: (s) => update('talle', s),
    isLoading: isLoading || (needsPins && fs.loading),
    error: error || null,
    reload: reload ?? noop,
    section: section ? section.key : null,
    selectedCategories: selected,
    pins,
    listing: !name,
  };
}
