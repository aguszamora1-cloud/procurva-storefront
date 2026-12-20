import { collectionRows } from '@/design/collection';
import { usePromotions } from '@/context/PromotionsContext';
/**
 * Mostrador · Secciones del comercio con la identidad de Mostrador (ajustes de Mostrador V2).
 *
 * Diseño › Secciones sigue mandando: qué sección hay, dónde va, su título y volanta, el
 * criterio de productos, la cantidad, grilla o carrusel, los links y los colores que el
 * comercio eligió para un bloque. Lo que cambia es el dibujo: las mismas piezas que las
 * secciones propias de Mostrador (encabezado, tarjeta, carrusel, botón, fotos a su
 * resolución real) en lugar de las de Classic.
 *
 * Se pintan acá:
 *   - products: «Shop the look», «Sets» o cualquier selección por categoría, marca o segmento;
 *   - banner: una imagen, o varias en modo «scroll» (lookbook);
 *   - cta: el bloque de campaña (título, texto y botón).
 * El resto (incluido el banner en carrusel con varias imágenes y la cinta) sigue con el
 * componente de Classic dentro de la superficie de la plantilla, como hasta ahora.
 */
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { useInk } from '@/hooks/useInk';
import { SectionLink } from '@/components/SectionLink';
import type { CustomSection, CustomSectionBannerContent, CustomSectionBannerSlide, CustomSectionCtaContent, CustomSectionProductsContent } from '@/lib/types';
import { homeSectionCards, type HomeHeading } from '../core/home/plan';
import { customProductsPlan } from '../core/home/customProducts';
import { categoryHref } from '../shared/commerce';
import { MostradorCard } from './Card';
import { MostradorStrip, useFrameFit } from './Frame';
import { bannerPhotoSizes, heroPhotoSizes } from './photoSizes';
import { useDeclaredPhotos } from './usePhotos';
import { useMatch } from '../shared/useHeroSlides';

