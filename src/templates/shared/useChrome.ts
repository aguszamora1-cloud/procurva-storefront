/**
 * Adaptadores de React del encabezado y del pie (VIS-03.A.7a).
 *
 * Leen la tienda de las MISMAS fuentes que Classic, sin copiar su lógica:
 *  - menú: `useHeaderNav` (categorías con productos, promociones vigentes del
 *    canal, Outfits según capacidad, ítems del comercio) y `promoPath`;
 *  - pie: `useStorePayments` (medios que el checkout ofrece de verdad) y la
 *    configuración de la tienda.
 * La forma de los datos está en core/chrome/menu.ts y core/chrome/footer.ts.
 *
 * `useMenu` hace las consultas del encabezado de Classic (categorías y Outfits):
 * se llama una vez, en el encabezado de la plantilla. `useFooter` no consulta el
 * menú. `useMenuLinks`, `useContact` y `usePolicies` de commerce.ts siguen
 * iguales para las plantillas que ya los usan.
 */
import { usePoliticasDelPie } from '@/lib/legal/fuente';
import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useHeaderNav } from '@/components/header/useHeaderNav';
import { useStorePayments } from '@/hooks/useStorePayments';
import { promoPath } from '@/lib/promoPage';
import { menuData, type MenuData } from '../core/chrome/menu';
import { footerData, type FooterData } from '../core/chrome/footer';
import { useContact } from './commerce';
import { usePrivacyPreferences } from './usePrivacy';

/** Entradas del menú, iguales y en el mismo orden que la navegación de Classic. */
export function useMenu(): MenuData {
  return menuData(useHeaderNav(), promoPath);
}

/** Datos del pie: texto, medios de pago reales, políticas, contacto, enlace de ProCurva y preferencias de privacidad. */
export function useFooter(): FooterData {
  const config = useStore();
  const payments = useStorePayments();
  const contact = useContact();
  const privacy = usePrivacyPreferences();
  const pie = footerData(config, payments, contact, privacy);
  const policies = usePoliticasDelPie(pie.policies);
  return policies === pie.policies ? pie : { ...pie, policies };
}

/**
 * Entrada «Outfits» del menú (A.9): Outfits no tiene página propia, es una sección
 * de la portada (ancla `#outfits`). Mismo comportamiento que `goToOutfits` de Classic
 * (HeaderContext): en la portada baja hasta la sección; desde otra página vuelve a la
 * portada y reintenta hasta que la sección se monte (sus datos llegan después).
 */
export function useOutfitsJump(): () => void {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useCallback(() => {
    const scroll = () => {
      const el = document.getElementById('outfits');
      if (!el) return false;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    };
    if (pathname === '/') {
      scroll();
      return;
    }
    navigate('/');
    let tries = 0;
    const iv = window.setInterval(() => {
      if (scroll() || ++tries > 20) window.clearInterval(iv);
    }, 150);
  }, [navigate, pathname]);
}
