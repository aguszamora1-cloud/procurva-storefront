/**
 * Núcleo de plantillas · Datos del comercio que una plantilla puede afirmar (VIS-03.A.2).
 *
 * storeConfig (lib/storeConfig.ts) completa con valores por defecto lo que el
 * comercio nunca guardó, y la configuración ya normalizada no dice cuál es cuál.
 * Classic muestra esos valores como si fueran del comercio; las plantillas (mismo
 * criterio que FIN0 en Atelier 1 y A4 en Atelier 2) sólo muestran lo que se puede
 * distinguir como configurado. Ningún número ni texto cambia: acá sólo se decide
 * si se muestra.
 *
 * Nada se decide comparando textos con un valor por defecto: storeConfig expone
 * la presencia del dato guardado (`installmentsExplicit`,
 * `shippingPromiseTitleExplicit`). Lo que no se puede demostrar, no se muestra.
 *
 * Sale tal cual de atelier2/facts.ts, que queda como reexportación. Lógica pura:
 * sin React, sin la tienda, sin CSS y sin decisiones de ninguna plantilla.
 * Protecciones: scripts/installments-explicit.test.mjs,
 * scripts/shipping-promise-explicit.test.mjs, scripts/classic-fix-01-d.test.mjs (3b)
 * y scripts/vis03a/c11-extracciones.test.mjs.
 */
import type { StoreConfig } from '@/lib/types';

/**
 * Renglón de cuotas (installmentsLabel): sólo con una configuración explícita del
 * comercio. `installmentsExplicit` (storeConfig) dice si `card_installments` está
 * guardado; sin la clave, el 3 es el valor por defecto y no se anuncia. El
 * «Texto informativo Tarjeta» también es explícito: lo escribe el comercio y
 * nunca tiene valor por defecto. Con 0 el comercio eligió no anunciar cuotas
 * (installmentsLabel ya devuelve vacío, también para el texto).
 */
export function installmentsBacked(c: Pick<StoreConfig, 'installmentsCount' | 'installmentsExplicit' | 'cardPaymentText'>): boolean {
  if (c.installmentsCount <= 0) return false;
  return c.installmentsExplicit === true || Boolean(c.cardPaymentText);
}

/**
 * Promesa de envío: qué renglones mostrar, o null para no mostrarla.
 * - Apagada por el comercio (shipping_promise_enabled), no se muestra; la
 *   visibilidad del bloque en el diseño de la ficha la decide la plantilla.
 * - Título: sólo si el comercio lo guardó (`shippingPromiseTitleExplicit`); sin
 *   la clave, «Envío rápido» es el valor por defecto y no se anuncia.
 * - Subtítulo: storeConfig no le pone valor por defecto, así que un subtítulo
 *   con texto siempre es el que guardó el comercio.
 */
export function shippingPromiseLines(
  c: Pick<StoreConfig, 'shippingPromiseEnabled' | 'shippingPromiseTitle' | 'shippingPromiseTitleExplicit' | 'shippingPromiseSubtitle'>,
): { title: string; subtitle: string } | null {
  if (!c.shippingPromiseEnabled) return null;
  const title = c.shippingPromiseTitleExplicit === true ? c.shippingPromiseTitle.trim() : '';
  const subtitle = c.shippingPromiseSubtitle.trim();
  return title || subtitle ? { title, subtitle } : null;
}
