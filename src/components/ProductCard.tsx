import { Link } from 'react-router-dom';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useWholesalePricing } from '@/context/WholesalePricingContext';
import { usePromotions } from '@/context/PromotionsContext';
import { applyPromoToPrice } from '@/lib/promotions';
import { useProductBadges, type BadgePosition } from '@/hooks/useProductBadges';
import { accentInk } from '@/lib/contrast';
import type { Product } from '@/lib/types';
import { PriceStack } from './PriceStack';
import { WholesalePriceTable } from './WholesalePriceTable';
import { StoreImage } from './StoreImage';
import { CardBadge } from './CardBadge';
import { RatingLine } from './RatingLine';
import { colorToHex, mainImage } from '@/lib/utils';
import { useTypography } from '@/hooks/useTypography';
import { useCustomColorsVersion } from '@/hooks/useCompanyColors';
import { tamanoDeTarjeta } from '@/lib/fotoTamanos';

// Clases del contenedor de badges según la esquina elegida. En las esquinas
// inferiores se apila hacia arriba (flex-col-reverse) para no desbordar la card.
// Strings completos para que Tailwind los detecte en build.
const BADGE_POSITION_CLASSES: Record<BadgePosition, string> = {
  'top-left': 'left-2 top-2 md:left-3 md:top-3 items-start flex-col',
  'top-right': 'right-2 top-2 md:right-3 md:top-3 items-end flex-col',
  'bottom-left': 'left-2 bottom-2 md:left-3 md:bottom-3 items-start flex-col-reverse',
  'bottom-right': 'right-2 bottom-2 md:right-3 md:bottom-3 items-end flex-col-reverse',
  // La etiqueta va fuera de la foto; acá sólo queda "Sin stock".
  'above-name': 'left-2 top-2 md:left-3 md:top-3 items-start flex-col',
};

