import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore, useStoreStatus } from '@/context/StoreProvider';
import { useCart } from '@/context/CartContext';
import { defensasActivasAhora, intentarCargaClarity } from '@/lib/clarity';

let checkoutPrecargado = false;

/**
 * Con las defensas de Clarity activas, la entrada al checkout es una carga
 * completa. Para que cueste menos, cuando hay algo en el carrito se baja en un
 * momento ocioso el código de la página del checkout: el documento nuevo lo
 * toma de la caché del navegador. No cambia nada de lo que hace el checkout, y
 * fuera de los documentos con defensas activas no hace nada.
 */
function precargarCheckout(): void {
  if (checkoutPrecargado || !defensasActivasAhora()) return;
  checkoutPrecargado = true;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const bajar = () => {
    import('@/pages/Checkout').catch(() => {
      checkoutPrecargado = false; // sin red: se reintenta en el próximo cambio del carrito
    });
  };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(bajar, { timeout: 3000 });
  else window.setTimeout(bajar, 1500);
}

/**
 * Microsoft Clarity, piloto por comercio (CLARITY-1A/1B). Apagado por defecto:
 * sin las variables VITE_CLARITY_* no hace nada. Con ellas, sólo en los pares
 * empresa + host de la lista, con consentimiento, fuera de rutas y parámetros
 * sensibles. No mide ventas: la analítica comercial sigue en storefront-track.
 *
 * Debe renderizarse DENTRO del <BrowserRouter> y del <CartProvider>.
 */
export function ClarityLoader() {
  const { status, companyId, storeType, slug } = useStoreStatus();
  const { template } = useStore();
  const { pathname, search, hash } = useLocation();
  const { items } = useCart();

  useEffect(() => {
    if (status !== 'ready') return;
    intentarCargaClarity(companyId, { slug, storeType, template, pathname });
  }, [status, companyId, storeType, slug, template, pathname, search, hash]);

  useEffect(() => {
    if (status === 'ready' && items.length > 0) precargarCheckout();
  }, [status, items.length]);

  return null;
}
