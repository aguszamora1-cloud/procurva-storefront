/**
 * Mostrador · ficha de producto (minorista; el mayorista sigue en la ficha de
 * Classic, ver RecipeApp).
 *
 * Sin lógica comercial propia: la ficha común (shared/usePdpView) da variantes,
 * stock, fotos por color, escalones «Lleva N», el botón de compra y su estado
 * (core/pdp/buy), el diseño de la ficha del editor (mismo orden que Classic) y los
 * datos que se muestran. Precio con PriceView; cupón, guía de talles, probador,
 * complementarios, calculadora de envío, videos, reseñas y secciones
 * personalizadas son los componentes de Classic dentro de StoreSurface.
 *
 * Presentación (maqueta V2 final): galería de dos columnas en escritorio y carrusel
 * con contador en celular; columna de compra fija al bajar si entra entera; precio
 * de 24 px (22 en celular); colores con su foto; talles en grilla; barra fija abajo
 * en celular cuando el botón sale de la pantalla.
 *
 * Cuotas y promesa de envío: sólo si el comercio las guardó (core/facts). Insignias
 * de confianza: no (mismo criterio que Atelier 2). «N personas viendo»: no (Classic
 * lo calcula con el id del producto, no es un dato real).
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useStore } from '@/context/StoreProvider';
import { useProduct } from '@/hooks/useProduct';
import { useRelatedProducts } from '@/hooks/useRelatedProducts';
import { useProductReviews } from '@/hooks/useProductReviews';
import { Seo } from '@/components/Seo';
import { StoreImage } from '@/components/StoreImage';
import { ImageLightbox } from '@/components/ImageLightbox';
import { ProductJsonLd } from '@/components/ProductJsonLd';
import { RatingLine } from '@/components/RatingLine';
import { PromoCountdown } from '@/components/PromoCountdown';
import { CouponPdpLine } from '@/components/CouponPdpLine';
import { SizeFinder } from '@/components/SizeFinder';
import { VirtualTryOn, mapFashnCategory } from '@/components/VirtualTryOn';
import { ComplementaryBlock } from '@/components/ComplementaryBlock';
import { OutfitForProductBlock } from '@/components/OutfitForProductBlock';
import { ShippingCalculator } from '@/components/ShippingCalculator';
import { MostradorTrust } from './Trust';
import { ProductReels } from '@/components/ProductReels';
import { ProductReviews } from '@/components/ProductReviews';
import { CustomSectionNode, ProductDetailCustomSlot } from '@/components/ProductDetailCustomSlot';
import type { RightAnchor } from '@/lib/productLayoutPlan';
import type { CustomSection, Product, StoreConfig } from '@/lib/types';
import { installmentsBacked, shippingPromiseLines } from '../core/facts/facts';
import type { CtaState, TierCtaState } from '../core/pdp/buy';
import { categoryHref } from '../shared/commerce';
import { PriceView } from '../shared/Price';
import { TierPicker, TierUnits } from '../shared/TierPicker';
import { TemplatePdpReviews } from '../shared/ClassicExtras';
import { merchantPurchaseSteps } from '../shared/storeFacts';
import { StoreSurface, type TemplateInk } from '../shared/StoreContent';
import { belowSectionById, rightColumn, useFitsViewport, useOffscreen, usePdpView, type PdpMedia, type PdpView } from '../shared/usePdpView';
import { MostradorCard } from './Card';
import { choicesFor, colorPhotos } from './Choices';
import { useMostradorPalette } from './palette';
import { MIN_DENSITY } from '../core/media/fit';

function Surface({ ink, children }: { ink: TemplateInk; children: ReactNode }) {
  return <StoreSurface ink={ink}>{children}</StoreSurface>;
}

/**
 * Galería según la cantidad REAL de fotos (escritorio; en celular siempre carrusel con contador):
 *   1: una sola foto, a la par de la columna de compra (la ficha se centra; sin hueco al medio).
 *      Si la foto es chica, la columna no pasa de su ancho real.
 *   2 o 4+: dos columnas (4:5).
 *   3: una grande y dos chicas apiladas al lado.
 * Tocar una foto abre el visor de Classic.
 */
