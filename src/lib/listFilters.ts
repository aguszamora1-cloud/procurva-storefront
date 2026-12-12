/**
 * Filtros del listado clásico (/productos) en la URL.
 *
 * Los filtros viven en la URL para que el link se pueda compartir tal como se
 * ve: `/productos?talle=40`, `/productos?talle=39&talle=40&color=Negro`.
 *
 * Varios valores de un mismo filtro van REPITIENDO el parámetro, no separados
 * por coma: hay categorías con coma en el nombre ("Remeras, musculosas") y
 * talles con coma decimal ("39,5").
 *
 * `talle`, `q` y `orden` son los mismos nombres que usan las plantillas nuevas
 * (templates/shared/commerce.ts): un link con ?talle= sirve en cualquier tienda.
 */

/** Parámetros de URL de cada filtro de lista. */
export const FILTER_PARAMS = {
  cats: 'categoria',
  segments: 'segmento',
  brands: 'marca',
  sizes: 'talle',
  colors: 'color',
} as const;

export const PRICE_MIN_PARAM = 'precio_min';
export const PRICE_MAX_PARAM = 'precio_max';

/** Todos los parámetros que «Limpiar filtros» saca de la URL. */
export const ALL_FILTER_PARAMS: readonly string[] = [...Object.values(FILTER_PARAMS), PRICE_MIN_PARAM, PRICE_MAX_PARAM];

/** Normaliza texto para comparar sin distinguir acentos ni mayúsculas. */
export const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Clave para agrupar valores cargados a mano: "JORDAN", "Jordan " y "jordán" son la misma marca. */
export const groupKey = (s: string) => norm(s).replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Traduce los valores que vienen en la URL a las opciones reales del filtro.
 *
 * El link lo escribe una persona: `?talle=xl` tiene que marcar "XL" y
 * `?color=negro` tiene que marcar "Negro". Se compara por groupKey y se
 * devuelve la etiqueta tal como está en el filtro, que es contra la que se
 * comparan los productos.
 *
 * Un valor que no coincide con ninguna opción se descarta (no filtra nada),
 * salvo con `keepUnknown`: ahí se conserva tal cual. Lo usa la categoría, que
 * ya se aceptaba en la URL antes de que cargara la lista de categorías.
 */
export function resolveFilterValues(raw: readonly string[], options: readonly string[], keepUnknown = false): Set<string> {
  const byKey = new Map<string, string>();
  options.forEach((o) => {
    const k = groupKey(o);
    if (!byKey.has(k)) byKey.set(k, o);
  });
  const exact = new Set(options);
  const out = new Set<string>();
  raw.forEach((value) => {
    const v = value.trim();
    if (!v) return;
    if (exact.has(v)) out.add(v);
    else {
      const match = byKey.get(groupKey(v));
      if (match != null) out.add(match);
      else if (keepUnknown) out.add(v);
    }
  });
  return out;
}

/** Copia de `params` con el filtro `name` reemplazado por `values` (sin valores, se quita). */
export function withFilterValues(params: URLSearchParams, name: string, values: Iterable<string>): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(name);
  for (const v of values) next.append(name, v);
  return next;
}

/** Copia de `params` con `value` agregado o quitado del filtro `name`, partiendo de lo ya seleccionado. */
export function toggleFilterValue(params: URLSearchParams, name: string, selected: ReadonlySet<string>, value: string): URLSearchParams {
  const nextValues = new Set(selected);
  if (nextValues.has(value)) nextValues.delete(value);
  else nextValues.add(value);
  return withFilterValues(params, name, nextValues);
}

/** Precio de la URL: sólo números no negativos; cualquier otra cosa es "sin tope". */
export function priceParam(value: string | null): string {
  const v = (value ?? '').trim();
  if (v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? v : '';
}

/** Copia de `params` sin ningún filtro (deja búsqueda, orden y sección). */
export function withoutFilters(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  ALL_FILTER_PARAMS.forEach((p) => next.delete(p));
  return next;
}
