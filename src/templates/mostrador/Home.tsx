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

import { useEffect, useMemo, type CSSProperties, type ReactNode, type RefObject } from 'react';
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
import { homeDisplay, homeHeading, homeNativeOrder, homeSectionCards, homeSectionLink } from '../core/home/plan';
import { categoryHref, categoryImage } from '../shared/commerce';
import { useStoreHomeExtras, type TemplateNatives } from '../shared/StoreContent';
import { MostradorTrust } from './Trust';
import { useHeroSlides, type HeroSlide } from '../shared/useHeroSlides';
import { MostradorCard, MostradorCardSkeleton } from './Card';
import { MostradorStrip, useFrameFit } from './Frame';
import { heroPhotoSizes } from './photoSizes';
import { useHeldHeight, useHeroPhotos, usePeekSizes } from './usePhotos';
import { MostradorSectionHead as SectionHead, MostradorRail as Rail, mostradorOwnSection } from './Sections';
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
 * Apertura: el banner de la tienda, con la composición que permite su resolución real
 * (core/media/fit, Frame.tsx). Mientras no se conoce la primera foto, y siempre que alcance:
 *   - pleno: a ancho completo. Sin texto cargado, la imagen va entera y en su proporción
 *     (suele traer el texto adentro); con título, la foto cubre el área y el texto va en un recuadro.
 * En un grupo de medidas mezcladas, la primera define la caja y las demás entran sin estirarse.
 * Si la foto es chica para el ancho (no se estira), o vertical (a todo el ancho mediría más de
 * dos pantallas de alto):
 *   - lámina: la foto a su tamaño, sobre la celda, al lado del texto del comercio (o, si no
 *     cargó texto, el nombre y la bajada de la tienda con el acceso al catálogo). Si eligió
 *     «sólo imagen», la foto sola, centrada.
 *   - tira: varias fotos chicas verticales, lado a lado y todas a la vista.
 * Sin ninguna imagen, el nombre de la tienda y el acceso al catálogo.
 *
 * La composición se elige una sola vez, con la medida real de las fotos (usePhotos.ts), y no depende
 * de la velocidad de la conexión. Hasta entonces se ve el espacio reservado; si la tienda ya se
 * mostró así (foto muy lenta), la composición entra en ese mismo alto (data-held) y nada se corre.
 */
