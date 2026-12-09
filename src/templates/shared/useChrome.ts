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
  return footerData(config, payments, contact, privacy);
}
