/**
 * Mostrador · color y talle (contrato ChoicesProps de shared/TierPicker).
 *
 * Lo usan la ficha (selección única) y cada unidad de un escalón «Lleva N»
 * (TierUnits). Sólo dibuja: qué color o talle está agotado lo deciden usePdp y
 * useTierPurchase. Color: la foto de ese color si el producto la tiene (la
 * primera variante del color con foto, la misma que usa la galería); sin foto,
 * el nombre. Talle: grilla de cinco columnas.
 */

import type { ComponentType } from 'react';
import type { Product } from '@/lib/types';
import { StoreImage } from '@/components/StoreImage';
import type { ChoicesProps } from '../shared/TierPicker';

/** Foto de cada color: la primera variante de ese color con foto. */
export function colorPhotos(product: Product): Map<string, string> {
  const out = new Map<string, string>();
  for (const v of product.product_variants ?? []) if (v.color && v.image_url && !out.has(v.color)) out.set(v.color, v.image_url);
  return out;
}

function Choices({ colors, sizes, color, size, onColor, onSize, colorDisabled, sizeDisabled, photos }: ChoicesProps & { photos: Map<string, string> }) {
  return (
    <>
      {colors.length > 0 && (
        <fieldset className="ms-pick">
          <legend className="ms-pick__l">
            Color{color ? <b>: {color}</b> : null}
          </legend>
          <div className="ms-cols">
            {colors.map((c) => {
              const out = colorDisabled(c);
              const photo = photos.get(c);
              return (
                <button
                  key={c}
                  type="button"
                  className={photo ? 'ms-col' : 'ms-col ms-col--txt'}
                  aria-pressed={color === c}
                  aria-label={`${c}${out ? ', sin stock' : ''}`}
                  title={out ? `${c} (sin stock)` : c}
                  disabled={out}
                  onClick={() => onColor(c)}
                >
                  {photo ? <StoreImage src={photo} alt="" transformWidth={160} width={56} height={70} /> : c}
                </button>
              );
            })}
          </div>
          {color && photos.size > 0 && !photos.has(color) && <p className="ms-pick__n">Sin foto de este color. Las fotos muestran otros colores del mismo modelo.</p>}
        </fieldset>
      )}
      {sizes.length > 0 && (
        <fieldset className="ms-pick">
          <legend className="ms-pick__l">
            Talle{size ? <b>: {size}</b> : null}
          </legend>
          <div className="ms-sizes-g">
            {sizes.map((s) => {
              const out = sizeDisabled(s);
              return (
                <button key={s} type="button" className="ms-size" aria-pressed={size === s} aria-label={`Talle ${s}${out ? ', sin stock' : ''}`} disabled={out} onClick={() => onSize(s)}>
                  {s}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}

/** Selector con las fotos del producto ya resueltas (TierUnits recibe un componente con el contrato ChoicesProps). */
export function choicesFor(photos: Map<string, string>): ComponentType<ChoicesProps> {
  return function MostradorChoices(props: ChoicesProps) {
    return <Choices {...props} photos={photos} />;
  };
}
