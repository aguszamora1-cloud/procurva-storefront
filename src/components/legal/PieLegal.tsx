import { Suspense, lazy, useEffect, useSyncExternalStore } from 'react';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';
import { useInfoLegal } from '@/lib/legal/fuente';
import { useGestorConsentimiento } from '@/components/consent/GestorConsentimiento';
import { hayPieLegal, registrarPieLegal, suscribirPieLegal } from '@/lib/legal/registroPie';

// El contenido (marcado, ícono y estilos) baja aparte y sólo si hay algo que mostrar:
// una tienda sin información legal no descarga nada de esto.
const Contenido = lazy(() => import('./PieLegalContenido'));

/** Plantillas con un pie propio. Una nueva se agrega acá y en su CSS (ver legal.css). */
export type PlantillaPie = 'classic' | 'atelier' | 'atelier2' | 'distrito' | 'momentum' | 'mostrador' | 'respaldo';

/**
 * Pieza legal común de todos los pies (LEG B0 + B1). Una sola lógica:
 *
 *  - «Preferencias de privacidad»: reabre el aviso de consentimiento. Sólo en
 *    los hosts donde el servidor habilitó la medición (igual que en Classic).
 *  - Datos del vendedor que el comercio confirmó (razón social, CUIT, condición
 *    de IVA, domicilio, contacto, Data Fiscal).
 *  - Enlaces a los documentos legales publicados, al botón de arrepentimiento y
 *    a las solicitudes sobre datos personales.
 *
 * Cada bloque aparece sólo si hay con qué: sin datos confirmados, sin
 * documentos publicados y sin bandeja habilitada no se pinta nada. Cada
 * plantilla la ubica dentro de su pie y la viste desde su CSS (`.pc-legal--…`).
 *
 * `preferencias={false}`: Classic ya tiene ese enlace en su barra inferior.
 */
export function PieLegal({ plantilla, preferencias = true }: { plantilla: PlantillaPie; preferencias?: boolean }) {
  useEffect(() => (plantilla === 'respaldo' ? undefined : registrarPieLegal()), [plantilla]);
  const medicion = useClarityDisponible();
  const info = useInfoLegal();

  // LEG B2: con el gestor por categorías, el enlace está en todas las tiendas que lo usan.
  const gestor = useGestorConsentimiento() === 'gestor';
  const conPreferencias = preferencias && (medicion || gestor);
  // Sin datos confirmados, sin documentos, sin bandeja y sin medición: nada (y nada se descarga).
  const hayAlgo = Boolean(info.vendedor) || info.documentos.length > 0 || info.solicitudes.habilitado || conPreferencias;
  if (!hayAlgo) return null;
  return (
    <Suspense fallback={null}>
      <Contenido plantilla={plantilla} info={info} conPreferencias={conPreferencias} />
    </Suspense>
  );
}

/**
 * Red de seguridad de las plantillas: si el Shell de una plantilla no montó
 * <PieLegal> en su pie, se pinta acá, al final de la página. Con todas las
 * plantillas actuales no renderiza nada.
 */
export function PieLegalRespaldo() {
  const montado = useSyncExternalStore(suscribirPieLegal, hayPieLegal, () => true);
  if (montado) return null;
  return <PieLegal plantilla="respaldo" />;
}
