/**
 * Galería · medidas de las fotos de la portada y de los banners, lo antes posible.
 *
 * La composición (core/media/fit) depende de la medida del ORIGINAL de cada foto. Se conoce por,
 * en este orden:
 *   1. la declarada en el contrato de imágenes (lib/fotoContrato): está antes de bajar la foto;
 *   2. el encabezado de la foto: el navegador informa su tamaño con los primeros KB, mucho antes
 *      de terminar de bajarla. Vale sólo sin srcset (con srcset informa el valor de `sizes`).
 *
 * `settled`: ya se sabe lo necesario para elegir la composición y no cambia más. Antes de eso la
 * portada muestra su espacio reservado: la conexión puede demorar la composición, no cambiarla.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useEmpresaDeLaTienda } from '@/context/StoreProvider';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';
import { origenDe, resolverFoto, srcsetDe } from '@/lib/fotoContrato';
import { asegurarIndice, consultarIndice } from '@/lib/fotoIndice';
import { mediaFit, type MediaSize } from '../core/media/fit';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const ORIGIN = origenDe(SUPABASE_URL);
const PEEK_MS = 60;

interface Declared {
  size?: MediaSize;
  srcSet?: string;
}

/**
 * Lo que declara el contrato para una foto, fijado la primera vez que se pinta: si el índice llega
 * después, la foto sigue con su original (no se baja dos veces).
 */
export function useDeclaredPhotos(): (src: string) => Declared {
  const company = useEmpresaDeLaTienda();
  const fixed = useRef(new Map<string, Declared>());
  useEffect(() => {
    if (VARIANTES_DE_FOTOS) asegurarIndice(SUPABASE_URL, company);
  }, [company]);
  return (src) => {
    const known = fixed.current.get(src);
    if (known) return known;
    let d: Declared = {};
    if (VARIANTES_DE_FOTOS) {
      const { indice, esperar } = consultarIndice(company);
      const r = resolverFoto(src, { origen: ORIGIN, empresa: company, indice });
      if (r.ancho && r.alto)
        d = { size: { w: r.ancho, h: r.alto }, srcSet: esperar ? undefined : srcsetDe(r) };
    }
    fixed.current.set(src, d);
    return d;
  };
}

export interface HeroPhotos {
  settled: boolean;
  /** El contrato trae la medida de todas: no hace falta bajar ninguna para elegir la composición. */
  declared: boolean;
  /** Fotos que entran en la composición: sin las que fallaron antes de elegirla. */
  usable: readonly string[];
  size: (src: string) => MediaSize | undefined;
  /** Copias livianas, sólo si TODAS las fotos traen su medida declarada. */
  srcSet: (src: string) => string | undefined;
  failed: (src: string) => boolean;
  loaded: (src: string) => boolean;
  /** Anota la medida leída de la foto (nunca pisa una que ya se conoce). */
  note: (src: string, w: number, h: number) => void;
  onLoad: (src: string, img: HTMLImageElement) => void;
  /** `keep`: la composición ya está a la vista: la foto que falló conserva su lugar. */
  onError: (src: string, keep: boolean) => void;
}

export function useHeroPhotos(srcs: readonly string[]): HeroPhotos {
  const declared = useDeclaredPhotos();
  const [seen, setSeen] = useState<Readonly<Record<string, MediaSize>>>({});
  const [bad, setBad] = useState<Readonly<Record<string, 'out' | 'kept'>>>({});
  const [done, setDone] = useState<Readonly<Record<string, true>>>({});

  const size = (src: string) => declared(src).size ?? seen[src];
  const usable = srcs.filter((s) => bad[s] !== 'out');
  const first = usable[0] === undefined ? undefined : size(usable[0]);
  // Las demás sólo cuentan si la primera no va a todo el ancho (tira o lámina de medidas mezcladas).
  const alone =
    !!first &&
    mediaFit(first, 1, typeof document === 'undefined' ? 0 : document.documentElement.clientWidth) ===
      'pleno';
  const settled = usable.length === 0 || (!!first && (alone || usable.every((s) => !!size(s))));
  const allDeclared = srcs.every((s) => !!declared(s).size);

  const note = useCallback((src: string, w: number, h: number) => {
    if (w > 0 && h > 0) setSeen((p) => (p[src] ? p : { ...p, [src]: { w, h } }));
  }, []);
  return {
    settled,
    declared: allDeclared,
    usable,
    size,
    srcSet: (src) => (allDeclared ? declared(src).srcSet : undefined),
    failed: (src) => src in bad,
    loaded: (src) => src in done,
    note,
    onLoad: (src, img) => {
      if (!img.srcset) note(src, img.naturalWidth, img.naturalHeight);
      setDone((p) => (p[src] ? p : { ...p, [src]: true }));
    },
    onError: (src, keep) => setBad((p) => (p[src] ? p : { ...p, [src]: keep ? 'kept' : 'out' })),
  };
}

/** Mientras falte elegir la composición, lee el tamaño de cada foto apenas llega su encabezado. */
export function usePeekSizes(
  root: RefObject<HTMLElement | null>,
  active: boolean,
  onSize: (src: string, w: number, h: number) => void,
) {
  useEffect(() => {
    if (!active) return;
    const look = () =>
      root.current?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
        if (!img.srcset && img.naturalWidth > 0)
          onSize(img.getAttribute('src') ?? '', img.naturalWidth, img.naturalHeight);
      });
    look();
    const t = window.setInterval(look, PEEK_MS);
    return () => window.clearInterval(t);
  }, [root, active, onSize]);
}

export interface Held {
  h: number;
  w: number;
}

/**
 * Si la tienda se mostró con la portada todavía reservada (la foto tardó más que el tope del primer
 * pintado), la composición entra en ESE alto: nada de lo de abajo se corre, tampoco si después una
 * foto falla. Si cambia el ancho de la pantalla, vuelve a su alto normal.
 */
export function useHeldHeight(root: RefObject<HTMLElement | null>, reserved: boolean): Held | null {
  const box = useRef<Held | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  // Sin dependencias a propósito: anota el alto en cada pintado mientras está reservada.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const b = box.current;
    const keep =
      b && b.h > 0 && Math.abs(b.w - el.offsetWidth) < 20 && getComputedStyle(el).visibility !== 'hidden';
    if (keep) setHeld(b);
    if (!reserved) box.current = null;
    else if (!keep) box.current = { h: el.offsetHeight, w: el.offsetWidth };
  });
  useEffect(() => {
    const el = root.current;
    if (!held || !el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.offsetWidth - held.w) >= 20) setHeld(null);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [held, root]);
  return held;
}
