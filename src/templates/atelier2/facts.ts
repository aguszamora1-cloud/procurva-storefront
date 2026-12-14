/**
 * Atelier 2 · A4: qué datos de la ficha muestra la plantilla.
 *
 * Desde VIS-03.A.2 las reglas de cuotas y de promesa de envío viven en el núcleo
 * (core/facts/facts.ts) y este archivo las reexporta con los mismos nombres, así
 * Atelier 2 y sus pruebas no cambian. Lo único propio del kit es la decisión
 * sobre las insignias de confianza, que sigue acá.
 */

export { installmentsBacked, shippingPromiseLines } from '../core/facts/facts';

/**
 * Insignias de confianza: ocultas en Atelier 2 (decisión de Agus del 26/11,
 * opción B). No se puede demostrar qué etiqueta eligió el comercio: al editar
 * una, el editor guarda las cuatro, y la lista por defecto del editor no es la
 * de la tienda. Pendiente de producto antes de A8: que el editor guarde cada
 * etiqueta sólo cuando el comercio la escribe. Classic no cambia.
 */
export function trustBadgesBacked(): boolean {
  return false;
}
