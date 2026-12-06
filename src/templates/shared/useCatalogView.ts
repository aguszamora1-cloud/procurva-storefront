/**
 * Adaptador de React del catálogo (VIS-03.A.5a) para Atelier 2.
 *
 * Mismo contrato y mismo resultado que `useCatalog` de shared/commerce.ts (que
 * siguen usando las v1 y queda igual): router y productos acá, reglas en
 * core/catalog/view.ts.
 */
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { catalogBase, catalogCount, catalogList, catalogParams, catalogParamsWith, catalogSizes } from '../core/catalog/view';
import { catalogSortPrice } from './Price';
import type { CatalogView } from './commerce';

export function useCatalogView(): CatalogView {
  const { name } = useParams<{ name?: string }>();
  const [params, setParams] = useSearchParams();
  const { products: raw, isLoading } = useProducts();
  const { categories } = useCategories(raw);
  const { category, query, sort, size } = catalogParams(name, (key) => params.get(key));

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
    setSort: (s) => update('orden', s === 'relevancia' ? null : s),
    sizes,
    size,
    setSize: (s) => update('talle', s),
    isLoading,
  };
}
