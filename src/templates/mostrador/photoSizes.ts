/**
 * Mostrador · `sizes` de la portada y de los banners del comercio, según la composición.
 *
 * Son las mismas medidas de mostrador.css escritas para el navegador: con ellas elige, entre las
 * copias que declara el contrato de imágenes (lib/fotoContrato), la más chica que alcanza. Nunca
 * piden más que el ancho real del original. Si cambia el CSS de la portada, cambia acá
 * (scripts/mostrador-portada.test.mjs compara los dos).
 *
 * Reglas puras: sin React ni DOM.
 */
import { escalarSizes, factorDeCobertura } from '@/lib/fotoTamanos';
import type { MediaFit, MediaSize } from '../core/media/fit.ts';

const MOBILE = '(max-width: 760px)';
/** Proporción de la caja que la foto cubre cuando la portada lleva texto (.ms-hero__stack--cover). */
export const COVER_BOX = { desktop: 2.2, mobile: 1 } as const;
/** Alto máximo de la foto en lámina y de la fila en tira (--ms-plate-top y --ms-strip-top). */
export const PLATE_TOP = 'min(72vh, 760px)';
export const STRIP_TOP = 'max(78vh, 480px)';
/** Lo que se tolera agrandar una foto (1 / MIN_DENSITY de core/media/fit). */
const STRETCH = 1.25;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const ratio = (s: MediaSize) => r3(s.w / s.h);

/** Celda de la tira. `own`: la de un banner del comercio, que no tiene el tope de alto de la portada. */
function stripCell(first: MediaSize, count: number, own: boolean): string {
  const two = count === 2;
  const col = `calc((100vw - ${two ? 4 : 8}px) / ${two ? 2 : 3})`;
  const mobile = own && two ? `min(${col}, ${first.w}px)` : '82vw';
  const top = own ? '' : `, calc(${STRIP_TOP} * ${ratio(first)})`;
  return `${MOBILE} ${mobile}, min(${col}, ${first.w}px${top})`;
}

/** `fit`: composición. `cover`: la foto cubre la caja fija (portada con texto). `solo`: lámina sin texto al lado. */
export function heroPhotoSizes(
  fit: MediaFit,
  photo: MediaSize,
  opts: { first?: MediaSize; index?: number; count?: number; cover?: boolean; solo?: boolean; own?: boolean } = {},
): string {
  const { first = photo, index = 0, count = 1, cover = false, solo = false, own = false } = opts;
  if (fit === 'lamina') {
    const room = solo ? '100vw - 64px' : '58.4vw - 64px';
    return `${MOBILE} min(100vw, ${photo.w}px), min(calc(${room}), ${photo.w}px, calc(${PLATE_TOP} * ${ratio(photo)}))`;
  }
  if (fit === 'tira') {
    // Todas las celdas tienen la proporción de la primera: una foto más ancha la cubre por el alto.
    const k = factorDeCobertura(photo.w, photo.h, first.w / first.h);
    return escalarSizes(stripCell(first, count, own), k);
  }
  if (index > 0 && !cover) return `min(100vw, ${Math.round(photo.w * STRETCH)}px)`;
  if (!cover) return '100vw';
  const at = (box: number) => {
    const k = factorDeCobertura(photo.w, photo.h, box);
    return k > 1.001 ? `calc(100vw * ${Math.ceil(k * 100) / 100})` : '100vw';
  };
  return `${MOBILE} ${at(COVER_BOX.mobile)}, ${at(COVER_BOX.desktop)}`;
}

/** Banner del comercio (una foto): a lo ancho de la grilla, o en lámina a su tamaño. */
export function bannerPhotoSizes(fit: MediaFit, photo: MediaSize): string {
  if (fit !== 'lamina') return `${MOBILE} calc(100vw - 32px), calc(100vw - 64px)`;
  return `${MOBILE} min(calc(100vw - 32px), ${photo.w}px), min(calc(100vw - 144px), ${photo.w}px, calc(${STRIP_TOP} * ${ratio(photo)}))`;
}
