// PRIMERO: la guarda de escrituras, antes de que exista el cliente de Supabase.
import './guard';
import { Suspense, lazy } from 'react';
import { StoreProvider, useStoreStatus } from '@/context/StoreProvider';
import { LoadingScreen } from '@/components/LoadingScreen';
import { ErrorScreen } from '@/components/ErrorScreen';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StoreNotFound } from '@/pages/StoreNotFound';
import { WholesalePasswordGate } from '@/pages/WholesalePasswordGate';
import { PaginaEnConstruccion } from '@/pages/PaginaEnConstruccion';

/**
 * Entrada de desarrollo del host de recetas (VIS-03.A.7b, D-A7-1).
 *
 * No es parte de la tienda: vive fuera de `src/`, nada de `src/` la importa y
 * el build de producción (vite.config.ts) no la conoce. La levanta
 * `npm run dev:recipe` (vite.recipe.config.ts), que usa el `index.html` y el
 * `main.tsx` de siempre y cambia SÓLO qué componente monta main.tsx: este, en
 * lugar de App. Así el arranque (guardas, atribución, canal de vista previa,
 * Clarity) es el mismo código, sin copia, y App.tsx no se toca.
 *
 * Monta Atelier 2 con RecipeApp, a través del registro (A.8: ver RecipeMount), sobre la tienda del servidor de desarrollo
 * (VITE_DEV_SLUG). Las pantallas previas (cargando, no encontrada, error, en
 * construcción, código mayorista) son las de Classic, con las mismas
 * condiciones que el Gate de App.tsx.
 *
 * El montaje se carga en diferido, como App.tsx carga TemplateApp: esta entrada
 * no importa nada de `src/templates` de forma directa, para que los estilos de
 * la plantilla entren después que los de Classic (ver RecipeMount).
 */
const RecipeMount = lazy(() => import('./RecipeMount'));

function Gate() {
  const { status, pendingStore } = useStoreStatus();
  if (status === 'loading') return <LoadingScreen />;
  if (status === 'not-found') return <StoreNotFound />;
  if (status === 'error') return <ErrorScreen />;
  if (status === 'under-construction') return <PaginaEnConstruccion nombreEmpresa={pendingStore?.name} mensaje={pendingStore?.message} />;
  if (status === 'needs-password') return <WholesalePasswordGate />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      <RecipeMount />
    </Suspense>
  );
}

export default function RecipeDevApp() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Gate />
      </StoreProvider>
    </ErrorBoundary>
  );
}
