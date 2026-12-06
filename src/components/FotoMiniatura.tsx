import type { ImgHTMLAttributes } from 'react';
import { StoreImage } from '@/components/StoreImage';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';
import { TAMANO_MINIATURA } from '@/lib/fotoTamanos';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & { src: string; alt: string };

/**
 * VIS-02 F2.2: miniatura de una foto de producto que hasta ahora era un `<img>` común con el original (otros colores,
 * complementarios, checkout, oferta del carrito).
 *
 * - Bandera apagada: el MISMO `<img>` de siempre, con los mismos atributos que recibe (no pasa por StoreImage, que
 *   suma `decoding`). Vite elimina la otra rama del build.
 * - Bandera prendida: StoreImage con el ancho común de las miniaturas (TAMANO_MINIATURA), así una foto que aparece
 *   en dos miniaturas de la misma página baja un solo archivo.
 */
export function FotoMiniatura({ src, alt, ...rest }: Props) {
  if (!VARIANTES_DE_FOTOS) return <img src={src} alt={alt} {...rest} />;
  const { loading, decoding, width, height, ...resto } = rest;
  return (
    <StoreImage
      src={src}
      alt={alt}
      sizes={TAMANO_MINIATURA}
      loading={loading === 'eager' ? 'eager' : 'lazy'}
      decoding={decoding}
      width={typeof width === 'number' ? width : undefined}
      height={typeof height === 'number' ? height : undefined}
      {...resto}
    />
  );
}
