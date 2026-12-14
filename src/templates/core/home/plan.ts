/**
 * VIS-03.A.6a · Núcleo de la portada: qué bloques propios van, en qué orden y
 * cuántos productos muestra cada uno.
 *
 * Reglas sacadas TAL CUAL de atelier2/Home.tsx (base 8ef09c1 = 0ed9194); C11
 * exige el mismo resultado que la versión en línea. Lógica pura: sin React, sin
 * contextos, sin navegador ni CSS (C3.7). Lo que es del kit (qué producto se ve
 * bien en «recién llegados») llega como función.
 */
import { orderHomeKeys, type FixedHomeKey } from '@/lib/homeOrder';
import type { Product } from '@/lib/types';
import { limitSectionCards, sectionListPath, type HomeSectionKey, type LimitedSectionCards } from '@/lib/homeSections';

/** Bloques propios de la portada. Su orden en pantalla sale de sections_order. */
export const HOME_NATIVE_KEYS: readonly FixedHomeKey[] = ['hero', 'categories', 'featured', 'new_arrivals', 'offers'];

/** Bloques propios en el orden del editor (las claves que faltan, en su lugar de diseño). */
export function homeNativeOrder(sectionsOrder: readonly string[]): FixedHomeKey[] {
  return orderHomeKeys(sectionsOrder, []).filter((k): k is FixedHomeKey => HOME_NATIVE_KEYS.includes(k as FixedHomeKey));
}

/** Destacados: catálogo chico (menos de 24), una fila de 4; si no, 8. */
export function homeFeatured<T>(featured: T[], catalogSize: number): T[] {
  return featured.slice(0, catalogSize < 24 ? 4 : 8);
}

/**
 * Recién llegados: sólo los que sirven (`usable`), sin repetir destacados si
 * alcanza para la composición (3 o más); si no, se muestran igual. 5, 3 o los que haya.
 */
export function homeFresh<T extends { id: string }>(newArrivals: T[], featured: T[], usable: (p: T) => unknown): T[] {
  const ok = newArrivals.filter((p) => usable(p));
  const distinct = ok.filter((p) => !featured.some((f) => f.id === p.id));
  const list = distinct.length >= 3 ? distinct : ok;
  return list.slice(0, list.length >= 5 ? 5 : list.length >= 3 ? 3 : list.length);
}

/** Ofertas: una fila de 4. */
export function homeOffers<T>(offers: T[]): T[] {
  return offers.slice(0, 4);
}

// ── A.9 · Secciones configurables (las mismas reglas que pages/Home.tsx de Classic) ──

/**
 * Tarjetas de una sección de productos con la cantidad que eligió el comercio
 * (`sectionMaxItems`): se expanden por color y RECIÉN AHÍ se cortan, con
 * `limitSectionCards` de Classic (el corte cuenta tarjetas, que es lo que se ve).
 */
export function homeSectionCards(products: Product[], maxItems: number): LimitedSectionCards {
  return limitSectionCards(products, maxItems);
}

/** Encabezado de una sección: la volanta y el título ya resueltos por la tienda; el título del kit si el comercio lo dejó vacío. */
export interface HomeHeading {
  label: string;
  title: string;
}

export function homeHeading(headings: Record<string, { label?: string; title?: string } | undefined>, key: HomeSectionKey, fallback: string): HomeHeading {
  const h = headings[key];
  return { label: (h?.label ?? '').trim(), title: (h?.title ?? '').trim() || fallback };
}

/** Grilla o carrusel, como lo eligió el comercio para esa sección (resuelto por la tienda). */
export function homeDisplay(modes: Record<string, 'grid' | 'carousel' | undefined>, key: HomeSectionKey): 'grid' | 'carousel' {
  return modes[key] === 'carousel' ? 'carousel' : 'grid';
}

/** «Ver todo» de una sección: el listado con el mismo conjunto (`?seccion=`, sectionListPath de Classic). */
export function homeSectionLink(key: HomeSectionKey): string {
  return sectionListPath(key);
}
