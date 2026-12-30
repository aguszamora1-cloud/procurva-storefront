import { lazy, Suspense, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useProduct } from '@/hooks/useProduct';
import { useProducts } from '@/hooks/useProducts';
import { useStoreType } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { PriceStack } from '@/components/PriceStack';
import { FeaturedLabel } from '@/components/home/FeaturedLabel';

// Diferido: el panel mayorista pesa ~78 kB y el inicio es de TODAS las tiendas.
// Solo se baja cuando hay un producto destacado en una tienda mayorista.
const WholesalePurchasePanel = lazy(() =>
  import('@/components/WholesalePurchasePanel').then((m) => ({ default: m.WholesalePurchasePanel })),
);
// Igual en minorista: selectores, escalones y combos se bajan recién acá.
const FeaturedRetailPanel = lazy(() =>
  import('@/components/home/FeaturedRetailPanel').then((m) => ({ default: m.FeaturedRetailPanel })),
);
import { productImages } from '@/lib/utils';
import type { CustomSection, CustomSectionFeaturedProductContent, FeaturedProductItem } from '@/lib/types';
import { useTypography } from '@/hooks/useTypography';
import { useInk } from '@/hooks/useInk';

/** Productos de la sección, con la forma vieja (un solo producto suelto) convertida. */
export function featuredProductItems(c: CustomSectionFeaturedProductContent | null | undefined): FeaturedProductItem[] {
  if (!c) return [];
  if (Array.isArray(c.items) && c.items.length > 0) {
    return c.items.filter((i) => i && typeof i.product_id === 'string' && i.product_id.trim());
  }
  const id = (c.product_id || '').trim();
  return id ? [{ product_id: id, label: c.label, body: c.body }] : [];
}

/**
 * Producto destacado: uno o varios productos en grande en el inicio, con la compra
 * ahí mismo. Con varios, carrusel: uno a la vez, flechas, puntitos y deslizar la
 * foto en el celular. Sin pase automático: el cliente puede estar eligiendo
 * cantidad y no queremos moverle el producto.
 *
 * Foto, nombre y precio salen del PRODUCTO (si el comercio cambia el precio, esto
 * cambia solo). La sección solo agrega, por producto, una volanta y un texto corto.
 *
 * - Mayorista: el MISMO panel de compra de la ficha (packs, curvas, talles
 *   sueltos), así que el pack de modelos surtidos se compra desde el inicio.
 * - Minorista: color, talle, agregar al carrito y comprar ahora, como en la ficha.
 *
 * Solo entran los productos que también aparecen en el catálogo de esta tienda
 * (visibles, de esta tienda y con precio del canal): la lista de useProducts, que
 * ya está cargada para el inicio, decide eso sin otra consulta. El detalle
 * completo (variantes con id, para el carrito) llega con useProduct, igual que en
 * la ficha; se pide solo para el producto que se ve y el siguiente.
 */
export function CustomFeaturedProductSection({ section }: { section: CustomSection }) {
  const c = section.content as CustomSectionFeaturedProductContent;
  const isWholesale = useStoreType() === 'wholesale';
  const { products, isLoading: listLoading } = useProducts();
  const ink = useInk();

  const items = useMemo(() => {
    const listed = new Set(products.map((p) => p.id));
    return featuredProductItems(c).filter((it) => listed.has(it.product_id));
  }, [c, products]);

  if (listLoading || items.length === 0) return null;

  const custom = !!(c.background_color || c.text_color);
  return (
    <section
      className={custom ? '' : 'bg-background text-text'}
      style={ink.section(c.background_color, c.text_color)}
      data-seccion="producto-destacado"
    >
      {items.length === 1 ? (
        <FeaturedSlide item={items[0]} content={c} isWholesale={isWholesale} visible />
      ) : (
        <FeaturedCarousel items={items} content={c} isWholesale={isWholesale} />
      )}
    </section>
  );
}

