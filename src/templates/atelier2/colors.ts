/**
 * Atelier 2 · Colores efectivos.
 *
 * Desde VIS-03.A.2 la lógica vive en el núcleo (core/palette/colors.ts) y este
 * archivo la reexporta con los mismos nombres, para que nada de Atelier 2 ni sus
 * pruebas (scripts/template-atelier2.test.mjs) cambie. Lo único propio del kit es
 * el nombre de las variables: cada rol del núcleo se publica como --a2-<rol>, en
 * el mismo orden de siempre.
 */

import { paletteRoles, templateColors, type PaletteInput } from '../core/palette/colors';

export { AA, SOFT, SOFT_MIN, newsletterButton, readableOn, shiftTo, softSurface } from '../core/palette/colors';

export type Atelier2ColorsInput = PaletteInput;

/** Colores efectivos de Atelier 2 a partir de los cinco del comercio (función pura del núcleo). */
export const atelier2Colors = templateColors;

/** Variables CSS del kit (prefijo --a2-). */
export function atelier2Vars(c: Atelier2ColorsInput): Record<string, string> {
  return Object.fromEntries(Object.entries(paletteRoles(c)).map(([role, value]) => [`--a2-${role}`, value]));
}
