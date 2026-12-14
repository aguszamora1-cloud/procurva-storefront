/**
 * Atelier 2 · A4: ficha de producto (minorista; el mayorista sigue en la ficha
 * de Classic, ver TemplateApp).
 *
 * Sin lógica comercial propia. Todo sale de las mismas piezas que Atelier 1 y
 * Classic:
 *  - variantes, stock, fotos por color y agregar 1: usePdp;
 *  - escalones «Lleva N» y talle por unidad: useTplTiers (= useTierPurchase de
 *    Classic), TierPicker, TierUnits y tierStockNotice;
 *  - botón de compra: useBuy (VIS-03.A.4; decide core/pdp/buy.ts y el destino
 *    del «elegí lo que falta» se busca sólo dentro de esta ficha);
 *  - precio: PriceView (useTplPrice → getPriceInfo, priceFor, resolvePricePair);
 *  - promoción por cantidad: el mismo texto que Classic (useQtyPromoMessage); el
 *    descuento lo aplica el carrito común;
 *  - cupón, guía de talles, probador, complementarios, «Es parte de un look»,
 *    calculadora de envío, videos, reseñas y secciones personalizadas: los
 *    componentes de Classic, sin cambios, dentro de StoreSurface.
 *
 * «Comprar ahora»: lo mismo que Classic (pages/ProductDetail.tsx, handleBuyNow):
 * la acción de agregar, cerrar la bolsa y /checkout. Sólo si se puede agregar.
 *
 * Diseño de la ficha del editor (product_layout): el MISMO orden que Classic,
 * con el mismo código (lib/productLayoutPlan.ts): la columna de compra y la zona
 * «debajo del producto» siguen lo que el comercio arma en el editor, con los
 * mismos grupos, bloques fijos anclados y filas por unidad. Atelier 2 sólo
 * decide cómo se ve cada bloque.
 *
 * Valores por defecto (facts.ts): las cuotas y la promesa de envío se muestran
 * sólo si el comercio las guardó; las insignias de confianza, por ahora no. «N personas están viendo» no se muestra: Classic
 * calcula ese número a partir del id del producto, no es un dato real.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown, Ruler, Tag, Truck } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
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
import { ProductReels } from '@/components/ProductReels';
import { ProductReviews } from '@/components/ProductReviews';
import { TrustBadges } from '@/components/TrustBadges';
import { CustomSectionNode, ProductDetailCustomSlot } from '@/components/ProductDetailCustomSlot';
import type { RightAnchor } from '@/lib/productLayoutPlan';
import type { CustomSection, Product, StoreConfig } from '@/lib/types';
import { categoryHref } from '../shared/commerce';
import { PriceView } from '../shared/Price';
import { TierPicker, TierUnits } from '../shared/TierPicker';
import { belowSectionById, rightColumn, useFitsViewport, useOffscreen, usePdpView, type PdpMedia, type PdpView } from '../shared/usePdpView';
import type { CtaState, TierCtaState } from '../core/pdp/buy';
import { TemplatePdpReviews } from '../shared/ClassicExtras';
import { merchantPurchaseSteps } from '../shared/storeFacts';
import { StoreSurface, type TemplateInk } from '../shared/StoreContent';
import { Atelier2Card } from './Card';
import { Atelier2Choices } from './Choices';
import { installmentsBacked, shippingPromiseLines, trustBadgesBacked } from './facts';
import { useAtelier2Palette } from './palette';

/** Pieza de Classic con la paleta y la tipografía de Atelier 2. */
function Surface({ ink, children }: { ink: TemplateInk; children: ReactNode }) {
  return <StoreSurface ink={ink}>{children}</StoreSurface>;
}

// ── Galería ───────────────────────────────────────────────────────────────────
type Media = PdpMedia;

/**
 * Escritorio: la primera foto grande y el resto de a dos. Celular: carrusel de
 * borde a borde con deslizamiento y contador. Fotos del color elegido primero
 * (usePdp.images); los videos del producto (product_media) van al final.
 * Tocar una foto abre el visor a pantalla completa de Classic (ImageLightbox,
 * A.9), con zoom de dedos; al cerrarlo la galería queda en la foto vista.
 */