export function MostradorSectionHead({ id, heading, to, linkLabel = 'Ver todo' }: { id: string; heading: HomeHeading; to?: string; linkLabel?: string }) {
  return (
    <div className="ms-sh">
      <div>
        {heading.label && <p className="ms-sh__l">{heading.label}</p>}
        <h2 id={id}>{heading.title}</h2>
      </div>
      {to && (
        <Link to={to} className="ms-link">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

/** Carrusel propio (el comercio eligió «carrusel» para la sección): fila con desplazamiento. */
export function MostradorRail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ms-rail" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/** Productos elegidos por el comercio, con las tarjetas de Mostrador. */
function CustomProducts({ section }: { section: CustomSection }) {
  const { products:visible, isLoading } = useProducts();
  const { storeType, productsDisplayMode } = useStore();
  const c = section.content as CustomSectionProductsContent;
  const { promoForProduct } = usePromotions();
  const products = useMemo(() => collectionRows(visible,c,promoForProduct), [visible,c,promoForProduct]);
  const plan = useMemo(() => customProductsPlan(products, c, storeType, productsDisplayMode === 'carousel' ? 'carousel' : 'grid'), [products, c, storeType, productsDisplayMode]);
  const cards = useMemo(() => homeSectionCards(plan.products, plan.maxItems).cards, [plan]);
  if (isLoading || cards.length === 0) return null;
  const id = `ms-cs-${section.id}`;
  const list = cards.map((p) => <MostradorCard key={p.card_key ?? p.id} product={p} />);
  return (
    <section className="ms-wrap ms-sec" aria-labelledby={id} data-ms-own="products">
      <MostradorSectionHead id={id} heading={{ label: plan.label, title: plan.heading }} to={plan.categoryName ? categoryHref(plan.categoryName) : undefined} />
      {plan.display === 'carousel' ? <MostradorRail label={plan.heading}>{list}</MostradorRail> : <div className="ms-grid">{list}</div>}
    </section>
  );
}

function bannerSlides(content: CustomSectionBannerContent): CustomSectionBannerSlide[] {
  const list = Array.isArray(content.images)
    ? content.images
    : content.image_url
      ? [{ image_url: content.image_url, mobile_image_url: content.mobile_image_url, link_url: content.link_url, alt_text: content.alt_text }]
      : [];
  // Sin URL no hay foto: el filtro deja sólo las que tienen (image_url es opcional en el tipo).
  return list.filter((s) => s && s.image_url);
}

function withLink(slide: CustomSectionBannerSlide, label: string, node: ReactNode): ReactNode {
  return slide.link_url ? (
    <SectionLink to={slide.link_url} ariaLabel={slide.alt_text || label}>
      {node}
    </SectionLink>
  ) : (
    node
  );
}

/**
 * Banner del comercio a su resolución real: varias fotos en «scroll» van en tira (todas a la
 * vista, ninguna más grande que su original); una sola va a lo ancho de la grilla si alcanza,
 * o en lámina, a su tamaño, si es chica.
 */
function CustomBanner({ section, slides, strip }: { section: CustomSection; slides: CustomSectionBannerSlide[]; strip: boolean }) {
  const isMobile = useMatch('(max-width: 767px)');
  // La foto que se muestra (la de celular tiene sus propias medidas) y lo que declara el contrato de imágenes.
  const srcs = slides.map((x) => ((!strip && isMobile && x.mobile_image_url) || x.image_url) as string);
  const declared = useDeclaredPhotos();
  const sizes = srcs.map((x) => declared(x).size);
  const allDeclared = sizes.every(Boolean);
  const frame = useFrameFit(strip ? slides.length : 1, sizes);
  const photoAttrs = (i: number) => {
    const size = sizes[i];
    if (!size) return {};
    const srcSet = allDeclared ? declared(srcs[i]).srcSet : undefined;
    const wanted = strip ? heroPhotoSizes('tira', size, { first: sizes[0] ?? size, index: i, count: slides.length, own: true }) : bannerPhotoSizes(frame.fit ?? 'pleno', size);
    return { width: size.w, height: size.h, ...(srcSet && { srcSet, sizes: wanted }) };
  };
  const content = section.content as CustomSectionBannerContent;
  const title = (content.title || '').trim();
  const id = `ms-cs-${section.id}`;
  const head = title ? <MostradorSectionHead id={id} heading={{ label: '', title }} /> : null;
  if (strip)
    return (
      <section ref={frame.ref as React.RefObject<HTMLElement>} className="ms-sec ms-own-banner" aria-labelledby={title ? id : undefined} aria-label={title ? undefined : section.label} data-ms-own="banner">
        {head && <div className="ms-wrap">{head}</div>}
        <MostradorStrip
          label={title || section.label}
          vars={frame.vars}
          onLoad={frame.onLoad}
          items={slides.map((s, i) => ({ src: srcs[i], photo: photoAttrs(i), alt: s.alt_text || section.label || '', wrap: s.link_url ? (img: ReactNode) => withLink(s, section.label, img) : undefined }))}
        />
      </section>
    );
  const s = slides[0];
  const img = (
    <img key={srcs[0]} {...photoAttrs(0)} src={srcs[0]} alt={s.alt_text || section.label || ''} loading="lazy" onLoad={(e) => frame.onLoad(0, e)} />
  );
  return (
    <section className="ms-wrap ms-sec" aria-labelledby={title ? id : undefined} aria-label={title ? undefined : section.label} data-ms-own="banner">
      {head}
      <figure ref={frame.ref as React.RefObject<HTMLElement>} className="ms-own-plate" data-fit={frame.fit ?? 'pleno'} style={frame.vars}>
        {withLink(s, section.label, img)}
      </figure>
    </section>
  );
}

/** Bloque de campaña: el texto y el botón del comercio, con la tipografía y el botón de Mostrador. */
function CustomCta({ section }: { section: CustomSection }) {
  const c = section.content as CustomSectionCtaContent;
  const ink = useInk();
  const heading = (c.heading || '').trim();
  const body = (c.body || '').trim();
  const buttonText = (c.button_text || '').trim();
  const buttonLink = (c.button_link || '').trim();
  if (!heading && !body && !buttonText) return null;
  const align = c.text_align === 'left' || c.text_align === 'right' ? c.text_align : 'center';
  const custom = !!(c.background_color || c.text_color);
  return (
    <section className="ms-sec ms-own-cta" data-align={align} data-custom={custom || undefined} style={ink.section(c.background_color, c.text_color)} data-ms-own="cta">
      <div className="ms-wrap ms-own-cta__in">
        {heading && <h2>{heading}</h2>}
        {body && <p>{body}</p>}
        {buttonText && buttonLink && (
          <SectionLink to={buttonLink} className="ms-btn ms-btn--auto ms-own-cta__btn">
            {buttonText}
          </SectionLink>
        )}
      </div>
    </section>
  );
}

/**
 * Para useStoreHomeExtras (ownSection): el nodo de Mostrador para las secciones que tiene
 * propias, o undefined para dejar la de Classic.
 */
export function mostradorOwnSection(cs: CustomSection): ReactNode | undefined {
  switch (cs.section_type) {
    case 'products':
      return <CustomProducts section={cs} />;
    case 'banner': {
      const content = cs.content as CustomSectionBannerContent;
      const slides = bannerSlides(content);
      if (slides.length === 0) return null;
      const mode = content.display_mode ?? 'carousel';
      // Varias imágenes en carrusel o en teléfono: el componente de Classic (rotación, flechas, marco).
      if (slides.length > 1 && mode !== 'scroll') return undefined;
      return <CustomBanner section={cs} slides={slides} strip={slides.length > 1} />;
    }
    case 'cta':
      return <CustomCta section={cs} />;
    default:
      return undefined;
  }
}
