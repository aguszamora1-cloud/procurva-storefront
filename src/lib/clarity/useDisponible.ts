import { useSyncExternalStore } from 'react';
import { alCambiarLlaveClarity } from './llave';
import { clarityDisponibleEnEsteHost } from './index';

/**
 * ¿Este host tiene Clarity? Se actualiza cuando responde el servidor (la llave llega
 * después de pintar la tienda). Lo usan el aviso de privacidad y el enlace del pie.
 */
export function useClarityDisponible(): boolean {
  return useSyncExternalStore(
    (avisar) => alCambiarLlaveClarity(() => avisar()),
    clarityDisponibleEnEsteHost,
    () => false,
  );
}
