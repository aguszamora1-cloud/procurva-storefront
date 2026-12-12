/**
 * Catálogo de PRUEBA de la entrada de desarrollo (VIS-03.A.8, D-A8-2).
 *
 * El catálogo de la tienda (src/templates/registry/catalog.ts) está vacío: no
 * hay plantillas nuevas publicadas. Para probar el registro con una plantilla
 * real sin registrar nada, esta entrada de prueba describe Atelier 2 y vive
 * sólo acá, fuera de `src/`: ningún build que se publique la conoce.
 *
 * No habilita nada: Atelier 2 sigue sin estar en el registro, ninguna tienda lo
 * puede aplicar y el servidor no lo conoce.
 *
 * Las capacidades son las que la matriz de paridad da por cumplidas en Atelier 2
 * (scripts/vis03a/paridad.json, categoría C, estado «cumple»); la prueba C16
 * exige que coincidan.
 */
import type { TemplateCatalogEntry, TemplateCatalogRef } from '@/templates/registry/catalog';
import type { RecipeLoaders } from '@/templates/registry/recipes';

export const DEV_RECIPE_REF: TemplateCatalogRef = { id: 'atelier-2', version: 1 };

export const DEV_CATALOG: readonly TemplateCatalogEntry[] = [
  {
    id: 'atelier-2',
    version: 1,
    status: 'piloto',
    stores: ['retail'],
    capabilities: ['clarity', 'filtro-marca-segmento', 'probador', 'reels'],
    sections: {
      exclusive: [],
      optional: [],
      shared: ['hero', 'categories', 'featured', 'new_arrivals', 'offers', 'reels', 'stories', 'social_proof', 'newsletter', 'custom'],
    },
    identity: {
      name: 'Atelier 2',
      description: 'Editorial. Fondo papel, títulos con serifa y fotos grandes.',
      family: 'Editorial',
      thumb: { paper: '#f4f1eb', ink: '#1b1916', accent: '#1b1916', line: '#d6d0c5', face: 'serif', dark: false },
    },
    recipe: 'atelier2',
  },
];

/** La receta se baja en diferido, como lo hará la tabla de la tienda. */
export const DEV_RECIPE_LOADERS: RecipeLoaders = {
  atelier2: () => import('@/templates/atelier2/recipe').then((m) => m.atelier2Recipe),
};
