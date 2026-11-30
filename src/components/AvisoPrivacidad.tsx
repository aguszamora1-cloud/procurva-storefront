import { lazy, Suspense } from 'react';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';

// Toda la lógica, el texto y los estilos del aviso bajan en un chunk aparte y
// sólo en los hosts con Clarity habilitado por el servidor: el resto de las tiendas no descarga nada.
const Gestor = lazy(() => import('./AvisoPrivacidadGestor'));

/**
 * Aviso de privacidad de Microsoft Clarity (CLARITY-1C.3, diseño V2 aprobado).
 * No modal. Debe renderizarse dentro del <BrowserRouter>.
 */
export function AvisoPrivacidad() {
  const disponible = useClarityDisponible();
  if (!disponible) return null;
  return (
    <Suspense fallback={null}>
      <Gestor />
    </Suspense>
  );
}
