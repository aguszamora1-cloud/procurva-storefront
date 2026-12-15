/**
 * Mostrador · portada (referencia: maqueta V2 final).
 *
 * Bloques propios: apertura (banner), categorías con foto y cantidad, y las grillas
 * de destacados, recién llegados y ofertas. Todos respetan el editor de la tienda,
 * con las mismas reglas que Atelier 2 (core/home/plan y useStoreHomeExtras):
 *   - visibilidad: los interruptores de Classic (homeSectionEnabled vía store.on);
 *   - orden: el de `sections_order`; el contenido del comercio (secciones
 *     personalizadas, como las preguntas frecuentes, reseñas, newsletter, videos e
 *     historias) se ubica entre ellos con placeAroundNatives;
 *   - títulos: los que escribió el comercio (homeHeading), o uno corto si los dejó vacíos;
 *   - cantidad: la del comercio (homeSectionCards), en tarjetas por color;
 *   - grilla o carrusel, como lo eligió el comercio para cada sección;
 *   - «Ver todo»: el listado con el mismo conjunto de la sección (homeSectionLink).
 * Insignias de confianza: no se pintan (mismo criterio que Atelier 2: no se puede
 * demostrar qué etiqueta escribió el comercio). Sin textos ni promociones inventadas.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useProducts } from '@/hooks/useProducts';
import { useHomeSections } from '@/hooks/useHomeSections';
import { useCategories, type CategoryInfo } from '@/hooks/useCategories';
import { StoreImage } from '@/components/StoreImage';
import { Seo } from '@/components/Seo';
import { PreviewSection } from '@/components/PreviewSection';
import { ChristmasSnow } from '@/components/home/ChristmasSnow';
import { orderHomeKeys, type FixedHomeKey } from '@/lib/homeOrder';
import type { Product } from '@/lib/types';
import { homeDisplay, homeHeading, homeNativeOrder, homeSectionCards, homeSectionLink, type HomeHeading } from '../core/home/plan';
import { categoryHref, categoryImage } from '../shared/commerce';
import { useStoreHomeExtras, type TemplateNatives } from '../shared/StoreContent';
import { MostradorTrust } from './Trust';
import { useHeroSlides } from '../shared/useHeroSlides';
import { MostradorCard, MostradorCardSkeleton } from './Card';
import { useMostradorPalette } from './palette';

const MOBILE_QUERY = '(max-width: 760px)';

function SlideLink({ link, label, children }: { link: string | null; label: string; children: ReactNode }) {
  if (!link) return <>{children}</>;
  if (/^https?:\/\//i.test(link))
    return (
      <a href={link} target="_blank" rel="noreferrer" aria-label={label} className="ms-hero__link">
        {children}
      </a>
    );
  return (
    <Link to={link} aria-label={label} className="ms-hero__link">
      {children}
    </Link>
  );
}

/**
 * Apertura: el banner de la tienda a ancho completo. Sin texto cargado, la imagen
 * va entera y en su proporción (suele traer el texto adentro); con título, la foto
 * cubre el área y el texto va en un recuadro. Sin ninguna imagen, el nombre de la
 * tienda y el acceso al catálogo.
 */
