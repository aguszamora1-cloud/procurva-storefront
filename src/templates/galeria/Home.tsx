import type { StyledStore } from '@/design/appearance';
import { ArrowUpRight } from 'lucide-react';
import { useCombos } from '@/context/CombosContext';
import { lazy, Suspense, Fragment, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useProducts } from '@/hooks/useProducts';
import { useCategories, type CategoryInfo } from '@/hooks/useCategories';
import { useHomeSections } from '@/hooks/useHomeSections';
import { PreviewSection } from '@/components/PreviewSection';
import { StoreImage } from '@/components/StoreImage';
import { Seo } from '@/components/Seo';
import { editorialPlan } from '@/lib/categoryLayouts';
import type { CustomSectionBannerContent, Product } from '@/lib/types';
import {
  homeDisplay,
  homeHeading,
  homeNativeOrder,
  homeSectionCards,
  homeSectionLink,
} from '../core/home/plan';
import { categoryHref, categoryImage } from '../shared/commerce';
import { useStoreHomeExtras, type TemplateNatives } from '../shared/StoreContent';
import { GaleriaCollection } from './Opening';
import { StoreCampaign } from './Campaign';
import { Card } from './Card';
import { useStyle, Editorial } from './context';

export function Categories({ categories, products }: { categories: CategoryInfo[]; products: Product[] }) {
  const config: StyledStore = useStore();
  const layout = config.categoriesSection.layout || 'grid';
  const slots = editorialPlan(categories.length);
  const { columns, cardStyle } = config.categoriesSection;
  const heading = config.sectionHeadings.categories;
  const title = heading?.title ?? 'Categorías';
  return (
    <section className="ga-section">
      {title && <div className="ga-heading">
        <div>
          {heading?.label && heading.label !== 'Explorá' && heading.label !== title && <p className="ga-kicker">{heading.label}</p>}
          <h2>{title}</h2>
        </div>
        <Link to="/productos">
          Ver todo{' '}
          <ArrowUpRight aria-hidden size="1em" style={{ display: 'inline-block', verticalAlign: 'middle' }} />
        </Link>
      </div>}
      <div className={'ga-cats ' + layout} data-columns={columns} data-style={cardStyle}>
        {categories.map((c, i) => {
          const photo = categoryImage(c, products);
          const focus = layout === 'grid' ? undefined : config.categoryFocus?.[c.name];
          return (
            <Link
              key={c.name}
              to={categoryHref(c.name)}
              style={typeof focus === 'number' ? { '--ga-focus': focus + '%' } as React.CSSProperties : undefined}
              data-photo={photo ? 'yes' : 'no'}
              data-wide={slots[i].desktop}
              data-narrow={slots[i].mobile}
            >
              {photo && (
                <StoreImage
                  src={photo}
                  alt=""
                  sizes={layout === 'grid' ? `(max-width:680px) 100vw, ${Math.ceil(100 / columns)}vw` : '100vw'}
                  proporcionCaja={0.8}
                  width={1100}
                  height={780}
                  loading="lazy"
                />
              )}
              <span>
                {c.name}{' '}
                <ArrowUpRight
                  aria-hidden
                  size="1em"
                  style={{ display: 'inline-block', verticalAlign: 'middle' }}
                />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function EditorialLink({ id, to, children }: { id: string; to: string; children: ReactNode }) {
  const link = useRef<HTMLAnchorElement>(null);
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash !== '#' + id) return;
    const frame = requestAnimationFrame(() => {
      link.current?.focus({ preventScroll: true });
      link.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, key, id]);
  return (
    <Link className="ga-pair" id={id} to={to} ref={link}>
      {children}
    </Link>
  );
}

// Solo dos fotos con un destino interno común se tratan como una composición editorial.
function editorial(cs: { id: string; content: CustomSectionBannerContent }) {
  const { images, title } = cs.content;
  if (!title || images?.length !== 2 || !images.every((i) => i.image_url)) return undefined;
  const url = images[0].link_url;
  if (!url || url.startsWith('/combo/') || !/^\/(?![\/\\])/.test(url) || images[1].link_url !== url)
    return undefined;
  return (
    <EditorialLink id={'conjunto-' + cs.id} to={url}>
      <StoreImage
        src={images[0].image_url!}
        alt={images[0].alt_text || ''}
        sizes="(max-width:680px) 50vw, 34vw"
        proporcionCaja={0.75}
        width={640}
        height={850}
      />
      <div>
        <h2>{title}</h2>
        {images.every((i) => i.alt_text) && <p>{images.map((i) => i.alt_text).join(' · ')}</p>}
        <span>
          {url.startsWith('/combo/') ? 'Armar conjunto' : 'Ver colección'}{' '}
          <ArrowUpRight aria-hidden size="1em" style={{ display: 'inline-block', verticalAlign: 'middle' }} />
        </span>
      </div>
      <StoreImage
        src={images[1].image_url!}
        alt={images[1].alt_text || ''}
        sizes="(max-width:680px) 50vw, 34vw"
        proporcionCaja={0.75}
        width={640}
        height={850}
      />
    </EditorialLink>
  );
}
const Combos = lazy(() => import('./Combos'));
export function Home() {
  const config = useStore(),
    { ink } = useStyle();
  const { products, isLoading, error, reload } = useProducts();
  const { categories, isLoading: loadingCategories } = useCategories(products);
  const sections = useHomeSections(products);
  useFirstPaintGate('tpl-home', isLoading || loadingCategories || sections.loading);
  const natives: TemplateNatives = homeNativeOrder(config.sectionsOrder).map((k) => [k]);
  const { combos, ready: combosReady } = useCombos();
  const { pair } = useContext(Editorial);
  const store = useStoreHomeExtras(natives, ink, { testimonials: 'template' });
  function render(key: string) {
    if (key === 'hero') return <StoreCampaign />;
    if (key === 'categories')
      return categories.length ? <Categories categories={categories} products={products} /> : null;
    if (key !== 'new_arrivals' && key !== 'offers' && key !== 'featured') return null;
    const list = key === 'new_arrivals' ? sections.newArrivals : sections[key];
    const { cards } = homeSectionCards(list, config.sectionMaxItems);
    if (!cards.length) return null;
    const heading = homeHeading(
      config.sectionHeadings,
      key,
      { new_arrivals: 'Recién llegados', offers: 'Ofertas', featured: 'Destacados' }[key],
    );
    return (
      <div className={homeDisplay(config.sectionDisplayModes, key) === 'carousel' ? 'ga-rail' : ''}>
        <GaleriaCollection
          title={config.sectionHeadings[key]?.title ?? heading.title}
          label={heading.label !== heading.title && heading.label !== ({new_arrivals:'Recién llegados', offers:'Aprovechá', featured:''})[key] ? heading.label : undefined}
          action={
            <Link to={homeSectionLink(key)}>
              Ver todo{' '}
              <ArrowUpRight
                aria-hidden
                size="1em"
                style={{ display: 'inline-block', verticalAlign: 'middle' }}
              />
            </Link>
          }
        >
          {cards.map((p, i) => (
            <Card key={p.card_key ?? p.id} product={p} priority={!config.heroEnabled && i < 2} />
          ))}
        </GaleriaCollection>
      </div>
    );
  }
  return (
    <>
      <Seo
        title={config.metaTitle || config.name}
        description={config.metaDescription || config.name}
        image={config.ogImageUrl}
        siteName={config.name}
        slug={config.slug}
        path="/"
      />
      {error && (
        <button className="ga-link" onClick={reload}>
          Reintentar la carga de productos
        </button>
      )}
      {store.slot(0)}
      {natives.map(([key], i) => {
        const block = store.on(key) ? render(key) : null;
        return (
          <Fragment key={key}>
            {block && <PreviewSection id={key}>{block}</PreviewSection>}
            {key === 'categories' &&
              combosReady &&
              (combos.length ? (
                <Suspense fallback={null}>
                  <Combos />
                </Suspense>
              ) : (
                pair && editorial(pair)
              ))}
            {store.slot(i + 1)}
          </Fragment>
        );
      })}
      {!isLoading && !products.length && !error && (
        <p className="ga-page">No hay prendas disponibles en este momento.</p>
      )}
    </>
  );
}
