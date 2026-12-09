import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProduct } from '@/hooks/useProduct';
import { useProducts } from '@/hooks/useProducts';
import { useStoreType } from '@/context/StoreProvider';
import { usePromotions } from '@/context/PromotionsContext';
import { PriceStack } from '@/components/PriceStack';

// Diferido: el panel mayorista pesa ~78 kB y el inicio es de TODAS las tiendas.
// Solo se baja cuando hay un producto destacado en una tienda mayorista.
const WholesalePurchasePanel = lazy(() =>
  import('@/components/WholesalePurchasePanel').then((m) => ({ default: m.WholesalePurchasePanel })),
);
import { productImages } from '@/lib/utils';
import type { CustomSection, CustomSectionFeaturedProductContent, Product } from '@/lib/types';
import { useTypography } from '@/hooks/useTypography';
import { useInk } from '@/hooks/useInk';

/**
 * Producto destacado: UN producto en grande en el inicio, con la compra ahí mismo.
 *
 * Foto, nombre y precio salen del PRODUCTO (si el comercio cambia el precio, esto
 * cambia solo). La sección solo agrega una volanta y un texto corto.
 *
 * - Mayorista: el MISMO panel de compra de la ficha (packs, curvas, talles
 *   sueltos), así que el pack de modelos surtidos se compra desde el inicio.
 * - Minorista: precio y botón "Comprar" a la ficha (ahí se eligen talle y color).
 *
 * Solo se muestra si el producto también aparece en el catálogo de esta tienda
 * (visible, de esta tienda y con precio del canal): la lista de useProducts, que
 * ya está cargada para el inicio, decide eso sin otra consulta. El detalle
 * completo (variantes con id, para el carrito) llega con useProduct, igual que en
 * la ficha; mientras tanto se reserva el alto para que el inicio no salte.
 */
export function CustomFeaturedProductSection({ section }: { section: CustomSection }) {
  const c = section.content as CustomSectionFeaturedProductContent;
  const productId = (c.product_id || '').trim() || undefined;
  const isWholesale = useStoreType() === 'wholesale';
  const { products, isLoading: listLoading } = useProducts();
  const listed = useMemo(() => (productId ? products.some((p) => p.id === productId) : false), [products, productId]);
  const { product, isLoading } = useProduct(listed ? productId : undefined);
  const { promoForProduct } = usePromotions();
  const { ty } = useTypography();
  const ink = useInk();
  const [color, setColor] = useState<string | null>(null);

  if (!productId || listLoading || !listed) return null;

  const custom = !!(c.background_color || c.text_color);
  const imageRight = c.image_side === 'right';

  if (isLoading || !product) {
    // Lugar reservado del mismo alto aproximado (la lista ya dijo que existe).
    return (
      <section className={custom ? '' : 'bg-background text-text'} style={ink.section(c.background_color, c.text_color)} aria-busy="true">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-10 md:grid-cols-2 md:gap-12 md:py-16">
          <div className="aspect-[4/5] w-full animate-pulse bg-secondary" />
          <div className="hidden md:block" />
        </div>
      </section>
    );
  }

  return (
    <FeaturedProductBody
      product={product}
      content={c}
      isWholesale={isWholesale}
      imageRight={imageRight}
      custom={custom}
      color={color}
      onColorChange={setColor}
      promo={promoForProduct(product, color)}
      ty={ty}
      sectionStyle={ink.section(c.background_color, c.text_color)}
    />
  );
}

function FeaturedProductBody({
  product,
  content: c,
  isWholesale,
  imageRight,
  custom,
  color,
  onColorChange,
  promo,
  ty,
  sectionStyle,
}: {
  product: Product;
  content: CustomSectionFeaturedProductContent;
  isWholesale: boolean;
  imageRight: boolean;
  custom: boolean;
  color: string | null;
  onColorChange: (color: string | null) => void;
  promo: ReturnType<ReturnType<typeof usePromotions>['promoForProduct']>;
  ty: ReturnType<typeof useTypography>['ty'];
  sectionStyle: ReturnType<ReturnType<typeof useInk>['section']>;
}) {
  const images = productImages(product);
  // Si el cliente elige un color en el panel, la foto pasa a la de ese color (si tiene).
  const colorImage = color ? (product.product_variants ?? []).find((v) => v.color === color && v.image_url)?.image_url ?? null : null;
  const image = colorImage || images[0] || null;
  const label = (c.label || '').trim();
  const body = (c.body || '').trim();
  const href = `/producto/${product.id}`;

  return (
    <section className={custom ? '' : 'bg-background text-text'} style={sectionStyle} data-seccion="producto-destacado">
      <div className="mx-auto grid max-w-6xl items-start gap-8 px-6 py-10 md:grid-cols-2 md:gap-12 md:py-16">
        {image && (
          <Link to={href} className={`block overflow-hidden ${imageRight ? 'md:order-2' : 'md:order-1'}`} aria-label={product.name}>
            <img src={image} alt={product.name} loading="lazy" className="aspect-[4/5] h-full w-full object-cover" />
          </Link>
        )}
        <div className={`flex flex-col gap-4 ${imageRight ? 'md:order-1' : 'md:order-2'}`}>
          {label && (
            <p className="text-[calc(12px_*_var(--font-scale,1))] font-semibold uppercase tracking-[2px] opacity-70">{label}</p>
          )}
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
              <WholesalePurchasePanel product={product} images={images} promo={promo} onColorChange={onColorChange} />
            </Suspense>
          ) : (
            <div className="flex flex-col gap-4">
              <PriceStack product={product} variant="detail" color={null} size={null} />
              <Link
                to={href}
                className="w-full rounded-button bg-primary px-6 py-[14px] text-center text-[calc(14px_*_var(--font-scale,1))] font-semibold text-on-primary transition-opacity hover:opacity-90 md:w-fit md:min-w-[260px]"
              >
                Comprar
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
