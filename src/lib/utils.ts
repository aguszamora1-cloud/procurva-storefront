import type { Product, ProductImage, StoreConfig } from './types';
import { formatMoney } from './regional';
import { onlineCashAtCard } from './onlineCash';
import { effectivePriceDisplay, installmentsOffer, type InstallmentsConfig } from './payMethods';
import {
  priceForSize,
  priceForSizeOrNull,
  sizePriceRange,
  type VariantRef,
  type HasSizeAdjustments,
} from './sizePrice';

/** Formatea un precio en la moneda de la tienda (ver lib/regional.ts). */
export function formatPrice(value: number | null | undefined): string {
  return formatMoney(value);
}

/**
 * ÚNICO lugar que arma el renglón de cuotas del precio de tarjeta. QUÉ cuotas se
 * pueden anunciar lo decide `installmentsOffer` (lib/payMethods.ts,
 * CLASSIC-FIX-01): sólo con tarjeta en el checkout (Mercado Pago) y con un
 * número o un texto que el comercio haya guardado. En 0 no se muestra nada, ni
 * siquiera el texto libre. Antes se anunciaban «3 cuotas sin interés» por
 * defecto aunque la tienda no cobrara con tarjeta.
 *
 *  - El "Texto informativo Tarjeta" (`cardPaymentText`) pisa el armado
 *    automático; si está vacío, se arma `N cuotas sin interés de $X`.
 *
 * `cardPrice` es el precio CON TARJETA (nunca el de contado): las cuotas se
 * calculan siempre sobre el que efectivamente se financia.
 */
export function installmentsLabel(config: InstallmentsConfig, cardPrice: number): string {
  const offer = installmentsOffer(config);
  if (!offer) return '';
  if (offer.text) return offer.text;
  if (!(cardPrice > 0)) return '';
  return `${offer.count} cuotas sin interés de ${formatPrice(Math.round(cardPrice / offer.count))}`;
}

export interface PricePair {
  /** Precio protagonista (el grande). */
  primary: number;
  /** Precio de tarjeta como renglón secundario ("$X con tarjeta"). null = no va. */
  cardLine: number | null;
  /** Etiqueta del contado. '' cuando el protagonista NO es el precio de contado. */
  cashLabel: string;
  /** El protagonista es el precio de contado (hay diferencia real y se muestra). */
  isCash: boolean;
  /**
   * ORDEN VISUAL (lo que se pinta), separado de la semántica de arriba.
   * `primary`/`cardLine` siguen diciendo cuál es el contado y cuál la tarjeta
   * (el envío gratis, por ejemplo, mide contra `primary`); `big`/`small` dicen
   * cuál va grande y cuál chico debajo. Sólo difieren con `priceEmphasis: 'card'`
   * y los dos precios visibles: ahí la tarjeta (precio de lista) va grande.
   */
  cardFirst: boolean;
  /** Precio grande. */
  big: number;
  /** Etiqueta al lado del precio grande ('' = sin etiqueta). */
  bigLabel: string;
  /** Precio chico debajo. null = no va. */
  small: number | null;
  /** Etiqueta del precio chico ("con tarjeta" o la del contado). */
  smallLabel: string;
}

/**
 * ÚNICO lugar que decide la dupla contado/tarjeta: qué precio es el protagonista
 * y si el de tarjeta aparece debajo. Lo usan la grilla, la ficha, el carrito, el
 * drawer y los combos — antes cada uno tenía la condición escrita a mano, que es
 * por qué "ocultar tarjeta" no podía existir sin tocar siete archivos.
 *
 * NO lo usa el checkout: ahí el total muestra el medio que el cliente eligió.
 *
 * `cash` puede venir null/igual/mayor a `card` (producto sin descuento de
 * contado): en ese caso hay un solo precio y es `card`.
 *
 * Sin tarjeta en el checkout (CLASSIC-FIX-01, H8), «Todos los precios» se
 * muestra como «Solo contado» (`effectivePriceDisplay`): no se anuncia un
 * «$X con tarjeta» que no se puede pagar. Aplica cuando el llamador pasa la
 * config de la tienda (trae `mercadopagoEnabled`); PriceHierarchy recibe el modo
 * ya resuelto desde PriceStack.
 */
