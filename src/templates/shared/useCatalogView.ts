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
 */
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import type { Product } from '@/lib/types';
import type { HomeSectionKey } from '@/lib/homeSections';
import { catalogBase, catalogCount, catalogDefaultSort, catalogList, catalogParams, catalogParamsWith, catalogResolveCategory, catalogSizes, catalogSorts, type CatalogSort } from '../core/catalog/view';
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
}

const noop = () => {};

export function useCatalogView(section: CatalogSection | null = null): CoreCatalogView {
  const { name } = useParams<{ name?: string }>();
  const [params, setParams] = useSearchParams();
  const { products: all, isLoading, error, reload } = useProducts();
  const { categories } = useCategories(all);
  const inSection = section !== null;
  const raw = section ? section.products : all;
  const { category: asked, query, sort, size } = catalogParams(name, (key) => params.get(key), inSection);
  // Sólo `?categoria=` (el parámetro de Classic) se resuelve sin tildes ni mayúsculas; la ruta y `?cat` quedan como siempre.
  const loose = !name && params.get('cat') == null && asked !== null;
  const category = useMemo(() => (loose && asked ? catalogResolveCategory(asked, all) : asked), [loose, asked, all]);

  const base = useMemo(() => catalogBase(raw, category, query), [raw, category, query]);
  const sizes = useMemo(() => catalogSizes(base, category), [base, category]);
  const products = useMemo(() => catalogList(base, size, sort, catalogSortPrice), [base, size, sort]);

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
    isLoading,
    error: error || null,
    reload: reload ?? noop,
    section: section ? section.key : null,
  };
}
