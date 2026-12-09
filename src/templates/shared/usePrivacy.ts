/**
 * «Preferencias de privacidad» para las plantillas (VIS-03.A.7b).
 *
 * Mismo criterio que el pie de Classic: el enlace existe sólo donde hay aviso de
 * privacidad, y abre ese mismo aviso con la elección actual para revisarla o
 * cambiarla.
 *
 * Las plantillas no leen nada de Clarity: si este host lo tiene habilitado lo
 * sabe quien monta el host de recetas (del lado de la tienda), que lo entrega
 * por este contexto. Sin nadie que lo entregue (TemplateApp, que no monta el
 * aviso) el valor es `false` y no se ofrece nada. Acá no se decide si Clarity
 * carga ni se toca el consentimiento: eso sigue en lib/clarity y en el aviso.
 */
import { createContext, useContext } from 'react';
import { abrirPreferenciasPrivacidad } from '@/lib/clarity/avisoPrivacidad';

/** ¿Hay aviso de privacidad en este montaje? Lo entrega el host de recetas. */
export const PrivacyAvailableContext = createContext(false);

export interface PrivacyPreferences {
  label: string;
  /** Reabre el aviso de privacidad con la elección actual. */
  open: () => void;
}

const PREFERENCES: PrivacyPreferences = { label: 'Preferencias de privacidad', open: abrirPreferenciasPrivacidad };

/** null = en este montaje no hay aviso de privacidad: no hay nada que ofrecer. */
export function usePrivacyPreferences(): PrivacyPreferences | null {
  return useContext(PrivacyAvailableContext) ? PREFERENCES : null;
}
