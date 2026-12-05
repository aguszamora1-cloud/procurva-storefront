/**
 * Núcleo de plantillas (VIS-03.A.4): qué hace el botón de compra de la ficha.
 *
 * Sólo la DECISIÓN, sin DOM ni React. Es la misma regla que hoy está dentro de
 * buyAction / tierBuyAction (shared/commerce.ts, que siguen usando las v1):
 *  - producto suelto: si se puede agregar, agrega; si no, hay que llevar al
 *    cliente al primer selector de la ficha (color o talle que falta);
 *  - escalones: grupo completo → agrega; a una unidad le falta algo → llevar a
 *    esa unidad; stock insuficiente (u otro motivo) → no hacer nada: el botón
 *    queda deshabilitado y el aviso explica por qué.
 *
 * Dónde está ese selector y cómo se enfoca lo resuelve el adaptador
 * (shared/useBuy.ts), siempre dentro de la ficha que contiene el botón.
 * Equivalencia con la base: scripts/vis03a/c11-extracciones.test.mjs.
 */
import type { TierIssue } from '@/lib/tierPurchase';

/** Producto suelto: agregar, o llevar a elegir lo que falta. */
export type BuyStep = 'add' | 'choose';

export function buyStep(state: { canAdd: boolean }): BuyStep {
  return state.canAdd ? 'add' : 'choose';
}

/** Escalones: agregar el grupo, llevar a la unidad incompleta o no hacer nada. */
export type TierBuyStep = { kind: 'add' } | { kind: 'unit'; unit: number } | { kind: 'none' };

export function tierBuyStep(state: { tierValid: boolean; tierIssue: TierIssue }): TierBuyStep {
  if (state.tierValid) return { kind: 'add' };
  const issue = state.tierIssue;
  return issue?.kind === 'unit' ? { kind: 'unit', unit: issue.unit } : { kind: 'none' };
}
