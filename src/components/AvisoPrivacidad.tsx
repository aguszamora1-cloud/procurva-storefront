import { lazy, Suspense, useState } from 'react';
import { clarityDisponibleEnEsteHost } from '@/lib/clarity';

// Toda la lógica, el texto y los estilos del aviso bajan en un chunk aparte y
// sólo en los hosts del piloto: el resto de las tiendas no descarga nada.
const Gestor = lazy(() => import('./AvisoPrivacidadGestor'));

/**
 * Aviso de privacidad de Microsoft Clarity (CLARITY-1C.3, diseño V2 aprobado).
 * No modal. Debe renderizarse dentro del <BrowserRouter>.
 */
export function AvisoPrivacidad() {
  const [disponible] = useState(() => clarityDisponibleEnEsteHost());
  if (!disponible) return null;
  return (
    <Suspense fallback={null}>
      <Gestor />
    </Suspense>
  );
}
