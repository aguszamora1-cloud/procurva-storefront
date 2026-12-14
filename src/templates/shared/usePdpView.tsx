/**
 * Ficha de producto, lógica común (VIS-03 · H6). Extraída de la ficha de Atelier 2 para
 * que Atelier 2, Mostrador y las recetas que vengan usen la MISMA ficha y cada una
 * dibuje la suya. Nada nuevo: son las mismas piezas de antes, juntas en un lugar.
 *
 *  - variantes, stock, fotos por color y agregar 1: usePdp;
 *  - escalones «Lleva N» y su aviso: useTplTiers y tierStockNotice;
 *  - promociones (cuenta regresiva, promoción por cantidad y su texto), precio, insignias:
 *    PromotionsContext, useQtyPromoMessage, useTplPrice y useProductBadges, como Classic;
 *  - diseño de la ficha del editor: el plan de Classic (lib/productLayoutPlan.ts) y la
 *    zona de abajo (core/pdp/below.ts);
 *  - botón de compra: core/pdp/buy.ts (qué hace y qué estado muestra) y useBuy (a dónde
 *    lleva si falta elegir algo, siempre dentro de la ficha);
 *  - «Comprar ahora»: lo mismo que Classic (pages/ProductDetail.tsx, handleBuyNow): la
 *    acción de agregar, cerrar la bolsa e ir a /checkout, sólo si se puede agregar.
 *
 * `rightColumn` arma la columna con las reglas de buildRightColumn de Classic (grupo
 * vacío no se emite; filas por unidad en la primera corrida de variantes; avisos de stock
 * al final de esa corrida; bloques fijos anclados aunque su bloque esté oculto). La
 * plantilla pone el aspecto de cada bloque y de cada envoltorio.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { useProductBadges } from '@/hooks/useProductBadges';
import { useProductDetailCustomSections } from '@/hooks/useProductDetailCustomSections';
import { buildWhatsappInquiry } from '@/lib/checkout';
import { formatPrice, productCategories } from '@/lib/utils';
import { DEFAULT_PRODUCT_LAYOUT, resolveProductLayoutOrNull } from '@/lib/productLayout';
import { planRightColumn, type RightAnchor, type RightStep } from '@/lib/productLayoutPlan';
import type { CustomSection, Product, ProductDetailSlot } from '@/lib/types';
import { navegarSeguro } from '@/lib/clarity/navegacionSegura';
import { tierStockNotice, useQtyPromoMessage, usePdp, usePolicies, useTplPrice, useTplPurchase, useTplTiers } from './commerce';
import { useBuy } from './useBuy';
import { useCartView } from './ui';
import { ctaState, primaryDisabled as isPrimaryDisabled, tierCtaState } from '../core/pdp/buy';
import { belowItems } from '../core/pdp/below';

/** Foto o video de la galería. */
export interface PdpMedia {
  kind: 'image' | 'video';
  src: string;
  poster?: string;
  position?: string;
}

export function usePdpView(product: Product) {
  const config = useStore();
  const navigate = useNavigate();
  const { close: closeCart } = useCartView();
  const pdp = usePdp(product);
  const tier = useTplTiers(product, pdp);
  // «Elegí cómo comprar» (main #62): cantidades (escalones o promo por cantidad) y
  // combos, con el mismo hook que Classic.
  const purchase = useTplPurchase(product, pdp, tier);
  const notice = tierStockNotice(tier);
  const { promoForProduct, quantityPromoFor } = usePromotions();
  const promo = promoForProduct(product, pdp.color);
  const qtyPromo = quantityPromoFor(product, pdp.color);
  const qtyMsg = useQtyPromoMessage(product, pdp.color);
  const price = useTplPrice(product, { color: pdp.color, size: pdp.size });
  const { badges } = useProductBadges(product, { color: pdp.color });
  const { sections } = useProductDetailCustomSections(product.id);
  const policies = usePolicies();

  const layout = resolveProductLayoutOrNull(product.product_layout) ?? config.productLayout;
  // Orden de la columna: el mismo plan que Classic (lib/productLayoutPlan.ts).
  const plan = planRightColumn((layout ?? DEFAULT_PRODUCT_LAYOUT).right_column);
  const belowSections = sections.filter((s) => (s.content as { slot?: ProductDetailSlot }).slot === 'below_product');
  const below = belowItems(layout ? layout.below_product : null, belowSections.map((s) => s.id));

  const cats = productCategories(product);
  const description = product.description?.trim() ?? '';
  const inquiry = buildWhatsappInquiry(config, product.name);
  const tryOn = Boolean(config.isPro && config.sections.virtualTryon && pdp.images[0] && config.slug && config.companyId);
  const sizeGuide = pdp.allSizes.length > 0 && Boolean(config.isPaid && config.sections.probador);
  const related = Boolean(config.isPro && config.sections.upsell);
  const videos: PdpMedia[] = (product.product_media ?? [])
    .filter((m) => m.type === 'video' && m.url)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((m) => ({ kind: 'video', src: m.url, poster: m.thumbnail_url ?? undefined, position: m.object_position ?? undefined }));

  // Botón de compra (y el de la barra fija, que está fuera de la ficha): el destino se busca en rootRef.
  const { rootRef, buy, tierBuy } = useBuy();
  const primary = tier.inTierMode ? tierBuy(tier) : buy(pdp);
  const primaryDisabled = isPrimaryDisabled(tier.inTierMode, pdp, tier);
  const ready = tier.inTierMode ? tier.tierValid : pdp.canAdd;
  const buyNow = () => {
    if (!ready) return;
    if (tier.inTierMode) tier.handleAddTier();
    else pdp.add();
    closeCart();
    navegarSeguro(navigate, '/checkout');
  };

  // Con «Elegí cómo comprar» las cantidades ya dicen el precio y el ahorro (ancla de quantity_promo).
  const tierShown = purchase.show && !pdp.soldOut;
  const activeTier = tier.inTierMode ? tier.tierOptions.find((o) => o.isActive) : undefined;

  return {
    config,
    pdp,
    tier,
    purchase,
    notice,
    promo,
    qtyPromo: qtyPromo && qtyMsg ? qtyPromo : null,
    qtyMsg,
    price,
    badges,
    sections,
    belowSections,
    policies,
    layout,
    plan,
    below,
    cats,
    description,
    inquiry,
    tryOn,
    sizeGuide,
    related,
    videos,
    rootRef,
    primary,
    primaryDisabled,
    ready,
    buyNow,
    tierShown,
    /** Qué dice el botón principal; el texto lo pone la plantilla. */
    cta: ctaState(pdp),
    tierCta: tierCtaState(tier, notice),
    /** Precio y detalle de la barra fija del celular. */
    barPrice: activeTier ? `${formatPrice(activeTier.unitPrice)} c/u` : price ? formatPrice(price.big) : 'Consultar precio',
    barDetail: tier.inTierMode
      ? `Lleva ${tier.tierUnits}${tier.tierVariantLabel ? ` · ${tier.tierVariantLabel}` : ''}`
      : [pdp.color, pdp.size].filter(Boolean).join(' · ') || product.name,
    /** ¿Se muestran los selectores sueltos? (con filas por unidad abiertas, no). */
    showColors: !tier.perUnitOpen && pdp.colors.length > 0,
    showSizes: !tier.perUnitOpen && pdp.sizes.length > 0,
    /** Aviso de pocas unidades del talle elegido (sólo sin filas por unidad). */
    lowStock: !tier.perUnitOpen ? pdp.lowStock : null,
  };
}

