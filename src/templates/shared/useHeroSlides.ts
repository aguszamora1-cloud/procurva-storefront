import {bannerPosition} from '@/design/focus';
/**
 * Portada de las plantillas nuevas: qué imágenes se muestran, en qué orden y cuándo
 * rotan (VIS-03 · H7, extraído de la portada de Atelier 2 sin cambiar su
 * comportamiento). Cada plantilla dibuja el resultado con su marcado.
 *
 * Mismas fuentes de imagen y la misma prioridad que la portada de Classic
 * (components/Hero.tsx):
 *   1. Banners activos del catálogo (useBanners). En celular, cada banner usa su
 *      imagen vertical si la tiene; en escritorio, sólo los que tienen imagen de
 *      escritorio (si no hay ninguno, los de celular).
 *   2. Si no hay banners: la portada única de la configuración (hero_image_url /
 *      hero_image_url_mobile).
 *   3. Sin ninguna imagen: `slides` vacío (la plantilla decide qué mostrar).
 * Varios banners rotan como en Classic (6 s); con «reducir movimiento» no rotan solos.
 * El primer pintado espera la primera imagen (useFirstPaintGate con la clave de la plantilla).
 */

import { useEffect, useState } from 'react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useBanners } from '@/hooks/useBanners';

const ROTATE_MS = 6000;

export interface HeroSlide {
  focus?:string;
  image: string;
  link: string | null;
}

function renderable(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const u = url.trim();
  return u.startsWith('http://') || u.startsWith('https://') || u.startsWith('/') ? u : '';
}

function first(...urls: (string | null | undefined)[]): string {
  for (const u of urls) {
    const r = renderable(u);
    if (r) return r;
  }
  return '';
}

export function useMatch(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export interface HeroSlides {
  slides: HeroSlide[];
  isLoading: boolean;
  /** Banner visible (siempre dentro de `slides`). */
  index: number;
  setIndex: (i: number) => void;
  /** Lo llama la primera imagen al cargar (o al fallar): libera el primer pintado. */
  firstLoaded: () => void;
}

/** `gateKey`: clave del primer pintado de la plantilla. `mobileQuery`: su corte de celular. */
export function useHeroSlides(gateKey: string, mobileQuery: string): HeroSlides {
  const config = useStore();
  const { banners, isLoading } = useBanners();
  const isMobile = useMatch(mobileQuery);
  const reduceMotion = useMatch('(prefers-reduced-motion: reduce)');
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false);

  const mobileSlides: HeroSlide[] = banners.map((b) => ({ focus:bannerPosition(b, config, isMobile), image: first(b.image_url_mobile, b.image_url), link: b.link_url || null })).filter((s) => s.image);
  const desktopOwn: HeroSlide[] = banners.map((b) => ({ focus:bannerPosition(b, config, isMobile), image: first(b.image_url), link: b.link_url || null })).filter((s) => s.image);
  const fromBanners = isMobile ? mobileSlides : desktopOwn.length > 0 ? desktopOwn : mobileSlides;
  const single = isMobile ? first(config.heroImageMobileUrl, config.heroImageUrl) : first(config.heroImageUrl, config.heroImageMobileUrl);
  // Mientras los banners cargan no hay lista: si se mostrara la portada única de
  // respaldo, al llegar los banners se cambiaría de imagen y la portada saltaría
  // (CLS 0,40 en celular al entrar desde /productos, con la tienda ya en caché).
  // La plantilla muestra su espacio reservado hasta tener la lista definitiva.
  const slides: HeroSlide[] = isLoading ? [] : fromBanners.length > 0 ? fromBanners : single ? [{ image: single, link: null }] : [];
  const safeIdx = idx < slides.length ? idx : 0;

  useFirstPaintGate(gateKey, isLoading || (slides.length > 0 && !ready));

  useEffect(() => {
    if (slides.length <= 1 || reduceMotion) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % slides.length), ROTATE_MS);
    return () => clearInterval(t);
  }, [slides.length, reduceMotion]);

  return { slides, isLoading, index: safeIdx, setIndex: setIdx, firstLoaded: () => setReady(true) };
}
