/**
 * Mostrador · tarjeta de producto (portada, catálogo, ficha y bolsa vacía).
 *
 * Datos reales y nada más: foto sobre celda neutra (y la segunda al pasar el
 * mouse), nombre, precio con PriceView (contado primero con su leyenda, tarjeta
 * debajo y tachado: los mismos números que Classic), «Sin stock», la etiqueta
 * que configuró el comercio (useProductBadges) y cuántos colores tiene el modelo.
 */

import { Link } from 'react-router-dom';
import { useProductBadges } from '@/hooks/useProductBadges';
import { StoreImage } from '@/components/StoreImage';
import { RatingLine } from '@/components/RatingLine';
import { mainImage } from '@/lib/utils';
import type { Product } from '@/lib/types';
import { cardHref, isSoldOut, secondImage } from '../shared/commerce';
import { PriceView } from '../shared/Price';

/** Colores del modelo: en una tarjeta por color, ese más los hermanos; si no, los colores con stock. */
function colorCount(p: Product): number {
  if (p.variant_color) return (p.sibling_colors?.length ?? 0) + 1;
  return new Set((p.product_variants ?? []).filter((v) => v.color && (v.stock ?? 0) > 0).map((v) => v.color)).size;
}

export function MostradorCard({ product, priority }: { product: Product; priority?: boolean }) {
  const img = mainImage(product);
  const alt = secondImage(product);
  const soldOut = isSoldOut(product);
  // Mostrador dibuja todos los estados con su etiqueta editorial (.ms-tag): usa el
  // texto que configuró el comercio, no su color ni su ícono.
  const { badges } = useProductBadges(product, { includeQuantityPromo: false });
  const badge = soldOut ? null : badges[0];
  const colors = colorCount(product);
  return (
    <article className={soldOut ? 'ms-card ms-card--out' : 'ms-card'}>
      <Link to={cardHref(product)} className="ms-card__m" tabIndex={-1} aria-hidden="true">
        {img ? <StoreImage src={img} alt="" width={600} height={750} loading={priority ? 'eager' : 'lazy'} /> : <span className="ms-card__noimg">Sin foto</span>}
        {alt && <StoreImage src={alt} alt="" width={600} height={750} className="ms-card__alt" />}
        {(soldOut || badge) && (
          <span className="ms-card__flags">
            <span className="ms-tag">{soldOut ? 'Sin stock' : badge!.label}</span>
          </span>
        )}
      </Link>
      <Link to={cardHref(product)} className="ms-card__n">
        {product.name}
      </Link>
      <PriceView product={product} cls="ms-price" color={product.variant_color} />
      <RatingLine productId={product.id} />
      {colors > 1 && <p className="ms-card__c">{colors} colores</p>}
    </article>
  );
}

export function MostradorCardSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="ms-grid ms-sk" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i}>
          <span className="ms-sk__img" />
          <span className="ms-sk__l" />
          <span className="ms-sk__l ms-sk__l--s" />
        </div>
      ))}
    </div>
  );
}
