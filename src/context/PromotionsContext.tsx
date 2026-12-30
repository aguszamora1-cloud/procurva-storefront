import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore, useStoreStatus } from '@/context/StoreProvider';
import {
  bestPromoForProduct,
  colorPromoHintForProduct,
  getPromotionalPrice,
  quantityPromoForProduct,
  quantityPromoMessage,
  type PromoColorHint,
  type PromoProduct,
  type Promotion,
  type PromoResult,
} from '@/lib/promotions';
import type { StoreType } from '@/lib/types';

/**
 * Promociones automáticas activas de la tienda (ecommerce_promotions). Se cargan
 * UNA sola vez por empresa (igual que WholesalePricing) y se aplican client-side,
 * en vez de una query por producto. Los helpers son storeType-aware: usan el
 * descuento minorista o mayorista según el modo de la tienda resuelto.
 */
/**
 * Todos los helpers aceptan un `color` opcional: es el color EN CONTEXTO (el
 * elegido en la ficha o el de la línea del carrito), necesario para las promos
 * acotadas a un color (item_type='product_color'). Si no se pasa, cae al
 * `variant_color` de la virtual card — por eso la grilla ya funciona sin cambios.
 */
interface PromotionsValue {
  promotions: Promotion[];
  loading: boolean;
  /**
   * true cuando ya terminó la carga de las promos de ESTA empresa. `loading`
   * arranca en false antes de que corra el efecto, así que no alcanza para
   * distinguir "todavía no cargó" de "no hay promos" (lo necesita /promo/:slug
   * para no mostrar "terminó" en el primer frame).
   */
  ready: boolean;
  /**
   * true si la última carga de ESTA empresa falló: `promotions` queda vacío pero
   * no porque no haya promos. Lo usa la recuperación del contado de lista del
   * carrito (P1.2-FIN0-A.2) para no verificar contra una lista incompleta.
   */
  failed: boolean;
  /** Mejor promo aplicable a un producto (para badge/countdown). */
  promoForProduct: (product: PromoProduct, color?: string | null) => Promotion | null;
  /** Precio promocional de un precio de referencia para un producto (storeType-aware). */
  priceFor: (originalPrice: number, product: PromoProduct, color?: string | null) => PromoResult;
  /** Mejor promo POR CANTIDAD aplicable a un producto (badge/banner condicional). */
  quantityPromoFor: (product: PromoProduct, color?: string | null) => Promotion | null;
  /** Mensaje de la promo por cantidad de un producto (o null si no tiene). */
  quantityMessageFor: (product: PromoProduct, color?: string | null) => string | null;
  /** Promo vigente solo en ALGUNOS colores de un producto sin color en contexto. */
  colorPromoHintFor: (product: PromoProduct) => PromoColorHint | null;
  /** Promos con banner de tienda completa (scope 'all' + banner_image_url). */
  bannerPromotions: Promotion[];
}

const PromotionsContext = createContext<PromotionsValue>({
  promotions: [],
  loading: false,
  ready: false,
  failed: false,
  promoForProduct: () => null,
  priceFor: (p) => ({ finalPrice: p, promo: null, savings: 0, discountPct: 0 }),
  quantityPromoFor: () => null,
  quantityMessageFor: () => null,
  colorPromoHintFor: () => null,
  bannerPromotions: [],
});

export function PromotionsProvider({ children }: { children: ReactNode }) {
  const { companyId, storeType } = useStoreStatus();
  // Sólo lo que se ANUNCIA en el producto: el carrito calcula con `promotions`.
  const { showQuantityOnProduct } = useStore();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) {
      setPromotions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const nowIso = new Date().toISOString();
      // anon lee solo promos activas de catálogos habilitados (policy
      // anon_read_active_promotions). Filtramos además por vigencia, pero la
      // vigencia es OPCIONAL: una promo sin fechas es permanente mientras esté
      // activa. Por eso cada extremo tolera NULL:
      //   (starts_at IS NULL OR starts_at <= ahora)  -> sin inicio o ya empezó
      //   (ends_at   IS NULL OR ends_at   >= ahora)  -> sin fin o no venció
      // Los dos .or() se combinan con AND entre sí (y con los .eq de arriba).
      // Sin esto, `NULL <= ahora` da NULL (no TRUE) y la promo sin fechas
      // quedaría excluida de la carga y nunca aplicaría.
      const { data, error } = await supabase
        .from('ecommerce_promotions')
        .select('*, ecommerce_promotion_items(item_type, item_id)')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .or(`starts_at.is.null,starts_at.lte.${nowIso}`)
        .or(`ends_at.is.null,ends_at.gte.${nowIso}`);
      if (cancelled) return;
      if (error) {
        console.error('[Promotions] error cargando promociones', error);
        setPromotions([]);
        setFailedFor(companyId);
      } else {
        setPromotions((data ?? []) as Promotion[]);
        setFailedFor(null);
      }
      setLoading(false);
      setLoadedFor(companyId);
    })();
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const effectiveStoreType: StoreType = storeType ?? 'retail';
  const ready = !!companyId && loadedFor === companyId;
  const failed = !!companyId && failedFor === companyId;

  const promoForProduct = useCallback(
    (product: PromoProduct, color?: string | null) =>
      bestPromoForProduct(product, promotions, effectiveStoreType, color),
    [promotions, effectiveStoreType],
  );

  const priceFor = useCallback(
    (originalPrice: number, product: PromoProduct, color?: string | null) =>
      getPromotionalPrice(originalPrice, product, promotions, effectiveStoreType, color),
    [promotions, effectiveStoreType],
  );

  const quantityPromoFor = useCallback(
    (product: PromoProduct, color?: string | null) =>
      showQuantityOnProduct ? quantityPromoForProduct(product, promotions, effectiveStoreType, color) : null,
    [promotions, effectiveStoreType, showQuantityOnProduct],
  );

  const quantityMessageFor = useCallback(
    (product: PromoProduct, color?: string | null) => {
      const promo = quantityPromoFor(product, color);
      return promo ? quantityPromoMessage(promo, effectiveStoreType) : null;
    },
    [quantityPromoFor, effectiveStoreType],
  );

  const colorPromoHintFor = useCallback(
    (product: PromoProduct) => colorPromoHintForProduct(product, promotions, effectiveStoreType),
    [promotions, effectiveStoreType],
  );

  const bannerPromotions = useMemo(
    // Solo banners de promos AUTOMÁTICAS (las de cantidad no muestran banner de tienda completa).
    () => promotions.filter((p) => p.promo_type !== 'quantity' && p.scope === 'all' && (p.banner_image_url ?? '').trim().length > 0),
    [promotions],
  );

  const value = useMemo<PromotionsValue>(
    () => ({ promotions, loading, ready, failed, promoForProduct, priceFor, quantityPromoFor, quantityMessageFor, colorPromoHintFor, bannerPromotions }),
    [promotions, loading, ready, failed, promoForProduct, priceFor, quantityPromoFor, quantityMessageFor, colorPromoHintFor, bannerPromotions],
  );

  return <PromotionsContext.Provider value={value}>{children}</PromotionsContext.Provider>;
}

export function usePromotions(): PromotionsValue {
  return useContext(PromotionsContext);
}
