/**
 * Atelier 2 · A3: catálogo (todos los productos, categoría y búsqueda).
 *
 * Datos y filtros: useCatalogView (reglas en core/catalog/view, las mismas que
 * useCatalog de las v1). Los mismos parámetros de URL que
 * Atelier 1 y Classic (`?q=`, `?talle=`, `?orden=`, `/categoria/:name`), así que
 * los enlaces existentes siguen funcionando. Sólo los filtros que useCatalog
 * ofrece (talle y orden): ni precio ni color.
 *
 * «Mostrar más» (usePaged, reglas en core/catalog/paged): se dibujan las
 * tarjetas de a tandas de 24. Las que no se
 * dibujan no existen en la página, así que tampoco se descargan sus fotos. La
 * lista, el orden y los filtros son los de useCatalog: la tanda sólo corta lo
 * que se ve. Al cambiar categoría, búsqueda, talle u orden se vuelve a la
 * primera tanda.
 *
 * Volver desde una ficha: al tocar una tarjeta se guarda en la sessionStorage
 * de la pestaña cuántas tandas había y la posición; al volver con «atrás» (POP)
 * se restauran una vez y se borran. Clave propia de Atelier 2 (`a2-catalogo:`),
 * no afecta a otras plantillas ni a Classic.
 *
 * A.9: error de la lectura con «Reintentar» (core/states/page vía usePageState, el
 * error va antes que el vacío), `?categoria=` de Classic, orden A-Z y «Ver todo» de
 * cada sección de la portada (`?seccion=`, useCatalogSection: el mismo conjunto que
 * la portada, con su orden como implícito).
 */

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { Seo } from '@/components/Seo';
import { SORT_LABELS, categoryHref } from '../shared/commerce';
import { useCatalogView } from '../shared/useCatalogView';
import { useCatalogSection } from '../shared/useCatalogSection';
import { usePageState } from '../shared/usePageState';
import type { CatalogSort } from '../core/catalog/view';
import { useCatalogFilters } from '../shared/useCatalogFilters';
import { usePaged } from '../shared/usePaged';
import { pagedViewKey } from '../core/catalog/paged';
import { useOverlay } from '../shared/ui';
import { Atelier2Categories } from './Categories';
import { Atelier2Card, Atelier2CardSkeleton } from './Card';
import { atelier2Options } from './options';
import { Atelier2FilterChips, Atelier2FilterSections } from './Filters';

const RESTORE_PREFIX = 'a2-catalogo:';

/** Títulos de las secciones de la portada: los del comercio o los de Atelier 2 (Home.tsx). */
const SECTION_TITLES = { featured: 'Destacados', new_arrivals: 'Recién llegados', offers: 'Ofertas' } as const;

/** Nombre de cada orden en el selector (los cuatro de siempre, A-Z como en Classic y el de la sección). */
const SORT_NAMES: Record<CatalogSort, string> = { ...SORT_LABELS, az: 'Alfabético (A-Z)', seccion: 'Orden de la sección' };

/**
 * Hoja «Filtrar». Con los filtros de A.5b prendidos recibe sus secciones (`extra`) y
 * «Quitar filtros» (`clear`; null = no hay nada elegido). Sin ellos es la de siempre.
 */
