/**
 * Adaptador de React de los filtros del catálogo (VIS-03.A.5b).
 *
 * Reglas en core/catalog/filters.ts. Acá, el router: lo elegido vive en la URL
 * (`?color=`, `?marca=`, `?segmento=`; el precio, A.10, en `?precio_min=` y `?precio_max=`
 * como Classic, y se sigue leyendo el `?precio=min-max` de antes) y se escribe con `replace`,
 * como el orden y el talle, así que «atrás» desde la ficha lo trae de vuelta y no
 * se llena el historial. Cambiar un filtro cambia la búsqueda de la URL, y con eso
 * la tanda de «Mostrar más» vuelve a la primera (usePaged, misma clave).
 *
 * Apagado (`enabled = false`, lo normal): devuelve null, no lee ni escribe nada y
 * la plantilla usa la vista de useCatalogView tal cual.
 */
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Product } from '@/lib/types';
import { catalogBase, catalogCount, catalogList, type CatalogPins, type CatalogSort } from '../core/catalog/view';
import {
  activeFilterCount,
  applyFilters,
  catalogFacets,
  effectiveFilters,
  facetCounts,
  readFilters,
  toggleKey,
  writeFilters,
  EMPTY_FILTERS,
  type FilterFacets,
  type FilterSelection,
  type PriceRange,
} from '../core/catalog/filters';
import { catalogSortPrice } from './Price';
import type { CatalogView } from './commerce';

export interface CatalogFiltersView {
  /** Tarjetas filtradas y ordenadas (reemplazan a view.products). */
  products: Product[];
  count: number;
  facets: FilterFacets;
  /** Lo elegido que aplica a la vista. */
  selection: FilterSelection;
  /** Valores elegidos, sin contar el talle. */
  active: number;
  /** ¿Hay algún filtro para ofrecer además del talle? */
  offered: boolean;
  /** Conteos cruzados; null mientras la hoja está cerrada. */
  counts: ReturnType<typeof facetCounts> | null;
  /** Agrega o quita un color o una marca. */
  toggle: (facet: 'colors' | 'brands', key: string) => void;
  setSegment: (key: string | null) => void;
  setPrice: (range: PriceRange | null) => void;
  /** Quita todos los filtros, incluido el talle. */
  clear: () => void;
}

/**
 * Lo que los filtros leen de la vista (A.9: el orden puede ser también A-Z o el de una sección).
 * A.10: las categorías elegidas (varias con `?categoria=`) y, para el mismo orden que la vista,
 * los fijados y si es el listado.
 */
export type CatalogFilterSource = Pick<CatalogView, 'all' | 'query' | 'size'> & {
  sort: CatalogSort;
  selectedCategories: string[];
  pins?: CatalogPins | null;
  listing?: boolean;
};

export function useCatalogFilters(view: CatalogFilterSource, enabled: boolean, sheetOpen: boolean): CatalogFiltersView | null {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const base = useMemo(() => (enabled ? catalogBase(view.all, view.selectedCategories, view.query) : null), [enabled, view.all, view.selectedCategories, view.query]);
  const facets = useMemo(() => (base ? catalogFacets(base, catalogSortPrice) : null), [base]);
  const selection = useMemo(
    () => (facets ? effectiveFilters(readFilters((k) => new URLSearchParams(search).getAll(k)), facets) : EMPTY_FILTERS),
    [facets, search],
  );
  const products = useMemo(
    () => (base ? catalogList(applyFilters(base, selection, view.size, catalogSortPrice), view.size, view.sort, catalogSortPrice, view.pins ?? null, view.listing ?? false) : null),
    [base, selection, view.size, view.sort, view.pins, view.listing],
  );
  const counts = useMemo(
    () => (base && facets && sheetOpen ? facetCounts(base, facets, selection, view.size, catalogSortPrice) : null),
    [base, facets, selection, view.size, sheetOpen],
  );
  if (!base || !facets || !products) return null;

  const write = (next: FilterSelection, dropSize = false) => {
    const out = writeFilters(params, next);
    if (dropSize) out.delete('talle');
    setParams(out, { replace: true });
  };
  return {
    products,
    count: catalogCount(products),
    facets,
    selection,
    active: activeFilterCount(selection),
    offered: facets.colors.length > 0 || facets.brands.length > 0 || facets.segments.length > 0 || facets.price !== null,
    counts,
    toggle: (facet, key) => write({ ...selection, [facet]: toggleKey(selection[facet], key) }),
    setSegment: (key) => write({ ...selection, segment: key }),
    // Sin extremos, writeFilters no escribe el precio.
    setPrice: (range) => write({ ...selection, price: range }),
    clear: () => write(EMPTY_FILTERS, true),
  };
}
