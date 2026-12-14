/**
 * CLASSIC-FIX-01 · ÚNICO lugar que decide qué medios de pago y qué cuotas tiene
 * la tienda. Lo usan el checkout (para cobrar), los pies de Classic, Atelier 2 y
 * Momentum, el renglón de cuotas de las fichas y la franja de beneficios.
 *
 * Antes el pie leía unas casillas manuales del editor (y, vacías, inventaba
 * «MercadoPago · Visa · Mastercard · Transferencia · Efectivo») mientras el
 * checkout cobraba con otra regla. Ahora todo sale de acá: lo que la tienda
 * anuncia es exactamente lo que el checkout ofrece.
 *
 * Módulo puro (sin React ni Supabase) para probarlo con node --test.
 */
import type { CheckoutPayMethod, StoreConfig } from './types';
import type { ShippingOption } from './shipping';

export type PayConfig = Pick<StoreConfig, 'mercadopagoEnabled' | 'gocuotasEnabled' | 'whatsapp' | 'transferAccount'> &
  Partial<Pick<StoreConfig, 'hideTransferOnline'>>;

/**
 * Medios que ofrece el checkout según la configuración, SIN mirar la entrega
 * (mismo orden en que se muestran). Reglas, idénticas a las de siempre:
 *  - transferencia: con Mercado Pago, con WhatsApp para pedidos o con una cuenta
 *    bancaria cargada (sin cuenta se paga por MP o se coordina por WhatsApp);
 *  - efectivo: con WhatsApp (se coordina ahí). Además depende de la entrega:
 *    ver `cashScope`;
 *  - dinero en cuenta y tarjeta: sólo con Mercado Pago;
 *  - GoCuotas: sólo con GoCuotas.
 *
 * `hideTransferOnline` (setting `hide_transfer_online`, LAS POPAS 14/12/2026):
 * el comercio no quiere transferencias en la tienda online (evita el paso del
 * comprobante). Sólo se oculta si queda Mercado Pago o GoCuotas, que no dependen
 * de la entrega: una tienda nunca se queda sin ningún medio de pago.
 */
export function storePayMethods(c: PayConfig): CheckoutPayMethod[] {
  const mp = c.mercadopagoEnabled;
  const wa = Boolean(c.whatsapp);
  const list: CheckoutPayMethod[] = [];
  const transferHidden = c.hideTransferOnline === true && (mp || c.gocuotasEnabled);
  if ((mp || wa || Boolean(c.transferAccount)) && !transferHidden) list.push('transferencia');
  if (wa) list.push('efectivo');
  if (mp) list.push('mp_cuenta');
  if (mp) list.push('tarjeta');
  if (c.gocuotasEnabled) list.push('gocuotas');
  return list;
}

/**
 * ¿Con qué entregas se puede pagar en efectivo? Recibe los métodos de envío del
 * canal TAL COMO LOS VE EL CHECKOUT (ya con el método «a coordinar» de respaldo
 * si la tienda no cargó ninguno).
 *  - 'none': ninguna entrega lo admite (el checkout nunca ofrece efectivo);
 *  - 'all': todas lo admiten;
 *  - 'pickup': sólo los retiros en el local;
 *  - 'some': algunas entregas sí y otras no.
 */
export type CashScope = 'none' | 'all' | 'pickup' | 'some';

export function cashScope(options: Pick<ShippingOption, 'allowsCash' | 'kind'>[]): CashScope {
  const withCash = options.filter((o) => o.allowsCash);
  if (withCash.length === 0) return 'none';
  if (withCash.length === options.length) return 'all';
  if (withCash.every((o) => o.kind === 'local-pickup')) return 'pickup';
  return 'some';
}

/** Casillas del editor («Medios de pago») que son marcas de tarjeta. */
const CARD_BRANDS: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  naranja: 'Naranja X',
};

/**
 * Qué medio del checkout representa cada casilla del editor (ERP,
 * `PAYMENT_METHODS` de catalogShared). GoCuotas no tiene casilla: se muestra
 * siempre que esté habilitado.
 */
const ICON_METHOD: Record<string, CheckoutPayMethod> = {
  transferencia: 'transferencia',
  efectivo: 'efectivo',
  mercadopago: 'mp_cuenta',
  visa: 'tarjeta',
  mastercard: 'tarjeta',
  amex: 'tarjeta',
  naranja: 'tarjeta',
};

const CASH_LABEL: Record<Exclude<CashScope, 'none'>, string> = {
  all: 'Efectivo',
  pickup: 'Efectivo al retirar',
  some: 'Efectivo según la entrega',
};

