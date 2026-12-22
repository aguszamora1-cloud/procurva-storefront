/**
 * Wrapper tipado del Meta (Facebook) Pixel para el storefront.
 *
 * El snippet BASE del pixel lo inyecta `components/Analytics.tsx` (sólo si el
 * tenant cargó `meta_pixel_id` en su config) y dispara el PageView inicial.
 * Acá centralizamos los EVENTOS de ecommerce, el PageView de navegación SPA y
 * la lógica de Purchase (stash al pagar + disparo en la pantalla de éxito).
 *
 * Todo es no-op si el pixel no está cargado: si el tenant no configuró
 * `meta_pixel_id`, `window.fbq` nunca existe y cada llamada sale temprano. No
 * se hardcodea ningún ID — el pixel siempre lo instala Analytics desde la config
 * del tenant.
 */

import { currencyCode } from './regional';
import { alInstalarEmisores, consentimientoActivo, permitido } from './consent/estado';
import { isGoogleTagLoaded, trackGoogleAddToCart, trackGoogleBeginCheckout, trackGooglePurchase, trackGoogleViewItem } from './googleTag';

export type MetaPixelEvent =
  | 'PageView'
  | 'ViewContent'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'Purchase';

/** Parámetros estándar de los eventos de ecommerce de Meta. */
export interface MetaPixelParams {
  content_ids?: string[];
  content_name?: string;
  content_type?: 'product' | 'product_group';
  value?: number;
  currency?: string;
  num_items?: number;
}

/** Opciones del evento (Meta usa eventID para deduplicar pixel <-> CAPI). */
interface FbqOptions {
  eventID?: string;
}

/** Firma del global `fbq` que instala el snippet base de Meta. */
interface Fbq {
  (command: 'init', pixelId: string): void;
  (command: 'track', event: MetaPixelEvent, params?: MetaPixelParams, options?: FbqOptions): void;
  (command: 'trackCustom', event: string, params?: MetaPixelParams, options?: FbqOptions): void;
  queue?: unknown[];
  loaded?: boolean;
}

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

/** Moneda de los eventos del pixel: la de la tienda (ver lib/regional.ts).
 *  Es funcion y no constante porque el pais se resuelve despues de cargar el modulo. */
export const metaPixelCurrency = (): string => currencyCode();

/** Devuelve el `fbq` del tenant si el pixel está cargado, si no `null` (no-op). */
function getFbq(): Fbq | null {
  if (typeof window === 'undefined') return null;
  // LEG B2: sin `publicidad` (modo activo) el píxel no dispara aunque ya esté cargado.
  if (!permitido('publicidad')) return null;
  const fbq = window.fbq;
  return typeof fbq === 'function' ? fbq : null;
}

/**
 * Dispara un evento estándar del pixel. No-op si el pixel no está cargado.
 * `eventId` (opcional) se pasa como { eventID } → Meta lo usa para deduplicar contra
 * el mismo evento enviado por CAPI (server-side) con ese id.
 */
export function trackMetaPixelEvent(event: MetaPixelEvent, params?: MetaPixelParams, eventId?: string): void {
  // LEG B2: con el build apagado corre en el acto; si no, espera a conocer el modo.
  alInstalarEmisores(() => {
    const fbq = getFbq();
    if (!fbq) return;
    const opts = eventId ? { eventID: eventId } : undefined;
    if (params) fbq('track', event, params, opts);
    else fbq('track', event, undefined, opts);
  });
}

// ── Trackers de ecommerce ──────────────────────────────────────────────────

/** ViewContent: al abrir el detalle de un producto. */
export function trackViewContent(p: { contentId: string; name: string; value: number }, eventId?: string): void {
  trackMetaPixelEvent('ViewContent', {
    content_ids: [p.contentId],
    content_name: p.name,
    content_type: 'product',
    value: p.value,
    currency: metaPixelCurrency(),
  }, eventId);
  trackGoogleViewItem(p);
}

/** AddToCart: al agregar un producto al carrito. */
export function trackAddToCart(p: { contentId: string; name: string; value: number }, eventId?: string): void {
  trackMetaPixelEvent('AddToCart', {
    content_ids: [p.contentId],
    content_name: p.name,
    value: p.value,
    currency: metaPixelCurrency(),
  }, eventId);
  trackGoogleAddToCart(p);
}

/** InitiateCheckout: al entrar al checkout con el carrito cargado. */
export function trackInitiateCheckout(p: { contentIds: string[]; value: number; numItems: number }, eventId?: string): void {
  trackMetaPixelEvent('InitiateCheckout', {
    content_ids: p.contentIds,
    value: p.value,
    currency: metaPixelCurrency(),
    num_items: p.numItems,
  }, eventId);
  trackGoogleBeginCheckout(p);
}

// ── Purchase: stash al iniciar el pago, flush en la pantalla de éxito ───────
//
// El Purchase se dispara SÓLO en los flujos con pasarela online (Mercado Pago /
// GoCuotas), que son los que confirman pago. Como esos flujos redirigen fuera
// del sitio y vuelven a /checkout/success, guardamos los datos del pedido en
// sessionStorage ANTES de redirigir (sobrevive la ida y vuelta en la misma
// pestaña) y los disparamos al volver. La transferencia directa y el cierre por
// WhatsApp NO confirman pago todavía, así que no generan Purchase.

