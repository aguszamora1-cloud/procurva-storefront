import { useMountedSurface } from '@/design/mounted';
import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { StoreProvider, useStore, useStoreStatus, useStoreType } from '@/context/StoreProvider';
import { WholesalePricingProvider } from '@/context/WholesalePricingContext';
import { PromotionsProvider } from '@/context/PromotionsContext';
import { CombosProvider } from '@/context/CombosContext';
import { CategoryTiersProvider } from '@/context/CategoryTiersContext';
import { CartProvider } from '@/context/CartContext';
import { CouponProvider } from '@/context/CouponContext';
import { CartCashRecoveryProvider } from '@/context/CartCashRecovery';
import { FirstPaintProvider, RouteGate, useFirstPaintGate } from '@/context/FirstPaintContext';
import { Layout } from '@/components/Layout';
import { ScrollToTop } from '@/components/ScrollToTop';
import { LoadingScreen } from '@/components/LoadingScreen';
import { ErrorScreen } from '@/components/ErrorScreen';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ContrastScope } from '@/components/ContrastScope';
import { Analytics } from '@/components/Analytics';
import { MetaPixelPageView } from '@/components/MetaPixelPageView';
import { StorefrontAnalytics } from '@/components/StorefrontAnalytics';
import { CapaPrivacidad } from '@/components/legal/CapaPrivacidad';
import { LEGAL_TIENDA_ENABLED } from '@/lib/legal/bandera';
import { useInfoLegal } from '@/lib/legal/fuente';
import { RUTA_ARREPENTIMIENTO } from '@/lib/legal/datos';
import { rutasLegales } from '@/components/legal/rutasLegales';
import { CatalogoFrescoEnCarrito } from '@/components/CatalogoFrescoEnCarrito';
import { StoreNotFound } from '@/pages/StoreNotFound';
import { RouteNotFound } from '@/pages/RouteNotFound';
import { WholesalePasswordGate } from '@/pages/WholesalePasswordGate';
import { PaginaEnConstruccion } from '@/pages/PaginaEnConstruccion';
import { devTemplate } from '@/lib/devTemplate';
import { TEMPLATE_APPS_ENABLED, decideTemplateApp, needsOutfitsProbe } from '@/lib/templateApp';
import { useTemplateOutfitsProbe } from '@/hooks/useTemplateOutfitsProbe';

// Code-splitting: cada página se carga bajo demanda (lazy) para reducir el
// bundle inicial. La navegación dispara la descarga del chunk de la página.
const cargarHome = () => import('@/pages/Home');
const cargarProductList = () => import('@/pages/ProductList');
const cargarProductDetail = () => import('@/pages/ProductDetail');
const cargarCategoriesIndex = () => import('@/pages/CategoriesIndex');
const cargarCategory = () => import('@/pages/Category');
const Home = lazy(() => cargarHome().then((m) => ({ default: m.Home })));
const ProductList = lazy(() => cargarProductList().then((m) => ({ default: m.ProductList })));
const ProductDetail = lazy(() => cargarProductDetail().then((m) => ({ default: m.ProductDetail })));
const CategoriesIndex = lazy(() => cargarCategoriesIndex().then((m) => ({ default: m.CategoriesIndex })));
const Category = lazy(() => cargarCategory().then((m) => ({ default: m.Category })));

/**
 * STOREFRONT-PERF-01: el chunk de la página de ENTRADA se pide ya, mientras se resuelve la
 * tienda, en vez de recién cuando <Gate> pinta las rutas (otra ida y vuelta entera en un
 * celular). Es el mismo import() que usa lazy(): el navegador lo baja una sola vez. Sólo las
 * páginas por las que se entra a la tienda; las demás siguen bajando al navegar.
 */
