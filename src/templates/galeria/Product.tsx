import { useCartCoupon } from '@/hooks/useCartCoupon';
import { stockLeft, takenUnits } from '@/lib/comboPick';
import { CouponPdpLine } from '@/components/CouponPdpLine';
import { CustomSectionNode } from '@/components/ProductDetailCustomSlot';

import { lazy, Suspense } from 'react';

import { ArrowUpRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StoreImage } from '@/components/StoreImage';
import { ImageLightbox } from '@/components/ImageLightbox';
import { SizeFinder } from '@/components/SizeFinder';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useProduct } from '@/hooks/useProduct';
import { useRelatedProducts } from '@/hooks/useRelatedProducts';
import { colorToHex } from '@/lib/utils';
import type { Product } from '@/lib/types';
import { usePdpView, useFitsViewport } from '../shared/usePdpView';
import { TierPicker, TierUnits, type ChoicesProps } from '../shared/TierPicker';
import { GalleryPrice } from './GalleryPrice';
import { installmentsBacked } from '../core/facts/facts';
import { categoryHref } from '../shared/commerce';
import { StoreSurface } from '../shared/StoreContent';
import { GaleriaCollection } from './Opening';
import { Drawer } from './Drawer';
import { Card } from './Card';
import { useStyle } from './context';

const ProductReels = lazy(() =>
  import('@/components/ProductReels').then((mod) => ({ default: mod.ProductReels })),
);
const TryOn = lazy(() => import('./TryOn'));