function Gallery({ images, videos, name }: { images: string[]; videos: Media[]; name: string }) {
  const items: Media[] = [...images.map((src) => ({ kind: 'image' as const, src })), ...videos];
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const first = items[0]?.src;
  // Otro color: vuelve a la primera foto (la del color elegido).
  useEffect(() => {
    track.current?.scrollTo({ left: 0 });
    setIndex(0);
  }, [first]);
  const onScroll = () => {
    const el = track.current;
    const item = el?.firstElementChild as HTMLElement | null;
    if (!el || !item || el.scrollWidth <= el.clientWidth + 4) return;
    setIndex(Math.min(items.length - 1, Math.round(el.scrollLeft / item.offsetWidth)));
  };
  if (items.length === 0)
    return (
      <div className="a2-gal a2-gal--empty">
        <p>Sin fotos</p>
      </div>
    );
  const n = items.length;
  return (
    <div className="a2-gal" data-n={Math.min(n, 4)}>
      <div className="a2-gal__t" ref={track} onScroll={onScroll} tabIndex={0} role="region" aria-label={`Fotos de ${name}`}>
        {items.map((m, i) => (
          <figure key={m.src} className="a2-gal__i">
            {m.kind === 'image' ? (
              <button type="button" className="a2-gal__z" onClick={() => setViewer(i)} aria-label={`Ampliar foto ${i + 1} de ${name}`}>
                <StoreImage
                  src={m.src}
                  alt={n > 1 ? `${name}, foto ${i + 1} de ${n}` : name}
                  transformWidth={1200}
                  width={900}
                  height={1125}
                  loading={i < 2 ? 'eager' : 'lazy'}
                />
              </button>
            ) : (
              <video src={m.src} poster={m.poster} controls playsInline preload="metadata" style={m.position ? { objectPosition: m.position } : undefined} aria-label={`Video de ${name}`} />
            )}
          </figure>
        ))}
      </div>
      {n > 1 && (
        <p className="a2-gal__n" aria-hidden="true">
          {index + 1} / {n}
        </p>
      )}
      {viewer != null && (
        <ImageLightbox
          images={images}
          alt={name}
          startIndex={viewer}
          onIndexChange={(i) => {
            // Las fotos van primero en la galería: el índice del visor es el mismo.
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

// ── Bloques de abajo ─────────────────────────────────────────────────────────
/** «También te puede gustar»: los mismos productos que Classic (useRelatedProducts), con la tarjeta de Atelier 2. */
function Related({ product }: { product: Product }) {
  const { related } = useRelatedProducts(product, 4);
  if (related.length < 2) return null;
  return (
    <section className="a2-wrap a2-sec a2-rel" aria-labelledby="a2-rel-t">
      <div className="a2-sh">
        <h2 id="a2-rel-t">También te puede gustar</h2>
      </div>
      <div className="a2-grid">
        {related.map((p) => (
          <Atelier2Card key={p.card_key ?? p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

/** Relacionados en la COLUMNA (el comercio los puso ahí): dos, como la variante de columna de Classic. */
function ColumnRelated({ product }: { product: Product }) {
  const { related } = useRelatedProducts(product, 2);
  if (related.length < 2) return null;
  return (
    <section className="a2-relc" aria-labelledby="a2-relc-t">
      <h2 id="a2-relc-t" className="a2-blk__t">
        También te puede gustar
      </h2>
      <div className="a2-relc__g">
        {related.map((p) => (
          <Atelier2Card key={p.card_key ?? p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

/**
 * Reseñas en la COLUMNA: la variante de columna de Classic, con el criterio de
 * FIN0 (TemplatePdpReviews): sólo si hay reseñas verificadas de este producto.
 */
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

/** «Así funciona tu compra»: sólo los pasos que escribió el comercio (FIN0, merchantPurchaseSteps), sin estado. */
function Steps({ steps }: { steps: StoreConfig['purchaseFlowSteps'] }) {
  if (steps.length === 0) return null;
  return (
    <section className="a2-steps" aria-labelledby="a2-steps-t">
      <h2 id="a2-steps-t" className="a2-blk__t">
        Así funciona tu compra
      </h2>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <span className="a2-steps__n" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <b>{s.name}</b>
              {s.detail && <span>{s.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Zona «debajo del producto»: el orden de BelowProductBlocks de Classic
 * (planBelowProduct). Sin diseño guardado, el orden fijo de Classic.
 */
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
        return view.related ? <Related key="related" product={product} /> : null;
      case 'purchase_flow':
        return (
          <div key="purchase_flow" className="a2-wrap a2-sec">
            <Steps steps={merchantPurchaseSteps(config)} />
          </div>
        );
      default:
        return null;
    }
  };
  const custom = (s: CustomSection, key: string) => (
    <Surface key={key} ink={ink}>
      <CustomSectionNode section={s} />
    </Surface>
  );

  // Orden de Classic (core/pdp/below.ts).
  const byId = belowSectionById(view.belowSections);
  const nodes: ReactNode[] = view.below.map((item) => (item.kind === 'custom' ? custom(byId.get(item.id) as CustomSection, item.key) : block(item.token)));
  return <div className="a2-below">{nodes}</div>;
}

// ── Ficha ─────────────────────────────────────────────────────────────────────
/** Texto de Atelier 2 para cada estado del botón (el estado lo decide core/pdp/buy.ts). */
const CTA: Record<CtaState, string> = {
  agotado: 'Agotado',
  agregar: 'Agregar a la bolsa',
  'elegir-ambos': 'Elegí color y talle',
  'elegir-color': 'Elegí un color',
  'elegir-talle': 'Elegí tu talle',
  'sin-stock': 'Sin stock',
};
const tierCtaText = (state: TierCtaState, units: number) => (state === 'agregar' ? `Agregar ${units} a la bolsa` : state === 'sin-stock' ? 'Sin stock suficiente' : 'Elegí las variantes');

function ProductView({ product }: { product: Product }) {
  const { ink, softInk } = useAtelier2Palette();
  // La lógica de la ficha es común (shared/usePdpView.tsx); acá sólo el aspecto de Atelier 2.
  const view = usePdpView(product);
  const { config, pdp, tier, purchase, notice, promo, qtyPromo, qtyMsg, badges, sections, policies, plan, cats, description, inquiry, tryOn, sizeGuide, videos, rootRef, primary, primaryDisabled, ready, buyNow, tierShown } = view;
  const [finder, setFinder] = useState(false);

  // Con N unidades de una promo por cantidad elegidas en «Elegí cómo comprar», el botón lo dice (main #62).
  const cta = view.cta === 'agregar' && pdp.units > 1 ? `Agregar ${pdp.units} a la bolsa` : CTA[view.cta];
  const tierCta = tierCtaText(view.tierCta, tier.tierUnits);

  // Barra fija del celular: aparece cuando el botón principal sale de la pantalla (mismo criterio que Classic).
  const buyRef = useRef<HTMLButtonElement>(null);
  const bar = useOffscreen(buyRef, product.id);

  // Columna fija al bajar (escritorio) sólo si entra entera en la pantalla.
  const colRef = useRef<HTMLDivElement>(null);
  const fits = useFitsViewport(colRef);

  // ── Cada bloque del editor, con el diseño de Atelier 2 (null = no hay nada que mostrar) ──
  const qtyNote = (inside: boolean) =>
    qtyPromo ? (
      <div className={inside ? 'a2-qpromo a2-qpromo--in' : 'a2-qpromo'}>
        <p>
          <Tag aria-hidden="true" />
          <span>{qtyMsg}</span>
        </p>
        {qtyPromo.show_countdown && (
          <Surface ink={ink}>
            <PromoCountdown endsAt={qtyPromo.ends_at} color={qtyPromo.badge_color} />
          </Surface>
        )}
      </div>
    ) : null;
  const choices = (colors: string[], sizes: string[]) => (
    <Atelier2Choices
      colors={colors}
      sizes={sizes}
      color={pdp.color}
      size={pdp.size}
      onColor={pdp.setColor}
      onSize={pdp.setSize}
      colorDisabled={pdp.colorDisabled}
      sizeDisabled={pdp.sizeDisabled}
    />
  );
  const block = (token: string): ReactNode => {
    switch (token) {
      // Con «Elegí cómo comprar» las cantidades ya dicen el precio y el ahorro: el
      // texto de la promo sobra (ancla de quantity_promo).
      case 'quantity_promo':
        return tierShown ? null : qtyNote(false);
      case 'colors':
        return view.showColors ? choices(pdp.colors, []) : null;
      case 'sizes':
        return view.showSizes ? choices([], pdp.sizes) : null;
      case 'size_guide':
        return sizeGuide ? (
          <div className="a2-guide">
            <button type="button" className="a2-lnk" aria-expanded={finder} aria-controls="a2-finder" onClick={() => setFinder((v) => !v)}>
              <Ruler aria-hidden="true" />
              ¿Cuál es mi talle?
              <ChevronDown aria-hidden="true" className="a2-lnk__c" />
            </button>
            {finder && (
              <div id="a2-finder" className="a2-guide__p">
                <Surface ink={softInk}>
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
          <p className="a2-promise">
            <Truck aria-hidden="true" />
            <span>
              {promise.title && <b>{promise.title}</b>}
              {promise.subtitle && <span>{promise.subtitle}</span>}
            </span>
          </p>
        ) : null;
      }
      case 'add_to_cart':
        return (
          <>
            <button type="button" ref={buyRef} className="a2-btn a2-btn--buy" onClick={primary} disabled={primaryDisabled}>
              {tier.inTierMode ? tierCta : cta}
            </button>
            <button type="button" className="a2-btn a2-btn--line" onClick={buyNow} disabled={!ready}>
              Comprar ahora
            </button>
          </>
        );
      case 'whatsapp':
        return inquiry ? (
          <a href={inquiry} target="_blank" rel="noreferrer" className="a2-btn a2-btn--line a2-btn--wa">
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
        return view.related ? <ColumnRelated product={product} /> : null;
      default:
        return null;
    }
  };
  /** Bloques fijos anclados (rightPins de Classic). «N personas viendo» no va: es un número inventado. */
  const pin = (anchor: RightAnchor, anchorVisible: boolean): ReactNode => {
    switch (anchor) {
      case 'quantity_promo':
        return tierShown ? (
          <div className="a2-blk a2-blk--tier">
            {anchorVisible && qtyPromo?.show_countdown && (
              <Surface ink={ink}>
                <PromoCountdown endsAt={qtyPromo.ends_at} color={qtyPromo.badge_color} />
              </Surface>
            )}
            <TierPicker tier={tier} prefix="a2" purchase={purchase} product={product} pdp={pdp} ink={ink} />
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
                <ShippingCalculator productId={product.id} />
              </Surface>
            )}
            {trustBadgesBacked() && (
              <Surface ink={ink}>
                <TrustBadges />
              </Surface>
            )}
          </>
        );
    }
  };
  const notes =
    notice || view.lowStock != null ? (
      <div className="a2-notes">
        {notice && (
          <p className="a2-note" role="status">
            {notice}
          </p>
        )}
        {view.lowStock != null && <p className="a2-low">{view.lowStock === 1 ? 'Queda 1 en este talle.' : `Quedan ${view.lowStock} en este talle.`}</p>}
      </div>
    ) : null;
  /** Columna de compra: reglas de buildRightColumn de Classic (shared/usePdpView.tsx), con el marcado de Atelier 2. */
  const column = rightColumn(plan, tier.perUnitOpen, {
    block,
    pin,
    notes,
    unitRows: () => (
      <>
        <p className="a2-blk__t">Elegí cada unidad</p>
        <TierUnits tier={tier} pdp={pdp} prefix="a2" Choices={Atelier2Choices} />
      </>
    ),
    group: (step, content, key) =>
      step.group === 'variant' ? (
        <div key={key} className="a2-blk a2-blk--pick" data-block={step.tokens.join(' ')} data-next={tier.tierIssue?.kind === 'unit' ? tier.tierIssue.unit : undefined}>
          {content}
        </div>
      ) : (
        <div key={key} className="a2-blk a2-blk--cta" data-block={step.tokens.join(' ')}>
          {content}
        </div>
      ),
    step: (token, content, kind, key) =>
      kind === 'block' ? (
        <div key={key} className="a2-step" data-block={token}>
          {content}
        </div>
      ) : (
        <div key={key} className="a2-step" data-pin={token}>
          {content}
        </div>
      ),
  });

  const { barPrice, barDetail } = view;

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

      <div ref={rootRef} className="a2-wrap a2-pdp">
        <div className="a2-pdp__g">
          <Gallery images={pdp.images} videos={videos} name={product.name} />
          <Surface ink={ink}>
            <ProductDetailCustomSlot sections={sections} slot="below_gallery" />
          </Surface>
        </div>

        <div className="a2-pdp__i" ref={colRef} data-sticky={fits || undefined}>
          <div className="a2-buy">
            <div className="a2-buy__h">
              <nav className="a2-crumbs" aria-label="Ruta">
                <Link to="/">Inicio</Link>
                <span aria-hidden="true">/</span>
                {cats[0] ? <Link to={categoryHref(cats[0])}>{cats[0]}</Link> : <Link to="/productos">Productos</Link>}
              </nav>
              {badges.length > 0 && (
                <ul className="a2-flags" aria-label="Destacados">
                  {badges.map((b) => (
                    <li key={b.key}>{b.label}</li>
                  ))}
                </ul>
              )}
              <h1>{product.name}</h1>
              {product.brand && <p className="a2-buy__brand">{product.brand}</p>}
              <Surface ink={ink}>
                <RatingLine productId={product.id} variant="detail" />
              </Surface>
            </div>

            <div className="a2-pp-wrap">
              {promo?.show_countdown && (
                <Surface ink={ink}>
                  <PromoCountdown endsAt={promo.ends_at} color={promo.badge_color} />
                </Surface>
              )}
              <PriceView product={product} cls="a2-pp" color={pdp.color} size={pdp.size} showInstallments={installmentsBacked(config)} />
              <Surface ink={ink}>
                <CouponPdpLine product={product} color={pdp.color} size={pdp.size} units={purchase.activeUnits} tierTotals={purchase.activeTierTotals} />
              </Surface>
            </div>

            {column}

            <Surface ink={ink}>
              <ProductDetailCustomSlot sections={sections} slot="above_description" />
            </Surface>
            {(description || policies.length > 0) && (
              <div className="a2-pdacc">
                {description && (
                  <details className="a2-acc" open>
                    <summary>
                      Descripción
                      <ChevronDown aria-hidden="true" />
                    </summary>
                    <p>{description}</p>
                  </details>
                )}
                {policies.map((p) => (
                  <details key={p.key} className="a2-acc">
                    <summary>
                      {p.title}
                      <ChevronDown aria-hidden="true" />
                    </summary>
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
      </div>

      <BelowZone product={product} view={view} ink={ink} />

      <div className="a2-bar" data-on={bar || undefined} aria-hidden={!bar || undefined}>
        <div className="a2-bar__t">
          <b>{barPrice}</b>
          <span>{barDetail}</span>
        </div>
        <button type="button" className="a2-btn" onClick={primary} disabled={primaryDisabled} tabIndex={bar ? undefined : -1}>
          {pdp.soldOut ? 'Agotado' : tier.inTierMode ? (tier.tierValid ? `Agregar ${tier.tierUnits}` : 'Elegir') : pdp.canAdd ? 'Agregar' : pdp.missing ? 'Elegir' : 'Sin stock'}
        </button>
      </div>

    </>
  );
}

export function Atelier2Product() {
  const { id } = useParams<{ id: string }>();
  const { product, isLoading } = useProduct(id);
  const config = useStore();
  useFirstPaintGate('tpl-product', isLoading);
  if (isLoading)
    return (
      <div className="a2-wrap a2-pdp" aria-busy="true" aria-label="Cargando producto">
        <div className="a2-pdp__g">
          <span className="a2-sk__img a2-sk__img--pdp" />
        </div>
        <div className="a2-pdp__i">
          <span className="a2-sk__l" />
          <span className="a2-sk__l a2-sk__l--t" />
          <span className="a2-sk__l a2-sk__l--s" />
          <span className="a2-sk__b" />
        </div>
      </div>
    );
  if (!product)
    return (
      <section className="a2-wrap a2-empty a2-empty--page">
        <Seo title={`Producto no disponible · ${config.name}`} slug={config.slug} noindex />
        <h1>Este producto ya no está disponible</h1>
        <Link to="/productos" className="a2-btn a2-btn--line">
          Ver todos los productos
        </Link>
      </section>
    );
  return <ProductView key={product.id} product={product} />;
}
