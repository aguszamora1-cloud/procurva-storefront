/**
 * Mostrador · catálogo (todos los productos, categoría, búsqueda y «Ver todo» de
 * cada sección de la portada) y el índice de categorías (/categorias).
 *
 * Datos y filtros: useClassicCatalog, con las reglas del listado de Classic
 * (core/catalog/classic.ts): categoría, talle (con los colores hermanos, como
 * Classic), color, precio, segmento y marca, de a varios valores, y en los mismos
 * parámetros de URL que Classic (`?categoria=`, `?talle=`, `?color=`, `?marca=`,
 * `?segmento=`, `?precio_min=`, `?precio_max=`, `?orden=`, `?q=`, `?seccion=`) más
 * `/categoria/:name` y el `?cat=` de las v1. Funcionan en la tienda real.
 *
 * «Mostrar más» (usePaged): tandas de 24; al volver de una ficha con «atrás» se
 * recupera la tanda y la posición (clave propia `ms-catalogo:`).
 */

import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { Seo } from '@/components/Seo';
import { StoreImage } from '@/components/StoreImage';
import { colorToHex, formatPrice } from '@/lib/utils';
import type { CatalogSort } from '../core/catalog/view';
import { pagedViewKey } from '../core/catalog/paged';
import { SORT_LABELS, categoryHref, categoryImage } from '../shared/commerce';
import { useClassicCatalog, type ClassicCatalog, type ClassicFacet } from '../shared/useClassicCatalog';
import { usePageState } from '../shared/usePageState';
import { usePaged } from '../shared/usePaged';
import { useOverlay, useSearchSubmit } from '../shared/ui';
import { MostradorCard, MostradorCardSkeleton } from './Card';

const RESTORE_PREFIX = 'ms-catalogo:';
const SECTION_TITLES = { featured: 'Destacados', new_arrivals: 'Recién llegados', offers: 'Ofertas' } as const;
const SORT_NAMES: Record<CatalogSort, string> = { ...SORT_LABELS, az: 'Alfabético (A-Z)', seccion: 'Orden de la sección' };
/** Parámetros de categoría que NO se arrastran al ir a otra categoría (la ruta manda). */
const CATEGORY_PARAMS = ['categoria', 'cat'];

/** «A, B y C». */
const listText = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] ?? '');

/** Un valor elegido, para la fila de filtros activos. */
interface Chip {
  key: string;
  label: string;
  remove: () => void;
}

function activeChips(cat: ClassicCatalog): Chip[] {
  const out: Chip[] = [];
  const facets: [ClassicFacet, string][] = [
    ['colors', 'Color'],
    ['segments', ''],
    ['brands', ''],
  ];
  for (const [facet, prefix] of facets)
    for (const v of cat.selection[facet]) out.push({ key: `${facet}:${v}`, label: prefix ? `${prefix} ${v}` : v, remove: () => cat.toggle(facet, v) });
  const { priceMin, priceMax } = cat.selection;
  if (priceMin || priceMax)
    out.push({
      key: 'precio',
      label: priceMin && priceMax ? `${formatPrice(Number(priceMin))} a ${formatPrice(Number(priceMax))}` : priceMin ? `Desde ${formatPrice(Number(priceMin))}` : `Hasta ${formatPrice(Number(priceMax))}`,
      remove: () => cat.setPrice('', ''),
    });
  return out;
}

/** Precio por extremos: cada uno independiente, como Classic. Se aplica al confirmar. */
function PriceFilter({ cat }: { cat: ClassicCatalog }) {
  const [min, setMin] = useState(cat.selection.priceMin);
  const [max, setMax] = useState(cat.selection.priceMax);
  const { price } = cat.options;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    cat.setPrice(min, max);
  };
  return (
    <form className="ms-price-f" onSubmit={onSubmit}>
      <label>
        <span>Desde</span>
        <input type="number" inputMode="numeric" min={0} value={min} onChange={(e) => setMin(e.target.value)} placeholder={String(price.min)} />
      </label>
      <label>
        <span>Hasta</span>
        <input type="number" inputMode="numeric" min={0} value={max} onChange={(e) => setMax(e.target.value)} placeholder={String(price.max)} />
      </label>
      <button type="submit" className="ms-btn ms-btn--line ms-btn--auto">
        Aplicar
      </button>
    </form>
  );
}

