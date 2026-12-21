import { useMountedSurface } from '@/design/mounted';
import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { WholesalePricingProvider } from '@/context/WholesalePricingContext';
import { PromotionsProvider } from '@/context/PromotionsContext';
import { CombosProvider } from '@/context/CombosContext';
import { CategoryTiersProvider } from '@/context/CategoryTiersContext';
import { CartProvider } from '@/context/CartContext';
import { CouponProvider } from '@/context/CouponContext';
import { CartCashRecoveryProvider } from '@/context/CartCashRecovery';
import { FirstPaintProvider, RouteGate, useFirstPaintGate } from '@/context/FirstPaintContext';
import { ScrollToTop } from '@/components/ScrollToTop';
import { ContrastScope } from '@/components/ContrastScope';
import { LoadingScreen } from '@/components/LoadingScreen';
import { Analytics } from '@/components/Analytics';
import { MetaPixelPageView } from '@/components/MetaPixelPageView';
import { StorefrontAnalytics } from '@/components/StorefrontAnalytics';
import { CapaPrivacidad } from '@/components/legal/CapaPrivacidad';
import { PieLegalRespaldo } from '@/components/legal/PieLegal';
import { rutasLegales } from '@/components/legal/rutasLegales';
import { PreviewBanner } from '@/components/PreviewBanner';
import { useStoreType } from '@/context/StoreProvider';
import { abrirPreferenciasPrivacidad } from '@/lib/clarity/avisoPrivacidad';
import type { Recipe } from '../shared/recipe';
import { PrivacyAvailableContext, usePrivacyPreferences } from '../shared/usePrivacy';
import { useRecipeFonts } from './useRecipeFonts';
import '../shared/shared.css';
import './host.css';

/**
 * Host de recetas (VIS-03.A.7b). Sólo desarrollo: nada de la tienda lo importa
 * y no entra a ningún build de producción (lo monta dev/recipe, con su propio
 * servidor de Vite).
 *
 * Monta una plantilla con los MISMOS proveedores de datos que Classic y que
 * TemplateApp (carrito, cupones, precios mayoristas, promociones, escalones,
 * recuperación de efectivo), y agrega lo que a TemplateApp le faltaba para
 * igualar a Classic:
 *
 *  - Privacidad: la capa común de LEG B0 (<CapaPrivacidad />: el cargador de
 *    Clarity y el aviso, o el gestor de consentimiento de B2 si el servidor lo
 *    habilitó), la misma que montan Classic y TemplateApp, una vez, dentro del
 *    router y del carrito. También las rutas legales de LEG B1 y la pieza legal
 *    de respaldo, como en TemplateApp. Quién carga Clarity, con qué
 *    consentimiento y en qué rutas lo sigue decidiendo lib/clarity: el host no
 *    agrega ni quita condiciones. «Preferencias de privacidad» la ofrece el pie de
 *    la plantilla o, si la receta lo pide, el host. Las plantillas no leen nada de
 *    Clarity: si este host tiene aviso lo dice quien monta el host
 *    (`privacyAvailable`, obligatorio), con la misma condición que usa el pie de
 *    Classic.
 *  - Banner de vista previa del onboarding (?preview=1): el de Classic.
 *  - Fuentes: preconnect antes de la hoja (useRecipeFonts).
 *  - Primer pintado: si la receta lo declara, el contenido de la ruta se retiene
 *    como en Classic (RouteGate).
 *
 * La analítica es la de Classic, una sola vez, y no se monta en la vista previa
 * de desarrollo (`devPreview`), igual que en TemplateApp. El checkout, sus
 * resultados, la página de una promo, la reseña y las páginas de texto son las
 * páginas de Classic: ninguna lógica comercial se duplica.
 */
const ClassicCustomPage = lazy(() => import('@/pages/CustomPage').then((m) => ({ default: m.CustomPage })));
const ClassicProductDetail = lazy(() => import('@/pages/ProductDetail').then((m) => ({ default: m.ProductDetail })));
const ClassicCheckout = lazy(() => import('@/pages/Checkout').then((m) => ({ default: m.Checkout })));
const ClassicCheckoutSuccess = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutSuccess })));
const ClassicCheckoutFailure = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutFailure })));
const ClassicCheckoutPending = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutPending })));
const ClassicPromoPage = lazy(() => import('@/pages/PromoPage').then((m) => ({ default: m.PromoPage })));
const ClassicComboPage = lazy(() => import('@/pages/ComboPage').then((m) => ({ default: m.ComboPage })));
const ClassicResena = lazy(() => import('@/pages/Resena').then((m) => ({ default: m.Resena })));

/** Página de Classic dentro de la plantilla; mismas reglas que en TemplateApp. */
function ClassicSurface({ children, contrast = false, pay = false }: { children: ReactNode; contrast?: boolean; pay?: boolean }) {
  return <div className={pay ? 'tpl-classic-surface tpl-classic-surface--pay' : 'tpl-classic-surface'}>{contrast ? <ContrastScope>{children}</ContrastScope> : children}</div>;
}

/** Mientras baja el código de la página, la ruta sigue retenida (como PageFallback de Classic). */
function RetainedFallback() {
  useFirstPaintGate('route-chunk', true);
  return <div className="tpl-route-wait" aria-busy="true" />;
}

