import type { ReactNode } from 'react';
import { Zap, Truck, Sparkles } from 'lucide-react';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { contrastColor } from '@/lib/theme';
import { listPriceInfo, totalStock } from '@/lib/utils';
import type { Product } from '@/lib/types';

export type BadgeStyle = 'solid' | 'glass' | 'outline';
/** `above-name`: fuera de la foto, como texto de color arriba del nombre. */
export type BadgePosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'above-name';

export interface BadgeView {
  key: string;
  bg: string;
  color: string;
  label: string;
  icon?: ReactNode;
}

export interface ProductBadges {
  outOfStock: boolean;
  /** El badge ganador (lista de 0 o 1: se muestra sólo el de mayor prioridad). */
  badges: BadgeView[];
  style: BadgeStyle;
  position: BadgePosition;
  showIcons: boolean;
}

export interface ProductBadgesOptions {
  /**
   * Incluir el badge de promo por cantidad ("LLEVANDO 2 = 10% OFF"). Por defecto
   * true (ficha de producto). La grilla (ProductCard) lo pasa en false: esa promo
   * solo se muestra en el detalle, no en las cards del listado.
   */
  includeQuantityPromo?: boolean;
  /**
   * Color en contexto (el elegido en la ficha). La grilla no lo pasa: las virtual
   * cards ya traen `variant_color` y el motor cae a ese. Sin esto, una promo
   * acotada a un color no mostraría badge en la ficha aunque el precio sí baje.
   */
  color?: string | null;
}

/** Texto legible sobre `bg`: contraste si es hex, var de acento si es CSS var. */
const onBg = (bg: string): string => (bg.startsWith('#') ? contrastColor(bg) : 'var(--color-on-accent)');

/**
 * Arma los badges de un producto desde `config.badges` (estilo/posición/íconos
 * globales + on/off/color/label/param por badge). Lo comparten la grilla
 * (ProductCard) y la ficha (ProductDetail) para tener una sola fuente de verdad.
 *
 * Defensa: si `config.badges` viene `undefined` (cache viejo sin el campo), todos
 * los accesos caen a defaults (style 'solid', position 'top-left', íconos on, y
 * los defaults por badge que espeja normalizeStoreConfig) sin reventar.
 *
 * Prioridad: Últimas unidades > Envío gratis > Descuento/Promo > badge del
 * comercio > Nuevo. Se muestra UNO SOLO (el de mayor prioridad); "Sin stock" es
 * excluyente y lo maneja el consumidor.
 */
