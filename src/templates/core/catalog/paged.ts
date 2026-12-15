/**
 * Núcleo del catálogo (VIS-03.A.5a): «Mostrar más» y la vuelta con «atrás».
 *
 * Lógica pura: tandas y qué se guarda. El adaptador (shared/usePaged.ts) pone el
 * estado de React, la sessionStorage y el scroll.
 *
 * Reglas (las de Atelier 2, sin cambios):
 *  - se dibujan las tarjetas de a tandas de `CATALOG_PAGE`;
 *  - la tanda depende de la vista (ruta + parámetros): otra vista empieza de cero;
 *  - al abrir una ficha se guarda cuántas tarjetas había y la posición;
 *  - sólo al volver con «atrás» (navegación POP) se recupera, nunca menos de una tanda.
 */
export const CATALOG_PAGE = 24;

export interface PagedSaved {
  shown: number;
  y: number;
}

export interface Paging {
  key: string;
  shown: number;
}

/** Clave de la vista: la tanda y lo guardado son por ruta + parámetros. */
export function pagedViewKey(pathname: string, search: string): string {
  return `${pathname}?${search}`;
}

/** Lo guardado, validado (cualquier otra cosa = nada que recuperar). */
export function parsePagedSaved(raw: string | null): PagedSaved | null {
  try {
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<PagedSaved>;
    return typeof v.shown === 'number' && typeof v.y === 'number' ? { shown: v.shown, y: v.y } : null;
  } catch {
    return null;
  }
}

/** Sólo la vuelta con «atrás» recupera. */
export function pagedRestores(navType: string): boolean {
  return navType === 'POP';
}

/** Primera tanda de la vista: lo guardado (al volver), nunca menos de una tanda. */
export function pagedStart(viewKey: string, saved: PagedSaved | null, page = CATALOG_PAGE): Paging {
  return { key: viewKey, shown: saved ? Math.max(page, saved.shown) : page };
}

/** Tarjetas a mostrar: si cambió la vista, se empieza de cero. */
export function pagedShown(paging: Paging, viewKey: string, page = CATALOG_PAGE): number {
  return paging.key === viewKey ? paging.shown : page;
}

/** Una tanda más. */
export function pagedMore(viewKey: string, shown: number, page = CATALOG_PAGE): Paging {
  return { key: viewKey, shown: shown + page };
}