export type PdpView = ReturnType<typeof usePdpView>;

/** Envoltorios y bloques que pone la plantilla para armar la columna de compra. */
export interface RightColumnParts {
  /** Un bloque del editor; null = no hay nada que mostrar (el grupo no lo cuenta). */
  block: (token: string) => ReactNode;
  /** Bloque fijo anclado (rightPins de Classic); `anchorVisible`: el comercio dejó visible su ancla. */
  pin: (anchor: RightAnchor, anchorVisible: boolean) => ReactNode;
  /** Filas por unidad de los escalones (primera corrida de variantes, si están abiertas). */
  unitRows: () => ReactNode;
  /** Avisos de stock al final de la primera corrida de variantes (null = ninguno). */
  notes: ReactNode;
  group: (step: Extract<RightStep, { kind: 'group' }>, content: ReactNode, key: string) => ReactNode;
  step: (token: string, content: ReactNode, kind: 'block' | 'pin', key: string) => ReactNode;
}

/** Columna de compra con las reglas de buildRightColumn de Classic. */
export function rightColumn(plan: RightStep[], perUnitOpen: boolean, parts: RightColumnParts): ReactNode[] {
  return plan.map((step) => {
    if (step.kind === 'group') {
      const rows = step.unitRows && perUnitOpen;
      const inner = step.tokens.map((t) => [t, parts.block(t)] as const).filter(([, node]) => node !== null);
      const extra = step.unitRows ? parts.notes : null;
      if (!rows && inner.length === 0 && !extra) return null;
      const key = `grupo-${step.tokens[0]}`;
      return parts.group(
        step,
        <>
          {rows && parts.unitRows()}
          {inner.map(([t, node]) => (
            <Fragment key={t}>{node}</Fragment>
          ))}
          {extra}
        </>,
        key,
      );
    }
    return (
      <Fragment key={step.token}>
        {step.visible && parts.step(step.token, parts.block(step.token), 'block', step.token)}
        {step.anchor && parts.step(step.token, parts.pin(step.token as RightAnchor, step.visible), 'pin', `pin-${step.token}`)}
      </Fragment>
    );
  });
}

/** Secciones personalizadas de la zona de abajo por id (para los ítems `custom` de `below`). */
export function belowSectionById(sections: CustomSection[]): Map<string, CustomSection> {
  return new Map(sections.map((s) => [s.id, s]));
}

/**
 * ¿El elemento salió de la pantalla? (barra fija del celular: aparece cuando el botón
 * principal deja de verse; mismo criterio que Classic, con 64 px de margen abajo).
 */
export function useOffscreen<T extends Element>(ref: RefObject<T | null>, resetKey: unknown, bottomMargin = 64): boolean {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setOff(!last.isIntersecting);
      },
      { rootMargin: `0px 0px -${bottomMargin}px 0px` },
    );
    obs.observe(el);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, bottomMargin]);
  return off;
}

/** ¿El elemento entra entero en la pantalla con `room` px de aire? (columna fija al bajar, en escritorio). */
export function useFitsViewport<T extends HTMLElement>(ref: RefObject<T | null>, room = 120): boolean {
  const [fits, setFits] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setFits(el.offsetHeight + room <= window.innerHeight);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    window.addEventListener('resize', check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [room]);
  return fits;
}

/** Ref de un elemento para los hooks de arriba. */
export const usePdpRef = <T extends HTMLElement>() => useRef<T>(null);