export function useProductBadges(
  product: Product | null | undefined,
  options: ProductBadgesOptions = {},
): ProductBadges {
  const { includeQuantityPromo = true, color } = options;
  // TS lo tipa como siempre presente, pero defensivamente lo tratamos como
  // opcional: un cache normalizado viejo (pre-badges) podría no traer el campo.
  const storeBadges = useStore().badges;
  const cfg = storeBadges as typeof storeBadges | undefined;
  const isWholesale = useStoreType() === 'wholesale';
  const { promoForProduct, quantityPromoFor, colorPromoHintFor } = usePromotions();

  // Globales con defaults defensivos.
  const style: BadgeStyle = cfg?.style ?? 'solid';
  const position: BadgePosition = cfg?.position ?? 'top-left';
  const showIcons: boolean = cfg?.showIcons ?? true;

  // Sin producto (loading / no encontrado): devolvemos globales + lista vacía.
  // Los hooks de arriba ya corrieron, así que respetamos las reglas de hooks.
  if (!product) return { outOfStock: false, badges: [], style, position, showIcons };

  const promo = promoForProduct(product, color);
  const qtyPromo = quantityPromoFor(product, color);
  // Card agrupada (un producto, varios colores, UN precio) con una promo que solo
  // alcanza algunos colores: el precio no baja, así que el badge lo dice en vez de
  // prometer un descuento que no aplica a todo el producto.
  const colorHint = promo ? null : colorPromoHintFor(product);
  // listPriceInfo: el badge de oferta compara contra el precio que la card
  // MUESTRA. Con precio por talle ese precio es el del talle más barato, así que
  // el "% OFF" tiene que salir del mismo par de números.
  const { comparePrice, compareDiscountPct } = listPriceInfo(product);
  const onSale = Boolean(comparePrice && compareDiscountPct > 0);

  const lowStockThreshold = cfg?.lowStock?.threshold ?? 5;
  const newWindowDays = cfg?.new?.windowDays ?? 14;

  const stock = totalStock(product);
  const outOfStock = stock <= 0;
  const lowStock = stock > 0 && stock <= lowStockThreshold;
  const showCustom = product.catalog_badge_visible && product.catalog_badge_text;

  // Producto "nuevo": dado de alta dentro de la ventana configurada (en días).
  const isNew = (() => {
    if (!product.created_at) return false;
    const days = (Date.now() - new Date(product.created_at).getTime()) / 86_400_000;
    return days >= 0 && days <= newWindowDays;
  })();

  const badges: BadgeView[] = [];

  if ((cfg?.lowStock?.enabled ?? true) && lowStock) {
    const color = cfg?.lowStock?.color || '#EF4444';
    badges.push({ key: 'low_stock', bg: color, color: contrastColor(color), label: cfg?.lowStock?.label || 'Últimas unidades', icon: <Zap className="h-3 w-3" fill="currentColor" /> });
  }
  if ((cfg?.freeShipping?.enabled ?? true) && product.free_shipping) {
    const color = cfg?.freeShipping?.color || '#16A34A';
    badges.push({ key: 'free_shipping', bg: color, color: contrastColor(color), label: cfg?.freeShipping?.label || 'Envío gratis', icon: <Truck className="h-3 w-3" /> });
  }
  // Grupo "descuento": una sola insignia (promo del comercio > promo por cantidad
  // > -X% automático). Las promos no dependen del toggle de descuento; el -X% sí.
  if (promo) {
    const bg = promo.badge_color || 'var(--color-accent)';
    badges.push({ key: 'promo', bg, color: onBg(bg), label: promo.badge_text || 'PROMO' });
  } else if (colorHint) {
    const bg = colorHint.promo.badge_color || 'var(--color-accent)';
    const base = colorHint.promo.badge_text || 'PROMO';
    // Hasta 2 colores se nombran; de ahí en más el badge quedaría ilegible.
    const donde =
      colorHint.colors.length <= 2 ? colorHint.colors.join(' y ') : `${colorHint.colors.length} colores`;
    badges.push({ key: 'promo_color', bg, color: onBg(bg), label: `${base} en ${donde}` });
  } else if (qtyPromo && includeQuantityPromo) {
    const bg = qtyPromo.badge_color || 'var(--color-accent)';
    badges.push({ key: 'qty_promo', bg, color: onBg(bg), label: qtyPromo.badge_text || 'PROMO' });
  } else if ((cfg?.discount?.enabled ?? true) && onSale && !isWholesale) {
    const dc = cfg?.discount?.color || ''; // vacío → cae al acento
    badges.push({ key: 'discount', bg: dc || 'var(--color-accent)', color: dc ? contrastColor(dc) : 'var(--color-on-accent)', label: `-${compareDiscountPct}%` });
  }
  if (showCustom) {
    // Color global de la etiqueta (config de la tienda), ya no por producto.
    const bg = cfg?.custom?.color || '#EF4444';
    badges.push({ key: 'custom', bg, color: onBg(bg), label: product.catalog_badge_text! });
  }
  if ((cfg?.new?.enabled ?? false) && isNew) {
    const color = cfg?.new?.color || '#2563EB';
    badges.push({ key: 'new', bg: color, color: contrastColor(color), label: cfg?.new?.label || 'Nuevo', icon: <Sparkles className="h-3 w-3" /> });
  }

  // Dedup por label: si el comercio cargó un badge manual con el mismo texto que
  // uno automático (ej: "ÚLTIMAS UNIDADES" a mano + "Últimas unidades" por stock
  // bajo), no lo mostramos dos veces. Normalizamos a minúsculas/sin acentos/espacios
  // colapsados y conservamos el primero (la lista ya viene ordenada por prioridad).
  const normLabel = (s: string): string =>
    s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  const deduped = badges.filter((b) => {
    const key = normLabel(b.label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // UN SOLO badge por producto: gana el de mayor prioridad (ver el orden arriba).
  // Antes se mostraban hasta 2 y quedaban combinaciones ruidosas del tipo
  // "Últimas unidades" + "Nuevo"; ahora el más relevante manda.
  // Arriba del nombre, el descuento ya se lee en el precio que está justo abajo:
  // ahí manda la etiqueta que escribió el comercio ("Más vendido").
  const winner = (position === 'above-name' && deduped.find((b) => b.key === 'custom')) || deduped[0];
  return { outOfStock, badges: winner ? [winner] : [], style, position, showIcons };
}
