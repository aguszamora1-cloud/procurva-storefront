import { useMemo, useState } from 'react';
import { Tag, Check, X, Copy } from 'lucide-react';
import { useCoupon } from '@/context/CouponContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { evaluateCouponForCart } from '@/lib/coupons';
import { couponPreview } from '@/lib/couponPreview';
import { cardAvailable } from '@/lib/payMethods';
import { simulateCart } from '@/lib/purchaseOptions';
import { buildSingleCartItem } from '@/lib/tierPurchase';
import { representativeVariant } from '@/hooks/usePurchaseOptions';
import type { CartItem, Product, StoreType, Variant } from '@/lib/types';
import { formatPrice, getPriceInfo, productCategories } from '@/lib/utils';

interface Props {
  /** Items sobre los que se evalúa el descuento (en el checkout, ya con promos). */
  items: CartItem[];
  /** Modo de pago vigente para el precio base (contado vs tarjeta). */
  mode: 'cash' | 'card';
  storeType: StoreType;
  /** Si el carrito tiene una promo automática NO acumulable, el cupón se bloquea. */
  hasNonStackablePromo: boolean;
  /**
   * Mostrar el monto exacto del descuento (-$X). En el carrito va en false: el
   * monto real depende de las promos por cantidad y del modo de pago (que recién
   * se elige en el checkout), así que ahí solo decimos "aplicado" y el monto
   * exacto queda para el checkout. Default true.
   */
  showAmount?: boolean;
  className?: string;
}

/**
 * Chip tri-estado del cupón guardado (dos vistas del mismo estado que el input
 * manual del checkout). Estados:
 *  - Disponible: guardado pero no aplicado y aplicable → borde punteado, tocable.
 *  - Aplicado: fondo acento + check + monto, tocable para quitar.
 *  - No aplicable: gris, no tocable, con el motivo (mínimo / promo / alcance).
 * Si no hay cupón guardado o el canal no coincide, no renderiza nada.
 */
