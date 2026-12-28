import { useStore } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { getPriceInfo, installmentsLabel, listPriceInfo } from '@/lib/utils';
import { effectivePriceDisplay } from '@/lib/payMethods';
import type { Product } from '@/lib/types';
import { PriceHierarchy, type PriceVariant } from './PriceHierarchy';
import { LegPrecio } from './LegComercial';
import { useLegComercial } from '@/hooks/useLegComercial';
import { cuotasDeclaradas } from '@/lib/legComercial';
import { resolvePricePair } from '@/lib/utils';

interface Props {
  product: Pick<Product, 'id' | 'categories' | 'retail_price' | 'retail_price_card' | 'retail_price_transfer' | 'compare_at_price'> & {
    variant_color?: string | null;
    size_price_adjustments?: Product['size_price_adjustments'];
    product_variants?: Array<{ size: string | null; color?: string | null }>;
  };
  /** 'card' = grilla · 'detail' = ficha · 'compact' = filas chicas (complementarios). */
  variant?: PriceVariant;
  /**
   * Color elegido, para las promos acotadas a un color. Lo pasa la FICHA (donde el
   * color se elige); la grilla no lo necesita porque la virtual card ya trae
   * `variant_color`. Sin esto, la ficha mostraría el precio de lista mientras el
   * carrito cobra el promocional.
   */
  color?: string | null;
  /**
   * Talle elegido, para el precio por talle (lib/sizePrice). Igual que `color`,
   * lo pasa la FICHA. Sin talle elegido —la grilla, o la ficha antes de elegir—
   * la card muestra el precio del talle más barato con "Desde".
   */
  size?: string | null;
}

/**
 * Precio de PRODUCTO: resuelve tarjeta/contado + promo automática desde
 * `getPriceInfo` (que NO se toca: mainPrice sigue siendo tarjeta, lo que va al
 * carrito/checkout/orden/cupones) y delega la JERARQUÍA en `PriceHierarchy`
 * (contado protagonista, tarjeta secundaria). 'compact' omite las cuotas.
 */
export function PriceStack({ product, variant = 'card', color, size }: Props) {
  const config = useStore();
  const { priceFor } = usePromotions();
  const leg = useLegComercial();
  // Con talle elegido, el precio es el de ESA variante (talle y color). Sin talle, `listPriceInfo`
  // baja todo al talle más barato y marca `fromPrice` para anteponer "Desde"
  // (sólo cuando el producto tiene precio por talle; si no, no cambia nada).
  const info = size
    ? { ...getPriceInfo(product, { size, color: color ?? product.variant_color }), fromPrice: false }
    : listPriceInfo(product, color);
  const { mainPrice, cardPrice, cashPrice, cashDiscountPct, comparePrice, hasCard, fromPrice } = info;

  if (mainPrice <= 0) {
    return <p className="text-[calc(16px_*_var(--font-scale,1))] font-semibold text-subtle">Consultar precio</p>;
  }

  // Promoción automática aplicada al precio de tarjeta y al de contado.
  const promoMain = priceFor(mainPrice, product, color);
  const onPromo = Boolean(promoMain.promo);
  const shownCard = onPromo ? promoMain.finalPrice : mainPrice;
  const shownCash = cashPrice != null ? (onPromo ? priceFor(cashPrice, product, color).finalPrice : cashPrice) : null;
  const hasCashDiscount = shownCash != null && shownCash > 0 && shownCash < shownCard && cashDiscountPct > 0;

  // 'compact' (filas chicas) nunca muestra cuotas, no entran.
  // LEG-6: «sin interés» sólo si el comercio no declaró que sus cuotas tienen costo (sin esa declaración queda igual).
  const installments = variant !== 'compact' && hasCard ? cuotasDeclaradas(installmentsLabel(config, onPromo ? shownCard : cardPrice), leg) : '';

  const precios = (
    <PriceHierarchy
      cash={hasCashDiscount ? (shownCash as number) : null}
      card={shownCard}
      // Sin tarjeta en el checkout se muestra como «Solo contado» (CLASSIC-FIX-01, H8).
      priceDisplay={effectivePriceDisplay(config)}
      priceEmphasis={config.priceEmphasis}
      cashLabel={config.cashLabel}
      strike={onPromo ? mainPrice : comparePrice}
      discountPct={cashDiscountPct}
      savings={onPromo ? promoMain.savings : 0}
      installments={installments}
      variant={variant}
      pricePrefix={fromPrice ? 'Desde' : ''}
    />
  );
  // LEG-6: sin configuración del comercio (lo normal) el marcado es exactamente el de siempre.
  if (!leg || variant === 'compact') return precios;
  const display = effectivePriceDisplay(config);
  const pair = resolvePricePair({ priceDisplay: display, priceEmphasis: config.priceEmphasis, cashLabel: config.cashLabel }, hasCashDiscount ? shownCash : null, shownCard);
  return (
    // Un solo bloque: el espaciado del contenedor (ficha, tarjeta) lo sigue viendo como una pieza.
    <div>
      {precios}
      <LegPrecio
        precio={pair.big}
        tasas={display !== 'contado' && Boolean(installments)}
        className={variant === 'detail' ? 'mt-1.5 text-[calc(13px_*_var(--font-scale,1))] leading-snug text-muted' : 'mt-1 text-[calc(11px_*_var(--font-scale,1))] leading-snug text-muted md:text-[calc(12px_*_var(--font-scale,1))]'}
      />
    </div>
  );
}
