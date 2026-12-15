/**
 * Atelier 2 · tarjeta de producto (A2; el catálogo de A3 la reutiliza).
 *
 * Datos reales y nada más: foto (y la segunda al pasar el mouse), nombre,
 * precio con PriceView (contado, tarjeta, tachado: los mismos números que
 * Classic) y «Agotado» si no hay stock. Sin etiquetas inventadas.
 *
 * A.9, con los datos de Classic y estilo propio:
 *  - la etiqueta que configuró el comercio (useProductBadges: la de mayor
 *    prioridad, con su texto, sus colores y su esquina; «Agotado» la reemplaza);
 *  - la calificación de reseñas verificadas (RatingLine; sin reseñas no se ve);
 *  - los otros colores del mismo producto (sibling_colors, sólo con
 *    showVariantColors y tarjeta por color), hasta 5 y «+N».
 */

import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useProductBadges } from '@/hooks/useProductBadges';
import { StoreImage } from '@/components/StoreImage';
import { RatingLine } from '@/components/RatingLine';
import { colorToHex, mainImage } from '@/lib/utils';
import type { Product } from '@/lib/types';
import { cardHref, isSoldOut, secondImage } from '../shared/commerce';
import { PriceView } from '../shared/Price';

export function Atelier2Card({ product, big, priority }: { product: Product; big?: boolean; priority?: boolean }) {
  const img = mainImage(product);
  const alt = secondImage(product);
  const soldOut = isSoldOut(product);
  const { showVariantColors } = useStore();
  const { badges, position, showIcons } = useProductBadges(product, { includeQuantityPromo: false });
  const badge = soldOut ? null : badges[0];
  const siblings = showVariantColors && product.variant_color ? product.sibling_colors ?? [] : [];
  return (
    <article className={big ? 'a2-card a2-card--big' : 'a2-card'}>
      <Link to={cardHref(product)} className="a2-card__m" tabIndex={-1} aria-hidden="true">
        {img ? (
          <StoreImage src={img} alt="" width={600} height={800} loading={priority ? 'eager' : 'lazy'} />
        ) : (
          <span className="a2-card__noimg">Sin foto</span>
        )}
        {alt && <StoreImage src={alt} alt="" width={600} height={800} className="a2-card__alt" />}
        {soldOut && <span className="a2-card__flag">Agotado</span>}
        {badge && (
          <span className="a2-card__flag a2-card__flag--m" data-pos={position} style={{ background: badge.bg, color: badge.color }}>
            {showIcons && badge.icon}
            {badge.label}
          </span>
        )}
      </Link>
      <Link to={cardHref(product)} className="a2-card__n">
        {product.name}
      </Link>
      <div className="a2-card__r">
        <RatingLine productId={product.id} />
      </div>
      <PriceView product={product} cls="a2-price" color={product.variant_color} />
      {siblings.length > 0 && (
        <ul className="a2-card__sw" aria-label="Otros colores">
          {siblings.slice(0, 5).map((c) => (
            <li key={c}>
              <Link to={`/producto/${product.id}?color=${encodeURIComponent(c)}`} title={c} aria-label={`Ver en ${c}`} style={{ '--sw': colorToHex(c) } as CSSProperties} />
            </li>
          ))}
          {siblings.length > 5 && <li className="a2-card__swn">+{siblings.length - 5}</li>}
        </ul>
      )}
    </article>
  );
}

export function Atelier2CardSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="a2-wrap a2-sk" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i}>
          <span className="a2-sk__img" />
          <span className="a2-sk__l" />
          <span className="a2-sk__l a2-sk__l--s" />
        </div>
      ))}
    </div>
  );
}
