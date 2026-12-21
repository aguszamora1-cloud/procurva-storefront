import type { Recipe } from '../shared/recipe';
import { galeriaKit } from './Galeria';

/** Contrato de la receta. El registro privado resuelve las fuentes desde disco. */
export const galeriaRecipe: Recipe = {
  id: 'galeria',
  kit: galeriaKit,
  fonts: {
    href: galeriaKit.fontsHref,
    preconnect: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
  },
  sections: { exclusive: [], optional: [] },
  paint: 'retenido',
  privacy: 'footer',
};
