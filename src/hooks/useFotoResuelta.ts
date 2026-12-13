import { useEffect, useSyncExternalStore } from 'react';
import { estaCubierta, origenDe, resolverFoto, type FotoResuelta } from '@/lib/fotoContrato';
import { asegurarIndice, consultarIndice, suscribirse, versionActual } from '@/lib/fotoIndice';
import { useEmpresaDeLaTienda } from '@/context/StoreProvider';

const ORIGEN = origenDe(import.meta.env.VITE_SUPABASE_URL);

/**
 * Copias livianas declaradas para una foto (contrato de imágenes v1, §5).
 * `esperar` es true mientras conviene no pintar todavía: la foto está cubierta y el índice de su empresa no llegó ni
 * venció el tope de 800 ms (con marca o sin ella: ver la revisión 3 del contrato).
 */
export function useFotoResuelta(src: string | null | undefined): FotoResuelta & { esperar: boolean } {
  const empresa = useEmpresaDeLaTienda();
  useSyncExternalStore(suscribirse, versionActual, versionActual);
  const cubierta = estaCubierta(src, { origen: ORIGEN, empresa });

  useEffect(() => {
    if (cubierta) asegurarIndice(import.meta.env.VITE_SUPABASE_URL, empresa);
  }, [cubierta, empresa]);

  if (!cubierta) return { src: src ?? '', variantes: [], esperar: false };
  const { indice, esperar } = consultarIndice(empresa);
  const r = resolverFoto(src, { origen: ORIGEN, empresa, indice });
  // También las fotos con marca esperan el índice (con el mismo tope): desde la revisión 3 el índice puede reemplazar
  // una copia de la marca que no llegó a la calidad r4, y pintar antes haría bajar dos veces la misma foto.
  return { ...r, esperar };
}
