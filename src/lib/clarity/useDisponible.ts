import { useSyncExternalStore } from 'react';
import { alCambiarLlaveClarity } from './llave';
import { clarityDisponibleEnEsteHost } from './index';
import { alPrimerPintado, primerPintadoHecho } from './primerPintado';

/**
 * Lo que ven el aviso de privacidad y el enlace del pie: el host tiene Clarity Y el
 * documento ya pintó su primer contenido. Un "no" del servidor vale al instante.
 */
export function disponibleParaMostrar(): boolean {
  return clarityDisponibleEnEsteHost() && primerPintadoHecho();
}

/**
 * Avisa cada cambio de `disponibleParaMostrar`. Si el servidor habilita el host antes
 * del primer pintado, el aviso llega recién después de pintar. Devuelve la baja.
 */
export function suscribirDisponible(avisar: () => void): () => void {
  let bajaPintado: (() => void) | null = null;
  const revisar = () => {
    if (clarityDisponibleEnEsteHost() && !primerPintadoHecho()) {
      bajaPintado ??= alPrimerPintado(() => {
        bajaPintado = null;
        avisar();
      });
      return;
    }
    avisar();
  };
  const bajaLlave = alCambiarLlaveClarity(revisar);
  if (clarityDisponibleEnEsteHost() && !primerPintadoHecho()) revisar();
  return () => {
    bajaLlave();
    bajaPintado?.();
  };
}

/**
 * ¿Este host tiene Clarity? Se actualiza cuando responde el servidor, pero nunca antes
 * del primer pintado de la tienda (ver primerPintado.ts). Lo usan el aviso de privacidad
 * y el enlace del pie.
 */
export function useClarityDisponible(): boolean {
  return useSyncExternalStore(suscribirDisponible, disponibleParaMostrar, () => false);
}