export function resolvePricePair(
  config: Pick<StoreConfig, 'priceDisplay' | 'cashLabel'> & Partial<Pick<StoreConfig, 'priceEmphasis' | 'mercadopagoEnabled'>>,
  cash: number | null | undefined,
  card: number,
): PricePair {
  const display =
    typeof config.mercadopagoEnabled === 'boolean'
      ? effectivePriceDisplay({ priceDisplay: config.priceDisplay, mercadopagoEnabled: config.mercadopagoEnabled })
      : config.priceDisplay;
  // Tienda online a precio de lista con todos los medios (lib/onlineCash): el
  // contado no existe para el cliente, aunque la línea del carrito lo traiga.
  const hasCash = !onlineCashAtCard() && cash != null && cash > 0 && cash < card;
  if (!hasCash || display === 'card') {
    return {
      primary: card, cardLine: null, cashLabel: '', isCash: false,
      cardFirst: false, big: card, bigLabel: '', small: null, smallLabel: '',
    };
  }
  const cashPrice = cash as number;
  const cardLine = display === 'contado' ? null : card;
  const cardFirst = config.priceEmphasis === 'card' && cardLine != null;
  return {
    primary: cashPrice,
    cardLine,
    cashLabel: config.cashLabel,
    isCash: true,
    cardFirst,
    big: cardFirst ? card : cashPrice,
    bigLabel: cardFirst ? '' : config.cashLabel,
    small: cardFirst ? cashPrice : cardLine,
    smallLabel: cardFirst ? config.cashLabel : 'con tarjeta',
  };
}

/** Orden canónico de talles; lo no listado va alfabético al final. */
const SIZE_ORDER = ['Único', 'UNICO', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a);
    const ib = SIZE_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b, 'es');
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

/** Normaliza `products.images` (string | {url}) a un array de URLs. */
export function productImages(product: Pick<Product, 'images' | 'image_url'>): string[] {
  const fromArray = (product.images ?? [])
    .map((img: ProductImage) => (typeof img === 'string' ? img : img?.url))
    .filter((u): u is string => Boolean(u));
  if (fromArray.length > 0) return fromArray;
  return product.image_url ? [product.image_url] : [];
}

/** Imagen principal de un producto (para cards). */
export function mainImage(product: Pick<Product, 'images' | 'image_url'>): string | null {
  return productImages(product)[0] ?? product.image_url ?? null;
}

/** Precio de venta minorista (efectivo/base). */
export function retailPrice(product: Pick<Product, 'retail_price'>): number {
  return Number(product.retail_price ?? 0);
}

export interface PriceInfo {
  /** Precio principal (grande, bold). = tarjeta; o transferencia/base si no hay tarjeta. Va al carrito. */
  mainPrice: number;
  /** Precio de tarjeta real (para calcular cuotas). 0 si no hay. */
  cardPrice: number;
  /** Precio efectivo/transferencia, si hay tarjeta y difiere (más barato). null si no aplica. */
  cashPrice: number | null;
  /** % de descuento de efectivo/transferencia vs tarjeta. */
  cashDiscountPct: number;
  /** Precio de lista anterior (compare_at_price), tachado. null si no aplica (>0 y > principal). */
  comparePrice: number | null;
  /** % de descuento del precio de lista (compare_at) vs principal. */
  compareDiscountPct: number;
  /** Hay un precio de tarjeta real cargado (no es el fallback a transferencia/base). */
  hasCard: boolean;
}