function precargarPaginaDeEntrada(pathname: string): void {
  const cargar =
    pathname === '/' ? cargarHome
    : pathname === '/productos' ? cargarProductList
    : pathname.startsWith('/producto/') ? cargarProductDetail
    : pathname === '/categorias' ? cargarCategoriesIndex
    : pathname.startsWith('/categoria/') ? cargarCategory
    : null;
  // Si falla, lazy() lo vuelve a pedir al montar la ruta y ahí se maneja el error como siempre.
  cargar?.().catch(() => {});
}
if (typeof window !== 'undefined') precargarPaginaDeEntrada(window.location.pathname);
const Cart = lazy(() => import('@/pages/Cart').then((m) => ({ default: m.Cart })));
const Checkout = lazy(() => import('@/pages/Checkout').then((m) => ({ default: m.Checkout })));
const CheckoutSuccess = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutSuccess })));
const CheckoutFailure = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutFailure })));
const CheckoutPending = lazy(() => import('@/pages/CheckoutResult').then((m) => ({ default: m.CheckoutPending })));
const CustomPage = lazy(() => import('@/pages/CustomPage').then((m) => ({ default: m.CustomPage })));
const PromoPage = lazy(() => import('@/pages/PromoPage').then((m) => ({ default: m.PromoPage })));
const ComboPage = lazy(() => import('@/pages/ComboPage').then((m) => ({ default: m.ComboPage })));
const Resena = lazy(() => import('@/pages/Resena').then((m) => ({ default: m.Resena })));

/**
 * Plantillas P1.1: vista previa de plantillas comerciales SÓLO en vite DEV
 * (`?pc_dev_tpl=`, lib/devTemplate). En producción `import.meta.env.DEV` es
 * `false` literal: el import diferido desaparece del bundle y toda tienda ve
 * Classic, sin cambios.
 */
const TemplateApp = import.meta.env.DEV || TEMPLATE_APPS_ENABLED
  ? lazy(() => import('@/templates/TemplateApp').then((m) => ({ default: m.TemplateApp })))
  : null;

/**
 * VIS-03 · H9: plantillas del catálogo nuevo (Mostrador). Mismo interruptor del
 * build que las v1: sin él, el import diferido desaparece del bundle. El chunk
 * baja sólo en una tienda cuya referencia no es de las v1 (ver StoreSurface).
 */
const RecipeStoreApp = TEMPLATE_APPS_ENABLED
  ? lazy(() => import('@/RecipeStoreApp').then((m) => ({ default: m.RecipeStoreApp })))
  : null;

/**
 * T6: plantilla completa activada (o en vista previa autorizada desde el
 * diseñador), sólo con el build habilitado. Todas las condiciones en
 * lib/templateApp; cualquier otra cosa pinta Classic exacto.
 */
function StoreSurface() {
  const config = useStore();
  const storeType = useStoreType();
  const { companyId } = useStoreStatus();
  const gate = {
    enabled: TEMPLATE_APPS_ENABLED,
    template: config.template,
    storeType,
    outfitsSection: config.sections.outfits,
    mostrarOutfit: config.complementaryBlock.mostrarOutfit,
  };
  // Outfits activos: se leen SÓLO si todo lo demás ya da plantilla (ver lib/templateApp).
  const outfits = useTemplateOutfitsProbe(companyId, needsOutfitsProbe(gate));
  const { kit, block } = decideTemplateApp({ ...gate, outfits });
  if (block === 'verificando') return <LoadingScreen />;
  if (TemplateApp && kit)
    return (
      <Suspense fallback={<LoadingScreen />}>
        <TemplateApp id={kit} />
      </Suspense>
    );
  // H9: una referencia que no es de las v1 (`template` null) puede ser del catálogo nuevo.
  // RecipeStoreApp decide con el registro y, ante cualquier duda, pinta Classic.
  if (RecipeStoreApp && !config.template && config.templateRef)
    return (
      <Suspense fallback={<LoadingScreen />}>
        <RecipeStoreApp templateRef={config.templateRef} fallback={<StoreRoutes />} />
      </Suspense>
    );
  return <StoreRoutes />;
}

/** Fallback liviano mientras se descarga el chunk de la página. */
function PageFallback() {
  // Mientras baja el chunk, la página todavía no montó y por lo tanto no anotó
  // sus bloques: sin esto el gate se abriría sobre una pantalla vacía y la
  // página aparecería después (justo lo que queremos evitar).
  useFirstPaintGate('route-chunk', true);
  return <div className="min-h-[60dvh]" aria-busy="true" />;
}

