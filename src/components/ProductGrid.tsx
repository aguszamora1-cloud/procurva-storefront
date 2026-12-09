import { useEffect, useMemo, useRef } from 'react';
import type { Product } from '@/lib/types';
import { ProductCard } from './ProductCard';
import { mainImage, toCatalogCards } from '@/lib/utils';
import { transformedSrc } from '@/lib/images';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';
import { tamanoDeTarjeta, type GrillaDeTarjetas } from '@/lib/fotoTamanos';

/**
 * Prefetch de las imágenes de la grilla que están por entrar al viewport.
 * Observa cada card y, cuando se acerca (rootMargin 600px), precarga su imagen
 * en thumbnail transformado para que aparezca instantánea al hacer scroll.
 */
function useViewportImagePrefetch(products: Product[]) {
  const refs = useRef<Map<number, HTMLElement>>(new Map());

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const done = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = Number((entry.target as HTMLElement).dataset.idx);
          if (done.has(idx)) continue;
          done.add(idx);
          observer.unobserve(entry.target);
          if (VARIANTES_DE_FOTOS) {
            // VIS-02 F2.1: precargar = adelantar la carga de la MISMA <img> de la tarjeta. Así baja el archivo que el
            // navegador eligió de su srcset/sizes (copia u original) y nunca un segundo pedido aparte: con
            // `Cache-Control: private, no-cache` de Storage, un new Image() con otra URL (o la misma) baja todo otra vez.
            // Si la tarjeta todavía no pintó (espera del índice, tope 800 ms), carga sola al entrar en pantalla.
            const img = (entry.target as HTMLElement).querySelector<HTMLImageElement>('img[loading="lazy"]');
            if (img) img.loading = 'eager';
            continue;
          }
          const url = mainImage(products[idx]);
          if (url) {
            const img = new Image();
            img.src = transformedSrc(url, { width: 500 });
          }
        }
      },
      { rootMargin: '600px 0px' },
    );
    refs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [products]);

  return (idx: number) => (el: HTMLElement | null) => {
    if (el) refs.current.set(idx, el);
    else refs.current.delete(idx);
  };
}

export function ProductGrid({ products, grilla = 'ancho-completo' }: { products: Product[]; grilla?: GrillaDeTarjetas }) {
  // Explota los productos con display_variants_separately en una card por color.
  // Los productos normales pasan sin cambios.
  const cards = useMemo(() => toCatalogCards(products), [products]);
  const setRef = useViewportImagePrefetch(cards);
  const sizes = tamanoDeTarjeta(grilla);

  if (cards.length === 0) {
    return <p className="py-16 text-center text-[calc(14px_*_var(--font-scale,1))] text-subtle">No hay productos para mostrar.</p>;
  }
  return (
    <div className="grid grid-cols-2 items-stretch gap-2 lg:grid-cols-4 lg:gap-5">
      {cards.map((p, i) => (
        // La primera fila carga eager (mejora LCP); el resto lazy + prefetch.
        <div key={p.card_key ?? p.id} ref={setRef(i)} data-idx={i} className="h-full">
          <ProductCard product={p} priority={i < 4} sizes={sizes} />
        </div>
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col border border-line-soft bg-background">
          <div className="aspect-[4/5] animate-pulse bg-secondary" />
          <div className="space-y-2 p-2.5 md:p-4">
            <div className="h-3 w-3/4 animate-pulse bg-secondary" />
            <div className="h-3 w-1/3 animate-pulse bg-secondary" />
          </div>
        </div>
      ))}
    </div>
  );
}
