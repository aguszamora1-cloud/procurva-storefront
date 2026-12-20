import { useContext, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { StoreImage } from '@/components/StoreImage';
import { availableColors, colorToHex, mainImage } from '@/lib/utils';
import type { Product } from '@/lib/types';
import { cardHref, isSoldOut, secondImage } from '../shared/commerce';
import { useStore } from '@/context/StoreProvider';
import { installmentsBacked } from '../core/facts/facts';
import { GalleryPrice } from './GalleryPrice';
import { Quick } from './context';

export function Card({ product: p, priority = false }: { product: Product; priority?: boolean }) {
  const quick = useContext(Quick),
    config = useStore();
  const [hover, enable] = useState(false);
  const image = mainImage(p),
    second = secondImage(p),
    to = cardHref(p);
  const colors = p.variant_color ? [p.variant_color, ...(p.sibling_colors ?? [])] : availableColors(p);
  const off = isSoldOut(p);
  return (
    <article
      className="ga-card"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') enable(true);
      }}
    >
      <div className="ga-images">
        <Link to={to} aria-label={p.name}>
          {image ? (
            <StoreImage
              src={image}
              loading={priority ? 'eager' : 'lazy'}
              alt={p.name}
              sizes="(max-width:1000px) 50vw, 25vw"
              proporcionCaja={0.75}
              transformWidth={850}
              width={600}
              height={800}
            />
          ) : (
            <span className="ga-no-photo">{p.name}</span>
          )}
          {hover && image && second && (
            <StoreImage
              src={second}
              alt=""
              sizes="(max-width:1000px) 50vw, 25vw"
              proporcionCaja={0.75}
              transformWidth={850}
              width={600}
              height={800}
              loading="lazy"
            />
          )}
        </Link>
        {off ? (
          <span className="ga-off">Agotado</span>
        ) : (
          <button
            className="ga-fast"
            onClick={() => quick(p.id, p.variant_color ?? undefined)}
            aria-label={'Compra rápida de ' + p.name}
          >
            <span>Compra rápida</span>＋
          </button>
        )}
      </div>
      <div className="ga-info">
        <Link to={to}>
          <strong>{p.name}</strong>
        </Link>
        {!off && (
          <div className="ga-tones">
            {colors.slice(0, 3).map((c) => (
              <button
                key={c}
                aria-label={p.name + ' en ' + c}
                title={c}
                onClick={() => quick(p.id, c)}
                style={{ '--tone': colorToHex(c) } as CSSProperties}
              />
            ))}
            {colors.length > 3 && <Link to={to}>+{colors.length - 3}</Link>}
          </div>
        )}
      </div>
      <GalleryPrice
        product={p}
        cls="ga-price"
        color={p.variant_color}
        showInstallments={!off && installmentsBacked(config)}
      />
    </article>
  );
}
