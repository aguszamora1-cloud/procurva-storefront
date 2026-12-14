/**
 * Compatibilidad calculada entre una plantilla del catálogo y una tienda
 * (VIS-03.A.8). Función pura: no lee nada, no monta nada.
 *
 * Generaliza la regla fija de lib/templateApp (sólo minorista y sin outfits
 * activos, igual para las tres v1): cada plantilla declara en qué tipos de
 * tienda sirve y qué capacidades resuelve, y la tienda dice qué usa.
 *
 *   1. El tipo de tienda tiene que estar entre los de la plantilla.
 *   2. Toda capacidad que la tienda USA tiene que estar declarada.
 *   3. Lo que la plantilla no declara tiene que estar LEÍDO: si falta saber si
 *      la tienda lo usa, no se monta («verificando» mientras se lee, Classic si
 *      la lectura falló). Nunca se pinta una plantilla sin haber leído.
 *   4. Lo que la plantilla sí declara no hace falta leerlo.
 *
 * Para una entrada equivalente a las v1 da la misma decisión que
 * decideTemplateApp en todas las combinaciones (scripts/vis03a/c16-registro).
 *
 * A.8: nada de la tienda la usa todavía. Las v1 se siguen decidiendo con
 * lib/templateApp, sin cambios. Lo que NO decide: si la plantilla está
 * publicada para esa empresa (manda el servidor) ni su estado (catalog.ts).
 */
import { outfitSurfaces, outfitsUsage, type OutfitRowSummary, type OutfitsGateConfig } from '@/lib/outfitsGate';
import { TEMPLATE_CAPABILITIES, isValidCatalogEntry, type TemplateCapability, type TemplateCatalogEntry } from './catalog';

/**
 * Lo que se sabe del uso de una capacidad en la tienda:
 *   'usa' / 'no-usa'   leído;
 *   'leyendo'          pedido, sin respuesta;
 *   'sin-verificar'    no se leyó o la lectura falló.
 */
export type CapabilityUse = 'usa' | 'no-usa' | 'leyendo' | 'sin-verificar';

export interface StoreUsage {
  /** Tipo de ESTA tienda (retail | wholesale). */
  storeType: string | null | undefined;
  /** Uso de cada capacidad. La que falte cuenta como 'sin-verificar'. */
  uses: Partial<Record<TemplateCapability, CapabilityUse>>;
}

export type RecipeGateBlock =
  /** La entrada no es válida. */
  | 'entrada-invalida'
  /** El tipo de tienda no está entre los de la plantilla. */
  | 'tipo-de-tienda'
  /** La tienda usa algo que la plantilla no declara. */
  | 'capacidad'
  /** Falta leer algo: pantalla de carga, todavía no se pinta nada. */
  | 'verificando'
  /** Algo no se pudo leer: Classic. */
  | 'sin-verificar';

export type RecipeGateDecision =
  | { mount: true; block: null; missing: readonly TemplateCapability[] }
  | { mount: false; block: RecipeGateBlock; missing: readonly TemplateCapability[] };

/** Decisión pura. `missing` = capacidades que la tienda usa y la plantilla no declara. */
export function recipeGate(entry: TemplateCatalogEntry, usage: StoreUsage): RecipeGateDecision {
  if (!isValidCatalogEntry(entry)) return { mount: false, block: 'entrada-invalida', missing: [] };
  if (!(entry.stores as readonly string[]).includes(String(usage.storeType))) return { mount: false, block: 'tipo-de-tienda', missing: [] };
  const undeclared = TEMPLATE_CAPABILITIES.filter((c) => !entry.capabilities.includes(c));
  const state = (c: TemplateCapability): CapabilityUse => {
    const v = usage.uses[c];
    return v === 'usa' || v === 'no-usa' || v === 'leyendo' ? v : 'sin-verificar';
  };
  const missing = undeclared.filter((c) => state(c) === 'usa');
  if (missing.length) return { mount: false, block: 'capacidad', missing };
  if (undeclared.some((c) => state(c) === 'leyendo')) return { mount: false, block: 'verificando', missing: [] };
  if (undeclared.some((c) => state(c) === 'sin-verificar')) return { mount: false, block: 'sin-verificar', missing: [] };
  return { mount: true, block: null, missing: [] };
}

/** Lectura de outfits activos, con la misma forma que lib/templateApp (OutfitsProbe). */
export type OutfitsRead = 'sin-leer' | 'leyendo' | 'error' | readonly OutfitRowSummary[];

/**
 * Uso de la capacidad `outfits`, con el criterio del servidor y de
 * lib/templateApp: sólo `false` apaga una superficie; con todas apagadas no se
 * usa (y no hace falta leer); si alguna está prendida, depende de que la empresa
 * tenga outfits activos, y eso se tiene que haber leído.
 */
export function outfitsUse(i: { outfitsSection: unknown; mostrarOutfit: unknown; outfits: OutfitsRead }): CapabilityUse {
  const cfg: OutfitsGateConfig = {
    storeType: 'retail',
    isPro: true,
    sections: { outfits: i.outfitsSection !== false },
    complementaryBlock: { mostrarOutfit: i.mostrarOutfit !== false },
  };
  if (outfitSurfaces(cfg).length === 0) return 'no-usa';
  if (i.outfits === 'sin-leer' || i.outfits === 'leyendo') return 'leyendo';
  if (!Array.isArray(i.outfits)) return 'sin-verificar';
  return outfitsUsage(cfg, i.outfits).active ? 'usa' : 'no-usa';
}

/** Uso de la capacidad `mayorista`: lo dice el tipo de tienda. */
export function mayoristaUse(storeType: string | null | undefined): CapabilityUse {
  return storeType === 'retail' ? 'no-usa' : storeType === 'wholesale' ? 'usa' : 'sin-verificar';
}
