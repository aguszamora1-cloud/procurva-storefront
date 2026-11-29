import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { storeLinkTarget } from '@/lib/storeLink';

/**
 * Link de una sección configurable por el comercio, que puede escribir tanto una
 * ruta de la tienda como una URL de afuera.
 *
 * Una ruta interna tiene que ir por react-router (`Link`), en la misma pestaña:
 * con un `<a href>` la SPA se recarga entera y el visitante pierde el carrito en
 * pantalla y el scroll, y con otra pestaña (lo que hacían los banners antes de
 * CLASSIC-FIX-01) la compradora queda con dos tiendas abiertas. Una URL externa,
 * al revés, no puede pasar por el router: abre en otra pestaña, sin referrer ni
 * acceso a esta ventana (`noopener noreferrer`).
 *
 * Qué es interno lo decide `storeLinkTarget` (lib/storeLink.ts): rutas `/…` y
 * URLs completas de esta misma tienda (el comercio a veces pega la dirección
 * entera). Lo demás es externo, incluidos `wa.me/…` y los dominios sin
 * protocolo, a los que se les antepone https.
 */
export function SectionLink({
  to,
  className,
  ariaLabel,
  children,
}: {
  to: string;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const target = storeLinkTarget(to, typeof window !== 'undefined' ? window.location.host : '');
  if (!target) return null;

  if (target.internal) {
    return (
      <Link to={target.href} className={className} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }

  return (
    <a href={target.href} target="_blank" rel="noopener noreferrer" className={className} aria-label={ariaLabel}>
      {children}
    </a>
  );
}
