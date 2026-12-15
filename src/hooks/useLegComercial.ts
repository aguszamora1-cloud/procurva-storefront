import { useSyncExternalStore } from 'react';
import { leerLegComercial, suscribirLegComercial, type LegComercial } from '@/lib/legComercial';

/**
 * Lo que la tienda puede mostrar de LEG-6 (o null: nada). La primera vez que algún componente
 * lo usa se pide al servidor, diferido; todos comparten la misma respuesta.
 */
export function useLegComercial(): LegComercial | null {
  return useSyncExternalStore(suscribirLegComercial, leerLegComercial, () => null);
}
