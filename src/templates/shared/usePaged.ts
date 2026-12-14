/**
 * Adaptador de React de «Mostrar más» y la vuelta con «atrás» (VIS-03.A.5a).
 *
 * Reglas en core/catalog/paged.ts; acá, el estado, la sessionStorage de la
 * pestaña y el scroll. Mismo comportamiento que tenía el catálogo de la plantilla.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { pagedMore, pagedRestores, pagedShown, pagedStart, parsePagedSaved, type PagedSaved } from '../core/catalog/paged';

function readSaved(prefix: string, key: string): PagedSaved | null {
  try {
    return parsePagedSaved(sessionStorage.getItem(prefix + key));
  } catch {
    return null;
  }
}

function writeSaved(prefix: string, key: string, v: PagedSaved | null) {
  try {
    if (v) sessionStorage.setItem(prefix + key, JSON.stringify(v));
    else sessionStorage.removeItem(prefix + key);
  } catch {
    /* sin sessionStorage: no se restaura, nada más */
  }
}

export interface Paged<T> {
  visible: T[];
  shown: number;
  total: number;
  more: () => void;
  /** Para `onClickCapture` de la grilla: al abrir una ficha se recuerda dónde estaba. */
  remember: (e: MouseEvent) => void;
}

/**
 * @param prefix  clave de la sessionStorage (por plantilla)
 * @param viewKey ruta + parámetros (pagedViewKey)
 * @param navType tipo de navegación del router ('POP' = volver con «atrás»)
 */
export function usePaged<T>(items: T[], opts: { prefix: string; viewKey: string; navType: string; isLoading: boolean }): Paged<T> {
  const { prefix, viewKey, navType, isLoading } = opts;
  const [paging, setPaging] = useState(() => pagedStart(viewKey, pagedRestores(navType) ? readSaved(prefix, viewKey) : null));
  const shown = pagedShown(paging, viewKey);
  const total = items.length;
  const visible = useMemo(() => items.slice(0, shown), [items, shown]);

  // Volver con «atrás»: una sola vez, cuando ya están los productos.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || isLoading) return;
    restored.current = true;
    const saved = pagedRestores(navType) ? readSaved(prefix, viewKey) : null;
    writeSaved(prefix, viewKey, null);
    if (saved) requestAnimationFrame(() => window.scrollTo({ top: saved.y, left: 0, behavior: 'auto' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  const remember = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) writeSaved(prefix, viewKey, { shown, y: window.scrollY });
  };

  const more = () => setPaging(pagedMore(viewKey, shown));

  return { visible, shown, total, more, remember };
}