function Gallery({ images, videos, name }: { images: string[]; videos: PdpMedia[]; name: string }) {
  const items: PdpMedia[] = [...images.map((src) => ({ kind: 'image' as const, src })), ...videos];
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [oneWidth, setOneWidth] = useState<number | null>(null);
  const first = items[0]?.src;
  useEffect(() => {
    track.current?.scrollTo({ left: 0 });
    setIndex(0);
  }, [first]);
  const onScroll = () => {
    const el = track.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    setIndex(Math.min(items.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
  };
  if (items.length === 0)
    return (
      <div className="ms-gal ms-gal--empty">
        <p>Sin fotos</p>
      </div>
    );
  const n = items.length;
  // Una sola foto chica: la columna se ajusta a su ancho real (no se agranda más de lo que tolera MIN_DENSITY).
  const onOne = (e: SyntheticEvent<HTMLImageElement>) => {
    const w = e.currentTarget.naturalWidth;
    if (n === 1 && w > 0) setOneWidth(w);
  };
  return (
    <div className="ms-gal" data-n={n >= 4 ? 'm' : n} style={oneWidth ? ({ '--ms-nat-w': `${Math.round(oneWidth / MIN_DENSITY)}px` } as CSSProperties) : undefined}>
      <div className="ms-gal__t" data-one={n === 1 || undefined} ref={track} onScroll={onScroll} tabIndex={0} role="region" aria-label={`Fotos de ${name}`}>
        {items.map((m, i) => (
          <figure key={m.src} className="ms-gal__i">
            {m.kind === 'image' ? (
              <button type="button" onClick={() => setViewer(i)} aria-label={`Ampliar foto ${i + 1} de ${name}`}>
                <StoreImage src={m.src} alt={n > 1 ? `${name}, foto ${i + 1} de ${n}` : name} transformWidth={1000} width={800} height={1000} loading={i < 2 ? 'eager' : 'lazy'} onLoad={i === 0 ? onOne : undefined} />
              </button>
            ) : (
              <video src={m.src} poster={m.poster} controls playsInline preload="metadata" style={m.position ? { objectPosition: m.position } : undefined} aria-label={`Video de ${name}`} />
            )}
          </figure>
        ))}
      </div>
      {n > 1 && (
        <p className="ms-gal__n" aria-hidden="true">
          {index + 1} / {n}
        </p>
      )}
      {viewer != null && (
        <ImageLightbox
          images={images}
          alt={name}
          startIndex={viewer}
          onIndexChange={(i) => {
            const el = track.current;
            const item = el?.children[i] as HTMLElement | undefined;
            if (el && item && el.scrollWidth > el.clientWidth + 4) el.scrollTo({ left: item.offsetLeft - (el.children[0] as HTMLElement).offsetLeft });
            setIndex(i);
          }}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}

/** «También te puede gustar»: los mismos productos que Classic (useRelatedProducts). */
function Related({ product, n, column }: { product: Product; n: number; column?: boolean }) {
  const { related } = useRelatedProducts(product, n);
  if (related.length < 2) return null;
  return (
    <section className={column ? 'ms-relc' : 'ms-wrap ms-sec'} aria-labelledby={column ? 'ms-relc-t' : 'ms-rel-t'}>
      <div className="ms-sh">
        <h2 id={column ? 'ms-relc-t' : 'ms-rel-t'}>También te puede gustar</h2>
      </div>
      <div className={column ? 'ms-relc__g' : 'ms-grid'}>
        {related.map((p) => (
          <MostradorCard key={p.card_key ?? p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

/** Reseñas en la columna: sólo si hay reseñas verificadas de este producto (criterio de FIN0). */
function ColumnReviews({ product, ink }: { product: Product; ink: TemplateInk }) {
  const config = useStore();
  const allowed = config.isPro && config.sections.productReviews;
  const { reviews } = useProductReviews(allowed ? product.id : undefined);
  if (!allowed || reviews.length === 0) return null;
  return (
    <Surface ink={ink}>
      <ProductReviews productId={product.id} variant="column" display={config.reviewsDisplayMode ?? undefined} />
    </Surface>
  );
}

/** «Cómo comprar»: sólo los pasos que escribió el comercio (merchantPurchaseSteps). */
function Steps({ steps }: { steps: StoreConfig['purchaseFlowSteps'] }) {
  if (steps.length === 0) return null;
  return (
    <section className="ms-steps" aria-labelledby="ms-steps-t">
      <h2 id="ms-steps-t">Cómo comprar</h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <b>{s.name}</b>
            {s.detail && <span>{s.detail}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Zona «debajo del producto»: el orden de Classic (core/pdp/below.ts). */
function BelowZone({ product, view, ink }: { product: Product; view: PdpView; ink: TemplateInk }) {
  const config = useStore();
  const block = (token: string): ReactNode => {
    switch (token) {
      case 'reels':
        return (
          <Surface key="reels" ink={ink}>
            <ProductReels productId={product.id} />
          </Surface>
        );
      case 'reviews':
        return <TemplatePdpReviews key="reviews" ink={ink} product={product} />;
      case 'related':
        return view.related ? <Related key="related" product={product} n={4} /> : null;
      case 'purchase_flow':
        return (
          <div key="purchase_flow" className="ms-wrap ms-sec">
            <Steps steps={merchantPurchaseSteps(config)} />
          </div>
        );
      default:
        return null;
    }
  };
  const byId = belowSectionById(view.belowSections);
  return (
    <div className="ms-below">
      {view.below.map((item) =>
        item.kind === 'custom' ? (
          <Surface key={item.key} ink={ink}>
            <CustomSectionNode section={byId.get(item.id) as CustomSection} />
          </Surface>
        ) : (
          block(item.token)
        ),
      )}
    </div>
  );
}

/** Texto de Mostrador para cada estado del botón (el estado lo decide core/pdp/buy.ts). */
const CTA: Record<CtaState, string> = {
  agotado: 'Sin stock',
  agregar: 'Agregar a la bolsa',
  'elegir-ambos': 'Elegí color y talle',
  'elegir-color': 'Elegí un color',
  'elegir-talle': 'Elegí un talle',
  'sin-stock': 'Sin stock en este color',
};
const tierCtaText = (state: TierCtaState, units: number) => (state === 'agregar' ? `Agregar ${units} a la bolsa` : state === 'sin-stock' ? 'Sin stock suficiente' : 'Elegí las variantes');

function ProductView({ product }: { product: Product }) {
  const { ink } = useMostradorPalette();
  const view = usePdpView(product);
  const { config, pdp, tier, purchase, notice, promo, qtyPromo, qtyMsg, badges, sections, policies, plan, cats, description, inquiry, tryOn, sizeGuide, videos, rootRef, primary, primaryDisabled, ready, buyNow, tierShown } = view;
  const [finder, setFinder] = useState(false);
  const photos = useMemo(() => colorPhotos(product), [product]);
  const Choices = useMemo(() => choicesFor(photos), [photos]);

  const buyRef = useRef<HTMLButtonElement>(null);
  const bar = useOffscreen(buyRef, product.id);
  const colRef = useRef<HTMLDivElement>(null);
  const fits = useFitsViewport(colRef);
  // Con N unidades de una promo por cantidad elegidas en «Elegí cómo comprar», el botón lo dice (como Classic y Atelier 2).
  const cta = tier.inTierMode ? tierCtaText(view.tierCta, tier.tierUnits) : view.cta === 'agregar' && pdp.units > 1 ? `Agregar ${pdp.units} a la bolsa` : CTA[view.cta];

  const qtyNote = qtyPromo ? (
    <div className="ms-qpromo">
      <p>{qtyMsg}</p>
      {qtyPromo.show_countdown && (
        <Surface ink={ink}>
          <PromoCountdown endsAt={qtyPromo.ends_at} color={qtyPromo.badge_color} />
        </Surface>
      )}
    </div>
  ) : null;
  const choices = (colors: string[], sizes: string[]) => (
    <Choices colors={colors} sizes={sizes} color={pdp.color} size={pdp.size} onColor={pdp.setColor} onSize={pdp.setSize} colorDisabled={pdp.colorDisabled} sizeDisabled={pdp.sizeDisabled} />
  );

  const block = (token: string): ReactNode => {
    switch (token) {
      case 'quantity_promo':
        return tierShown ? null : qtyNote;
      case 'colors':
        return view.showColors ? choices(pdp.colors, []) : null;
      case 'sizes':
        return view.showSizes ? choices([], pdp.sizes) : null;
      case 'size_guide':
        return sizeGuide ? (
          <div className="ms-guide">
            <button type="button" className="ms-link" aria-expanded={finder} aria-controls="ms-finder" onClick={() => setFinder((v) => !v)}>
              ¿Cuál es mi talle?
            </button>
            {finder && (
              <div id="ms-finder" className="ms-guide__p">
                <Surface ink={ink}>
                  <SizeFinder
                    sizes={pdp.allSizes}
                    onSelect={(s) => {
                      pdp.setSize(s);
                      if (tier.perUnitOpen) tier.setAllUnitSizes(s);
                    }}
                  />
                </Surface>
              </div>
            )}
          </div>
        ) : null;
      case 'shipping_promise': {
        const promise = shippingPromiseLines(config);
        return promise ? (
          <p className="ms-promise">
            {promise.title && <b>{promise.title}</b>}
            {promise.subtitle && <span>{promise.subtitle}</span>}
          </p>
        ) : null;
      }
      case 'add_to_cart':
        return (
          <div className="ms-cta">
            <button type="button" ref={buyRef} className="ms-btn" data-wait={(!tier.inTierMode && view.cta.startsWith('elegir')) || undefined} onClick={primary} disabled={primaryDisabled}>
              {cta}
            </button>
            <button type="button" className="ms-btn ms-btn--line" onClick={buyNow} disabled={!ready}>
              Comprar ahora
            </button>
          </div>
        );
      case 'whatsapp':
        return inquiry ? (
          <a href={inquiry} target="_blank" rel="noreferrer" className="ms-btn ms-btn--line">
            Consultar por WhatsApp
          </a>
        ) : null;
      case 'virtual_try':
        return tryOn ? (
          <Surface ink={ink}>
            <VirtualTryOn
              garmentImageUrl={pdp.images[0]}
              garmentName={product.name}
              garmentCategory={mapFashnCategory(cats)}
              storeSlug={config.slug}
              productId={product.id}
              companyId={config.companyId as string}
            />
          </Surface>
        ) : null;
      case 'upsells':
        return (
          <Surface ink={ink}>
            <ComplementaryBlock contexto="ficha" product={product} preferredSize={pdp.size} />
          </Surface>
        );
      case 'purchase_flow':
        return <Steps steps={merchantPurchaseSteps(config)} />;
      case 'reels':
        return (
          <Surface ink={ink}>
            <ProductReels productId={product.id} variant="column" />
          </Surface>
        );
      case 'reviews':
        return <ColumnReviews product={product} ink={ink} />;
      case 'related':
        return view.related ? <Related product={product} n={2} column /> : null;
      default:
        return null;
    }
  };
  /** Bloques fijos anclados (rightPins de Classic), sin «N personas viendo». Insignias: debajo del envío, como Classic. */
  const pin = (anchor: RightAnchor, anchorVisible: boolean): ReactNode => {
    switch (anchor) {
      case 'quantity_promo':
        return tierShown ? (
          <div className="ms-tierb">
            {/* Las opciones ya dicen precio y ahorro: del texto de la promo queda sólo la cuenta regresiva (como Atelier 2). */}
            {anchorVisible && qtyPromo?.show_countdown && (
              <Surface ink={ink}>
                <PromoCountdown endsAt={qtyPromo.ends_at} color={qtyPromo.badge_color} />
              </Surface>
            )}
            <TierPicker tier={tier} prefix="ms" purchase={purchase} product={product} pdp={pdp} ink={ink} />
          </div>
        ) : null;
      case 'shipping_promise':
        return null;
      case 'upsells':
        return (
          <>
            {config.complementaryBlock.mostrarOutfit && (
              <Surface ink={ink}>
                <OutfitForProductBlock product={product} />
              </Surface>
            )}
            <Surface ink={ink}>
              <ProductDetailCustomSlot sections={sections} slot="right_column" variant="column" />
            </Surface>
            {config.showShippingCalculator !== false && (
              <Surface ink={ink}>
                <div className="ms-ship">
                  <ShippingCalculator productId={product.id} />
                </div>
              </Surface>
            )}
            {config.sections.trustBadges && <MostradorTrust variant="list" />}
          </>
        );
    }
  };
  const notes =
    notice || view.lowStock != null ? (
      <div className="ms-notes">
        {notice && (
          <p className="ms-note" role="status">
            {notice}
          </p>
        )}
        {view.lowStock != null && <p className="ms-low">{view.lowStock === 1 ? 'Queda 1 en este talle.' : `Quedan ${view.lowStock} en este talle.`}</p>}
      </div>
    ) : null;
  const column = rightColumn(plan, tier.perUnitOpen, {
    block,
    pin,
    notes,
    unitRows: () => (
      <>
        <p className="ms-pick__l">Elegí cada unidad</p>
        <TierUnits tier={tier} pdp={pdp} prefix="ms" Choices={Choices} />
      </>
    ),
    group: (step, content, key) => (
      <div key={key} className={step.group === 'variant' ? 'ms-blk ms-blk--pick' : 'ms-blk'} data-block={step.tokens.join(' ')} data-next={step.group === 'variant' && tier.tierIssue?.kind === 'unit' ? tier.tierIssue.unit : undefined}>
        {content}
      </div>
    ),
    step: (token, content, kind, key) => (
      <div key={key} className="ms-step" {...(kind === 'block' ? { 'data-block': token } : { 'data-pin': token })}>
        {content}
      </div>
    ),
  });

  const barLabel = pdp.soldOut ? 'Sin stock' : tier.inTierMode ? (tier.tierValid ? `Agregar ${tier.tierUnits}` : 'Elegir') : pdp.canAdd ? 'Agregar a la bolsa' : pdp.missing === 'talle' ? 'Elegí un talle' : pdp.missing ? 'Elegir' : 'Sin stock';

  return (
    <>
      <Seo
        title={`${product.name} · ${config.name}`}
        description={description || config.metaDescription || config.name}
        image={pdp.images[0] || config.ogImageUrl}
        type="product"
        slug={config.slug}
        siteName={config.name}
        path={`/producto/${product.id}`}
      />
      <ProductJsonLd product={product} images={pdp.images} />

      <div ref={rootRef} className="ms-pdp" data-media={pdp.images.length + videos.length === 1 ? 'one' : undefined}>
        <nav className="ms-crumbs ms-pdp__crumbs" aria-label="Ruta">
          <Link to="/">Inicio</Link> / {cats[0] ? <Link to={categoryHref(cats[0])}>{cats[0]}</Link> : <Link to="/productos">Productos</Link>}
        </nav>
        <div className="ms-pdp__g">
          <Gallery images={pdp.images} videos={videos} name={product.name} />
          <Surface ink={ink}>
            <ProductDetailCustomSlot sections={sections} slot="below_gallery" />
          </Surface>
        </div>

        <div className="ms-buy" ref={colRef} data-sticky={fits || undefined}>
          {badges.length > 0 && (
            <ul className="ms-flags" aria-label="Destacados">
              {badges.map((b) => (
                <li key={b.key} className="ms-tag">
                  {b.label}
                </li>
              ))}
            </ul>
          )}
          <h1>{product.name}</h1>
          {product.brand && <p className="ms-buy__brand">{product.brand}</p>}
          <Surface ink={ink}>
            <RatingLine productId={product.id} variant="detail" />
          </Surface>
          {promo?.show_countdown && (
            <Surface ink={ink}>
              <PromoCountdown endsAt={promo.ends_at} color={promo.badge_color} />
            </Surface>
          )}
          <PriceView product={product} cls="ms-pp" color={pdp.color} size={pdp.size} showInstallments={installmentsBacked(config)} />
          <Surface ink={ink}>
            <CouponPdpLine product={product} color={pdp.color} size={pdp.size} units={purchase.activeUnits} tierTotals={purchase.activeTierTotals} />
          </Surface>

          {column}

          <Surface ink={ink}>
            <ProductDetailCustomSlot sections={sections} slot="above_description" />
          </Surface>
          {(description || policies.length > 0) && (
            <div className="ms-acc-g">
              {description && (
                <details className="ms-acc" open>
                  <summary>Descripción</summary>
                  <p>{description}</p>
                </details>
              )}
              {policies.map((p) => (
                <details key={p.key} className="ms-acc">
                  <summary>{p.title}</summary>
                  <p>{p.body}</p>
                </details>
              ))}
            </div>
          )}
          <Surface ink={ink}>
            <ProductDetailCustomSlot sections={sections} slot="below_description" />
          </Surface>
        </div>
      </div>

      <BelowZone product={product} view={view} ink={ink} />

      <div className="ms-fixed" data-on={bar || undefined} aria-hidden={!bar || undefined}>
        <div className="ms-fixed__t">
          <b>{view.barPrice}</b>
          <span>{view.barDetail}</span>
        </div>
        <button type="button" className="ms-btn" onClick={primary} disabled={primaryDisabled} tabIndex={bar ? undefined : -1}>
          {barLabel}
        </button>
      </div>
    </>
  );
}

export function MostradorProduct() {
  const { id } = useParams<{ id: string }>();
  const { product, isLoading } = useProduct(id);
  const config = useStore();
  useFirstPaintGate('tpl-product', isLoading);
  if (isLoading)
    return (
      <div className="ms-pdp" aria-busy="true" aria-label="Cargando producto">
        <div className="ms-pdp__g">
          <span className="ms-sk__img ms-sk__img--pdp" />
        </div>
        <div className="ms-buy">
          <span className="ms-sk__l" />
          <span className="ms-sk__l ms-sk__l--s" />
        </div>
      </div>
    );
  if (!product)
    return (
      <section className="ms-wrap ms-empty ms-empty--page">
        <Seo title={`Producto no disponible · ${config.name}`} slug={config.slug} noindex />
        <h1>Este producto ya no está disponible</h1>
        <Link to="/productos" className="ms-btn ms-btn--auto">
          Ver todos los productos
        </Link>
      </section>
    );
  return <ProductView key={product.id} product={product} />;
}