/**
 * Jerarquía de precios leída de los campos reales de ProCurva:
 *   retail_price_card     = precio con tarjeta (el principal; 0/null si no se cargó)
 *   retail_price_transfer = precio efectivo/transferencia (más barato)
 *   retail_price          = precio base (fallback cuando no hay transfer)
 *   compare_at_price      = precio de lista / anterior (tachado en oferta; opcional)
 *
 * Reglas:
 *  - Principal (grande, bold) = retail_price_card. Si no hay tarjeta, retail_price_transfer
 *    (o retail_price como último fallback). Las cuotas se calculan sobre el de tarjeta.
 *  - Tachado = compare_at_price, SOLO si existe, es > 0 y es mayor al precio principal.
 *    Si no existe el campo o es 0/null → sin tachado.
 *  - Línea "$X efectivo/transferencia" + badge "% OFF" = retail_price_transfer, SOLO si
 *    hay tarjeta (retail_price_card > 0) y el de transferencia difiere (es más barato).
 */
export function getPriceInfo(
  product: Pick<
    Product,
    'retail_price' | 'retail_price_card' | 'retail_price_transfer' | 'compare_at_price'
  > &
    HasSizeAdjustments,
  /**
   * Variante elegida ({ size, color }). Si esa variante tiene precio propio
   * (products.size_price_adjustments), el ajuste se aplica sobre TODOS los
   * precios que salen de acá — el principal, el de tarjeta, el de contado y el
   * tachado. El tachado también: si sólo subiera el precio y no el de lista, un
   * talle con recargo mostraría un "% OFF" inflado que no existe.
   *
   * Hay que pasar también el COLOR: el precio se carga por talle y color, y con
   * el talle solo no se encuentra el de una variante.
   *
   * Sin talle (las cards del listado, donde todavía no se eligió) devuelve el
   * precio de la ficha: para esos casos está sizePriceRange, que da el "Desde".
   */
  variant?: VariantRef,
): PriceInfo {
  const base = Number(product.retail_price ?? 0);
  const cardRaw = Number(product.retail_price_card ?? 0);
  const transferRaw = Number(product.retail_price_transfer ?? 0);
  const compareRaw = Number(product.compare_at_price ?? 0);

  const hasCard = cardRaw > 0;
  // Principal = tarjeta; si no hay tarjeta, transferencia; si no, base.
  const mainPriceRaw = hasCard ? cardRaw : transferRaw > 0 ? transferRaw : base;
  const cardPriceRaw = hasCard ? cardRaw : 0;

  // Línea efectivo/transferencia: sólo si hay tarjeta y el de transferencia es más barato,
  // y si la tienda online cobra el contado con descuento (lib/onlineCash). Sin contado,
  // el carrito, las promos y los combos toman el precio de tarjeta para todo.
  const cashPriceRaw =
    !onlineCashAtCard() && hasCard && transferRaw > 0 && transferRaw < cardRaw ? transferRaw : null;

  // Tachado: precio de lista anterior, sólo si es mayor al principal.
  const comparePriceRaw = compareRaw > 0 && compareRaw > mainPriceRaw ? compareRaw : null;

  // El ajuste por talle se aplica al FINAL, sobre los precios ya resueltos. Al
  // ser el mismo ajuste para los cuatro, las comparaciones de arriba (¿hay
  // tarjeta?, ¿la transferencia es más barata?, ¿el de lista es mayor?) dan
  // igual antes que después, y así hay UN solo lugar donde se aplica —el mismo
  // que espeja storefront_size_price en SQL.
  const mainPrice = priceForSize(mainPriceRaw, product, variant);
  const cardPrice = priceForSize(cardPriceRaw, product, variant);
  const cashPrice = priceForSizeOrNull(cashPriceRaw, product, variant);
  const comparePrice = priceForSizeOrNull(comparePriceRaw, product, variant);

  const cashDiscountPct = cashPrice && cardPrice > 0 ? Math.round(((cardPrice - cashPrice) / cardPrice) * 100) : 0;
  const compareDiscountPct = comparePrice
    ? Math.round(((comparePrice - mainPrice) / comparePrice) * 100)
    : 0;

  return { mainPrice, cardPrice, cashPrice, cashDiscountPct, comparePrice, compareDiscountPct, hasCard };
}

