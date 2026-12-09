/**
 * Datos del menú para las plantillas (VIS-03.A.7a).
 *
 * No hay reglas propias: las entradas salen de `desktopNavEntries`, la misma
 * función que arma la navegación de Classic (productos, categorías, promociones
 * vigentes, Outfits según capacidad y los ítems del comercio, en ese orden). Acá
 * sólo se les da la forma que consume una plantilla. Que el menú sea una barra,
 * un panel o una hoja lo decide cada plantilla: esto son datos.
 *
 * Los lee `shared/useChrome.ts` (useMenu), que es quien habla con la tienda.
 */
import { desktopNavEntries, isPrimaryEntry, type NavEntry } from '@/components/header/navEntries';

export type MenuEntry = NavEntry;
/** Lo que entrega `useHeaderNav` de Classic (categorías, promociones, Outfits, ítems del comercio). */
export type MenuSource = Parameters<typeof desktopNavEntries>[0];
/** Dirección de la página de una promoción (`promoPath` de Classic). */
export type PromoHref = Parameters<typeof desktopNavEntries>[1];

export interface MenuData {
  /** Todas las entradas, en el orden de Classic. */
  entries: MenuEntry[];
  /** Las fijas: productos, categorías, promociones y Outfits. */
  primary: MenuEntry[];
  /** Las del comercio: páginas, enlaces y seguimiento de pedido, en su orden. */
  secondary: MenuEntry[];
}

export function menuData(source: MenuSource, promoTo: PromoHref): MenuData {
  const entries = desktopNavEntries(source, promoTo);
  return {
    entries,
    primary: entries.filter((e) => isPrimaryEntry(e)),
    secondary: entries.filter((e) => !isPrimaryEntry(e)),
  };
}

export type ExternalEntry = Extract<MenuEntry, { kind: 'external' }>;
export type TrackingEntry = Extract<MenuEntry, { kind: 'tracking' }>;

export interface ExternalLinkProps {
  href: string;
  target?: '_blank';
  rel?: 'noopener noreferrer';
}

/**
 * Atributos de un enlace externo del comercio. La pestaña nueva es decisión del
 * comercio («abrir en pestaña nueva» del editor), no de la plantilla: igual que
 * en la navegación de Classic.
 */
export function externalLinkProps(entry: ExternalEntry): ExternalLinkProps {
  return entry.newTab ? { href: entry.url, target: '_blank', rel: 'noopener noreferrer' } : { href: entry.url };
}

export interface TrackingData {
  label: string;
  help: string;
  carriers: Array<{ name: string; url: string }>;
}

/** Datos del seguimiento de pedido: los mismos que recibe el formulario de Classic. */
export function trackingData(entry: TrackingEntry): TrackingData {
  return { label: entry.label, help: entry.item.help, carriers: entry.item.carriers };
}
