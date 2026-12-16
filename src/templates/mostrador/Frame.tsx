/**
 * Mostrador · Fotos a su resolución real (ajustes de Mostrador V2, prueba de OH CHICLI).
 *
 * La portada y los banners del comercio usan la misma regla (core/media/fit): una foto que
 * alcanza va a todo el ancho; una chica sola va en lámina, a su tamaño; varias chicas
 * verticales van en tira, lado a lado. Nunca se agranda una foto más de lo que tolera
 * MIN_DENSITY.
 *
 * La decisión se toma con la PRIMERA foto, cuando termina de cargar (el primer pintado ya la
 * espera, salvo que tarde más que su tope); las demás ajustan al cargar. Cuando los banners
 * traigan el ancho y alto del original (STOREFRONT-PERF-01, P1), `declared` evita esperar.
 */
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode, type SyntheticEvent } from 'react';
import { mediaFit, STRIP_MAX, tooSmallToCover, type MediaFit, type MediaSize } from '../core/media/fit';

const NONE: readonly MediaSize[] = [];

export interface FrameFit {
  /** null hasta conocer la primera foto: se pinta como `pleno` (lo de siempre). */
  fit: MediaFit | null;
  /** Va en el contenedor que define el ancho del marco. */
  ref: React.RefObject<HTMLElement | null>;
  /** onLoad de la foto `i`: anota su medida real. */
  onLoad: (i: number, e: SyntheticEvent<HTMLImageElement>) => void;
  /** Variables CSS con la medida real de la primera (tope de ancho en lámina y tira). */
  vars: CSSProperties | undefined;
  /** En pleno, la foto `i` es chica para la caja de la primera: va entera, sin estirarse. */
  small: (i: number) => boolean;
  /** Ancho y proporción reales de la foto `i` (variables CSS), o undefined si todavía no cargó. */
  own: (i: number) => CSSProperties | undefined;
}

/**
 * Composición de un grupo de `count` fotos. Se recalcula si cambia el ancho del marco
 * (girar el celular, achicar la ventana) con las medidas ya conocidas.
 *
 * `declared`: medida del original de cada foto, en el mismo orden, si vino con el dato. Manda
 * sobre la de la imagen cargada: con srcset, naturalWidth informa el valor de `sizes`, no el original.
 */
export function useFrameFit(count: number, declared: readonly (MediaSize | null | undefined)[] = NONE): FrameFit {
  const ref = useRef<HTMLElement | null>(null);
  const [sizes, setSizes] = useState<readonly (MediaSize | undefined)[]>([]);
  const [width, setWidth] = useState(0);
  const sizeOf = (i: number) => declared[i] ?? sizes[i];
  const first = sizeOf(0) ?? null;
  const known = first != null;

  const measure = useCallback(() => setWidth(ref.current?.getBoundingClientRect().width ?? 0), []);
  useLayoutEffect(() => {
    if (!known || !ref.current) return;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [known, measure]);

  const onLoad = (i: number, e: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (!(w > 0)) return;
    if (i === 0) measure();
    setSizes((prev) => {
      if (prev[i]?.w === w && prev[i]?.h === h) return prev;
      const next = [...prev];
      next[i] = { w, h };
      return next;
    });
  };

  return {
    fit: first && width > 0 ? mediaFit(first, count, width, Array.from({ length: Math.max(0, count - 1) }, (_, i) => sizeOf(i + 1))) : null,
    ref,
    onLoad,
    vars: first ? ({ '--ms-nat-w': `${first.w}px`, '--ms-nat-r': `${first.w} / ${first.h}` } as CSSProperties) : undefined,
    small: (i) => i > 0 && tooSmallToCover(sizeOf(i), first, width),
    own: (i) => {
      const s = sizeOf(i);
      return s ? ({ '--ms-own-w': `${s.w}px`, '--ms-own-r': `${s.w} / ${s.h}` } as CSSProperties) : undefined;
    },
  };
}

export interface StripItem {
  src: string;
  alt: string;
  /** Envoltorio de cada foto (link del banner); sin él, la foto sola. */
  wrap?: (img: ReactNode) => ReactNode;
  /** Medida del original y copias (reserva su lugar y elige la copia justa). */
  photo?: Pick<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height' | 'srcSet' | 'sizes'>;
  /** La foto falló con la portada a la vista: queda su celda, sin el ícono de imagen rota. */
  failed?: boolean;
}

/**
 * Tira: fotos chicas lado a lado, cada una como mucho a su ancho real. Con más de
 * STRIP_MAX, la fila se desplaza (sin carrusel automático: todas quedan a la vista).
 */
export function MostradorStrip({
  items,
  label,
  vars,
  priority,
  onLoad,
  onError,
}: {
  items: StripItem[];
  label: string;
  vars: CSSProperties | undefined;
  priority?: boolean;
  /** onLoad de cada foto (para conocer su medida real). */
  onLoad?: (i: number, e: SyntheticEvent<HTMLImageElement>) => void;
  /** Falló la foto `i` (si es la primera, la portada libera el primer pintado igual). */
  onError?: (i: number) => void;
}) {
  return (
    <div className="ms-strip" role="region" aria-label={label} tabIndex={items.length > STRIP_MAX ? 0 : undefined} data-n={Math.min(items.length, STRIP_MAX)} style={vars}>
      {items.map((it, i) => {
        const img = <img {...it.photo} src={it.src} alt={it.alt} loading={priority && i < STRIP_MAX ? 'eager' : 'lazy'} fetchPriority={priority && i === 0 ? 'high' : undefined} onLoad={onLoad ? (e) => onLoad(i, e) : undefined} onError={onError ? () => onError(i) : undefined} data-failed={it.failed || undefined} />;
        return (
          <figure key={it.src + i} className="ms-strip__i">
            {it.wrap ? it.wrap(img) : img}
          </figure>
        );
      })}
    </div>
  );
}
