import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useOutfits } from '@/hooks/useOutfits';
import { StoreImage } from './StoreImage';
import { TAMANO_MINIATURA } from '@/lib/fotoTamanos';
import { formatPrice, mainImage, resolvePricePair } from '@/lib/utils';
import { outfitImages, outfitPricing, outfitsContaining } from '@/lib/outfits';
import type { Product } from '@/lib/types';
import type { OutfitWithProducts } from '@/hooks/useOutfits';
import { useTypography } from '@/hooks/useTypography';

interface Props {
  /** Producto de la ficha. */
  product: Product;
  className?: string;
}

/**
 * "Este producto es parte de un look": muestra el outfit que contiene el producto.
 * Dos presentaciones según config (`outfit_presentacion`): card destacada o fila en
 * lista. Si el producto está en varios outfits, el desempate (`outfit_desempate`)
 * elige UNO. Gateado por `mostrar_outfit`; se autooculta si el producto no está en
 * ningún outfit. Enlaza a las prendas del look (el producto actual va marcado).
 */
export function OutfitForProductBlock({ product, className }: Props) {
  const { ty } = useTypography();
  const config = useStore();
  const { outfits, isLoading } = useOutfits();
  const block = config.complementaryBlock;

  const outfit = useMemo<OutfitWithProducts | null>(() => {
    const matches = outfitsContaining(outfits, product.id, block.outfitDesempate);
    return matches[0] ?? null;
  }, [outfits, product.id, block.outfitDesempate]);

  // A propósito NO se anota en el gate de pintado: useOutfits encadena TRES
  // queries (outfits → items → productos) y tarda ~2s, más que el tope de la
  // navegación. Retener la ficha entera por un bloque opcional del final de la
  // columna (sólo aparece si el producto está en un look) sale más caro que
  // dejarlo entrar después.
  if (!block.mostrarOutfit || isLoading || !outfit || outfit.products.length === 0) return null;

  const pricing = outfitPricing(outfit);
  const hero = outfitImages(outfit)[0] ?? null;
  const combo = resolvePricePair(config, pricing.comboCash, pricing.comboCard);

  // Precio (el grande según priceEmphasis, el otro chico) + ahorro del combo.
  // El tachado acompaña al precio grande: suma de tarjeta si arriba va la tarjeta.
  const strikeSum = combo.cardFirst
    ? (pricing.cardSaving > 0 ? pricing.cardSum : null)
    : (pricing.cashSaving > 0 ? pricing.cashSum : null);
  const priceEl = (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {pricing.hasCombo && strikeSum != null && (
        <span className="text-xs text-subtle line-through">{formatPrice(strikeSum)}</span>
      )}
      <span className="text-base font-bold text-accent">{formatPrice(combo.big)}</span>
      {combo.small != null && (
        <span className="text-[calc(11px_*_var(--font-scale,1))] text-subtle">
          <span className="font-semibold">{formatPrice(combo.small)}</span> {combo.smallLabel}
        </span>
      )}
    </div>
  );

  // Miniaturas de las prendas del look (el producto actual, marcado y sin link).
  const thumbs = (size: 'sm' | 'lg') => (
    <div className="flex flex-wrap gap-1.5">
      {outfit.products.map((p) => {
        const isCurrent = p.id === product.id;
        const dim = size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
        const thumbSrc = mainImage(p);
        const inner = (
          <div
            className={`relative overflow-hidden rounded-lg border ${isCurrent ? 'border-accent' : 'border-line'} ${dim} bg-secondary`}
            title={isCurrent ? `${p.name} (este producto)` : p.name}
          >
            {thumbSrc && <StoreImage src={thumbSrc} alt={p.name} transformWidth={120} sizes={TAMANO_MINIATURA} proporcionCaja={1} className="h-full w-full object-cover" />}
            {isCurrent && <span className="absolute inset-0 ring-2 ring-inset ring-accent" />}
          </div>
        );
        return isCurrent ? (
          <div key={p.id}>{inner}</div>
        ) : (
          <Link key={p.id} to={`/producto/${p.id}`}>
            {inner}
          </Link>
        );
      })}
    </div>
  );

  // ── Presentación EN LISTA (compacta) ──────────────────────────────────────
  if (block.outfitPresentacion === 'en_lista') {
    return (
      <section className={`rounded-2xl border border-line p-3 ${className ?? ''}`}>
        <div className="flex items-center gap-3">
          {hero ? (
            <StoreImage src={hero} alt={outfit.name} transformWidth={160} sizes={TAMANO_MINIATURA} proporcionCaja={56 / 64} className="h-16 w-14 flex-shrink-0 rounded-lg object-cover" />
          ) : (
            <div className="h-16 w-14 flex-shrink-0 rounded-lg bg-secondary" />
          )}
          <div className="min-w-0 flex-1">
            <p className={ty('text-[calc(12px_*_var(--font-scale,1))] font-semibold text-subtle', 'label', 'text-subtle')}>Es parte de un look</p>
            <p className="truncate text-sm font-semibold text-text">{outfit.name}</p>
            <p className={ty('text-[calc(11px_*_var(--font-scale,1))] text-subtle', 'caption', 'text-subtle')}>{outfit.products.length} prendas</p>
            <div className="mt-1">{priceEl}</div>
          </div>
        </div>
      </section>
    );
  }

  // ── Presentación CARD DESTACADA (default) ─────────────────────────────────
  return (
    <section className={`overflow-hidden rounded-2xl border border-line ${className ?? ''}`}>
      {hero ? (
        <div className="relative aspect-[4/5] w-full bg-secondary">
          <StoreImage src={hero} alt={outfit.name} transformWidth={640} className="h-full w-full object-cover" />
          {pricing.hasCombo && pricing.cashSaving > 0 && (
            <span className={ty('absolute left-3 top-3 rounded bg-accent px-2 py-1 text-[calc(10px_*_var(--font-scale,1))] font-bold uppercase tracking-wide text-on-accent', 'badge', 'absolute left-3 top-3 rounded bg-accent px-2 py-1 text-on-accent')}>
              Combo · ahorrás {formatPrice(pricing.cashSaving)}
            </span>
          )}
        </div>
      ) : (
        <div className="grid aspect-[4/5] w-full grid-cols-2 bg-secondary">
          {outfit.products.slice(0, 4).map((p) => (
            <StoreImage key={p.id} src={mainImage(p) ?? ''} alt={p.name} transformWidth={320} className="h-full w-full object-cover" />
          ))}
        </div>
      )}
      <div className="p-4">
        <p className={ty('text-[calc(12px_*_var(--font-scale,1))] font-semibold text-subtle', 'label', 'text-subtle')}>Es parte de un look</p>
        <h3 className="mb-1 font-heading text-lg font-semibold text-text">{outfit.name}</h3>
        {outfit.description && <p className="mb-2 text-xs text-subtle">{outfit.description}</p>}
        <div className="mb-3">{priceEl}</div>
        {thumbs('lg')}
      </div>
    </section>
  );
}
