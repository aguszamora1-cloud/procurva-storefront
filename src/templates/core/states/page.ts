/**
 * Estado de una página de la tienda (VIS-03.A.7a).
 *
 * Para cada combinación de «cargando», error, cantidad y existencia hay un solo
 * estado, con el mismo orden que usa Classic en sus listados (primero cargando,
 * después el error, después el contenido):
 *
 *   cargando                 → loading
 *   hubo un error            → error (siempre con «Reintentar»)
 *   lo pedido no existe      → missing
 *   no hay nada para mostrar → empty
 *   en cualquier otro caso   → ready
 *
 * Un error nunca se muestra como «no hay productos»: va antes que el vacío.
 * Cómo se dibuja cada estado es de cada plantilla.
 */
export interface PageFacts {
  loading: boolean;
  /** Mensaje del error, o null/undefined/'' si no hubo. */
  error?: string | null;
  /** Cuántas cosas hay para mostrar; sin dato, no se evalúa el vacío. */
  count?: number | null;
  /** false = lo pedido (un producto, una categoría) no existe. */
  exists?: boolean | null;
}

export type PageState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'missing' }
  | { status: 'empty' }
  | { status: 'ready' };

export type PageStatus = PageState['status'];

export function pageState(facts: PageFacts, retry: () => void): PageState {
  if (facts.loading) return { status: 'loading' };
  if (facts.error) return { status: 'error', message: facts.error, retry };
  if (facts.exists === false) return { status: 'missing' };
  if (facts.count === 0) return { status: 'empty' };
  return { status: 'ready' };
}
