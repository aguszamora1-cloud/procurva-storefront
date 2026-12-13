/**
 * Bolsa, lógica común del resumen (VIS-03 · H6). Extraída de la bolsa de Atelier 2.
 *
 * Todo sale de lo mismo que usa Classic y el checkout: filas, subtotal y cupón de
 * useCartView (shared/ui → cartRows → lib/cartAmounts) y el «Ahorrás $X» de la promoción
 * por cantidad de useCartPromos (quantitySavings, igual que la bolsa de Classic). Ningún
 * cálculo nuevo. Las plantillas no tocan el carrito directo: cambian cantidades con
 * `row.qty` y quitan con `row.remove` (atelier2-guards y c17-mostrador).
 */
import { useCartPromos } from '@/hooks/useCartPromos';
import { useCartView } from './ui';

export function useCartPanel() {
  const view = useCartView();
  const { quantitySavings } = useCartPromos();
  return { ...view, quantitySavings };
}

export type CartPanel = ReturnType<typeof useCartPanel>;
