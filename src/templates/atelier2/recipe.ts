/**
 * Receta de Atelier 2 para el host de recetas (VIS-03.A.7b). Sólo desarrollo:
 * Atelier 2 no está en el registro y ninguna tienda puede aplicarlo.
 */
import type { Recipe } from '../shared/recipe';
import { atelier2Kit } from './Atelier2';

export const atelier2Recipe: Recipe = {
  id: 'atelier',
  kit: atelier2Kit,
  fonts: {
    href: atelier2Kit.fontsHref,
    preconnect: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
  },
  // La portada, el listado y la ficha de Atelier 2 anotan sus bloques (useFirstPaintGate): la ruta se retiene como en Classic.
  paint: 'retenido',
  privacy: 'footer',
  // Atelier 2 no trae secciones propias: pinta las de la tienda.
  sections: { exclusive: [], optional: [] },
};