/**
 * Renglón de medios de pago del pie: SOLO lo que el checkout realmente ofrece.
 * Lista vacía = el pie no pinta la fila.
 *
 * @param methods  `storePayMethods(config)`.
 * @param cash     `cashScope(...)` de los métodos de envío del canal, o `null`
 *                 mientras no se sabe (cargando o error): el efectivo no se
 *                 anuncia sin confirmar con qué entregas se cobra.
 * @param icons    Casillas del editor (`payment_methods_icons`). Son una
 *                 PREFERENCIA VISUAL dentro de lo disponible, nunca habilitan
 *                 nada: entre los medios disponibles, muestran sólo los tildados
 *                 (los que no tienen casilla, como GoCuotas, se muestran
 *                 siempre). Si ninguna casilla coincide con algo disponible se
 *                 muestran todos los disponibles. Las marcas de tarjeta
 *                 reemplazan a «Tarjeta» sólo si la tarjeta está disponible.
 */
export function footerPayments(methods: CheckoutPayMethod[], cash: CashScope | null, icons: string[]): string[] {
  const available = methods.filter((m) => m !== 'efectivo' || (cash !== null && cash !== 'none'));
  const ticked = new Set(icons.map((i) => ICON_METHOD[i]).filter(Boolean));
  const hasIcon = (m: CheckoutPayMethod) => Object.values(ICON_METHOD).includes(m);
  const usePrefs = available.some((m) => hasIcon(m) && ticked.has(m));
  const shown = usePrefs ? available.filter((m) => !hasIcon(m) || ticked.has(m)) : available;
  const brands = icons.filter((i) => i in CARD_BRANDS).map((i) => CARD_BRANDS[i]);

  const out: string[] = [];
  for (const m of shown) {
    if (m === 'transferencia') out.push('Transferencia');
    else if (m === 'efectivo') out.push(CASH_LABEL[cash as Exclude<CashScope, 'none'>]);
    else if (m === 'mp_cuenta') out.push('Mercado Pago');
    else if (m === 'tarjeta') out.push(...(brands.length > 0 ? brands : ['Tarjeta']));
    else if (m === 'gocuotas') out.push('GoCuotas');
  }
  return [...new Set(out)];
}

export type InstallmentsConfig = Pick<
  StoreConfig,
  'installmentsCount' | 'installmentsExplicit' | 'cardPaymentText' | 'mercadopagoEnabled'
>;

/**
 * Cuotas que la tienda puede anunciar, o `null` para no anunciar ninguna.
 *  - Hace falta que el checkout ofrezca tarjeta (Mercado Pago): sin tarjeta no
 *    hay cuotas que pagar.
 *  - `card_installments` en 0 = el comercio eligió no anunciar cuotas (ni
 *    siquiera su texto).
 *  - El número sólo vale si el comercio lo GUARDÓ (`installmentsExplicit`): sin
 *    la clave, el 3 es un valor por defecto de storeConfig y no se anuncia. El
 *    campo del editor se llama «Cuotas sin interés»: el número es lo que el
 *    comercio declara sin interés, no las cuotas que ofrezca Mercado Pago.
 *  - El «Texto informativo Tarjeta» (`cardPaymentText`) lo escribe el comercio:
 *    reemplaza al texto armado.
 */
export function installmentsOffer(c: InstallmentsConfig): { count: number; text: string } | null {
  if (!c.mercadopagoEnabled) return null;
  if (c.installmentsCount <= 0) return null;
  const text = (c.cardPaymentText || '').trim();
  if (text) return { count: c.installmentsCount, text };
  if (c.installmentsExplicit === true && c.installmentsCount >= 2) return { count: c.installmentsCount, text: '' };
  return null;
}

// ── Bloque C (H8): precio con tarjeta sólo si la tarjeta se puede pagar ────────

/** ¿El checkout ofrece pagar con tarjeta? (hoy, sólo con Mercado Pago). */
export function cardAvailable(c: Pick<PayConfig, 'mercadopagoEnabled'>): boolean {
  return storePayMethods({ mercadopagoEnabled: c.mercadopagoEnabled, gocuotasEnabled: false, whatsapp: '', transferAccount: null }).includes('tarjeta');
}

/**
 * Qué precios se MUESTRAN. Sin tarjeta en el checkout, todo se cobra a precio
 * de contado (transferencia, efectivo, GoCuotas), así que la tienda muestra
 * «Solo contado»:
 *  - «Todos los precios»: el renglón «$X con tarjeta» (y sus cuotas)
 *    anunciaba un medio que la tienda no cobra;
 *  - «Solo tarjeta»: mostraba un único precio (el de tarjeta) que nadie paga,
 *    más alto que el que cobra el checkout.
 * Es sólo presentación: los montos del carrito y del checkout no cambian. Con
 * tarjeta, la elección del comercio se respeta tal cual.
 */
export function effectivePriceDisplay(
  c: Pick<StoreConfig, 'priceDisplay'> & Pick<PayConfig, 'mercadopagoEnabled'>,
): StoreConfig['priceDisplay'] {
  return cardAvailable(c) ? c.priceDisplay : 'contado';
}