function FeaturedCarousel({
  items,
  content,
  isWholesale,
}: {
  items: FeaturedProductItem[];
  content: CustomSectionFeaturedProductContent;
  isWholesale: boolean;
}) {
  const count = items.length;
  const [current, setCurrent] = useState(0);
  // Slides ya montados: el actual y el siguiente (precarga). Una vez montado
  // queda montado (oculto) para no volver a pedir el producto ni perder lo que
  // el cliente eligió en el panel si vuelve atrás.
  const [mounted, setMounted] = useState<Set<number>>(() => new Set([0, 1 % count]));

  const go = (next: number) => {
    const idx = ((next % count) + count) % count;
    setCurrent(idx);
    setMounted((prev) => new Set(prev).add(idx).add((idx + 1) % count));
  };

  const arrowCls =
    'absolute top-[min(40vw,320px)] z-10 hidden md:grid place-items-center w-10 h-10 rounded-full bg-background-a90 text-text shadow-md ring-1 ring-black/5 transition-opacity hover:opacity-80';

  return (
    <div className="relative" aria-roledescription="carousel" aria-label="Productos destacados">
      {items.map((it, i) =>
        mounted.has(i) ? (
          <FeaturedSlide
            key={`${it.product_id}-${i}`}
            item={it}
            content={content}
            isWholesale={isWholesale}
            visible={i === current}
            onSwipe={(dir) => go(current + dir)}
            position={`${i + 1} de ${count}`}
          />
        ) : null,
      )}

      <button type="button" onClick={() => go(current - 1)} aria-label="Producto anterior" className={`${arrowCls} left-2 xl:left-6`}>
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button type="button" onClick={() => go(current + 1)} aria-label="Producto siguiente" className={`${arrowCls} right-2 xl:right-6`}>
        <ChevronRight className="w-5 h-5" />
      </button>

      <div className="flex items-center justify-center gap-2 pb-8 md:pb-12 -mt-2 md:-mt-6">
        {items.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => go(i)}
            aria-label={`Ver producto ${i + 1} de ${count}`}
            aria-current={i === current ? 'true' : undefined}
            className={`h-2 rounded-full transition-all ${i === current ? 'w-6 bg-current' : 'w-2 bg-current opacity-30 hover:opacity-60'}`}
          />
        ))}
      </div>
    </div>
  );
}

