import { useState } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useClassicCatalog, type ClassicFacet } from '../shared/useClassicCatalog';
import { usePaged } from '../shared/usePaged';
import { pagedViewKey } from '../core/catalog/paged';
import { categoryHref, SORT_LABELS } from '../shared/commerce';
import type { CatalogSort } from '../core/catalog/view';
import { Card } from './Card';
import { Drawer } from './Drawer';
import { Categories } from './Home';

const sorts: Record<CatalogSort, string> = {
  ...SORT_LABELS,
  az: 'Alfabético',
  seccion: 'Orden de la sección',
};
export function Catalog() {
  const cat = useClassicCatalog();
  const navType = useNavigationType();
  const { pathname, search } = useLocation();
  const [filters, set] = useState(false);
  useFirstPaintGate('tpl-catalog', cat.isLoading);
  const { visible, shown, total, more, remember } = usePaged(cat.products, {
    prefix: 'ga',
    viewKey: pagedViewKey(pathname, search),
    navType,
    isLoading: cat.isLoading,
  });
  const field = (label: string, k: ClassicFacet, values: readonly string[]) =>
    values.length > 0 ? (
      <fieldset>
        <legend>{label}</legend>
        {values.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={cat.selection[k].has(v)}
            onClick={() => cat.toggle(k, v)}
          >
            {v}
          </button>
        ))}
      </fieldset>
    ) : null;
  if (pathname === '/categorias') return <Categories categories={cat.categories} products={cat.products} />;
  return (
    <section className="ga-page">
      <h1>
        {cat.query
          ? 'Resultados para «' + cat.query + '»'
          : cat.routeCategory || cat.selectedCategories.join(', ') || 'Colección'}{' '}
        <sup>{cat.count}</sup>
      </h1>
      <div className="ga-tools">
        <div>
          <Link to="/productos">Todo</Link>
          {cat.categories.map((c) => (
            <Link
              key={c.name}
              to={categoryHref(c.name)}
              aria-current={cat.selectedCategories.includes(c.name) ? 'page' : undefined}
            >
              {c.name}
            </Link>
          ))}
        </div>
        <button className="ga-link" onClick={() => set(true)}>
          Filtros {cat.active > 0 ? '(' + cat.active + ')' : ''}
        </button>
        <select
          aria-label="Ordenar"
          value={cat.sort}
          onChange={(e) => cat.setSort(e.target.value as CatalogSort)}
        >
          {cat.sorts.map((k) => (
            <option value={k} key={k}>
              {sorts[k]}
            </option>
          ))}
        </select>
      </div>
      {filters && (
        <Drawer title="Filtros" close={() => set(false)}>
          {field('Talle', 'sizes', cat.options.sizes)}
          {field('Color', 'colors', cat.options.colors)}
          {field('Marca', 'brands', cat.options.brands.labels)}
          {field('Segmento', 'segments', cat.options.segments.labels)}
          <button className="ga-link" onClick={cat.clear}>
            Limpiar filtros
          </button>
          <button className="ga-btn" onClick={() => set(false)}>
            Ver resultados ({cat.count})
          </button>
        </Drawer>
      )}
      {cat.error ? (
        <button onClick={cat.reload}>Reintentar</button>
      ) : cat.isLoading ? (
        <p role="status">Cargando…</p>
      ) : total ? (
        <div className="ga-grid" onClickCapture={remember}>
          {visible.map((p, i) => (
            <Card product={p} priority={i < 4} key={p.card_key ?? p.id} />
          ))}
        </div>
      ) : (
        <div>
          <p role="status">No encontramos prendas con esa selección.</p>
          <Link className="ga-link" to="/productos">
            Ver toda la colección
          </Link>
        </div>
      )}
      {shown < total && (
        <button className="ga-link" onClick={more}>
          Ver más
        </button>
      )}
    </section>
  );
}