/**
 * Precio a mostrar en una card del listado, donde no hay talle elegido. Con
 * precio por variante el producto no tiene UN precio: se devuelve el más barato
 * y `fromPrice` en true para que la card anteponga "Desde".
 *
 * `color` (o el `variant_color` de una card separada por color) acota el
 * rango a las variantes de ese color: el "Desde" de la card roja no puede salir
 * del precio de la negra.
 */
export function listPriceInfo(
  product: Pick<
    Product,
    'retail_price' | 'retail_price_card' | 'retail_price_transfer' | 'compare_at_price'
  > &
    HasSizeAdjustments & {
      product_variants?: Array<{ size: string | null; color?: string | null }>;
      variant_color?: string | null;
    },
  color?: string | null,
): PriceInfo & { fromPrice: boolean } {
  const info = getPriceInfo(product);
  const all = product.product_variants ?? [];
  const wanted = color ?? product.variant_color ?? null;
  const ofColor = wanted ? all.filter((v) => v.color === wanted) : [];
  const sizes = ofColor.length ? ofColor : all;
  const main = sizePriceRange(info.mainPrice, product, sizes);
  if (!main.varies) return { ...info, fromPrice: false };
  // Todo baja al talle más barato en bloque, para que el "% OFF" y la línea de
  // efectivo sigan siendo coherentes con el precio grande que se muestra.
  const cash = sizePriceRange(info.cashPrice ?? 0, product, sizes);
  const compare = sizePriceRange(info.comparePrice ?? 0, product, sizes);
  return {
    ...info,
    mainPrice: main.min,
    cardPrice: sizePriceRange(info.cardPrice, product, sizes).min,
    cashPrice: info.cashPrice == null ? null : cash.min,
    comparePrice: info.comparePrice == null ? null : compare.min,
    fromPrice: true,
  };
}

/** Talles y colores disponibles (con stock) de un producto. */
export function availableSizes(product: Product): string[] {
  const sizes = product.product_variants
    .filter((v) => (v.stock ?? 0) > 0 && v.size)
    .map((v) => v.size as string);
  return sortSizes(Array.from(new Set(sizes)));
}

export function availableColors(product: Product): string[] {
  const colors = product.product_variants
    .filter((v) => (v.stock ?? 0) > 0 && v.color)
    .map((v) => v.color as string);
  return Array.from(new Set(colors));
}

export function hasStock(product: Product): boolean {
  return product.product_variants.some((v) => (v.stock ?? 0) > 0);
}

/** Stock total de un producto. */
export function totalStock(product: Product): number {
  return product.product_variants.reduce((sum, v) => sum + Math.max(0, v.stock ?? 0), 0);
}

/**
 * Convierte la lista de productos en las "cards" del catálogo. Los productos
 * marcados con display_variants_separately se "explotan" en una virtual card por
 * color (estilo Zara/Nike): mismo `id` (para el link y los lookups por id), pero
 * con las variantes filtradas a ese color, la foto del color y el nombre
 * "{name} - {color}". El resto pasa sin cambios.
 *
 * - Imagen del color: image_url de la primera variante de ese color con foto;
 *   si ninguna tiene, cae a la imagen principal del producto.
 * - Stock: como las variantes quedan filtradas al color, hasStock/totalStock
 *   reflejan el stock de ese color. Las cards sin stock van al final (sort
 *   estable por hasStock) igual que el resto del catálogo; dentro del grupo con
 *   stock, los colores de un mismo producto quedan juntos (el explode los emite
 *   consecutivos y el sort es estable).
 *
 * Sólo para el render del grid: NO usar en facetas de filtros ni en conteos de
 * categorías (esos derivan del producto crudo y se inflarían).
 */
