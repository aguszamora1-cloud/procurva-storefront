import { useRef, useState } from 'react';
import { transformedSrc, type TransformOpts } from '@/lib/images';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';
import { srcsetDe } from '@/lib/fotoContrato';
import { escalarSizes, factorDeCobertura } from '@/lib/fotoTamanos';
import { useFotoResuelta } from '@/hooks/useFotoResuelta';

interface Props extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'width' | 'height'> {
  src: string | null | undefined;
  alt: string;
  /** Ancho objetivo para la transformación de Supabase (thumbnail liviano). */
  transformWidth?: number;
  quality?: number;
  resize?: TransformOpts['resize'];
  /** Atributos intrínsecos para reservar espacio y evitar CLS. */
  width?: number;
  height?: number;
  /** 'eager' para above-the-fold (LCP), 'lazy' para el resto. Default 'lazy'. */
  loading?: 'eager' | 'lazy';
  /**
   * VIS-02 F2: ancho con que se muestra la foto (atributo `sizes` del navegador). Sólo las fotos que lo traen usan
   * copias livianas; sin él se sirve el original, como siempre. Con la bandera apagada se ignora.
   */
  sizes?: string;
  /** VIS-02 F2: forzar el original (p. ej. mientras la ficha hace zoom sobre la foto). */
  sinVariantes?: boolean;
  /**
   * VIS-02 F2.2: proporción ancho/alto de la caja con `object-cover` (3/4 en las tarjetas). Si la foto es más ancha
   * que la caja, se pinta escalada por el alto y `sizes` se agranda en la misma proporción (nunca queda blanda).
   * Si la proporción cambia según la pantalla, va la menor. Con la bandera apagada se ignora.
   */
  proporcionCaja?: number;
}

/**
 * <img> optimizado para el storefront:
 *  - reescribe URLs de Supabase Storage a thumbnails transformados (width/quality);
 *  - loading="lazy" + decoding="async" por defecto;
 *  - width/height intrínsecos para reservar el layout (anti-CLS);
 *  - si la transformación falla (proyecto sin Image Transformations), hace
 *    fallback automático a la URL original — las imágenes nunca se rompen.
 *  - VIS-02 F2 (bandera VITE_IMG_VARIANTS='on'): `srcset` con las copias declaradas por el contrato de imágenes v1.
 */
export function StoreImage(props: Props) {
  return VARIANTES_DE_FOTOS ? <StoreImageConVariantes {...props} /> : <StoreImageClasica {...props} />;
}

/** Lo de siempre, sin cambios: es lo que se pinta con la bandera apagada. */
function StoreImageClasica({
  src,
  alt,
  transformWidth,
  quality,
  resize,
  width,
  height,
  loading = 'lazy',
  decoding = 'async',
  sizes: _sizes,
  sinVariantes: _sinVariantes,
  proporcionCaja: _proporcionCaja,
  ...rest
}: Props) {
  const [failed, setFailed] = useState(false);
  const original = src ?? '';
  const optimized = transformWidth
    ? transformedSrc(original, { width: transformWidth, quality, resize })
    : original;
  const finalSrc = failed ? original : optimized;

  if (!original) return null;

  return (
    <img
      src={finalSrc}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      onError={() => {
        // La transformada falló (p. ej. proyecto sin Image Transformations).
        if (!failed && optimized !== original) setFailed(true);
      }}
      {...rest}
    />
  );
}

/**
 * Con la bandera prendida. `src` es siempre el original (contrato §5); `srcset` suma las copias sólo si la llamada
 * trae `sizes`. Una foto que ya se pintó con el original no cambia después (§6). Si una copia falla al cargar, la
 * foto vuelve al original una sola vez.
 *
 * VIS-02 F3.3: una foto que ya se pidió como original en esta sesión (sin índice a tiempo, sin copias, sin `sizes`, con
 * zoom o porque falló su copia) se vuelve a mostrar con ese mismo original, que está en caché, y no se baja aparte
 * como copia. Caso real: ficha de Juana Garcia; la principal se pintó con el original (el índice llegó después del
 * tope de espera), la ficha saltó al color elegido y la misma foto, ya como miniatura, pedía además su copia de 320.
 */
const ORIGINALES_PEDIDOS = new Set<string>();
function StoreImageConVariantes({
  src,
  alt,
  transformWidth: _transformWidth,
  quality: _quality,
  resize: _resize,
  width,
  height,
  loading = 'lazy',
  decoding = 'async',
  sizes,
  sinVariantes,
  proporcionCaja,
  onError,
  ...rest
}: Props) {
  const original = src ?? '';
  const foto = useFotoResuelta(sizes ? original : null);
  const [copiaFallo, setCopiaFallo] = useState(false);
  // srcset decidido la primera vez que se pinta este original; después no cambia.
  const decidido = useRef<{ para: string; srcset: string | undefined } | null>(null);

  if (!original) return null;
  if (decidido.current?.para !== original) {
    // Todavía conviene esperar el índice (tope 800 ms): no se baja nada. F2.2: en lugar de la foto va una caja
    // invisible con las mismas clases, así las fotos cuyo tamaño lo da el propio <img> (miniaturas de 56 px, tarjetas
    // aspect-square) no dejan el lugar vacío y la página no se corre al llegar la foto.
    if (sizes && foto.esperar) {
      return <span aria-hidden="true" className={rest.className} style={{ ...rest.style, display: 'inline-block', visibility: 'hidden' }} />;
    }
    decidido.current = { para: original, srcset: sizes && !ORIGINALES_PEDIDOS.has(original) ? srcsetDe(foto) : undefined };
  }
  const srcset = copiaFallo || sinVariantes ? undefined : decidido.current.srcset;
  // Sin srcset el navegador pide el original: queda anotado (Set idempotente) para las próximas apariciones de la foto.
  if (!srcset) ORIGINALES_PEDIDOS.add(original);
  const sizesPintado = srcset && sizes ? escalarSizes(sizes, factorDeCobertura(foto.ancho, foto.alto, proporcionCaja)) : undefined;

  return (
    <img
      src={original}
      srcSet={srcset}
      sizes={sizesPintado}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      onError={(e) => {
        if (srcset && !copiaFallo) setCopiaFallo(true);
        onError?.(e);
      }}
      {...rest}
    />
  );
}