function StoreRoutes() {
  useMountedSurface(null);
  return (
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
        <Analytics />
        <MetaPixelPageView />
        <StorefrontAnalytics />
        <CatalogoFrescoEnCarrito />
        <Layout>
          {/* El contenido de la ruta queda retenido hasta que sus bloques estén
              listos; el header y el footer nunca parpadean. */}
          <RouteGate>
          <Suspense fallback={<PageFallback />}>
            {/* ContrastScope: grises AA de v2 sólo en las páginas del alcance
                (home, listado, categorías, ficha). En v1 es un Fragment. */}
            <Routes>
              <Route path="/" element={<ContrastScope><Home /></ContrastScope>} />
              <Route path="/productos" element={<ContrastScope><ProductList /></ContrastScope>} />
              <Route path="/producto/:id" element={<ContrastScope><ProductDetail /></ContrastScope>} />
              <Route path="/categorias" element={<ContrastScope><CategoriesIndex /></ContrastScope>} />
              <Route path="/categoria/:name" element={<ContrastScope><Category /></ContrastScope>} />
              {/* Páginas de texto que publica el comercio (Cambios, FAQ, …). */}
              <Route path="/pagina/:slug" element={<CustomPage />} />
              <Route path="/promo/:slug" element={<ContrastScope><PromoPage /></ContrastScope>} />
              {/* Página de un combo de productos. Fuera del alcance de ContrastScope (lista cerrada). */}
              <Route path="/combo/:slug" element={<ComboPage />} />
              <Route path="/carrito" element={<Cart />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/checkout/success" element={<CheckoutSuccess />} />
              <Route path="/checkout/failure" element={<CheckoutFailure />} />
              <Route path="/checkout/pending" element={<CheckoutPending />} />
              {/* Link único de la venta para dejar una reseña verificada. */}
              <Route path="/resena/:token" element={<Resena />} />
              {/* LEG B1: documentos legales, arrepentimiento y solicitudes (sólo con el build habilitado). */}
              {rutasLegales()}
              <Route path="*" element={<RouteNotFound />} />
            </Routes>
          </Suspense>
          </RouteGate>
        </Layout>
        {/* LEG B0: capa de privacidad común (cargador de Clarity + aviso). La misma
            que montan las plantillas completas; fuera de los hosts habilitados no
            renderiza nada. */}
        <CapaPrivacidad />
      </FirstPaintProvider>
      </BrowserRouter>
      </CartCashRecoveryProvider>
      </CategoryTiersProvider>
      </CombosProvider>
      </PromotionsProvider>
      </WholesalePricingProvider>
      </CouponProvider>
    </CartProvider>
  );
}

// Primer acceso en todas las superficies. Se comparte la lectura del pie.
function AccesoArrepentimiento() {
  const { solicitudes } = useInfoLegal();
  if (!solicitudes.habilitado) return null;
  return (
    <a href={RUTA_ARREPENTIMIENTO} data-legal-primer-acceso
       className="block w-full bg-white px-3 py-3 text-center text-sm font-semibold text-black underline">
      BOTÓN DE ARREPENTIMIENTO
    </a>
  );
}

function Gate() {
  const { status, pendingStore } = useStoreStatus();
  if (status === 'loading') return <LoadingScreen />;
  if (status === 'not-found') return <StoreNotFound />;
  if (status === 'error') return <ErrorScreen />;
  if (status === 'under-construction')
    return (
      <PaginaEnConstruccion
        nombreEmpresa={pendingStore?.name}
        mensaje={pendingStore?.message}
      />
    );
  if (status === 'needs-password') return <WholesalePasswordGate />;
  if (TemplateApp && devTemplate)
    return (
      <Suspense fallback={<LoadingScreen />}>
        <TemplateApp id={devTemplate} devPreview />
      </Suspense>
    );
  return <>
    {LEGAL_TIENDA_ENABLED && <AccesoArrepentimiento />}
    {TEMPLATE_APPS_ENABLED ? <StoreSurface /> : <StoreRoutes />}
  </>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Gate />
      </StoreProvider>
    </ErrorBoundary>
  );
}
