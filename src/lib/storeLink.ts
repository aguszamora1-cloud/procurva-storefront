/**
 * ¿Un link que cargó el comercio (banner, botón de sección) es de la tienda o
 * de afuera? CLASSIC-FIX-01. Módulo puro para probarlo con node --test.
 *
 *  - `/categoria/x`, `/productos?orden=…`: de la tienda (misma pestaña).
 *  - `https://<esta tienda>/categoria/x`: también; se navega a la ruta.
 *  - `//otro.com/…` (sin protocolo pero absoluto): de afuera.
 *  - `https://…` de otro dominio, `mailto:`, `tel:`: de afuera.
 *  - `wa.me/…`, `instagram.com/…` (sin protocolo): de afuera, con https.
 *  - Vacío: null (no hay link).
 */
export type StoreLinkTarget = { internal: true; href: string } | { internal: false; href: string };

export function storeLinkTarget(raw: string | null | undefined, currentHost: string): StoreLinkTarget | null {
  const href = (raw ?? '').trim();
  if (!href) return null;
  if (href.startsWith('/') && !href.startsWith('//')) return { internal: true, href };
  if (/^(mailto:|tel:)/i.test(href)) return { internal: false, href };
  const absolute = /^https?:\/\//i.test(href) ? href : href.startsWith('//') ? `https:${href}` : `https://${href}`;
  try {
    const u = new URL(absolute);
    if (currentHost && u.host.toLowerCase() === currentHost.toLowerCase()) {
      return { internal: true, href: `${u.pathname}${u.search}${u.hash}` || '/' };
    }
  } catch {
    /* URL inválida: se deja como estaba, de afuera */
  }
  return { internal: false, href: absolute };
}
