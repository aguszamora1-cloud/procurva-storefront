import { useEffect, useSyncExternalStore } from 'react';
import { estaCubierta, origenDe, resolverFoto, type FotoResuelta } from '@/lib/fotoContrato';
import { asegurarIndice, consultarIndice, suscribirse, versionActual } from '@/lib/fotoIndice';
import { useEmpresaDeLaTienda } from '@/context/StoreProvider';

const ORIGEN = origenDe(import.meta.env.VITE_SUPABASE_URL);

/**
 * Copias livianas declaradas para una foto (contrato de imágenes v1, §5).
 * `esperar` es true mientras conviene no pintar todavía: la foto está cubierta, no tiene marca propia y el índice de
 * su empresa no llegó ni venció el tope de 800 ms.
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
  // Con marca propia ya se sabe todo lo necesario: no hace falta esperar el índice.
  return { ...r, esperar: esperar && r.variantes.length === 0 };
}