// ── Bloque C (H7): sellos comerciales con respaldo ────────────────────────────

/**
 * Título de fábrica de la promesa de envío (DEFAULTS.shippingPromiseTitle en
 * storeConfig). scripts/pay-methods.test.mjs comprueba que coinciden.
 */
export const DEFAULT_SHIPPING_PROMISE_TITLE = 'Envío rápido';

/**
 * ¿La transferencia se cobra por Mercado Pago? Mismo ruteo que el checkout
 * (`routing` en pages/Checkout.tsx): con cuenta bancaria cargada es
 * transferencia directa (manual, sin pasarela); sin cuenta, va a Mercado Pago si
 * está habilitado y si no se coordina por WhatsApp.
 */
export function transferViaMercadoPago(c: Pick<PayConfig, 'mercadopagoEnabled' | 'transferAccount'>): boolean {
  return Boolean(c.mercadopagoEnabled) && !c.transferAccount;
}

/** Lo que la tienda puede respaldar, para validar un sello. */
export interface BadgeFacts {
  methods: CheckoutPayMethod[];
  /** null = todavía no se sabe (se están leyendo las entregas). */
  cash: CashScope | null;
  /** La transferencia (si se ofrece) se cobra por Mercado Pago (transferViaMercadoPago). */
  transferViaMp: boolean;
  /** Hay cuotas anunciables (installmentsOffer). */
  installments: boolean;
  /** El comercio guardó el título de la promesa de envío. */
  shippingPromiseExplicit: boolean;
  /** Título de fábrica de la promesa de envío («Envío rápido»). */
  defaultShippingTitle: string;
}

const norm = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.!¡]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * ¿Se puede mostrar este sello? `true` sí, `false` no, `null` todavía no se sabe
 * (depende de las entregas, que se están leyendo).
 *
 * El texto se valida por lo que AFIRMA, no por quién lo escribió: el editor
 * guarda los cuatro sellos de fábrica cuando el comercio toca uno, así que un
 * «Abonás al recibir» guardado no prueba que la tienda cobre al recibir.
 *  - Sellos de fábrica: «Abonás al recibir» exige efectivo con TODAS las
 *    entregas; «Pagás como quieras», tarjeta (y con ella transferencia);
 *    «Compra protegida» (la protección es de Mercado Pago y sólo cubre lo que
 *    se cobra por Mercado Pago), que TODO lo que ofrece el checkout pase por
 *    Mercado Pago: nada de efectivo, GoCuotas ni transferencia directa (Bloque
 *    D); el título de fábrica de la promesa de envío, que el comercio lo haya
 *    guardado.
 *  - Texto propio del comercio: si nombra un medio, ese medio tiene que estar
 *    en el checkout (cuotas, tarjeta o marcas, efectivo, contra entrega,
 *    Mercado Pago, transferencia). Lo que no nombra medios se muestra tal cual.
 */
export function trustBadgeBacked(text: string, f: BadgeFacts): boolean | null {
  const t = norm(text);
  if (!t) return false;
  const has = (m: CheckoutPayMethod) => f.methods.includes(m);
  const cashAny = (): boolean | null => (!has('efectivo') ? false : f.cash === null ? null : f.cash !== 'none');
  const cashAll = (): boolean | null => (!has('efectivo') ? false : f.cash === null ? null : f.cash === 'all');

  if (t === norm(f.defaultShippingTitle)) return f.shippingPromiseExplicit;
  if (t === 'abonas al recibir') return cashAll();
  if (t === 'pagas como quieras') return has('tarjeta');
  if (t === 'compra protegida') {
    if (!has('mp_cuenta') || has('gocuotas') || (has('transferencia') && !f.transferViaMp)) return false;
    // Efectivo: sólo cuenta si alguna entrega lo acepta (si no, el checkout no lo ofrece).
    return !has('efectivo') ? true : f.cash === null ? null : f.cash === 'none';
  }

  const checks: (boolean | null)[] = [];
  if (/\bcuotas?\b/.test(t)) checks.push(f.installments || has('gocuotas'));
  if (/\b(visa|mastercard|master|amex|american express|naranja|tarjetas?|credito)\b/.test(t)) checks.push(has('tarjeta'));
  if (/\bdebito\b/.test(t)) checks.push(has('tarjeta') || has('gocuotas'));
  if (/\bmercado ?pago\b/.test(t)) checks.push(has('mp_cuenta'));
  if (/\btransferencia\b/.test(t)) checks.push(has('transferencia'));
  if (/\bcontra ?entrega\b|\bal recibir\b|\babonas al recibir\b/.test(t)) checks.push(cashAll());
  else if (/\befectivo\b/.test(t)) checks.push(cashAny());
  if (checks.includes(false)) return false;
  if (checks.includes(null)) return null;
  return true;
}