/** Enlace mínimo del host, para las recetas cuyo pie no ofrece las preferencias. */
function HostPrivacyLink() {
  const privacy = usePrivacyPreferences();
  if (!privacy) return null;
  return (
    <div className="tpl-host-privacy">
      <button type="button" onClick={abrirPreferenciasPrivacidad}>
        {privacy.label}
      </button>
    </div>
  );
}

function RecipeRoutes({ recipe }: { recipe: Recipe }) {
  useRecipeFonts(recipe.fonts);
  useMountedSurface(recipe.id);
  const isWholesale = useStoreType() === 'wholesale';
  const { Shell, Home, Catalog, Product, Cart, Notice } = recipe.kit;
  const retained = recipe.paint === 'retenido';
  useEffect(() => {
    document.documentElement.dataset.tplPreview = recipe.id;
    return () => {
      delete document.documentElement.dataset.tplPreview;
    };
  }, [recipe.id]);
  const routes = (
    <Suspense fallback={retained ? <RetainedFallback /> : <div className="tpl-route-wait" aria-busy="true" />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/productos" element={<Catalog />} />
        <Route path="/categorias" element={<Catalog />} />
        <Route path="/categoria/:name" element={<Catalog />} />
        {/* Mayorista: curvas, packs y escalones viven en la ficha de Classic. */}
        <Route path="/producto/:id" element={
            isWholesale ? (
              <ClassicSurface contrast>
                <ClassicProductDetail />
              </ClassicSurface>
            ) : (
              <Product />
            )
          } />
        <Route path="/carrito" element={<Cart />} />
        <Route path="/pagina/:slug" element={<ClassicCustomPage />} />
        <Route path="/promo/:slug" element={<ClassicSurface contrast><ClassicPromoPage /></ClassicSurface>} />
        <Route path="/combo/:slug" element={<ClassicSurface contrast><ClassicComboPage /></ClassicSurface>} />
        <Route path="/checkout" element={<ClassicSurface pay><ClassicCheckout /></ClassicSurface>} />
        <Route path="/checkout/success" element={<ClassicSurface pay><ClassicCheckoutSuccess /></ClassicSurface>} />
        <Route path="/checkout/failure" element={<ClassicSurface pay><ClassicCheckoutFailure /></ClassicSurface>} />
        <Route path="/checkout/pending" element={<ClassicSurface pay><ClassicCheckoutPending /></ClassicSurface>} />
        <Route path="/resena/:token" element={<ClassicSurface><ClassicResena /></ClassicSurface>} />
        {/* LEG B1: las mismas páginas legales que Classic, sobre su superficie (igual que TemplateApp). */}
        {rutasLegales((pagina) => <ClassicSurface>{pagina}</ClassicSurface>)}
        <Route
          path="*"
          element={
            <Notice title="No encontramos esta página">
              <p>
                <Link to="/">Ir al inicio</Link>
              </p>
            </Notice>
          }
        />
      </Routes>
    </Suspense>
  );
  return (
    <>
      <PreviewBanner />
      <Shell>{retained ? <RouteGate>{routes}</RouteGate> : routes}</Shell>
      {recipe.privacy === 'host' && <HostPrivacyLink />}
    </>
  );
}

export interface RecipeAppProps {
  recipe: Recipe;
  /**
   * ¿Este host tiene aviso de privacidad? Obligatorio: lo entrega quien monta,
   * con `useClarityDisponible()` (la condición del pie de Classic). De esto depende
   * que se ofrezca «Preferencias de privacidad».
   */
  privacyAvailable: boolean;
  /** Vista previa de desarrollo: no monta analítica (mira una tienda real). */
  devPreview?: boolean;
  /** Herramientas de desarrollo que quien monta quiera sumar (el selector de plantillas); el host no conoce ninguna. */
  devTools?: ReactNode;
}

export function RecipeApp({ recipe, privacyAvailable, devPreview = false, devTools = null }: RecipeAppProps) {
  return (
    <PrivacyAvailableContext.Provider value={privacyAvailable}>
    <CartProvider>
      <CouponProvider>
        <WholesalePricingProvider>
          <PromotionsProvider>
           <CombosProvider>
            <CategoryTiersProvider>
              <CartCashRecoveryProvider>
                <BrowserRouter>
                  <FirstPaintProvider>
                    <ScrollToTop />
                    {!devPreview && (
                      <>
                        <Analytics />
                        <MetaPixelPageView />
                        <StorefrontAnalytics />
                      </>
                    )}
                    <Suspense fallback={<LoadingScreen />}>
                      <RecipeRoutes recipe={recipe} />
                    </Suspense>
                    {/* LEG B0: capa de privacidad común (cargador de Clarity + aviso, o el gestor
                        de B2), la misma de Classic y TemplateApp; fuera de los hosts habilitados
                        no renderiza nada. Y la pieza legal del pie si la plantilla no la montó. */}
                    <CapaPrivacidad />
                    <PieLegalRespaldo />
                    {devTools}
                  </FirstPaintProvider>
                </BrowserRouter>
              </CartCashRecoveryProvider>
            </CategoryTiersProvider>
           </CombosProvider>
          </PromotionsProvider>
        </WholesalePricingProvider>
      </CouponProvider>
    </CartProvider>
    </PrivacyAvailableContext.Provider>
  );
}
