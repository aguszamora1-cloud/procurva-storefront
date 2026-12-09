import { createContext, useContext, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Tag } from 'lucide-react';
import type { Product } from '@/lib/types';
import { mainImage, productCategories } from '@/lib/utils';
import { useCategories, type CategoryInfo } from '@/hooks/useCategories';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { SectionHeader } from '@/components/SectionHeader';
import { CarouselRow } from '@/components/CarouselRow';
import { CategoriesFeatureSection } from '@/components/home/CategoriesFeatureSection';
import { StoreImage } from '@/components/StoreImage';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';
import { tamanoDeCategoria } from '@/lib/fotoTamanos';

export type CardStyle = 'overlay' | 'below' | 'full' | 'circle';

/**
 * Fila del estilo "circle": círculos chicos con el nombre abajo, como las
 * historias de Instagram. No usa ni la grilla ni las columnas — un círculo a
 * media pantalla de ancho no es un círculo, es una foto recortada. El `w-max
 * mx-auto` adentro de un scroller centra la fila cuando entra y la deja
 * deslizar (arrancando desde la izquierda) cuando no.
 */
export function CircleRow({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-6 overflow-x-auto px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto flex w-max gap-5 md:gap-8">{children}</div>
    </div>
  );
}

function categoryImage(products: Product[], category: string): string | null {
  const p = products.find((prod) => productCategories(prod).includes(category));
  return p ? mainImage(p) : null;
}

// Columnas en desktop según la config del comercio; en mobile SIEMPRE 2. Clases
// literales para que Tailwind las detecte en build.
export const COLS_CLASS: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 md:grid-cols-3',
  4: 'grid-cols-2 md:grid-cols-4',
};

/**
 * Ancho de cada card DEL CARRUSEL en desktop: las mismas columnas que la grilla,
 * repartiendo el ancho real de la fila (100% menos los gap-3 = 12px que quedan
 * entre columnas). Antes era un `sm:w-[240px]` fijo, y con pocas categorías la
 * fila terminaba a media pantalla: media portada en blanco y la config de
 * columnas sin ningún efecto en modo carrusel.
 *
 * En mobile son siempre ~2 con un asomo de la tercera: ese recorte es el aviso
 * de que la fila sigue. Clases literales para que Tailwind las vea en el build;
 * los `_` son los espacios que exige `calc`.
 */
const CAROUSEL_ITEM_CLASS: Record<2 | 3 | 4, string> = {
  2: 'basis-[46%] md:basis-[calc((100%_-_12px)_/_2)]',
  3: 'basis-[46%] md:basis-[calc((100%_-_24px)_/_3)]',
  4: 'basis-[46%] md:basis-[calc((100%_-_36px)_/_4)]',
};

// Degradado del estilo "overlay": oscuro abajo, transparente arriba del 55%.
const OVERLAY_GRADIENT = 'linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 55%)';

/**
 * Imagen de la card (con hover-zoom) o placeholder si la categoría no tiene foto.
 * VIS-02 F2.2: con la bandera prendida y `sizes` (sólo cuando la foto es la de un producto), copias livianas; la
 * caja es cuadrada en todos los estilos. Con la bandera apagada, el mismo <img> de siempre.
 */
function CardImage({ img, name, sizes }: { img: string | null; name: string; sizes?: string }) {
  if (!img) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-secondary">
        <Tag className="h-8 w-8 text-on-surface/15" />
      </div>
    );
  }
  if (VARIANTES_DE_FOTOS && sizes) {
    return (
      <StoreImage
        src={img}
        alt={name}
        loading="lazy"
        sizes={sizes}
        proporcionCaja={1}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
    );
  }
  return (
    <img
      src={img}
      alt={name}
      loading="lazy"
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
    />
  );
}

/**
 * VIS-02 F2.2: grilla en la que está la tarjeta, para el ancho de su foto. Sin este contexto, la de la sección fija
 * (configuración de la tienda). La sección personalizada lo provee desde afuera (customSectionNode) con sus propias
 * columnas: así el render de las dos secciones queda igual que en main (lo exige scripts/category-layouts.test.mjs).
 */
export const GrillaDeCategorias = createContext<{ modo: 'grid' | 'carousel'; columnas: 2 | 3 | 4 } | null>(null);

/**
 * Tarjeta de categoría. El nombre SIEMPRE sale de la categoría real (no hay
 * override de texto). La imagen es la propia (catalog_category_order.image_url)
 * o, si no hay, la foto del primer producto de la categoría.
 */