function Choices({
  colors,
  sizes,
  color,
  size,
  colorDisabled,
  sizeDisabled,
  onColor,
  onSize,
  guide,
}: ChoicesProps & { guide?: () => void }) {
  return (
    <>
      {!!colors.length && (
        <fieldset className="ga-color">
          <legend>
            Color <strong>{color}</strong>
          </legend>
          {colors.map((c) => (
            <button
              key={c}
              disabled={colorDisabled(c)}
              aria-pressed={c === color}
              aria-label={c}
              title={c}
              onClick={() => onColor(c)}
            >
              <i style={{ backgroundColor: colorToHex(c) }} />
            </button>
          ))}
        </fieldset>
      )}
      {!!sizes.length && (
        <fieldset className="ga-size">
          <legend>
            Talle{' '}
            {guide && (
              <button type="button" onClick={guide}>
                Guía de talles
              </button>
            )}
          </legend>
          <div>
            {sizes.map((s) => (
              <button key={s} disabled={sizeDisabled(s)} aria-pressed={s === size} onClick={() => onSize(s)}>
                {s}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}

function Gallery({ images, name }: { images: string[]; name: string }) {
  const [zoom, open] = useState<number | null>(null);
  const [index, set] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const move = (n: number) => {
    const el = rail.current;
    if (el) el.scrollTo({ left: n * ((el.firstElementChild?.clientWidth || el.clientWidth) + 8) });
    set(n);
  };
  if (!images.length) return <div className="ga-no-photo">{name}</div>;
  return (
    <div>
      <div
        className="ga-photos"
        ref={rail}
        onScroll={(e) => {
          const el = e.currentTarget;
          set(Math.round(el.scrollLeft / ((el.firstElementChild?.clientWidth || el.clientWidth) + 8)));
        }}
      >
        {images.map((url, i) => (
          <button
            key={url + i}
            onClick={() => open(i)}
            aria-label={'Ampliar foto ' + (i + 1) + ' de ' + name}
          >
            <StoreImage
              src={url}
              alt={name}
              loading={i < 2 ? 'eager' : 'lazy'}
              width={900}
              height={1200}
              transformWidth={1200}
              sizes={
                images.length === 1 ? '(max-width:1000px) 100vw, 55vw' : '(max-width:1000px) 100vw, 33vw'
              }
            />
          </button>
        ))}
      </div>
      <div className="ga-caption">
        <span aria-live="polite">
          {String(index + 1).padStart(2, '0')} / {String(images.length).padStart(2, '0')}
        </span>
        <button onClick={() => open(index)}>Ampliar ＋</button>
      </div>
      {zoom !== null && (
        <ImageLightbox
          images={images}
          alt={name}
          startIndex={zoom}
          onIndexChange={move}
          onClose={() => open(null)}
        />
      )}
    </div>
  );
}
function Related({ product }: { product: Product }) {
  const { related } = useRelatedProducts(product, 4);
  return related.length ? (
    <GaleriaCollection
      title="También te puede gustar"
      action={
        <Link to="/productos">
          Ver todo{' '}
          <ArrowUpRight aria-hidden size="1em" style={{ display: 'inline-block', verticalAlign: 'middle' }} />
        </Link>
      }
    >
      {related.map((p) => (
        <Card key={p.card_key ?? p.id} product={p} />
      ))}
    </GaleriaCollection>
  ) : null;
}
const labels = {
  agregar: 'Agregar a la bolsa',
  agotado: 'Agotado',
  'sin-stock': 'Sin stock en este color',
  'elegir-ambos': 'Elegí color y talle',
  'elegir-color': 'Elegí un color',
  'elegir-talle': 'Elegí un talle',
};
function Detail({ product, quick = false, color }: { product: Product; quick?: boolean; color?: string }) {
  const v = usePdpView(product);
  const { pdp, tier, config, primary } = v;
  const { pricedItems: items } = useCartCoupon();
  const reserved =
    !tier.inTierMode &&
    pdp.variant &&
    pdp.canAdd &&
    stockLeft(product.id, pdp.variant, takenUnits(items)) < Math.max(1, pdp.units);
  const primaryDisabled = v.primaryDisabled || !!reserved;
  const { ink } = useStyle();
  const box = useRef<HTMLDivElement>(null);
  const fit = useFitsViewport(box, 48);
  const button = useRef<HTMLButtonElement>(null);
  const [guide, openGuide] = useState(false);
  const [pinned, pin] = useState(false);
  useEffect(() => {
    if (color && pdp.colors.includes(color) && !pdp.colorDisabled(color)) pdp.setColor(color);
  }, [product.id, color]);
  useEffect(() => {
    if (quick || !button.current) return;
    const action = button.current;
    const small = window.matchMedia('(max-width:680px)');
    let frame = 0;
    const check = () => {
      frame = 0;
      const bounds = action.getBoundingClientRect();
      // Retirar la barra al llegar a los controles, aun con salto de scroll.
      const first = box.current?.querySelector('fieldset')?.getBoundingClientRect().top ?? bounds.top;
      pin(small.matches && (bounds.bottom <= 0 || first >= window.innerHeight - 4));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    const observer = new ResizeObserver(schedule);
    if (box.current) observer.observe(box.current);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    check();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [quick]);
  const label = reserved
    ? 'Sin más unidades disponibles'
    : tier.inTierMode
      ? v.tierCta === 'agregar'
        ? 'Agregar a la bolsa'
        : v.tierCta === 'sin-stock'
          ? 'Sin stock suficiente'
          : 'Elegí las variantes'
      : labels[v.cta];
  const href = '/producto/' + product.id + (pdp.color ? '?color=' + encodeURIComponent(pdp.color) : '');
  const choices = {
    colors: v.showColors ? pdp.colors : [],
    sizes: v.showSizes ? pdp.sizes : [],
    color: pdp.color,
    size: pdp.size,
    onColor: pdp.setColor,
    onSize: pdp.setSize,
    colorDisabled: pdp.colorDisabled,
    sizeDisabled: pdp.sizeDisabled,
  };
  return (
    <>
      <div
        className={quick ? 'ga-preview' : 'ga-pdp'}
        ref={v.rootRef}
        data-single={pdp.images.length <= 1 || undefined}
      >
        {!quick && <Gallery key={pdp.images.join('|')} images={pdp.images} name={product.name} />}
        <div ref={box} className="ga-buy" data-sticky={(fit && !quick) || undefined}>
          {!quick && (
            <Link className="ga-back" to="/productos">
              ← Colección
            </Link>
          )}
          <div className="ga-intro">
            {quick && pdp.images[0] && (
              <Link to={href}>
                <StoreImage
                  transformWidth={240}
                  sizes="92px"
                  width={92}
                  height={120}
                  src={pdp.images[0]}
                  alt={product.name}
                />
              </Link>
            )}
            <div>
              {quick ? (
                <Link className="ga-name" to={href}>
                  {product.name}{' '}
                  <ArrowUpRight
                    aria-hidden
                    size="1em"
                    style={{ display: 'inline-block', verticalAlign: 'middle' }}
                  />
                </Link>
              ) : (
                <h1>{product.name}</h1>
              )}
              <GalleryPrice
                product={product}
                cls="ga-price"
                color={pdp.color}
                size={pdp.size}
                showInstallments={installmentsBacked(config)}
              />
            </div>
          </div>
          {v.tierShown && (
            <TierPicker tier={tier} prefix="ga" purchase={v.purchase} product={product} pdp={pdp} ink={ink} />
          )}
          <Choices {...choices} guide={!quick && v.sizeGuide ? () => openGuide(true) : undefined} />
          <TierUnits tier={tier} pdp={pdp} prefix="ga" Choices={Choices} />
          {guide && (
            <Drawer title="Guía de talles" close={() => openGuide(false)}>
              <StoreSurface ink={ink}>
                <SizeFinder
                  sizes={pdp.allSizes}
                  onSelect={(s) => {
                    pdp.setSize(s);
                    if (tier.perUnitOpen) tier.setAllUnitSizes(s);
                    openGuide(false);
                  }}
                />
              </StoreSurface>
            </Drawer>
          )}
          {v.notice && <p role="alert">{v.notice}</p>}
          <CouponPdpLine
            product={product}
            color={pdp.color}
            size={pdp.size}
            units={v.purchase.activeUnits}
            tierTotals={v.purchase.activeTierTotals}
          />
          <p className="ga-stock" role="status">
            {reserved
              ? 'Ya tenés unidades de esta variante en tu bolsa'
              : v.lowStock != null
                ? v.lowStock === 1
                  ? 'Última unidad'
                  : 'Quedan ' + v.lowStock + ' unidades'
                : v.qtyMsg}
          </p>
          <button className="ga-btn" ref={button} onClick={primary} disabled={primaryDisabled}>
            {label}
            <span>＋</span>
          </button>
          {!quick && !pdp.soldOut && (
            <button className="ga-now" onClick={v.buyNow} disabled={!v.ready || !!reserved}>
              Comprar ahora
            </button>
          )}
          {quick ? (
            <Link className="ga-link" to={href}>
              Ver ficha y medidas{' '}
              <ArrowUpRight
                aria-hidden
                size="1em"
                style={{ display: 'inline-block', verticalAlign: 'middle' }}
              />
            </Link>
          ) : null}
        </div>
        {!quick && (
          <div className="ga-details">
            {v.tryOn && (
              <StoreSurface ink={ink}>
                <Suspense fallback={null}>
                  <TryOn image={pdp.images[0]} product={product} categories={v.cats} />
                </Suspense>
              </StoreSurface>
            )}
            {config.sections.reels && (
              <StoreSurface ink={ink}>
                <Suspense fallback={null}>
                  <ProductReels productId={product.id} />
                </Suspense>
              </StoreSurface>
            )}
            {v.sections.map((section) => (
              <StoreSurface key={section.id} ink={ink}>
                <CustomSectionNode section={section} />
              </StoreSurface>
            ))}
            {v.description && (
              <details open>
                <summary>La prenda</summary>
                <p>{v.description}</p>
              </details>
            )}
            {v.policies.map((p) => (
              <details key={p.key}>
                <summary>{p.title}</summary>
                <p>{p.body}</p>
              </details>
            ))}
            {v.cats.map((c) => (
              <Link className="ga-link" key={c} to={categoryHref(c)}>
                {c}{' '}
                <ArrowUpRight
                  aria-hidden
                  size="1em"
                  style={{ display: 'inline-block', verticalAlign: 'middle' }}
                />
              </Link>
            ))}
          </div>
        )}
      </div>
      {!quick && v.related && <Related product={product} />}
      {pinned && (
        <div className="ga-dock">
          <button className="ga-btn" disabled={primaryDisabled} onClick={primary}>
            {label}
            <span>{v.barPrice}</span>
          </button>
        </div>
      )}
    </>
  );
}
export function QuickProduct({ id, color }: { id: string; color?: string }) {
  const { product, isLoading, error, reload } = useProduct(id);
  if (isLoading) return <p role="status">Cargando prenda…</p>;
  if (error) return <button onClick={reload}>Volver a intentar</button>;
  return product ? (
    <Detail key={product.id} product={product} quick color={color} />
  ) : (
    <p>Esta prenda ya no está disponible.</p>
  );
}
export function ProductPage() {
  const { id } = useParams();
  const { product, isLoading, error, reload } = useProduct(id);
  useFirstPaintGate('tpl-product', isLoading);
  if (isLoading) return <p role="status">Cargando prenda…</p>;
  if (error) return <button onClick={reload}>Volver a intentar</button>;
  return product ? (
    <Detail key={product.id} product={product} />
  ) : (
    <section className="ga-page">
      <h1>Esta prenda ya no está disponible</h1>
      <Link to="/productos">Ver colección</Link>
    </section>
  );
}