function SizeSheet({ open, close, sizes, size, setSize, count, extra, clear }: { open: boolean; close: () => void; sizes: string[]; size: string | null; setSize: (s: string | null) => void; count: number; extra?: ReactNode; clear?: (() => void) | null }) {
  const ref = useRef<HTMLElement>(null);
  useOverlay(open, close, ref);
  if (!open) return null;
  return (
    <>
      <div className="a2-scrim" onClick={close} aria-hidden="true" />
      <aside className="a2-sheet a2-sheet--l a2-flt" role="dialog" aria-modal="true" aria-labelledby="a2-flt-t" ref={ref}>
        <div className="a2-sheet__h">
          <h2 id="a2-flt-t">Filtrar</h2>
          <button type="button" className="a2-ib" onClick={close} aria-label="Cerrar filtros">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="a2-sheet__b">
          {sizes.length > 1 && (
          <fieldset className="a2-flt__g">
            <legend>Talle</legend>
            <div className="a2-opts">
              {sizes.map((s) => (
                <button key={s} type="button" className="a2-opt" aria-pressed={size === s} onClick={() => setSize(size === s ? null : s)}>
                  {s}
                </button>
              ))}
            </div>
          </fieldset>
          )}
          {extra}
        </div>
        <div className="a2-sheet__f">
          {clear !== undefined ? (
            clear && (
              <button type="button" className="a2-btn a2-btn--line" onClick={clear}>
                Quitar filtros
              </button>
            )
          ) : size && (
            <button type="button" className="a2-btn a2-btn--line" onClick={() => setSize(null)}>
              Quitar talle
            </button>
          )}
          <button type="button" className="a2-btn" onClick={close}>
            Ver {count} {count === 1 ? 'producto' : 'productos'}
          </button>
        </div>
      </aside>
    </>
  );
}

/** `/categorias` es el índice de categorías (A.9); el resto de las rutas del catálogo, el listado. */
export function Atelier2Catalog() {
  const { pathname } = useLocation();
  return pathname === '/categorias' ? <Atelier2Categories /> : <CatalogList />;
}