function Hero() {
  const config = useStore();
  const { slides, isLoading, index, setIndex, firstLoaded } = useHeroSlides('ms-hero', MOBILE_QUERY);
  // Hasta que llega la primera imagen, la portada conserva el alto del espacio reservado (data-wait):
  // sin esto el bloque se achica a cero un instante y todo lo de abajo salta.
  const [shown, setShown] = useState(false);
  const onFirst = () => {
    setShown(true);
    firstLoaded();
  };
  if (isLoading && slides.length === 0) return <div className="ms-hero ms-hero--wait" aria-hidden="true" />;
  if (slides.length === 0)
    return (
      <section className="ms-wrap ms-intro" aria-labelledby="ms-intro-t">
        <h1 id="ms-intro-t">{config.name}</h1>
        {config.tagline && <p>{config.tagline}</p>}
        <Link to="/productos" className="ms-btn ms-btn--auto">
          Ver todos los productos
        </Link>
      </section>
    );

  const textAllowed = config.heroMode !== 'image_only';
  const hasText = textAllowed && Boolean(config.heroTitle);
  const hasCta = textAllowed && Boolean(config.heroCtaText);
  const label = config.heroCtaText || `${config.name}, ver productos`;
  const images = slides.map((s, i) => (
    <img
      key={s.image + i}
      src={s.image}
      alt={hasText ? '' : i === index ? config.name : ''}
      className="ms-hero__img"
      data-on={i === index || undefined}
      aria-hidden={i === index ? undefined : true}
      fetchPriority={i === 0 ? 'high' : undefined}
      loading={i === 0 ? 'eager' : 'lazy'}
      onLoad={i === 0 ? onFirst : undefined}
      onError={i === 0 ? onFirst : undefined}
    />
  ));
  const dots =
    slides.length > 1 ? (
      <div className="ms-hero__dots" role="group" aria-label="Banners">
        {slides.map((s, i) => (
          <button key={s.image + i} type="button" aria-label={`Banner ${i + 1} de ${slides.length}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
            <span />
          </button>
        ))}
      </div>
    ) : null;

  if (!hasText)
    return (
      <section className="ms-hero ms-hero--img" aria-label={config.name}>
        <h1 className="ms-sr">{config.name}</h1>
        <SlideLink link={slides[index].link ?? (config.heroCtaLink || null)} label={label}>
          <div className="ms-hero__stack" data-wait={!shown || undefined}>{images}</div>
        </SlideLink>
        <ChristmasSnow />
        {dots}
      </section>
    );

  const ctaExternal = /^https?:\/\//i.test(config.heroCtaLink);
  return (
    <section className="ms-hero ms-hero--txt" aria-labelledby="ms-hero-t">
      <div className="ms-hero__stack ms-hero__stack--cover">{images}</div>
      <div className="ms-hero__box">
        <h1 id="ms-hero-t">{config.heroTitle}</h1>
        {config.heroSubtitle && <p>{config.heroSubtitle}</p>}
        {hasCta &&
          (ctaExternal ? (
            <a href={config.heroCtaLink} target="_blank" rel="noreferrer" className="ms-btn ms-btn--auto">
              {config.heroCtaText}
            </a>
          ) : (
            <Link to={config.heroCtaLink || '/productos'} className="ms-btn ms-btn--auto">
              {config.heroCtaText}
            </Link>
          ))}
      </div>
      <ChristmasSnow />
      {dots}
    </section>
  );
}

function SectionHead({ id, heading, to }: { id: string; heading: HomeHeading; to?: string }) {
  return (
    <div className="ms-sh">
      <div>
        {heading.label && <p className="ms-sh__l">{heading.label}</p>}
        <h2 id={id}>{heading.title}</h2>
      </div>
      {to && (
        <Link to={to} className="ms-link">
          Ver todo
        </Link>
      )}
    </div>
  );
}

/** Categorías: foto real (la que ya elige la tienda), nombre y cantidad de productos. */
function Categories({ categories, products }: { categories: CategoryInfo[]; products: Product[] }) {
  const images = useMemo(() => categories.map((c) => categoryImage(c, products)), [categories, products]);
  return (
    <section className="ms-wrap ms-sec" aria-label="Categorías">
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
    </section>
  );
}

/** Carrusel propio (el comercio eligió «carrusel» para la sección): fila con desplazamiento. */
function Rail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ms-rail" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/**
 * Bloques propios de Mostrador en el orden del comercio: los del núcleo más la franja de
 * insignias (L1, Trust.tsx). Al ser propia, placeAroundNatives no ubica la barra de Classic.
 * Se pinta sólo si el comercio la tiene prendida (store.on, la regla de Classic). mostrador@1
 * no declara la capacidad: el registro deja en Classic a las tiendas que la usan.
 */
function mostradorNatives(order: readonly string[]): TemplateNatives {
  const own = new Set<string>(homeNativeOrder(order));
  return orderHomeKeys(order, [])
    .filter((k): k is FixedHomeKey => own.has(k) || k === 'trust_badges')
    .map((k) => [k]);
}

export function MostradorHome() {
  const config = useStore();
  const { ink } = useMostradorPalette();
  const { products, isLoading } = useProducts();
  const sections = useHomeSections(products);
  const { categories } = useCategories(products);
  useFirstPaintGate('tpl-home', isLoading);

  const orderKey = config.sectionsOrder.join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const natives: TemplateNatives = useMemo(() => mostradorNatives(config.sectionsOrder), [orderKey]);
  const store = useStoreHomeExtras(natives, ink, { testimonials: 'template' });

  const heads = {
    featured: homeHeading(config.sectionHeadings, 'featured', 'Destacados'),
    new_arrivals: homeHeading(config.sectionHeadings, 'new_arrivals', 'Recién llegados'),
    offers: homeHeading(config.sectionHeadings, 'offers', 'Ofertas'),
  };
  const max = config.sectionMaxItems;
  const lists = {
    featured: useMemo(() => homeSectionCards(sections.featured, max).cards, [sections.featured, max]),
    new_arrivals: useMemo(() => homeSectionCards(sections.newArrivals, max).cards, [sections.newArrivals, max]),
    offers: useMemo(() => homeSectionCards(sections.offers, max).cards, [sections.offers, max]),
  };

  const grid = (key: 'featured' | 'new_arrivals' | 'offers', priority: boolean) => {
    const list = lists[key];
    if (list.length === 0) return null;
    const cards = list.map((p, i) => <MostradorCard key={p.card_key ?? p.id} product={p} priority={priority && i < 2} />);
    return (
      <section className="ms-wrap ms-sec" aria-labelledby={`ms-${key}-t`}>
        <SectionHead id={`ms-${key}-t`} heading={heads[key]} to={homeSectionLink(key)} />
        {homeDisplay(config.sectionDisplayModes, key) === 'carousel' ? <Rail label={heads[key].title}>{cards}</Rail> : <div className="ms-grid">{cards}</div>}
      </section>
    );
  };

  const block = (key: FixedHomeKey) => {
    if (!store.on(key)) return null;
    switch (key) {
      case 'hero':
        return <Hero />;
      case 'trust_badges':
        return <MostradorTrust variant="band" />;
      case 'categories':
        // Franjas / Editorial (Diseño › Categorías) reemplazan la grilla propia.
        return store.categoriesFeature(categories, products) ?? (categories.length > 1 ? <Categories categories={categories} products={products} /> : null);
      case 'featured':
        if (isLoading)
          return (
            <div className="ms-wrap ms-sec">
              <MostradorCardSkeleton />
            </div>
          );
        return grid('featured', true);
      case 'new_arrivals':
        return isLoading ? null : grid('new_arrivals', false);
      case 'offers':
        return isLoading ? null : grid('offers', false);
      default:
        return null;
    }
  };

  return (
    <div className="ms-home">
      <Seo title={config.metaTitle || config.name} description={config.metaDescription || config.tagline || config.name} image={config.ogImageUrl} slug={config.slug} siteName={config.name} path="/" />
      {store.slot(0)}
      {natives.map(([key], i) => (
        <div key={key} className="ms-native" data-native={key}>
          <NativeBlock id={key}>{block(key)}</NativeBlock>
          {store.slot(i + 1)}
        </div>
      ))}
    </div>
  );
}

/** Bloque propio seleccionable en el diseñador (PreviewSection); fuera del diseñador, el bloque tal cual. */
function NativeBlock({ id, children }: { id: FixedHomeKey; children: ReactNode }) {
  if (children == null || children === false) return null;
  return <PreviewSection id={id}>{children}</PreviewSection>;
}
