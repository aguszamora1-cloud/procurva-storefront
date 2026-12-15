/**
 * Adaptador React del botón de compra de la ficha (VIS-03.A.4).
 *
 * La decisión es del núcleo (core/pdp/buy.ts). Acá se resuelve la interacción:
 * llevar el scroll al selector que falta y enfocar su primer botón habilitado,
 * igual que buyAction / tierBuyAction (shared/commerce.ts), con una diferencia
 * deliberada: el destino se busca DENTRO de la ficha (`rootRef`), no en todo el
 * documento con un selector de clase. Así ningún otro formulario o botón de la
 * página (newsletter, bolsa, otra ficha) puede quedar como destino.
 *
 * Lo usa Atelier 2. Las v1 siguen con buyAction / tierBuyAction sin cambios.
 * Equivalencia con la base: scripts/vis03a/c11-extracciones.test.mjs.
 */
import { useRef } from 'react';
import type { TierIssue } from '@/lib/tierPurchase';
import { buyStep, tierBuyStep } from '../core/pdp/buy';

/** Dónde buscar el destino: la raíz de la ficha (o null si todavía no está montada). */
type BuyRoot = { querySelector<E extends Element = Element>(selectors: string): E | null };

function goTo(target: HTMLElement | null | undefined) {
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true });
}

/** Manejadores de compra sobre una raíz. Separado del hook para poder probarlo sin React. */
export function buyHandlers(getRoot: () => BuyRoot | null) {
  return {
    /** Producto suelto: agrega, o lleva al primer selector de la ficha. */
    buy: (pdp: { canAdd: boolean; add: () => void }) => () => {
      if (buyStep(pdp) === 'add') return pdp.add();
      goTo(getRoot()?.querySelector<HTMLElement>('fieldset'));
    },
    /** Escalones: agrega el grupo, o lleva a la unidad incompleta (o al primer selector). */
    tierBuy: (tier: { tierValid: boolean; tierIssue: TierIssue; handleAddTier: () => void }) => () => {
      const step = tierBuyStep(tier);
      if (step.kind === 'add') return tier.handleAddTier();
      if (step.kind !== 'unit') return;
      const root = getRoot();
      goTo(root?.querySelector<HTMLElement>(`[data-unit="${step.unit}"]`) ?? root?.querySelector<HTMLElement>('fieldset'));
    },
  };
}

/** `rootRef` va en el elemento raíz de la ficha; `buy` y `tierBuy` arman el onClick del botón. */
export function useBuy() {
  const rootRef = useRef<HTMLDivElement>(null);
  return { rootRef, ...buyHandlers(() => rootRef.current) };
}