export function ProductCard({
  product,
  priority = false,
  sizes = tamanoDeTarjeta('ancho-completo'),
}: {
  product: Product;
  priority?: boolean;
  /** VIS-02 F2.1: ancho real de la foto en la grilla que la muestra (ver lib/fotoTamanos.ts). */
  sizes?: string;
}) {
  const { ty, version: typoVersion } = useTypography();
  useCustomColorsVersion(); // repinta cuando llegan los colores propios del comercio
  const image = mainImage(product);
  // Virtual card por color: el link al detalle pre-selecciona ese color.
  const detailHref = product.variant_color
    ? `/producto/${product.id}?color=${encodeURIComponent(product.variant_color)}`
    : `/producto/${product.id}`;
  // Los círculos de color se pueden apagar por tienda: una tienda cuyas variantes
  // no son colores reales (talles, medidas, "Único") termina con una fila de
  // grises sin sentido debajo del precio.
  const { showVariantColors, colorAccent, colorBackground } = useStore();
  const siblingColors = showVariantColors && product.variant_color ? product.sibling_colors ?? [] : [];
  const isWholesale = useStoreType() === 'wholesale';
  const { curveTiers, curvaSurtidaTiers, productPacks } = useWholesalePricing();
  const { promoForProduct } = usePromotions();
  // Promoción automática vigente: en mayorista descuenta cada precio por unidad.
  const promo = promoForProduct(product);
  const wholesaleDiscount = promo ? (p: number) => applyPromoToPrice(p, promo, 'wholesale') : undefined;

  // Badges (estilo/posición/íconos + candidatos por prioridad) desde config.badges.
  // La promo por cantidad ("LLEVANDO 2 = 10% OFF") solo se muestra en la ficha de
  // producto, no en las cards del listado → includeQuantityPromo: false.
  const { outOfStock, badges: visibleBadges, style: badgeStyle, position: badgePosition, showIcons } = useProductBadges(product, { includeQuantityPromo: false });
  const aboveName = badgePosition === 'above-name';
  const textBadge = aboveName && !outOfStock ? visibleBadges[0] : undefined;

  // Minorista: catálogo limpio (foto + nombre + precio, sin recuadro ni acciones
  // de compra). Mayorista conserva su tarjeta y el flujo suelto/curva del detalle.
  return (
    <article
      className={`group flex h-full flex-col overflow-hidden bg-background${
        isWholesale ? ' border border-line-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-card-hover' : ''
      }`}
    >
      {/* Imagen */}
      <div className="relative aspect-[3/4] overflow-hidden bg-secondary">
        <Link to={detailHref} className="block h-full w-full">
          {image ? (
            <StoreImage
              src={image}
              alt={product.name}
              transformWidth={500}
              sizes={sizes}
              proporcionCaja={3 / 4}
              width={400}
              height={500}
              loading={priority ? 'eager' : 'lazy'}
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1px] text-on-surface-subtle">
              Sin imagen
            </div>
          )}
        </Link>

        {/* Badges — hasta 2 apilados en la esquina configurada. "Sin stock" excluyente. */}
        <div className={`pointer-events-none absolute flex gap-1 ${BADGE_POSITION_CLASSES[badgePosition]}`}>
          {outOfStock ? (
            <CardBadge bg="#525252" variant={badgeStyle}>Sin stock</CardBadge>
          ) : (
            !aboveName && visibleBadges.map((b) => (
              <CardBadge key={b.key} bg={b.bg} color={b.color} variant={badgeStyle}>
                {showIcons && b.icon}
                {b.label}
              </CardBadge>
            ))
          )}
        </div>
      </div>

      {/* Contenido */}
      <div className="flex flex-1 flex-col p-2.5 md:p-4">
        <Link to={detailHref} className="block">
          {/* El renglón se reserva en todas las tarjetas: los nombres quedan a la misma
              altura y nada se corre cuando llegan las promociones. */}
          {aboveName && (
            <p
              data-etiqueta-nombre
              className="mb-1 h-[1.35em] truncate text-[calc(13px_*_var(--font-scale,1))] font-semibold leading-[1.35]"
              style={textBadge && { color: accentInk(textBadge.bg.startsWith('#') ? textBadge.bg : colorAccent, colorBackground) }}
            >
              {textBadge?.label}
            </p>
          )}
          <h3
            // v2: el nombre se recorta en celular a 3 renglones (4 en tiendas
            // mayoristas, cuyos nombres llevan la variante y son más largos) con el
            // nombre completo en `title`; en la ficha y en los datos va siempre entero.
            className={ty('mb-1.5 text-[calc(15px_*_var(--font-scale,1))] font-bold uppercase leading-[1.3] tracking-[0.02em] text-on-surface transition-colors group-hover:text-accent', 'card-title', `mb-1.5 ${isWholesale ? 'line-clamp-4' : 'line-clamp-3'} md:line-clamp-none text-on-surface transition-colors group-hover:text-accent`)}
            title={typoVersion === 'v2' ? product.name : undefined}
          >
            {product.name}
          </h3>
          {/* Reseñas verificadas (Extra PRO). Se autooculta sin reseñas. */}
          <div className="mb-1.5 empty:hidden">
            <RatingLine productId={product.id} />
          </div>
          {isWholesale ? (
            <WholesalePriceTable
              wholesalePrice={product.wholesale_price ?? 0}
              tiers={curveTiers[product.id] ?? []}
              packs={productPacks[product.id] ?? []}
              curvaSurtidaTiers={curvaSurtidaTiers[product.id]}
              variant="card"
              discount={wholesaleDiscount}
            />
          ) : (
            <PriceStack product={product} variant="card" />
          )}
        </Link>

        {/* Swatches de los otros colores del mismo producto (modo "card por color").
            Fuera del <Link> de arriba para no anidar links. El contenedor reserva su
            alto SIEMPRE (con o sin colores) para que el footer arranque a la misma
            altura en todas las tarjetas de la fila. */}
        {/* Con los círculos apagados no se reserva nada: el hueco existe para
            emparejar las cards ENTRE SÍ, y si no hay círculos en ninguna, todas
            quedan parejas igual. */}
        <div className={`mt-2 flex flex-wrap items-center gap-1.5 ${showVariantColors ? 'min-h-[20px]' : ''}`}>
          {siblingColors.length > 0 &&
            siblingColors.slice(0, 5).map((c) => (
              <Link
                key={c}
                to={`/producto/${product.id}?color=${encodeURIComponent(c)}`}
                title={c}
                aria-label={`Ver ${c}`}
                // Mismo contorno que el círculo del ColorSelector de la ficha
                // (ver el comentario largo de ahí): ring-inset negro 25% por
                // dentro para que un swatch claro no se pierda sobre la tarjeta,
                // outline blanco 50% por fuera para el caso inverso. Fijo, sin
                // regla condicional por luminancia. Si tocás uno, tocá el otro.
                className="h-5 w-5 rounded-full outline outline-1 outline-white/50 ring-1 ring-inset ring-black/25 transition-transform hover:scale-110"
                style={{ backgroundColor: colorToHex(c) }}
              />
            ))}
          {siblingColors.length > 5 && (
            <span className={ty('text-[calc(11px_*_var(--font-scale,1))] text-subtle', 'caption', 'text-subtle')}>+{siblingColors.length - 5}</span>
          )}
        </div>

        {/* Mayorista: el flujo suelto/curva vive en el detalle → CTA que navega ahí.
            mt-auto lo pega al fondo para emparejar el footer entre tarjetas. */}
        {isWholesale && (
          <div className="mt-auto pt-3">
            <Link
              to={detailHref}
              className="inline-flex w-full items-center justify-center gap-2 bg-primary py-[14px] text-[calc(14px_*_var(--font-scale,1))] font-bold text-on-primary transition-colors duration-200 hover:bg-accent hover:text-on-accent"
            >
              Comprar
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}
