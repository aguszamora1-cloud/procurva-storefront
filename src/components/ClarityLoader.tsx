import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useStoreStatus } from '@/context/StoreProvider';
import { intentarCargaClarity } from '@/lib/clarity';

/**
 * Microsoft Clarity, piloto por comercio (CLARITY-1A). Apagado por defecto: sin
 * las variables VITE_CLARITY_* no hace nada. Con ellas, sólo en los pares
 * empresa + host de la lista, con consentimiento, fuera de rutas y parámetros
 * sensibles. No mide ventas: la analítica comercial sigue en storefront-track.
 *
 * Debe renderizarse DENTRO del <BrowserRouter> (usa useLocation).
 */
export function ClarityLoader() {
  const { status, companyId } = useStoreStatus();
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    if (status !== 'ready') return;
    intentarCargaClarity(companyId);
  }, [status, companyId, pathname, search, hash]);

  return null;
}
