/**
 * Diseños de la sección personalizada «Categorías» (catalog_custom_sections,
 * section_type 'categories', clave `content.layout`).
 *
 *  - 'grid'       la grilla de siempre (columnas + estilo de card).
 *  - 'stripes'    franjas: una categoría por fila, foto panorámica.
 *  - 'editorial'  la primera grande y el resto en filas de dos o tres.
 *
 * Una sección sin `layout` (todas las que existen hoy) o con cualquier valor que
 * no sea exactamente uno de los nuevos es 'grid': se ve igual que siempre.
 *
 * Lógica pura, sin React ni imports: la prueba scripts/category-layouts.test.mjs
 * la corre directo con Node.
 */

export type CategoriesLayout = 'grid' | 'stripes' | 'editorial';

/** Valor guardado → diseño. Sólo 'stripes' o 'editorial' exactos cambian algo. */
export function resolveCategoriesLayout(raw: unknown): CategoriesLayout {
  return raw === 'stripes' || raw === 'editorial' ? raw : 'grid';
}

/** Lugar de una categoría en el celular (grilla de 2 columnas). */
export type EditorialMobileSlot = 'lead' | 'half' | 'wide';
/** Lugar de una categoría en tablet y escritorio (grilla de 6 columnas). */
export type EditorialDesktopSlot = 'lead' | 'half' | 'third' | 'wide';

export interface EditorialSlot {
  mobile: EditorialMobileSlot;
  desktop: EditorialDesktopSlot;
}

/**
 * Reparto del diseño editorial para `count` categorías, en el orden del comercio.
 *
 * La primera es siempre la destacada (ancho completo). El resto:
 *  - Escritorio: de a dos. Si quedan en número impar, la ÚLTIMA fila lleva tres,
 *    para no dejar una categoría sola a media fila. Con una sola de resto, va a
 *    ancho completo.
 *  - Celular: de a dos. Si quedan en número impar, la última va a ancho completo.
 *
 *   1 → [lead]
 *   2 → [lead, wide]
 *   3 → [lead, half, half]                       (la grande y dos debajo)
 *   4 → [lead, third, third, third]
 *   5 → [lead, half, half, half, half]
 *   6 → [lead, half, half, third, third, third]
 */
export function editorialPlan(count: number): EditorialSlot[] {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (n === 0) return [];
  const plan: EditorialSlot[] = [{ mobile: 'lead', desktop: 'lead' }];
  const rest = n - 1;
  for (let i = 0; i < rest; i++) {
    let desktop: EditorialDesktopSlot;
    if (rest === 1) desktop = 'wide';
    else if (rest % 2 === 1 && i >= rest - 3) desktop = 'third';
    else desktop = 'half';
    const mobile: EditorialMobileSlot = rest % 2 === 1 && i === rest - 1 ? 'wide' : 'half';
    plan.push({ mobile, desktop });
  }
  return plan;
}