function Hero() {
  const config = useStore();
  const { slides: all, isLoading, index, setIndex, firstLoaded } = useHeroSlides('ms-hero', MOBILE_QUERY);
  const photos = useHeroPhotos(all.map((s) => s.image));
  // Las fotos que fallaron antes de elegir la composición no entran en ella.
  const slides = all.filter((s) => photos.usable.includes(s.image));
  // Con la medida de las fotos ya se puede reservar su lugar exacto; antes, el espacio reservado (data-wait).
  const shown = !isLoading && photos.settled;
  const frame = useFrameFit(slides.length, shown ? slides.map((s) => photos.size(s.image)) : undefined);
  const sectionRef = frame.ref as RefObject<HTMLElement>;
  usePeekSizes(sectionRef, !shown && all.length > 0, photos.note);
  const held = useHeldHeight(sectionRef, !shown);

  // Primer pintado: la composición elegida y su primera foto cargada (o sin foto que esperar).
  const ready = shown && (slides.length === 0 || photos.loaded(slides[0].image) || photos.failed(slides[0].image));
  useEffect(() => {
    if (ready) firstLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const textAllowed = config.heroMode !== 'image_only';
  const hasText = textAllowed && Boolean(config.heroTitle);
  const hasCta = textAllowed && Boolean(config.heroCtaText);
  const heldStyle = held ? ({ '--ms-held': `${held.h}px` } as CSSProperties) : undefined;
  if (isLoading && all.length === 0 && !hasText) return <div ref={frame.ref as RefObject<HTMLDivElement>} className="ms-hero ms-hero--wait" aria-hidden="true" />;
  // Sin fotos (o fallaron todas): el nombre y el catálogo; con texto propio, su recuadro sobre la celda.
  if (!isLoading && (all.length === 0 || (slides.length === 0 && !hasText)))
    return (
      <section ref={sectionRef} className="ms-wrap ms-intro" data-held={held ? '' : undefined} style={heldStyle} aria-labelledby="ms-intro-t">
        <h1 key="intro" id="ms-intro-t">{config.name}</h1>
        {config.tagline && <p>{config.tagline}</p>}
        <Link to="/productos" className="ms-btn ms-btn--auto">
          Ver todos los productos
        </Link>
      </section>
    );

  const label = config.heroCtaText || `${config.name}, ver productos`;
  const fit = (shown && frame.fit) || 'pleno';
  // Banner a la vista: el que marca la rotación; si esa foto falló, el siguiente que sirva.
  const turn = [...all.slice(index), ...all.slice(0, index)];
  const current: HeroSlide | undefined = turn.find((s) => slides.includes(s) && !photos.failed(s.image)) ?? slides[0];
  const currentLink = current?.link ?? (config.heroCtaLink || null);
  const onPhotoError = (s: HeroSlide) => {
    const el = sectionRef.current;
    photos.onError(s.image, shown && !!el && getComputedStyle(el).visibility !== 'hidden');
  };
  /** Medida del original (reserva el lugar) y, si hay copias, cuál conviene para esta composición. */
  const photoAttrs = (s: HeroSlide, i: number) => {
    const size = shown ? photos.size(s.image) : undefined;
    if (!size) return {};
    const srcSet = photos.srcSet(s.image);
    return {
      width: size.w,
      height: size.h,
      ...(srcSet && { srcSet, sizes: heroPhotoSizes(fit, size, { first: photos.size(slides[0].image), index: i, count: slides.length, cover: hasText, solo: !textAllowed }) }),
    };
  };
  const sectionAttrs = {
    ref: sectionRef,
    'data-fit': (shown && frame.fit) || undefined,
    'data-reserved': shown ? undefined : '',
    'data-held': held ? '' : undefined,
    style: { ...frame.vars, ...heldStyle },
  };
  // Con las medidas declaradas, las fotos se piden recién con la composición elegida: así baja sólo la copia justa.
  const early = photos.declared && !(shown && frame.fit);
  const images = (early ? [] : slides).map((s, i) => (
    <img
      key={s.image + i}
      {...photoAttrs(s, i)}
      src={s.image}
      alt={hasText ? '' : s === current ? config.name : ''}
      className="ms-hero__img"
      data-on={s === current || undefined}
      data-small={(fit === 'pleno' && frame.small(i)) || undefined}
      data-failed={photos.failed(s.image) || undefined}
      style={s.focus ? {...frame.own(i), objectPosition:s.focus} : frame.own(i)}
      aria-hidden={s === current ? undefined : true}
      fetchPriority={i === 0 ? 'high' : shown ? undefined : 'low'}
      loading={i === 0 || !shown ? 'eager' : 'lazy'}
      onLoad={(e) => photos.onLoad(s.image, e.currentTarget)}
      onError={() => onPhotoError(s)}
    />
  ));
  const dots =
    slides.length > 1 ? (
      <div className="ms-hero__dots" role="group" aria-label="Banners">
        {slides.map((s, i) => (
          <button key={s.image + i} type="button" aria-label={`Banner ${i + 1} de ${slides.length}`} aria-pressed={s === current} onClick={() => setIndex(all.indexOf(s))}>
            <span />
          </button>
        ))}
      </div>
    ) : null;

  const ctaExternal = /^https?:\/\//i.test(config.heroCtaLink);
  const cta = hasCta ? (
    ctaExternal ? (
      <a href={config.heroCtaLink} target="_blank" rel="noreferrer" className="ms-btn ms-btn--auto">
        {config.heroCtaText}
      </a>
    ) : (
      <Link to={config.heroCtaLink || '/productos'} className="ms-btn ms-btn--auto">
        {config.heroCtaText}
      </Link>
    )
  ) : null;

  if (fit === 'tira')
    return (
      <section {...sectionAttrs} className="ms-hero ms-hero--tira" data-text={hasText || undefined} aria-labelledby={hasText ? 'ms-hero-t' : undefined} aria-label={hasText ? undefined : config.name}>
        {!hasText && <h1 className="ms-sr">{config.name}</h1>}
        <MostradorStrip
          label="Banners"
          vars={frame.vars}
          priority
          onLoad={(i, e) => photos.onLoad(slides[i].image, e.currentTarget)}
          onError={(i) => onPhotoError(slides[i])}
          items={slides.map((s, i) => {
            const link = s.link ?? (config.heroCtaLink || null);
            return { src: s.image, photo: photoAttrs(s, i), failed: photos.failed(s.image), alt: hasText ? '' : `${config.name}, imagen ${i + 1} de ${slides.length}`, wrap: link ? (img: ReactNode) => <SlideLink link={link} label={label}>{img}</SlideLink> : undefined };
          })}
        />
        {hasText && (
          <div className="ms-wrap ms-hero__band">
            <div>
              <h1 id="ms-hero-t">{config.heroTitle}</h1>
              {config.heroSubtitle && <p>{config.heroSubtitle}</p>}
            </div>
            {cta}
          </div>
        )}
        <ChristmasSnow />
      </section>
    );

  if (fit === 'lamina') {
    const plate = (
      <figure className="ms-hero__plate">
        <SlideLink link={currentLink} label={label}>
          <div className="ms-hero__stack">{images}</div>
        </SlideLink>
        {dots}
      </figure>
    );
    if (!textAllowed)
      return (
        <section {...sectionAttrs} className="ms-hero ms-hero--lamina" data-solo="" aria-label={config.name}>
          <h1 className="ms-sr">{config.name}</h1>
          {plate}
          <ChristmasSnow />
        </section>
      );
    return (
      <section {...sectionAttrs} className="ms-hero ms-hero--lamina" aria-labelledby="ms-hero-t">
        <div key="copy" className="ms-hero__copy">
          <h1 id="ms-hero-t">{hasText ? config.heroTitle : config.name}</h1>
          {(hasText ? config.heroSubtitle : config.tagline) && <p>{hasText ? config.heroSubtitle : config.tagline}</p>}
          {cta ?? (
            <Link to="/productos" className="ms-btn ms-btn--auto">
              Ver todos los productos
            </Link>
          )}
        </div>
        {plate}
        <ChristmasSnow />
      </section>
    );
  }

  if (!hasText)
    return (
      <section {...sectionAttrs} className="ms-hero ms-hero--img" aria-label={config.name}>
        <h1 className="ms-sr">{config.name}</h1>
        <SlideLink link={currentLink} label={label}>
          <div className="ms-hero__stack" data-wait={!shown || undefined}>{images}</div>
        </SlideLink>
        <ChristmasSnow />
        {dots}
      </section>
    );

  return (
    <section {...sectionAttrs} className="ms-hero ms-hero--txt" aria-labelledby="ms-hero-t">
      {/* key: que React no convierta este bloque en el de texto de la lámina (el navegador lo cuenta como salto). */}
      <div key="cover" className="ms-hero__stack ms-hero__stack--cover">{images}</div>
      <div className="ms-hero__box">
        <h1 id="ms-hero-t">{config.heroTitle}</h1>
        {config.heroSubtitle && <p>{config.heroSubtitle}</p>}
        {cta}
      </div>
      <ChristmasSnow />
      {dots}
    </section>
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
  const store = useStoreHomeExtras(natives, ink, { testimonials: 'template', ownSection: mostradorOwnSection });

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
