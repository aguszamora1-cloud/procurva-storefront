/**
 * Núcleo · Composición de una foto según su resolución real (VIS-03 · ajustes de Mostrador V2).
 *
 * Una plantilla no estira una foto chica para llenar el ancho: decide la composición con
 * los píxeles que la foto TIENE. Es una regla pura (sin DOM) para poder probarla y para que
 * la use cualquier plantilla: la portada, el lookbook y cualquier banner del comercio.
 *
 *  - `pleno`: la foto alcanza para el ancho del marco (densidad ≥ MIN_DENSITY): va a todo
 *    el ancho, como hasta ahora. En celular casi siempre es este caso: una captura de
 *    Instagram de 556 px cubre de sobra 390 px.
 *  - `lamina`: una foto chica sola. Va a su tamaño real (nunca más grande) sobre la celda
 *    de la plantilla, al lado de un bloque de texto con datos reales de la tienda.
 *  - `tira`: varias fotos chicas verticales o cuadradas (lookbook, capturas de un posteo).
 *    Van juntas, lado a lado, cada una a su tamaño real o menos: llenan el ancho sin estirarse.
 *
 * Las medidas son las de la foto ORIGINAL. Si la tienda sirve copias livianas con srcset
 * (STOREFRONT-PERF-01, P1), `naturalWidth` es la de la copia elegida y no sirve para decidir:
 * las medidas tienen que venir con el dato del banner (ancho y alto del original).
 */

export type MediaFit = 'pleno' | 'lamina' | 'tira';

export interface MediaSize {
  w: number;
  h: number;
}

/**
 * Píxeles de foto por píxel CSS que se aceptan antes de cambiar de composición. 0,8 = se
 * tolera agrandar hasta un 25 % (no se nota); por debajo, la foto se ve borrosa.
 */
export const MIN_DENSITY = 0.8;

/** Máximo de fotos de una tira en una fila; con más, la fila se desplaza. */
export const STRIP_MAX = 3;

const valid = (s: MediaSize | null | undefined): s is MediaSize => !!s && s.w > 0 && s.h > 0;

/** Densidad con la que se vería la foto a todo el ancho del marco (en px CSS). */
export function density(size: MediaSize, frameWidth: number): number {
  return frameWidth > 0 ? size.w / frameWidth : Infinity;
}

/**
 * Composición para un grupo de fotos (los banners de la portada o las fotos de un lookbook).
 * Decide con la PRIMERA (la que espera el primer pintado): las demás de un mismo grupo suelen
 * venir del mismo lugar y con la misma medida. `frameWidth`: el ancho del marco en px CSS.
 */
export function mediaFit(first: MediaSize | null | undefined, count: number, frameWidth: number): MediaFit {
  if (!valid(first) || !(frameWidth > 0)) return 'pleno';
  if (density(first, frameWidth) >= MIN_DENSITY) return 'pleno';
  const upright = first.h >= first.w * 0.9;
  return upright && count >= 2 ? 'tira' : 'lamina';
}
