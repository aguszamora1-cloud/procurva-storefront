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

export type PayConfig = Pick<StoreConfig, 'mercadopagoEnabled' | 'gocuotasEnabled' | 'whatsapp' | 'transferAccount'>;

/**
 * Medios que ofrece el checkout según la configuración, SIN mirar la entrega
 * (mismo orden en que se muestran). Reglas, idénticas a las de siempre:
 *  - transferencia: con Mercado Pago, con WhatsApp para pedidos o con una cuenta
 *    bancaria cargada (sin cuenta se paga por MP o se coordina por WhatsApp);
 *  - efectivo: con WhatsApp (se coordina ahí). Además depende de la entrega:
 *    ver `cashScope`;
 *  - dinero en cuenta y tarjeta: sólo con Mercado Pago;
 *  - GoCuotas: sólo con GoCuotas.
 */
export function storePayMethods(c: PayConfig): CheckoutPayMethod[] {
  const mp = c.mercadopagoEnabled;
  const wa = Boolean(c.whatsapp);
  const list: CheckoutPayMethod[] = [];
  if (mp || wa || Boolean(c.transferAccount)) list.push('transferencia');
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
