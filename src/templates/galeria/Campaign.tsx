import { Editorial } from './context';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useHeroSlides, useMatch } from '../shared/useHeroSlides';
import { useHeldHeight, useHeroPhotos, usePeekSizes } from '../shared/useCampaignPhotos';
import { GaleriaCampaign, coverLayout } from './Opening';

function Target({ href, label }: { href: string; label: string }) {
  if (/^https?:\/\//i.test(href))
    return (
      <a href={href} target="_blank" rel="noreferrer">
        {label}
      </a>
    );
  return <Link to={/^\/(?![/\\])/.test(href) ? href : '/productos'}>{label}</Link>;
}

export function StoreCampaign() {
  const config = useStore();
  const {
    slides,
    index: rotating,
    setIndex,
    isLoading,
    firstLoaded,
  } = useHeroSlides('ga-hero', '(max-width:680px)');
  const [pause, freeze] = useState<number | null>(null);
  const reduced = useMatch('(prefers-reduced-motion: reduce)');
  const index = pause ?? rotating;
  const photos = useHeroPhotos(slides.map((s) => s.image));
  const usable = slides.filter((s) => !photos.failed(s.image));
  const slide = slides[index] && usable.includes(slides[index]) ? slides[index] : usable[0];
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const waiting = isLoading || !!(slide && !photos.size(slide.image));
  const held = useHeldHeight(root, waiting);
  usePeekSizes(root, waiting && slides.length > 0, photos.note);
  const ready = !waiting && (!usable.length || photos.loaded(usable[0].image));
  useEffect(() => {
    if (ready) firstLoaded();
  }, [ready, firstLoaded]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const original = slide && photos.size(slide.image);
  const layout = coverLayout(original, width);
  const show = config.heroMode !== 'image_only';
  const { campaigns } = useContext(Editorial);
  const copy = (slide?.link && campaigns?.[slide.link]) || undefined;
  const title = copy?.title ?? config.heroTitle,
    subtitle = copy?.subtitle ?? config.heroSubtitle;
  const cta = copy?.text ?? config.heroCtaText;
  const hasText = show && !!(title || subtitle || cta);
  const style = {
    '--ga-natural-width': original && original.w + 'px',
    '--ga-natural-height': original && original.h + 'px',
    height: held?.h,
  } as CSSProperties;
  const photo = slides.map((s, i) => {
    if (photos.failed(s.image)) return null;
    const size = photos.size(s.image);
    const srcSet = size && photos.srcSet(s.image);
    const fit = coverLayout(size, width);
    const image = (
      <img
        src={s.image}
        style={s.focus ? {objectPosition:s.focus} : undefined}
        alt={hasText ? '' : config.name}
        width={size?.w}
        height={size?.h}
        loading={i === 0 || slide === s ? 'eager' : 'lazy'}
        fetchPriority={i === 0 ? 'high' : 'low'}
        srcSet={srcSet || undefined}
        sizes={srcSet ? (fit === 'full' ? '100vw' : '(max-width:680px) 100vw, 50vw') : undefined}
        onLoad={(e) => photos.onLoad(s.image, e.currentTarget)}
        onError={() => photos.onError(s.image, false)}
      />
    );
    const href = s.link || config.heroCtaLink;
    return (
      <div key={s.image + i} hidden={slide !== s} style={{ height: '100%' }}>
        {hasText || !href ? (
          image
        ) : /^https?:\/\//i.test(href) ? (
          <a href={href} target="_blank" rel="noreferrer">
            {image}
          </a>
        ) : (
          <Link to={/^\/(?![/\\])/.test(href) ? href : '/productos'}>{image}</Link>
        )}
      </div>
    );
  });
  return (
    <div
      ref={root}
      aria-busy={waiting}
      data-mobile-copy={copy?.mobile}
      data-first-fit={usable[0] && coverLayout(photos.size(usable[0].image), width)}
    >
      {slide ? (
        <GaleriaCampaign
          photo={photo}
          layout={layout}
          style={style}
          title={show ? title : ''}
          subtitle={show ? subtitle : ''}
          action={show && cta && <Target href={copy?.href ?? config.heroCtaLink} label={cta} />}
          product={
            hasText &&
            slide.link && (
              <Target
                href={slide.link}
                label={slide.link.startsWith('/producto/') ? 'Comprar la prenda ＋' : 'Ver campaña'}
              />
            )
          }
          count={usable.length}
          index={usable.indexOf(slide)}
          select={(i) => {
            const next = slides.indexOf(usable[i]);
            setIndex(next);
            freeze(next);
          }}
          pause={
            !reduced && (
              <button
                className="ga-pause"
                aria-label={pause === null ? 'Pausar campañas' : 'Reanudar campañas'}
                onClick={() => {
                  if (pause === null) freeze(index);
                  else {
                    setIndex(index);
                    freeze(null);
                  }
                }}
              >
                {pause === null ? 'Ⅱ' : '▷'}
              </button>
            )
          }
        />
      ) : waiting ? (
        <div className="ga-cover" aria-hidden />
      ) : null}
    </div>
  );
}