/** Panel «Filtrar»: color, precio, segmento y marca (sólo los que el conjunto ofrece). */
function FilterSheet({ open, close, cat }: { open: boolean; close: () => void; cat: ClassicCatalog }) {
  const ref = useRef<HTMLElement>(null);
  useOverlay(open, close, ref);
  if (!open) return null;
  const { options, selection } = cat;
  const values = (facet: ClassicFacet, list: string[], legend: string, swatch = false) =>
    list.length > 1 && (
      <fieldset className="ms-flt__g">
        <legend>{legend}</legend>
        <div className="ms-chips">
          {list.map((v) => (
            <button key={v} type="button" className="ms-chip" aria-pressed={selection[facet].has(v)} onClick={() => cat.toggle(facet, v)}>
              {swatch && <i className="ms-chip__sw" style={{ backgroundColor: colorToHex(v) }} aria-hidden="true" />}
              {v}
            </button>
          ))}
        </div>
      </fieldset>
    );
  return (
    <>
      <div className="ms-scrim" onClick={close} aria-hidden="true" />
      <aside className="ms-flt" role="dialog" aria-modal="true" aria-labelledby="ms-flt-t" ref={ref}>
        <div className="ms-flt__h">
          <h2 id="ms-flt-t">Filtrar</h2>
          <button type="button" className="ms-ib" onClick={close} aria-label="Cerrar los filtros">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="ms-flt__b">
          {values('sizes', options.sizes, 'Talle')}
          {values('colors', options.colors, 'Color', true)}
          {options.price.max > options.price.min && (
            <fieldset className="ms-flt__g">
              <legend>Precio</legend>
              <PriceFilter key={`${selection.priceMin}|${selection.priceMax}`} cat={cat} />
            </fieldset>
          )}
          {values('segments', options.segments.labels, 'Segmento')}
          {values('brands', options.brands.labels, 'Marca')}
        </div>
        <div className="ms-flt__f">
          {cat.active > 0 && (
            <button type="button" className="ms-btn ms-btn--line" onClick={cat.clear}>
              Quitar filtros
            </button>
          )}
          <button type="button" className="ms-btn" onClick={close}>
            Ver {cat.count} {cat.count === 1 ? 'producto' : 'productos'}
          </button>
        </div>
      </aside>
    </>
  );
}

function SearchBox({ query }: { query: string }) {
  const submit = useSearchSubmit();
  const [q, setQ] = useState(query);
  return (
    <form
      className="ms-find"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(q);
      }}
    >
      <label htmlFor="ms-find-q" className="ms-sr">
        Buscar un producto
      </label>
      <input id="ms-find-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un producto" autoComplete="off" />
    </form>
  );
}

/** `/categorias` es el índice de categorías; el resto de las rutas del catálogo, el listado. */
export function MostradorCatalog() {
  const { pathname } = useLocation();
  return pathname === '/categorias' ? <CategoryIndex /> : <CatalogList />;
}

