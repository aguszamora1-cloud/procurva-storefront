/**
 * Datos del pie para las plantillas (VIS-03.A.7a).
 *
 * Arma, sin inventar nada, lo que el comercio cargó: su texto, sus políticas
 * (las mismas de `footerPolicyLinks`, que usa el pie de Classic), sus medios de
 * pago reales y si corresponde el enlace de ProCurva. Los medios de pago y el
 * contacto llegan ya resueltos desde `shared/useChrome.ts` (useFooter), que los
 * lee de las mismas fuentes que Classic. Columnas, orden y estilo son de cada
 * plantilla: esto son datos.
 *
 * «Preferencias de privacidad» no va acá todavía: entra con el aviso de
 * privacidad y Clarity (A.7b).
 */
import { footerPolicyLinks, type FooterPolicyLink, type FooterPolicySource } from '@/lib/footerPolicies';

export interface FooterSource extends FooterPolicySource {
  name: string;
  footerText?: string | null;
  showPoweredBy?: boolean | null;
}

export interface FooterContact {
  label: string;
  href: string;
}

export interface FooterData {
  name: string;
  /** Texto propio del comercio, tal cual lo escribió; null si no cargó ninguno. */
  text: string | null;
  /** Medios de pago que el checkout ofrece de verdad. Vacía = no se muestra la fila. */
  payments: string[];
  /** Políticas con contenido (envíos, cambios, pagos). */
  policies: FooterPolicyLink[];
  /** Redes y contacto reales de la tienda. */
  contact: FooterContact[];
  /** Enlace de ProCurva, sólo si el comercio lo tiene prendido. */
  poweredBy: { label: string; href: string } | null;
}

export const POWERED_BY = { label: 'Powered by ProCurva', href: 'https://procurva.app' } as const;

export function footerData(config: FooterSource, payments: string[], contact: FooterContact[]): FooterData {
  const text = typeof config.footerText === 'string' && config.footerText.trim() ? config.footerText : null;
  return {
    name: config.name,
    text,
    payments,
    policies: footerPolicyLinks(config),
    contact,
    poweredBy: config.showPoweredBy === true ? { ...POWERED_BY } : null,
  };
}