export function toCatalogCards(products: Product[]): Product[] {
  const cards: Product[] = [];
  for (const p of products) {
    if (!p.display_variants_separately) {
      cards.push(p);
      continue;
    }
    // Colores únicos, en el orden en que aparecen las variantes.
    const colors = productVariantColors(p);
    // Con 0 o 1 color no tiene sentido explotar: card normal.
    if (colors.length <= 1) {
      cards.push(p);
      continue;
    }
    for (const color of colors) {
      cards.push(productAsColorCard(p, color, colors));
    }
  }
  // Agotadas al fondo (sort estable → no altera el orden dentro de cada grupo).
  return cards.slice().sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));
}

/** Colores únicos de un producto, en orden de aparición de sus variantes. */
export function productVariantColors(p: Product): string[] {
  const colors: string[] = [];
  for (const v of p.product_variants ?? []) {
    if (v.color && !colors.includes(v.color)) colors.push(v.color);
  }
  return colors;
}

/**
 * Convierte un producto en una "virtual card" fijada a un color: mismo `id`,
 * variantes filtradas a ese color, la foto del color y el nombre "{name} - {color}".
 * `allColors` opcional (para los swatches de hermanos); si no se pasa, se deriva.
 * Reutilizado por toCatalogCards y por las recomendaciones manuales por color.
 */
export function productAsColorCard(p: Product, color: string, allColors?: string[]): Product {
  const colors = allColors ?? productVariantColors(p);
  const colorVariants = (p.product_variants ?? []).filter((v) => v.color === color);
  const colorImg = colorVariants.find((v) => v.image_url)?.image_url ?? mainImage(p);
  return {
    ...p,
    name: `${p.name} - ${color}`,
    image_url: colorImg,
    images: null, // mainImage() cae a image_url → la foto del color
    product_variants: colorVariants,
    variant_color: color,
    sibling_colors: colors.filter((c) => c !== color),
    card_key: `${p.id}::${color}`,
  };
}

/** Categorías de un producto, defensivo ante datos viejos. */
export function productCategories(product: Pick<Product, 'categories'>): string[] {
  if (Array.isArray(product.categories)) return product.categories.filter(Boolean);
  return [];
}

/**
 * Nombre de color → hex para los swatches, con gris de fallback.
 *
 * El mapa vive en lib/colorHelper.ts, espejado con el ERP (ver el guard
 * scripts/check-color-helper-mirror.mjs). Antes había acá un mapa propio de 27
 * claves con match exacto que resolvía el 50% de los colores reales; el
 * compartido tiene 94 claves más match por substring y llega al 71%.
 *
 * Para el selector de color de la ficha NO uses esto: usá resolveColorHex()
 * directo, que devuelve null cuando no conoce el color en vez de mentir con un
 * punto gris.
 */
export { getColorHex as colorToHex, resolveColorHex } from './colorHelper';

/** Color del badge de catálogo → hex. Tonos vibrantes para que resalten. */
const BADGE_HEX: Record<string, string> = {
  red: '#EF4444',
  green: '#10B981',
  amber: '#F59E0B',
  blue: '#2563EB',
  black: '#111111',
};

// Default verde vibrante: el badge más común es "NUEVO".
export function badgeColor(name: string | null | undefined): string {
  return BADGE_HEX[(name ?? 'green').toLowerCase()] ?? '#10B981';
}

/**
 * Columnas de la grilla de categorías según la cantidad, para que pocas
 * categorías ocupen el ancho y no queden pegadas a la izquierda. Clases
 * literales (Tailwind las detecta en build).
 */
export function categoryGridCols(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-2';
  if (count === 3) return 'grid-cols-2 md:grid-cols-3';
  return 'grid-cols-2 md:grid-cols-4';
}

/** Construye el link de WhatsApp con mensaje prellenado. */
export function whatsappLink(phone: string, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
