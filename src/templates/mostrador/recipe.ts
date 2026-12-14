/**
 * Receta de Mostrador para el host de recetas (VIS-03 · H7). Sólo desarrollo:
 * Mostrador no está en el registro y ninguna tienda puede aplicarlo.
 */
import type { Recipe } from '../shared/recipe';
import { mostradorKit } from './Mostrador';

export const mostradorRecipe: Recipe = {
  id: 'mostrador',
  kit: mostradorKit,
  fonts: {
    href: mostradorKit.fontsHref,
    preconnect: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
  },
  // La portada, el listado y la ficha anotan sus bloques (useFirstPaintGate): la ruta se retiene como en Classic.
  paint: 'retenido',
  privacy: 'footer',
  // Mostrador no trae secciones propias: pinta las de la tienda.
  sections: { exclusive: [], optional: [] },
};
