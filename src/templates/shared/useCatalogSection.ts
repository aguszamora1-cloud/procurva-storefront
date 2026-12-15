/**
 * Sección de la portada pedida en el listado (`?seccion=`), VIS-03.A.9.
 *
 * «Ver todo» de cada sección de la portada lleva a `/productos?seccion=…`
 * (`sectionListPath` de Classic). El listado tiene que mostrar EXACTAMENTE el
 * conjunto de la sección: lo arma el MISMO hook que la portada
 * (`useHomeSections` + `sectionProducts`, como pages/ProductList.tsx de Classic),
 * sin reimplementar la regla. Sin `?seccion=` válido devuelve null y no consulta
 * nada de más (useHomeSections apagado).
 */
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProducts } from '@/hooks/useProducts';
import { sectionProducts, useHomeSections } from '@/hooks/useHomeSections';
import { sectionFromParam } from '@/lib/homeSections';
import type { CatalogSection } from './useCatalogView';

export function useCatalogSection(): CatalogSection | null {
  const [params] = useSearchParams();
  const key = sectionFromParam(params.get('seccion'));
  const { products } = useProducts();
  const home = useHomeSections(products, { enabled: key !== null });
  // Las listas de useHomeSections son estables (useMemo); el objeto que las agrupa no.
  const list = key ? sectionProducts(home, key) : null;
  return useMemo(() => (key && list ? { key, products: list } : null), [key, list]);
}