function CatalogList() {
  const config = useStore();
  const section = useCatalogSection();
  const view = useCatalogView(section);
  const { pathname, search } = useLocation();
  const navType = useNavigationType();
  const [filters, setFilters] = useState(false);
  const closeFilters = useCallback(() => setFilters(false), []);
  // A.5b: filtros de color, marca, segmento y precio (apagados salvo en la receta DEV; ver options.ts).
  const flt = useCatalogFilters(view, atelier2Options.filters, filters);
  const count = flt ? flt.count : view.count;
  useFirstPaintGate('tpl-catalog', view.isLoading);

  // La tanda depende de la vista: otra categoría, búsqueda, talle u orden empieza de cero.
  const { visible, shown, total, more, remember } = usePaged(flt ? flt.products : view.products, {
    prefix: RESTORE_PREFIX,
    viewKey: pagedViewKey(pathname, search),
    navType,
    isLoading: view.isLoading,
  });

  // Un error de la lectura nunca se muestra como «no hay productos» (core/states/page).
  const page = usePageState({ isLoading: view.isLoading, error: view.error, reload: view.reload }, { count: total });
  const sectionTitle = view.section ? config.sectionHeadings[view.section]?.title?.trim() || SECTION_TITLES[view.section] : null;
  // A.10: con varios `?categoria=`, el título nombra las que existen en la tienda (los nombres son
  // del comercio; un valor de la URL que no es una categoría filtra como en Classic, pero no se nombra).
  const cats = view.selectedCategories;
  const known = cats.length > 1 ? cats.filter((c) => view.categories.some((x) => x.name === c)) : cats;
  const catsTitle = known.length > 1 ? `${known.slice(0, -1).join(', ')} y ${known[known.length - 1]}` : known.length === 1 ? known[0] : view.category;
  const title = view.query ? `Resultados para «${view.query}»` : catsTitle ?? sectionTitle ?? 'Todos los productos';
  const filtersOn = view.sizes.length > 1 || !!flt?.offered;
  // Con filtros: valores elegidos más el talle.
  const nActive = flt ? flt.active + (view.size ? 1 : 0) : 0;

  return (
    <div className="a2-cat">
      <Seo
        title={`${view.category ?? 'Productos'} · ${config.name}`}
        description={config.metaDescription || config.name}
        slug={config.slug}
        siteName={config.name}
        path={view.category ? categoryHref(view.category) : '/productos'}
      />
      <section className="a2-wrap a2-cat__h">
        <nav className="a2-crumbs" aria-label="Ruta">
          <Link to="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          {catsTitle || sectionTitle ? (
            <>
              <Link to="/productos">Productos</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{catsTitle ?? sectionTitle}</span>
            </>
          ) : (
            <span aria-current="page">Productos</span>
          )}
        </nav>
        <h1>{title}</h1>
        <p className="a2-muted" aria-live="polite">
          {view.isLoading || page.status === 'error' ? ' ' : `${count} ${count === 1 ? 'producto' : 'productos'}`}
        </p>
        {view.section && (
          <Link to="/productos" className="a2-chip a2-cat__sec">
            Ver todo el catálogo
          </Link>
        )}
      </section>

      {!view.query && view.categories.length > 1 && (
        <nav className="a2-wrap a2-catchips" aria-label="Categorías">
          <Link to="/productos" className="a2-chip" aria-current={!cats.length ? 'page' : undefined}>
            Todo
          </Link>
          {view.categories.map((c) => (
            <Link key={c.name} to={categoryHref(c.name)} className="a2-chip" aria-current={cats.includes(c.name) ? 'page' : undefined}>
              {c.name}
            </Link>
          ))}
        </nav>
      )}

      {page.status !== 'error' && (view.isLoading || total > 0 || view.size || nActive > 0) && (
      <div className="a2-tools">
        <div className="a2-wrap a2-tools__in">
          {filtersOn && (
            <button type="button" className="a2-tools__f" onClick={() => setFilters(true)}>
              <SlidersHorizontal aria-hidden="true" />
              Filtrar
              {flt ? nActive > 0 && <b aria-label={`${nActive} ${nActive === 1 ? 'filtro activo' : 'filtros activos'}`}>{nActive}</b> : view.size && <b aria-label="1 filtro activo">1</b>}
            </button>
          )}
          <div className="a2-tools__a">
            {view.size && (
              <button type="button" className="a2-chip a2-chip--x" onClick={() => view.setSize(null)} aria-label={`Quitar talle ${view.size}`}>
                Talle {view.size}
                <X aria-hidden="true" />
              </button>
            )}
            {flt && <Atelier2FilterChips flt={flt} />}
            {flt && nActive > 1 && (
              <button type="button" className="a2-chip" onClick={flt.clear}>
                Limpiar filtros
              </button>
            )}
          </div>
          <label className="a2-tools__s">
            <span className="a2-sr">Ordenar</span>
            <select value={view.sort} onChange={(e) => view.setSort(e.target.value as CatalogSort)}>
              {view.sorts.map((k) => (
                <option key={k} value={k}>
                  {SORT_NAMES[k]}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </label>
        </div>
      </div>
      )}

      <section className="a2-wrap a2-cat__b" aria-label="Productos">
        {page.status === 'loading' ? (
          <Atelier2CardSkeleton n={8} />
        ) : page.status === 'error' ? (
          <div className="a2-empty a2-err" role="alert">
            <p>No pudimos cargar los productos.</p>
            <button type="button" className="a2-btn" onClick={page.retry}>
              Reintentar
            </button>
          </div>
        ) : total === 0 ? (
          <div className="a2-empty">
            <p>{flt && flt.active > 0 ? 'No hay productos con estos filtros.' : view.query ? `No encontramos productos para «${view.query}».` : view.size ? `No hay productos en talle ${view.size} en esta selección.` : 'Todavía no hay productos en esta selección.'}</p>
            {flt && flt.active > 0 ? (
              <button type="button" className="a2-btn a2-btn--line" onClick={flt.clear}>
                Quitar filtros
              </button>
            ) : view.size ? (
              <button type="button" className="a2-btn a2-btn--line" onClick={() => view.setSize(null)}>
                Quitar el filtro de talle
              </button>
            ) : (
              <Link to="/productos" className="a2-btn a2-btn--line">
                Ver todos los productos
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="a2-grid a2-grid--cat" onClickCapture={remember}>
              {visible.map((p, i) => (
                <Atelier2Card key={p.card_key ?? p.id} product={p} priority={i < 4} />
              ))}
            </div>
            {shown < total && (
              <div className="a2-more">
                <button type="button" className="a2-btn a2-btn--line" onClick={more}>
                  Mostrar más
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {filtersOn && (
        <SizeSheet
          open={filters}
          close={closeFilters}
          sizes={view.sizes}
          size={view.size}
          setSize={view.setSize}
          count={count}
          {...(flt ? { extra: <Atelier2FilterSections flt={flt} />, clear: nActive > 0 ? flt.clear : null } : {})}
        />
      )}
    </div>
  );
}
