import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { CategoryInfo } from '@/hooks/useCategories';
import type { Product } from '@/lib/types';
import { mainImage, productCategories } from '@/lib/utils';
import { useTypography } from '@/hooks/useTypography';
import { StoreImage } from '@/components/StoreImage';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';

/**
 * Tamaño del nombre en la tarjeta.
 *  - 'large'  franjas y la categoría destacada del editorial.
 *  - 'small'  las de abajo en el editorial (de a dos o de a tres).
 */
export type FeatureTileScale = 'large' | 'small';

// Degradado para que el nombre en blanco se lea sobre cualquier foto: oscuro
// abajo, transparente desde un poco más de la mitad. Más firme que el de la card
// de la grilla porque acá el nombre es más grande y la foto mucho más ancha.
const LEGIBILITY_GRADIENT =
  'linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.26) 34%, rgba(0,0,0,0) 62%)';

/**
 * Foto de la categoría: la propia (catalog_category_order.image_url) o, si no
 * tiene, la del primer producto de la categoría que tenga foto. Igual que
 * templates/shared/commerce · categoryImage (que salta productos sin foto, cosa
 * que la card de la grilla no hace: ver CategoriesSection).
 */
export function featureTileImage(cat: CategoryInfo, products: Product[]): string | null {
  if (cat.imageUrl) return cat.imageUrl;
  const p = products.find((x) => productCategories(x).includes(cat.name) && mainImage(x));
  return p ? mainImage(p) : null;
}

/**
 * Tarjeta grande de categoría, para las franjas y el editorial.
 *
 * - Toda la tarjeta es el enlace real a /categoria/<nombre>; el nombre visible es
 *   el texto del enlace, así que la foto va con alt vacío (si no, el lector de
 *   pantalla diría el nombre dos veces).
 * - La caja tiene proporción fija (`boxClass`): la página no salta cuando llega
 *   la foto, que además carga diferida.
 * - Sin ninguna foto: panel neutro del color secundario de la tienda con el
 *   nombre en el color del texto (blanco sobre ese fondo no se leería).
 * - Colores, tipografía y esquinas son los de la tienda (o los de la plantilla
 *   dentro de StoreContent): bg-secondary, text-on-surface, font-heading y la
 *   escala rounded-*, que siguen a las variables del tema.
 */
export function CategoryFeatureTile({
  cat,
  products,
  scale,
  boxClass,
  sizes,
  proporcionCaja,
}: {
  cat: CategoryInfo;
  products: Product[];
  scale: FeatureTileScale;
  /** Proporción, columnas y alto máximo de la tarjeta (clases literales). */
  boxClass: string;
  /**
   * VIS-02 F2.2: ancho y proporción (la menor) de la tarjeta, para usar copias livianas de la foto de un producto.
   * Sólo lo pasan las tarjetas chicas del Editorial: las grandes y las franjas se tratan como portada (original).
   */
  sizes?: string;
  proporcionCaja?: number;
}) {
  const { ty } = useTypography();
  const img = featureTileImage(cat, products);
  // La foto propia de la categoría es una portada (F5): sin copias.
  const conCopias = VARIANTES_DE_FOTOS && !!sizes && !cat.imageUrl;
  const large = scale === 'large';

  const nameClass = large
    ? ty(
        'font-heading text-[clamp(20px,6vw,26px)] font-semibold uppercase leading-[1.05] tracking-[1.5px] md:text-[calc(38px_*_var(--font-scale,1))]',
        'section-title',
      )
    : ty(
        'font-heading text-[calc(14px_*_var(--font-scale,1))] font-semibold uppercase leading-[1.15] tracking-[1px] md:text-[calc(22px_*_var(--font-scale,1))]',
        'card-title',
        // En v2, globals.css lleva esta clase a 22 px desde tablet.
        'category-feature-small',
      );

  // La flecha va pegada a la ÚLTIMA palabra (tramo sin corte): si el nombre
  // entra justo en un renglón, no baja sola al siguiente.
  const words = cat.name.trim().split(/\s+/);
  const last = words.pop() ?? '';
  const lead = words.join(' ');

  return (
    <Link
      to={`/categoria/${encodeURIComponent(cat.name)}`}
      className={`group relative isolate block overflow-hidden rounded-xl bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${boxClass}`}
    >
      {img ? (
        <>
          {conCopias ? (
            <StoreImage
              src={img}
              alt=""
              loading="lazy"
              decoding="async"
              sizes={sizes}
              proporcionCaja={proporcionCaja}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out motion-safe:group-hover:scale-[1.03]"
            />
          ) : (
            <img
              src={img}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out motion-safe:group-hover:scale-[1.03]"
            />
          )}
          <div aria-hidden="true" className="absolute inset-0" style={{ background: LEGIBILITY_GRADIENT }} />
        </>
      ) : null}
      <div
        className={`absolute inset-x-0 bottom-0 ${large ? 'p-5 md:p-10' : 'p-3.5 md:p-8'} ${
          img ? 'text-white' : 'text-on-surface'
        }`}
      >
        {/* La flecha va DENTRO del texto: con un nombre de dos renglones, una
            flecha aparte se iba al borde derecho. Mide en `em`, así acompaña el
            tamaño del nombre en cada pantalla y plantilla. */}
        <span className={`block break-words ${nameClass}`}>
          {lead && `${lead} `}
          <span className="whitespace-nowrap">
            {last}
            <ArrowRight
              aria-hidden="true"
              strokeWidth={1.75}
              className="ml-[0.45em] inline-block h-[0.8em] w-[0.8em] align-[-0.06em] transition-transform duration-300 motion-safe:group-hover:translate-x-1"
            />
          </span>
        </span>
      </div>
    </Link>
  );
}