export function CouponChip({ items, mode, storeType, hasNonStackablePromo, showAmount = true, className = '' }: Props) {
  const { savedCoupon, couponRecord, setApplied } = useCoupon();
  if (!savedCoupon || !couponRecord) return null;

  const ev = evaluateCouponForCart(couponRecord, items, mode, storeType, hasNonStackablePromo);
  if (!ev.channelOk) return null; // canal equivocado → no mostrar

  const code = couponRecord.code.toUpperCase();
  // Sin monto exacto (carrito): el descuento nominal del cupón, que no depende
  // del medio de pago ni de las promos por cantidad.
  const nominal =
    couponRecord.discount_type === 'percent'
      ? `-${couponRecord.discount_value}%`
      : `-${formatPrice(couponRecord.discount_value)}`;

  // ── Aplicado ───────────────────────────────────────────────────────────────
  if (savedCoupon.applied) {
    const active = ev.discount > 0;
    return (
      <div
        data-clarity-mask="true"
        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 ${
          active ? 'bg-accent-a10' : 'bg-amber-50'
        } ${className}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Check size={16} className={`shrink-0 ${active ? 'text-accent' : 'text-amber-600'}`} />
          {active ? (
            <p className="truncate text-[calc(12px_*_var(--font-scale,1))] font-bold text-accent">
              Cupón {code} aplicado — {showAmount ? `-${formatPrice(ev.discount)}` : nominal}
            </p>
          ) : (
            <p className="truncate text-[calc(12px_*_var(--font-scale,1))] font-semibold text-amber-700">
              {ev.reason === 'min'
                ? `Te faltan ${formatPrice(ev.missingForMin)} para usar ${code}`
                : `El cupón ${code} no aplica a este pedido`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setApplied(false)}
          aria-label="Quitar cupón"
          className="shrink-0 rounded-full p-1 text-current opacity-70 transition-opacity hover:opacity-100"
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  // ── No aplicable (no tocable) ────────────────────────────────────────────────
  if (!ev.applicable) {
    let msg = `El cupón ${code} no aplica a este pedido`;
    if (ev.reason === 'nonstackable') msg = 'Ya tenés un descuento promocional aplicado';
    else if (ev.reason === 'min') msg = `Te faltan ${formatPrice(ev.missingForMin)} para usar este cupón`;
    else if (ev.reason === 'scope') msg = `El cupón ${code} no aplica a los productos de tu carrito`;
    return (
      <div
        className={`flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-[calc(12px_*_var(--font-scale,1))] font-medium text-subtle ${className}`}
      >
        <Tag size={15} className="shrink-0" />
        <span className="truncate">{msg}</span>
      </div>
    );
  }

  // ── Disponible (tocable) ─────────────────────────────────────────────────────
  return (
    <button
      type="button"
      onClick={() => setApplied(true)}
      className={`flex w-full items-center gap-2 rounded-button border border-dashed border-accent-a50 bg-accent-a05 px-3 py-2 text-left text-[calc(12px_*_var(--font-scale,1))] font-semibold text-accent transition-colors hover:bg-accent-a10 ${className}`}
    >
      <Tag size={15} className="shrink-0" />
      <span className="truncate">Tenés un cupón: {code} — Tocá para aplicar</span>
      <span className="ml-auto shrink-0 font-bold">{showAmount ? `-${formatPrice(ev.discount)}` : nominal}</span>
    </button>
  );
}

interface PdpProps {
  product: Product;
  /**
   * Compatibilidad: ya no hace falta. El bloqueo por promo no acumulable sale de
   * la línea valorizada (promo_stackable), igual que en el carrito.
   */
  hasNonStackablePromo?: boolean;
  /** Color elegido en la ficha: el precio base debe ser el de ESE color. */
  color?: string | null;
  /** Talle elegido: con precio por variante (lib/sizePrice) el precio base es el de ESE talle y color. */
  size?: string | null;
  /**
   * Lo elegido en «Elegí cómo comprar»: N unidades sueltas (promo por cantidad) o
   * un escalón con sus totales ya calculados. Sin esto, 1 unidad.
   */
  units?: number;
  tierTotals?: { cash: number; card: number } | null;
  className?: string;
}

/**
 * Renglón INFORMATIVO del cupón guardado en la ficha. No aplica nada (el cupón
 * se aplica en el carrito o el checkout): dice cuánto pagarías con el cupón por
 * lo elegido, en el medio de pago del precio grande y, si la tienda lo muestra,
 * también con tarjeta. Copia el código al tocarlo.
 *
 * Mismas reglas que el checkout (lib/couponPreview.ts): contado y tarjeta por
 * separado, promos por cantidad aplicadas y bloqueo por promo no acumulable. Si
 * el cupón no se suma a la promo de lo elegido, lo dice sin precio: nunca un
 * total con dos descuentos que no se combinan.
 *
 * Va en un solo renglón, sin caja, para no competir con las opciones de compra.
 */
export function CouponPdpChip({ product, color = null, size = null, units = 1, tierTotals = null, className = '' }: PdpProps) {
  const { savedCoupon, couponRecord } = useCoupon();
  const { promotions, priceFor, promoForProduct } = usePromotions();
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const [copied, setCopied] = useState(false);

  const preview = useMemo(() => {
    if (!savedCoupon || !couponRecord) return null;
    const { mainPrice, cashPrice } = getPriceInfo(product, { size, color });
    if (mainPrice <= 0) return null;
    const categories = productCategories(product);
    const variant = representativeVariant(product.product_variants ?? [], color, size);
    const base = buildSingleCartItem({
      product,
      categories,
      variant: variant ?? ({ id: '', size, color, stock: 0 } as Variant),
      finalPrice: priceFor(mainPrice, product, color).finalPrice,
      finalCash: cashPrice != null ? priceFor(cashPrice, product, color).finalPrice : null,
      mainPrice,
      cashPrice,
      promo: promoForProduct(product, color),
      fallbackImage: null,
    });
    // Escalón: una línea con el total del escalón (las líneas de escalón no
    // pasan por las promos por cantidad, como en el carrito).
    const items: CartItem[] = tierTotals
      ? [{ ...base, unit_price: tierTotals.card, unit_price_cash: tierTotals.cash, qty: 1, source: 'tier' } as CartItem]
      : [{ ...base, qty: Math.max(1, units) }];
    const sim = simulateCart(items, { promotions, storeType });
    return couponPreview(couponRecord, sim, config, storeType);
  }, [savedCoupon, couponRecord, product, color, size, units, tierTotals, promotions, priceFor, promoForProduct, config, storeType]);

  if (!preview || !couponRecord) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(couponRecord.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard no disponible */
    }
  };

  const showSmall = preview.kind === 'ok' && preview.pair.small != null && config.quantityTiersShowCardPrice !== false && cardAvailable(config);

  return (
    <div
      data-clarity-mask="true"
      data-coupon-pdp={preview.kind}
      className={`flex items-start gap-2 text-[calc(13px_*_var(--font-scale,1))] leading-snug text-subtle ${className}`}
    >
      <Tag className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        {preview.kind === 'blocked' ? (
          <>El cupón <span className="font-semibold text-text">{preview.code}</span> no se suma a la promo de este producto.</>
        ) : (
          <>
            Con el cupón <span className="font-semibold text-text">{preview.code}</span>
            {units > 1 ? `, llevando ${units}` : ''}:{' '}
            <span className="font-semibold tabular-nums text-text">{formatPrice(preview.pair.big)}</span>
            {preview.pair.bigLabel ? ` ${preview.pair.bigLabel}` : ''}
            {showSmall && preview.pair.small != null && (
              <>
                {' · '}
                <span className="tabular-nums">{formatPrice(preview.pair.small)}</span> {preview.pair.smallLabel}
              </>
            )}
            {preview.minSubtotal != null && <> · en compras desde {formatPrice(preview.minSubtotal)}</>}
          </>
        )}
      </p>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copiar el código ${couponRecord.code.toUpperCase()}`}
        className="-my-0.5 flex shrink-0 items-center gap-1 rounded-button px-1.5 py-0.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-text underline-offset-2 transition-colors hover:underline"
      >
        {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}
