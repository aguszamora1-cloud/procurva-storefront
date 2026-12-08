import { ClarityLoader } from '@/components/ClarityLoader';
import { AvisoPrivacidad } from '@/components/AvisoPrivacidad';

/**
 * LEG B0 · Capa de privacidad común a TODAS las superficies de la tienda.
 *
 * La montan Classic (App.tsx) y las plantillas completas (TemplateApp.tsx) en el
 * mismo lugar: dentro del router y del carrito, después del contenido. Hoy son
 * las dos piezas de Clarity, sin cambios: el cargador (que sólo actúa con
 * consentimiento y en los hosts habilitados por el servidor) y el aviso de
 * privacidad. El gestor de consentimiento por categorías (B2) entra acá, y
 * queda puesto en todas las plantillas a la vez.
 *
 * Una plantilla nueva no tiene que hacer nada: la hereda de TemplateApp. La
 * prueba `test:legal` falla si alguna superficie deja de montarla.
 */
export function CapaPrivacidad() {
  return (
    <>
      <ClarityLoader />
      {/* Sólo en los hosts con medición habilitada; en el resto no renderiza nada. */}
      <AvisoPrivacidad />
    </>
  );
}
