import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { alPedirPreferencias } from '@/lib/clarity/avisoPrivacidad';
import { alPrimerPintado, primerPintadoHecho } from '@/lib/clarity/primerPintado';
import { consentimientoResuelto, gestorDisponible, suscribirConsentimiento } from '@/lib/consent/estado';

// La lógica, los textos y los estilos del gestor bajan en un chunk aparte y sólo
// en las tiendas donde el servidor lo habilitó: el resto no descarga nada.
const Panel = lazy(() => import('./GestorConsentimientoPanel'));

export type EstadoGestor = 'espera' | 'gestor' | 'sin_gestor';

function estadoGestor(): EstadoGestor {
  if (!consentimientoResuelto()) return 'espera';
  return gestorDisponible() ? 'gestor' : 'sin_gestor';
}

/** ¿Esta tienda usa el gestor por categorías? `espera` mientras no respondió el servidor. */
export function useGestorConsentimiento(): EstadoGestor {
  return useSyncExternalStore(suscribirConsentimiento, estadoGestor, () => 'espera' as const);
}

function suscribirPintado(avisar: () => void): () => void {
  return alPrimerPintado(avisar);
}

/**
 * LEG B2 · Gestor de consentimiento por categorías. No modal; aparece después
 * del primer pintado de la tienda (no compite con el contenido ni mueve nada).
 * Debe renderizarse dentro del <BrowserRouter>.
 */
export function GestorConsentimiento() {
  const pinto = useSyncExternalStore(suscribirPintado, primerPintadoHecho, () => false);
  // El pedido del pie se anota acá y no en el panel: si alguien toca «Preferencias
  // de privacidad» antes de que baje el chunk, el panel abre igual cuando llega.
  const [pedidos, setPedidos] = useState(0);
  useEffect(() => alPedirPreferencias(() => setPedidos((n) => n + 1)), []);
  if (!pinto && pedidos === 0) return null;
  return (
    <Suspense fallback={null}>
      <Panel pedidos={pedidos} />
    </Suspense>
  );
}