const PENDING_KEY = 'procurva_meta_pending_purchase';
const TRACKED_KEY = 'procurva_meta_tracked_purchases';

/**
 * event_id del Purchase de un pedido. Es DETERMINÍSTICO a propósito: el pixel lo dispara
 * acá con este id y el servidor (track-event, llamado por el webhook de pago cuando el
 * cobro queda confirmado) manda el mismo Purchase a la Conversions API con el MISMO id →
 * Meta deduplica aunque viajen por caminos distintos y en momentos distintos.
 * Espejo de `purchaseEventId` en supabase/functions/track-event/index.ts: cambiar juntos.
 */
export const purchaseEventId = (orderId: string) => `purchase-${orderId}`;

export interface PendingPurchase {
  orderId: string;
  value: number;
  contentIds: string[];
  numItems: number;
  /** Id compartido pixel <-> CAPI (ver purchaseEventId). */
  eventId?: string;
}

/**
 * Guarda los datos de la compra antes de redirigir a la pasarela. Idempotente:
 * un stash nuevo pisa al anterior. No-op si sessionStorage no está disponible.
 */
export function stashPendingPurchase(p: PendingPurchase): void {
  // LEG B2. No conservar una conversión sin permiso mientras se vuelve del pago.
  if (!permitido('publicidad') && !permitido('analitica')) {
    clearStash();
    return;
  }
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
  } catch {
    /* sessionStorage no disponible: simplemente no se trackea Purchase */
  }
}

/**
 * Id del pedido de la compra pendiente (si hay stash), sin disparar nada. La pantalla de
 * éxito lo usa para confirmar en la base que ESE pedido está pagado antes de disparar.
 */
export function peekPendingPurchaseOrderId(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingPurchase;
    return p && typeof p.orderId === 'string' && p.orderId ? p.orderId : null;
  } catch {
    return null;
  }
}

/** IDs de pedidos ya trackeados (dedup ante recargas de la pantalla de éxito). */
function readTracked(): string[] {
  try {
    const raw = localStorage.getItem(TRACKED_KEY);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function markTracked(orderId: string): void {
  try {
    // Mantenemos sólo los últimos 50 para no crecer sin límite.
    const next = [...readTracked().filter((id) => id !== orderId), orderId].slice(-50);
    localStorage.setItem(TRACKED_KEY, JSON.stringify(next));
  } catch {
    /* noop */
  }
}

function clearStash(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* noop */
  }
}

/**
 * Dispara Purchase una sola vez por pedido en la pantalla de éxito.
 *
 * Devuelve `true` cuando ya no queda nada pendiente (disparó, no había stash, o
 * el pedido ya estaba trackeado) y `false` cuando hay una compra pendiente pero
 * el pixel todavía no terminó de cargar — la pantalla de éxito reintenta unas
 * veces (al volver de la pasarela el tenant puede resolver de forma asíncrona).
 */
export function flushPendingPurchase(): boolean {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(PENDING_KEY);
  } catch {
    return true;
  }
  if (!raw) return true; // nada que disparar

  let p: PendingPurchase | null = null;
  try {
    p = JSON.parse(raw) as PendingPurchase;
  } catch {
    p = null;
  }
  if (!p || !p.orderId) {
    clearStash();
    return true;
  }

  // Dedup: si recargás la pantalla de éxito, no re-disparamos el mismo pedido.
  if (readTracked().includes(p.orderId)) {
    clearStash();
    return true;
  }

  // El Purchase server-side (Conversions API) ya NO sale de acá: lo manda el webhook de
  // pago (MercadoPago / GoCuotas) cuando el cobro queda confirmado, con el mismo event_id
  // (purchaseEventId). Desde el navegador cualquiera podía inventar compras. Acá sólo el
  // pixel y la etiqueta de Google.

  // Ni el pixel ni la etiqueta de Google cargados todavía: dejamos el stash y pedimos
  // reintento. Analytics instala los dos snippets en el mismo render, así que cuando
  // aparece uno ya están los dos.
  // LEG B2: en modo activo, sin `publicidad` ni `analitica` no hay nada que
  // esperar: la compra no se informa desde el navegador y el pendiente se descarta.
  if (consentimientoActivo() && !permitido('publicidad') && !permitido('analitica')) {
    clearStash();
    return true;
  }
  const fbq = getFbq();
  if (!fbq && !isGoogleTagLoaded()) return false;

  if (fbq) {
    trackMetaPixelEvent('Purchase', {
      content_ids: p.contentIds,
      content_type: 'product',
      value: p.value,
      currency: metaPixelCurrency(),
      num_items: p.numItems,
    }, p.eventId || purchaseEventId(p.orderId));
  }
  // Conversión de Google Ads / GA4; transaction_id evita contar dos veces el pedido.
  trackGooglePurchase(p);
  markTracked(p.orderId);
  clearStash();
  return true;
}