function FeaturedSlide({
  item,
  content: c,
  isWholesale,
  visible,
  onSwipe,
  position,
}: {
  item: FeaturedProductItem;
  content: CustomSectionFeaturedProductContent;
  isWholesale: boolean;
  visible: boolean;
  /** Solo en carrusel: deslizar la foto pasa de producto (-1 anterior, 1 siguiente). */
  onSwipe?: (dir: -1 | 1) => void;
  /** Solo en carrusel: "2 de 4", para lectores de pantalla. */
  position?: string;
}) {
  const { product, isLoading } = useProduct(item.product_id);
  const { promoForProduct } = usePromotions();
  const { ty } = useTypography();
  const ink = useInk();
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const imageRight = c.image_side === 'right';

  const wrapCls = visible ? 'animate-fade-in' : 'hidden';
  const roleProps = position ? { role: 'group', 'aria-roledescription': 'slide', 'aria-label': position } : {};

  if (isLoading || !product) {
    // Lugar reservado del mismo alto aproximado (la lista ya dijo que existe).
    return (
      <div className={wrapCls} aria-busy="true" {...roleProps}>
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-10 md:grid-cols-2 md:gap-12 md:py-16">
          <div className="aspect-[4/5] w-full animate-pulse bg-secondary" />
          <div className="hidden md:block" />
        </div>
      </div>
    );
  }

  const images = productImages(product);
  // Si el cliente elige un color en el panel, la foto pasa a la de ese color (si tiene).
  const colorImage = color ? (product.product_variants ?? []).find((v) => v.color === color && v.image_url)?.image_url ?? null : null;
  const image = colorImage || images[0] || null;
  const label = (item.label || '').trim();
  const body = (item.body || '').trim();
  const href = `/producto/${product.id}`;

  // Con fondo o texto propios de la sección, los selectores y el precio toman esos
  // mismos colores (si no, quedarían chips claros con texto claro o al revés).
  const own = ink.section(c.background_color, c.text_color);
  const panelColors = own
    ? ({
        ...(own.backgroundColor ? { '--color-background': own.backgroundColor } : {}),
        ...(own.color ? { '--color-text': own.color } : {}),
        '--color-muted': 'color-mix(in srgb, var(--color-text) 80%, transparent)',
        '--color-subtle': 'color-mix(in srgb, var(--color-text) 70%, transparent)',
        '--color-border': 'color-mix(in srgb, var(--color-text) 25%, transparent)',
        '--color-secondary': 'color-mix(in srgb, var(--color-text) 8%, transparent)',
      } as CSSProperties)
    : undefined;

  // Deslizar SOLO sobre la foto: en el panel de compra hay filas que se deslizan
  // y tocar cantidades no tiene que pasar de producto.
  const swipeProps = onSwipe
    ? {
        onTouchStart: (e: TouchEvent) => {
          touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        },
        onTouchEnd: (e: TouchEvent) => {
          const t = touch.current;
          touch.current = null;
          if (!t) return;
          const dx = e.changedTouches[0].clientX - t.x;
          const dy = e.changedTouches[0].clientY - t.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
        },
      }
    : {};

  return (
    <div className={wrapCls} {...roleProps}>
      <div className={`mx-auto grid max-w-6xl items-start gap-8 px-6 py-10 md:grid-cols-2 md:gap-12 md:py-16 ${position ? 'md:px-16' : ''}`}>
        {image && (
          <Link
            to={href}
            className={`block overflow-hidden ${imageRight ? 'md:order-2' : 'md:order-1'}`}
            aria-label={product.name}
            draggable={false}
            {...swipeProps}
          >
            <img src={image} alt={product.name} loading="lazy" draggable={false} className="aspect-[4/5] h-full w-full object-cover" />
          </Link>
        )}
        <div className={`flex flex-col gap-4 ${imageRight ? 'md:order-1' : 'md:order-2'}`}>
          {label && <FeaturedLabel text={label} effect={c.label_effect} color={c.label_color} background={c.background_color} />}
          <h2
            className={ty(
              'font-heading text-[calc(26px_*_var(--font-scale,1))] font-bold leading-[1.1] tracking-[-0.01em] md:text-[calc(36px_*_var(--font-scale,1))]',
              'section-title',
            )}
          >
            <Link to={href} className="hover:opacity-80">
              {product.name}
            </Link>
          </h2>
          {body && (
            <p className={ty('whitespace-pre-line text-[calc(15px_*_var(--font-scale,1))] leading-relaxed opacity-80', 'lead', 'opacity-80')}>
              {body}
            </p>
          )}

          {isWholesale ? (
            <Suspense fallback={<div className="h-[280px] w-full animate-pulse bg-secondary" aria-busy="true" />}>
              <WholesalePurchasePanel product={product} images={images} promo={promoForProduct(product, color)} onColorChange={setColor} />
            </Suspense>
          ) : (
            <div className="flex flex-col gap-4" style={panelColors}>
              <PriceStack product={product} variant="detail" color={color} size={size} />
              <Suspense fallback={<div className="h-[220px] w-full animate-pulse bg-secondary" aria-busy="true" />}>
                <FeaturedRetailPanel product={product} images={images} color={color} size={size} onColor={setColor} onSize={setSize} />
              </Suspense>
              <Link to={href} className="w-fit py-1 text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text underline underline-offset-4 hover:opacity-80">
                Ver más detalles
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