function CategoryIndex() {
  const config = useStore();
  const { products, isLoading, error, reload } = useProducts();
  const { categories, isLoading: catsLoading } = useCategories(products);
  const loading = isLoading || catsLoading;
  useFirstPaintGate('tpl-categories', loading);
  const page = usePageState({ isLoading: loading, error, reload }, { count: categories.length });
  const images = useMemo(() => categories.map((c) => categoryImage(c, products)), [categories, products]);
  return (
    <div className="ms-cat">
      <Seo title={`Categorías · ${config.name}`} description={config.metaDescription || config.name} slug={config.slug} siteName={config.name} path="/categorias" />
      <div className="ms-wrap ms-cat__h">
        <nav className="ms-crumbs" aria-label="Ruta">
          <Link to="/">Inicio</Link> / <span aria-current="page">Categorías</span>
        </nav>
        <h1>Categorías</h1>
      </div>
      <div className="ms-wrap ms-cat__b">
        {page.status === 'loading' ? (
          <MostradorCardSkeleton n={3} />
        ) : page.status === 'error' ? (
          <div className="ms-empty" role="alert">
            <h2>No pudimos cargar las categorías</h2>
            <button type="button" className="ms-btn ms-btn--auto" onClick={page.retry}>
              Reintentar
            </button>
          </div>
        ) : page.status === 'empty' ? (
          <div className="ms-empty">
            <h2>Todavía no hay categorías</h2>
            <Link to="/productos" className="ms-btn ms-btn--auto">
              Ver todos los productos
            </Link>
          </div>
        ) : (
          <div className="ms-cats" data-n={Math.min(categories.length, 4)}>
            {categories.map((c, i) => (
              <Link key={c.name} to={categoryHref(c.name)} className="ms-cats__i">
                <span className="ms-cats__img">{images[i] && <StoreImage src={images[i] as string} alt="" width={600} height={480} />}</span>
                <span className="ms-cats__t">
                  {c.name} <span>{c.count === 1 ? '1 producto' : `${c.count} productos`}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CatalogList() {
  const config = useStore();
  const cat = useClassicCatalog();
  const { pathname, search } = useLocation();
  const navType = useNavigationType();
  const [filters, setFilters] = useState(false);
  const closeFilters = useCallback(() => setFilters(false), []);
  useFirstPaintGate('tpl-catalog', cat.isLoading);

  const { visible, shown, total, more, remember } = usePaged(cat.products, {
    prefix: RESTORE_PREFIX,
    viewKey: pagedViewKey(pathname, search),
    navType,
    isLoading: cat.isLoading,
  });
  // Un error de la lectura nunca se muestra como «no hay productos» (core/states/page).
  const page = usePageState({ isLoading: cat.isLoading, error: cat.error, reload: cat.reload }, { count: total });

  const sectionTitle = cat.section ? config.sectionHeadings[cat.section]?.title?.trim() || SECTION_TITLES[cat.section] : null;
  const picked = cat.selectedCategories;
  // Con varios `?categoria=`, el título nombra sólo los que son categorías de la tienda.
  const known = picked.length > 1 ? picked.filter((c) => cat.categories.some((x) => x.name === c)) : picked;
  const catsTitle = known.length > 0 ? listText(known) : null;
  const title = cat.query ? `Resultados para «${cat.query}»` : catsTitle ?? sectionTitle ?? 'Todos los productos';
  const chips = activeChips(cat);
  const sizes = cat.options.sizes;
  const moreFilters = cat.options.colors.length > 1 || cat.options.price.max > cat.options.price.min || cat.options.segments.labels.length > 1 || cat.options.brands.labels.length > 1;
  const panelActive = chips.length;

  // Ir a otra categoría conserva los demás filtros, la búsqueda y el orden (la ruta fija la categoría).
  const keep = useMemo(() => {
    const p = new URLSearchParams(search);
    CATEGORY_PARAMS.forEach((k) => p.delete(k));
    const s = p.toString();
    return s ? `?${s}` : '';
  }, [search]);
  const single = picked.length === 1 ? picked[0] : null;

  return (
    <div className="ms-cat">
      <Seo
        title={`${cat.routeCategory ?? 'Productos'} · ${config.name}`}
        description={config.metaDescription || config.name}
        slug={config.slug}
        siteName={config.name}
        path={cat.routeCategory ? categoryHref(cat.routeCategory) : '/productos'}
      />
      <div className="ms-wrap ms-cat__h">
        <nav className="ms-crumbs" aria-label="Ruta">
          <Link to="/">Inicio</Link> /{' '}
          {catsTitle || sectionTitle ? (
            <>
              <Link to="/productos">Productos</Link> / <span aria-current="page">{catsTitle ?? sectionTitle}</span>
            </>
          ) : (
            <span aria-current="page">Productos</span>
          )}
        </nav>
        <h1>{title}</h1>
      </div>

      <div className="ms-wrap ms-bar">
        {!cat.query && cat.categories.length > 1 && (
          <nav className="ms-chips ms-chips--scroll" aria-label="Categorías">
            <Link to={`/productos${keep}`} className="ms-chip" aria-current={picked.length === 0 ? 'page' : undefined}>
              Todo
            </Link>
            {cat.categories.map((c) => (
              <Link key={c.name} to={`${categoryHref(c.name)}${keep}`} className="ms-chip" aria-current={single === c.name ? 'page' : undefined}>
                {c.name}
              </Link>
            ))}
          </nav>
        )}
        {sizes.length > 1 && (
          <div className="ms-sizes" role="group" aria-labelledby="ms-sizes-l">
            <span id="ms-sizes-l">Talle</span>
            {sizes.map((s) => (
              <button key={s} type="button" className="ms-chip ms-chip--size" aria-pressed={cat.selection.sizes.has(s)} onClick={() => cat.toggle('sizes', s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="ms-bar__r">
          <SearchBox key={cat.query} query={cat.query} />
          <span aria-live="polite">{cat.isLoading || page.status === 'error' ? ' ' : `${cat.count} ${cat.count === 1 ? 'producto' : 'productos'}`}</span>
          {moreFilters && (
            <button type="button" className="ms-chip ms-chip--flt" onClick={() => setFilters(true)}>
              <SlidersHorizontal aria-hidden="true" />
              Filtrar
              {panelActive > 0 && <b aria-label={`${panelActive} ${panelActive === 1 ? 'filtro activo' : 'filtros activos'}`}>{panelActive}</b>}
            </button>
          )}
          <label className="ms-sort">
            <span className="ms-sr">Ordenar</span>
            <select value={cat.sort} onChange={(e) => cat.setSort(e.target.value as CatalogSort)}>
              {cat.sorts.map((k) => (
                <option key={k} value={k}>
                  {SORT_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(chips.length > 0 || cat.active > 1) && (
          <div className="ms-chips ms-active">
            {chips.map((c) => (
              <button key={c.key} type="button" className="ms-chip ms-chip--x" onClick={c.remove} aria-label={`Quitar ${c.label}`}>
                {c.label}
                <X aria-hidden="true" />
              </button>
            ))}
            {cat.active > 1 && (
              <button type="button" className="ms-link" onClick={cat.clear}>
                Quitar filtros
              </button>
            )}
          </div>
        )}
        {cat.section && (
          <Link to="/productos" className="ms-link">
            Ver todo el catálogo
          </Link>
        )}
      </div>

      <section className="ms-wrap ms-cat__b" aria-label="Productos">
        {page.status === 'loading' ? (
          <MostradorCardSkeleton n={8} />
        ) : page.status === 'error' ? (
          <div className="ms-empty" role="alert">
            <h2>No pudimos cargar los productos</h2>
            <p>Revisá tu conexión y probá de nuevo.</p>
            <button type="button" className="ms-btn ms-btn--auto" onClick={page.retry}>
              Reintentar
            </button>
          </div>
        ) : total === 0 ? (
          <div className="ms-empty">
            <h2>{cat.active > 0 ? 'No hay productos con esos filtros' : cat.query ? `No encontramos productos para «${cat.query}»` : 'Todavía no hay productos en esta selección'}</h2>
            {cat.active > 0 ? (
              <>
                <p>Probá con otro talle o quitá algún filtro.</p>
                <button type="button" className="ms-btn ms-btn--auto" onClick={cat.clear}>
                  Quitar filtros
                </button>
              </>
            ) : (
              <Link to="/productos" className="ms-btn ms-btn--auto">
                Ver todos los productos
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="ms-grid" onClickCapture={remember}>
              {visible.map((p, i) => (
                <MostradorCard key={p.card_key ?? p.id} product={p} priority={i < 4} />
              ))}
            </div>
            {shown < total && (
              <div className="ms-more">
                <button type="button" className="ms-btn ms-btn--line ms-btn--auto" onClick={more}>
                  Mostrar más
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <FilterSheet open={filters} close={closeFilters} cat={cat} />
    </div>
  );
}
