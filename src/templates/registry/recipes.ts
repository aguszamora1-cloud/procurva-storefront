/**
 * Tabla de recetas (VIS-03.A.8): dónde está el código que pinta cada plantilla
 * del catálogo. Sólo en la tienda; el ERP no la conoce.
 *
 * Cada receta se carga en diferido, en su propio archivo: una tienda descarga
 * sólo la suya y una tienda de Classic no descarga ninguna. Por eso acá no hay
 * imports directos de ninguna plantilla, sólo `() => import(...)`.
 *
 * La clave es el `recipe` de la entrada del catálogo y el nombre de la carpeta:
 * `<recipe>` → la carpeta de ese nombre en src/templates, archivo recipe.ts.
 *
 * A.8 (11/12/2026): la tabla nace VACÍA, igual que el catálogo. Nada de la
 * tienda la importa todavía: la usa sólo la entrada de desarrollo (dev/recipe).
 */
import type { Recipe } from '../shared/recipe';
import { TEMPLATE_CATALOG, findCatalogEntry, type TemplateCatalogEntry, type TemplateCatalogRef } from './catalog';

export type RecipeLoader = () => Promise<Recipe>;
export type RecipeLoaders = Readonly<Record<string, RecipeLoader>>;

/** Recetas publicadas (H9: Mostrador). Cada una en su propio archivo, en diferido. */
export const RECIPE_LOADERS: RecipeLoaders = {
  mostrador: () => import('../mostrador/recipe').then((m) => m.mostradorRecipe),
};

export interface RegisteredRecipe {
  entry: TemplateCatalogEntry;
  /** Baja el código, comprueba que es el que el catálogo declara y lo devuelve. */
  load: () => Promise<Recipe>;
}

/** Claves de sección, ordenadas, para comparar sin depender del orden. */
const keys = (list: readonly string[]): string => [...list].sort().join(',');

/**
 * Diferencias entre lo que la entrada declara y lo que la receta ofrece al
 * editor (vacío = coinciden). Las secciones exclusivas y opcionales tienen que
 * ser las mismas, ni más ni menos.
 */
export function recipeMismatch(entry: TemplateCatalogEntry, recipe: Recipe): string[] {
  const out: string[] = [];
  const declared = { exclusive: entry.sections.exclusive.map((s) => s.key), optional: entry.sections.optional.map((s) => s.key) };
  if (keys(declared.exclusive) !== keys(recipe.sections.exclusive)) out.push(`secciones exclusivas: el catálogo declara [${keys(declared.exclusive)}] y la receta ofrece [${keys(recipe.sections.exclusive)}]`);
  if (keys(declared.optional) !== keys(recipe.sections.optional)) out.push(`secciones opcionales: el catálogo declara [${keys(declared.optional)}] y la receta ofrece [${keys(recipe.sections.optional)}]`);
  return out;
}

/**
 * Entrada del catálogo + su receta, por id y versión EXACTOS. `null` si la
 * referencia no está en el catálogo o su receta no está en la tabla: quien llama
 * pinta Classic. No decide si la tienda es compatible (eso es registry/gate).
 */
export function resolveRecipe(
  ref: TemplateCatalogRef | null | undefined,
  catalog: readonly TemplateCatalogEntry[] = TEMPLATE_CATALOG,
  loaders: RecipeLoaders = RECIPE_LOADERS,
): RegisteredRecipe | null {
  const entry = findCatalogEntry(ref, catalog);
  if (!entry || !Object.prototype.hasOwnProperty.call(loaders, entry.recipe)) return null;
  const loader = loaders[entry.recipe];
  if (typeof loader !== 'function') return null;
  return {
    entry,
    load: async () => {
      const recipe = await loader();
      const diff = recipeMismatch(entry, recipe);
      if (diff.length) throw new Error(`La receta «${entry.recipe}» no coincide con ${entry.id}@${entry.version}: ${diff.join('; ')}`);
      return recipe;
    },
  };
}

// La receta piloto nunca se agrega al catálogo público.
export const gallery: TemplateCatalogEntry = {
    id: 'galeria',
    version: 1,
    status: 'piloto',
    stores: ['retail'],
    capabilities: ['clarity', 'trust-badges', 'filtro-marca-segmento', 'probador', 'reels'],
    sections: {
      exclusive: [],
      optional: [],
      shared: ['hero', 'trust_badges', 'categories', 'featured', 'new_arrivals', 'offers', 'reels', 'stories', 'social_proof', 'newsletter', 'custom'],
    },
    identity: {
      name: 'Galería',
      description: 'Colecciones y compra rápida.',
      family: 'Editorial',
      thumb: { paper: '#fcfbf7', ink: '#241e19', accent: '#50242a', line: '#d2c6c2', face: 'sans', dark: false },
    },
    recipe: 'galeria',
};

/** Catálogo cerrado. Nunca se mezcla con la tabla histórica ni resuelve por defecto. */
export const PILOT_CATALOG: readonly TemplateCatalogEntry[] = [gallery];
export const PILOT_LOADERS: RecipeLoaders = import.meta.env.VITE_DESIGN_PILOT === '1' ? {
  galeria: () => import('../galeria/recipe').then((m) => m.galeriaRecipe),
} : {};

export function resolvePilot(ref: TemplateCatalogRef) {
  return resolveRecipe(ref, PILOT_CATALOG, PILOT_LOADERS);
}
