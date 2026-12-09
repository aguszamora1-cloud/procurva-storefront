/**
 * Adaptador de React del estado de una página (VIS-03.A.7a).
 *
 * Recibe lo que ya leyó la página (por ejemplo `useProducts`: cargando, error y
 * `reload`) y devuelve el estado único de core/states/page.ts. No vuelve a leer
 * productos: cada lectura de `useProducts` es una consulta, así que la hace una
 * sola vez quien arma la página y se la pasa a este hook.
 */
import { useMemo } from 'react';
import { pageState, type PageState } from '../core/states/page';

export interface PageSource {
  isLoading: boolean;
  error?: string | null;
  /** Vuelve a pedir los datos («Reintentar»). */
  reload: () => void;
}

export function usePageState(source: PageSource, shown: { count?: number | null; exists?: boolean | null } = {}): PageState {
  const { isLoading, error, reload } = source;
  const { count, exists } = shown;
  return useMemo(() => pageState({ loading: isLoading, error, count, exists }, reload), [isLoading, error, count, exists, reload]);
}
