/**
 * Núcleo de la ficha (VIS-03 · H6): orden de la zona «debajo del producto».
 *
 * Extraído de Atelier 2 (BelowZone) para que lo use cualquier plantilla. Es el orden de
 * BelowProductBlocks de Classic: con diseño guardado, el plan de lib/productLayoutPlan.ts
 * (planBelowProduct); sin diseño, el orden fijo de Classic (videos, secciones
 * personalizadas de esa zona en su orden, reseñas y relacionados). Cada plantilla decide
 * cómo se ve cada bloque y si un bloque no tiene nada que mostrar.
 */
import { planBelowProduct } from '@/lib/productLayoutPlan';

export type BelowItem = { kind: 'block'; token: string } | { kind: 'custom'; id: string; key: string };

/** `below`: los tokens del diseño guardado (null = sin diseño). `customIds`: secciones personalizadas de la zona, en su orden. */
export function belowItems(below: readonly string[] | null, customIds: readonly string[]): BelowItem[] {
  if (!below) {
    return [
      { kind: 'block', token: 'reels' },
      ...customIds.map((id) => ({ kind: 'custom' as const, id, key: id })),
      { kind: 'block', token: 'reviews' },
      { kind: 'block', token: 'related' },
    ];
  }
  return planBelowProduct(below, customIds).map((step) => (step.kind === 'custom' ? { kind: 'custom', id: step.id, key: step.key } : { kind: 'block', token: step.token }));
}