export function CategoryCard({
  cat,
  products,
  style,
  className = '',
}: {
  cat: CategoryInfo;
  products: Product[];
  style: CardStyle;
  className?: string;
}) {
  const img = cat.imageUrl ?? categoryImage(products, cat.name);
  // VIS-02 F2.2: ancho de la tarjeta. La foto propia de la categoría es una portada (F5): sin copias.
  const { categoriesDisplayMode, categoriesSection } = useStore();
  const grilla = useContext(GrillaDeCategorias);
  const sizesFoto = cat.imageUrl
    ? undefined
    : tamanoDeCategoria(
        style,
        grilla?.modo ?? (categoriesDisplayMode === 'carousel' ? 'carousel' : 'grid'),
        grilla?.columnas ?? categoriesSection.columns,
      );
  const to = `/categoria/${encodeURIComponent(cat.name)}`;
  const base = `group block overflow-hidden rounded-xl bg-secondary ${className}`;

  // Círculo: foto redonda chica + nombre abajo. `rounded-full` es literal en el
  // config de Tailwind, así que sigue redondo aunque la tienda use esquinas rectas.
  if (style === 'circle') {
    return (
      <Link to={to} className="group flex w-[72px] shrink-0 flex-col items-center gap-2 md:w-24">
        <div className="relative aspect-square w-full overflow-hidden rounded-full bg-secondary">
          <CardImage img={img} name={cat.name} sizes={sizesFoto} />
        </div>
        <span className="w-full truncate text-center font-heading text-[calc(12px_*_var(--font-scale,1))] font-medium uppercase tracking-[0.5px] text-on-surface md:text-[calc(14px_*_var(--font-scale,1))]">
          {cat.name}
        </span>
      </Link>
    );
  }

  // Texto debajo: imagen arriba + franja con el nombre (fondo surface, borde sutil).
  if (style === 'below') {
    return (
      <Link to={to} className={`${base} border border-line`}>
        <div className="relative aspect-square overflow-hidden">
          <CardImage img={img} name={cat.name} sizes={sizesFoto} />
        </div>
        <div className="px-3 py-2.5">
          <span className="font-heading text-[calc(13px_*_var(--font-scale,1))] font-medium uppercase tracking-[0.5px] text-on-surface md:text-[calc(15px_*_var(--font-scale,1))]">
            {cat.name}
          </span>
        </div>
      </Link>
    );
  }

  // Pantalla completa: overlay oscuro parejo + nombre centrado grande.
  if (style === 'full') {
    return (
      <Link to={to} className={`relative aspect-square ${base}`}>
        <CardImage img={img} name={cat.name} sizes={sizesFoto} />
        <div
          className="absolute inset-0 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.35)' }}
        >
          <span className="text-center font-heading text-[calc(18px_*_var(--font-scale,1))] font-bold uppercase leading-tight tracking-[1px] text-white md:text-[calc(24px_*_var(--font-scale,1))]">
            {cat.name}
          </span>
        </div>
      </Link>
    );
  }

  // Overlay (default): degradado abajo + nombre abajo-izquierda.
  return (
    <Link to={to} className={`relative aspect-square ${base}`}>
      <CardImage img={img} name={cat.name} sizes={sizesFoto} />
      <div className="absolute inset-0" style={{ background: OVERLAY_GRADIENT }} />
      <span className="absolute bottom-3 left-3 right-3 font-heading text-[calc(14px_*_var(--font-scale,1))] font-medium uppercase tracking-[0.5px] text-white md:text-[calc(16px_*_var(--font-scale,1))]">
        {cat.name}
      </span>
    </Link>
  );
}

export function CategoriesSection({ products }: { products: Product[] }) {
  const { categories, isLoading } = useCategories(products);
  const { categoriesDisplayMode, categoriesSection, sectionHeadings } = useStore();

  // Gate del primer paint: el orden/visibilidad de categorías es otro fetch, y
  // sin esperarlo la fila de categorías aparecía suelta después del navbar.
  useFirstPaintGate('home-categories', isLoading);

  if (categories.length === 0) return null;
  // Franjas / Editorial: otro diseño entero (todas las visibles, sin corte en 8).
  // Sin layout = 'grid' y sigue todo igual que antes.
  if (categoriesSection.layout) {
    return <CategoriesFeatureSection categories={categories} products={products} layout={categoriesSection.layout} />;
  }
  const shown = categories.slice(0, 8);
  const style = categoriesSection.cardStyle;

  return (
    <section className="mx-auto max-w-none px-6 py-8 md:py-16">
      <SectionHeader {...sectionHeadings.categories} linkTo="/categorias" linkText="Ver todas" />

      {style === 'circle' ? (
        // Círculos: fila propia, sin grilla ni columnas (ver CircleRow).
        <CircleRow>
          {shown.map((cat) => (
            <CategoryCard key={cat.name} cat={cat} products={products} style={style} />
          ))}
        </CircleRow>
      ) : categoriesDisplayMode === 'carousel' ? (
        // Fila horizontal: swipe + flechas, también en mobile.
        <CarouselRow>
          {shown.map((cat) => (
            <CategoryCard
              key={cat.name}
              cat={cat}
              products={products}
              style={style}
              className={`shrink-0 grow-0 snap-start ${CAROUSEL_ITEM_CLASS[categoriesSection.columns]}`}
            />
          ))}
        </CarouselRow>
      ) : (
        // Grid: gap fijo de 12px (gap-3); columnas configurables en desktop, 2 en mobile.
        <div className={`grid gap-3 ${COLS_CLASS[categoriesSection.columns]}`}>
          {shown.map((cat) => (
            <CategoryCard key={cat.name} cat={cat} products={products} style={style} />
          ))}
        </div>
      )}
    </section>
  );
}
