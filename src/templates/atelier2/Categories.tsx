/**
 * Atelier 2 · A.9: índice de categorías (`/categorias`).
 *
 * El host de recetas lleva `/categorias` al catálogo del kit (RecipeApp, igual
 * que TemplateApp); el catálogo de Atelier 2 pinta esta página en esa ruta.
 *
 * Datos de Classic (CategoriesIndex): las categorías visibles en el orden del
 * comercio (useCategories), su foto propia o la de su primer producto
 * (categoryImage), la volanta y el título que escribió el comercio para la
 * sección «categorías» (o «Categorías»). Error con «Reintentar»; sin
 * categorías, un enlace a todos los productos.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { Seo } from '@/components/Seo';
import { StoreImage } from '@/components/StoreImage';
import { categoryHref, categoryImage } from '../shared/commerce';
import { usePageState } from '../shared/usePageState';

export function Atelier2Categories() {
  const config = useStore();
  const { products, isLoading, error, reload } = useProducts();
  const { categories, isLoading: catsLoading } = useCategories(products);
  const loading = isLoading || catsLoading;
  useFirstPaintGate('tpl-categories', loading);
  const page = usePageState({ isLoading: loading, error, reload }, { count: categories.length });
  const images = useMemo(() => categories.map((c) => categoryImage(c, products)), [categories, products]);
  const heading = config.sectionHeadings.categories;
  const label = heading?.label?.trim();
  const title = heading?.title?.trim() || 'Categorías';

  return (
    <>
      <Seo
        title={`Categorías · ${config.name}`}
        description={config.metaDescription || `Explorá las categorías de ${config.name}.`}
        image={config.ogImageUrl}
        slug={config.slug}
        siteName={config.name}
        path="/categorias"
      />
      <section className="a2-wrap a2-cat__h">
        <nav className="a2-crumbs" aria-label="Ruta">
          <Link to="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title}</span>
        </nav>
        {label && <p className="a2-sh__l">{label}</p>}
        <h1>{title}</h1>
      </section>
      <section className="a2-wrap a2-cats" aria-busy={loading || undefined}>
        {page.status === 'loading' ? (
          <ul className="a2-cats__g" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="a2-cats__sk" />
            ))}
          </ul>
        ) : page.status === 'error' ? (
          <div className="a2-empty a2-err" role="alert">
            <p>No pudimos cargar las categorías.</p>
            <button type="button" className="a2-btn" onClick={page.retry}>
              Reintentar
            </button>
          </div>
        ) : categories.length === 0 ? (
          <div className="a2-empty">
            <p>No hay categorías para mostrar.</p>
            <Link to="/productos" className="a2-btn a2-btn--line">
              Ver todos los productos
            </Link>
          </div>
        ) : (
          <ul className="a2-cats__g">
            {categories.map((c, i) => (
              <li key={c.name}>
                <Link to={categoryHref(c.name)} className="a2-cats__i">
                  <span className="a2-cats__m">
                    {images[i] ? <StoreImage src={images[i]!} alt="" width={600} height={750} loading={i < 3 ? 'eager' : 'lazy'} /> : null}
                  </span>
                  <span className="a2-cats__n">{c.name}</span>
                  <span className="a2-cats__c a2-muted">
                    {c.count} {c.count === 1 ? 'producto' : 'productos'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
