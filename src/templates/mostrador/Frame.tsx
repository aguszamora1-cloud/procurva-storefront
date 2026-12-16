/**
 * Mostrador · Fotos a su resolución real (ajustes de Mostrador V2, prueba de OH CHICLI).
 *
 * La portada y los banners del comercio usan la misma regla (core/media/fit): una foto que
 * alcanza va a todo el ancho; una chica sola va en lámina, a su tamaño; varias chicas
 * verticales van en tira, lado a lado. Nunca se agranda una foto más de lo que tolera
 * MIN_DENSITY.
 *
 * La decisión se toma con la PRIMERA foto, cuando termina de cargar (el primer pintado ya la
 * espera, así que el cambio de composición no se ve ni corre nada). Cuando los banners traigan
 * el ancho y alto del original (STOREFRONT-PERF-01, P1), `sizeHint` evita esperar la descarga.
 */
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react';
import { mediaFit, STRIP_MAX, type MediaFit, type MediaSize } from '../core/media/fit';

export interface FrameFit {
  /** null hasta conocer la primera foto: se pinta como `pleno` (lo de siempre). */
  fit: MediaFit | null;
  /** Medida real de la primera foto. */
  size: MediaSize | null;
  /** Va en el contenedor que define el ancho del marco. */
  ref: React.RefObject<HTMLElement | null>;
  /** onLoad de la primera foto. */
  onFirstLoad: (e: SyntheticEvent<HTMLImageElement>) => void;
  /** Variables CSS con la medida real (tope de ancho de la foto en lámina y tira). */
  vars: CSSProperties | undefined;
}

/**
 * Composición de un grupo de `count` fotos. Se recalcula si cambia el ancho del marco
 * (girar el celular, achicar la ventana) con la medida ya conocida.
 */
export function useFrameFit(count: number, sizeHint?: MediaSize | null): FrameFit {
  const ref = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState<MediaSize | null>(sizeHint ?? null);
  const [fit, setFit] = useState<MediaFit | null>(null);

  const decide = useCallback(
    (s: MediaSize | null) => {
      const w = ref.current?.getBoundingClientRect().width ?? 0;
      setFit(s ? mediaFit(s, count, w) : 'pleno');
    },
    [count],
  );

  useLayoutEffect(() => {
    if (sizeHint) decide(sizeHint);
  }, [sizeHint, decide]);

  useLayoutEffect(() => {
    if (!size || typeof ResizeObserver === 'undefined' || !ref.current) return;
    const ro = new ResizeObserver(() => decide(size));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [size, decide]);

  const onFirstLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const s = img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    setSize(s);
    decide(s);
  };

  const vars = size ? ({ '--ms-nat-w': `${size.w}px`, '--ms-nat-r': `${size.w} / ${size.h}` } as CSSProperties) : undefined;
  return { fit, size, ref, onFirstLoad, vars };
}

export interface StripItem {
  src: string;
  alt: string;
  /** Envoltorio de cada foto (link del banner); sin él, la foto sola. */
  wrap?: (img: ReactNode) => ReactNode;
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
  onFirstLoad,
}: {
  items: StripItem[];
  label: string;
  vars: CSSProperties | undefined;
  priority?: boolean;
  /** onLoad de la primera foto (para conocer su medida real). */
  onFirstLoad?: (e: SyntheticEvent<HTMLImageElement>) => void;
}) {
  return (
    <div className="ms-strip" role="region" aria-label={label} tabIndex={items.length > STRIP_MAX ? 0 : undefined} data-n={Math.min(items.length, STRIP_MAX)} style={vars}>
      {items.map((it, i) => {
        const img = <img src={it.src} alt={it.alt} loading={priority && i < STRIP_MAX ? 'eager' : 'lazy'} fetchPriority={priority && i === 0 ? 'high' : undefined} onLoad={i === 0 ? onFirstLoad : undefined} />;
        return (
          <figure key={it.src + i} className="ms-strip__i">
            {it.wrap ? it.wrap(img) : img}
          </figure>
        );
      })}
    </div>
  );
}
