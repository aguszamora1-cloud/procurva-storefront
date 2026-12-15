import { ClarityLoader } from '@/components/ClarityLoader';
import { AvisoPrivacidad } from '@/components/AvisoPrivacidad';
import { GestorConsentimiento, useGestorConsentimiento } from '@/components/consent/GestorConsentimiento';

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
  // LEG B2: una sola capa a la vez. Si el servidor habilitó el gestor por
  // categorías para esta tienda, reemplaza al aviso de Clarity (y lo incluye como
  // una categoría más). Si no, queda el aviso de siempre. Mientras se espera la
  // respuesta (sólo con el build de B2 prendido) no se muestra ninguno.
  const gestor = useGestorConsentimiento();
  return (
    <>
      <ClarityLoader />
      {gestor === 'gestor' && <GestorConsentimiento />}
      {/* Sólo en los hosts con medición habilitada; en el resto no renderiza nada. */}
      {gestor === 'sin_gestor' && <AvisoPrivacidad />}
    </>
  );
}
