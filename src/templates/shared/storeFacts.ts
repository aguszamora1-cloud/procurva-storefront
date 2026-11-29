/**
 * FIN0 · Reglas puras de las plantillas para mostrar SÓLO lo que la tienda
 * respalda (probadas en scripts/template-fin0.test.mjs).
 */
import { DEFAULT_PURCHASE_FLOW } from '@/lib/storeConfig';
import type { StoreConfig } from '@/lib/types';

/**
 * Peso óptico del logo: `1 / √(ancho / alto)`. Con la misma «superficie», un logo
 * cuadrado va más alto que uno apaisado y uno vertical más alto todavía (cada
 * plantilla lo acota con su alto mínimo y máximo en CSS, vía `--mark-k`). Con un
 * alto máximo fijo para todos, un logo cuadrado quedaba en 34 px y uno muy ancho
 * llenaba el encabezado. Proporción acotada (0,4 a 6) para que un archivo raro no
 * dispare el tamaño. Sin medidas válidas: 1.
 */
export function logoWeight(naturalWidth: number, naturalHeight: number): number {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return 1;
  const ratio = Math.min(6, Math.max(0.4, naturalWidth / naturalHeight));
  return Math.round((1 / Math.sqrt(ratio)) * 1000) / 1000;
}

const normStep = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const FACTORY_STEPS = new Set(DEFAULT_PURCHASE_FLOW.map((s) => `${normStep(s.name)}|${normStep(s.detail)}`));
const isFactoryStep = (s: { name: string; detail: string }) => FACTORY_STEPS.has(`${normStep(s.name)}|${normStep(s.detail)}`);

/**
 * Pasos de «Así funciona tu compra» que escribió el comercio, en Classic y en
 * las plantillas (CLASSIC-FIX-01, H9). Los textos de fábrica
 * (DEFAULT_PURCHASE_FLOW) son promesas genéricas («Pagás con tarjeta,
 * transferencia o efectivo», «En 24hs hábiles», «Envío gratis · 2-5 días al
 * interior», «Con seguimiento en tiempo real») que la tienda nunca confirmó.
 *
 * - Sin pasos guardados (storeConfig devuelve la MISMA lista de fábrica) o
 *   apagado por el comercio: nada.
 * - Guardados pero todos iguales a los de fábrica: nada. El editor del ERP
 *   muestra los cuatro de fábrica y guarda los cuatro en cuanto el comercio toca
 *   cualquiera (un estado, el orden), así que «guardado» no es «escrito por él».
 * - Mezcla: los pasos que el comercio escribió van tal cual (su texto es su
 *   responsabilidad); los que siguen idénticos a fábrica conservan el nombre,
 *   que es neutro, y pierden el detalle, que es la promesa.
 */
export function merchantPurchaseSteps(config: Pick<StoreConfig, 'purchaseFlowEnabled' | 'purchaseFlowSteps'>): StoreConfig['purchaseFlowSteps'] {
  if (!config.purchaseFlowEnabled || config.purchaseFlowSteps === DEFAULT_PURCHASE_FLOW) return [];
  const steps = config.purchaseFlowSteps.filter((s) => s.name.trim());
  if (steps.every(isFactoryStep)) return [];
  return steps.map((s) => (isFactoryStep(s) ? { ...s, detail: '' } : s));
}
