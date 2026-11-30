import { useEffect, useMemo, useState } from 'react';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { fetchCheckoutShippingOptions, type StoreChannel } from '@/lib/shipping';
import { DEFAULT_SHIPPING_PROMISE_TITLE, cashScope, footerPayments, installmentsOffer, storePayMethods, transferViaMercadoPago, type BadgeFacts, type CashScope } from '@/lib/payMethods';

/**
 * Lo que la tienda realmente cobra (CLASSIC-FIX-01): medios del checkout y con
 * qué entregas se paga en efectivo. Lo usan el pie (medios de pago) y los
 * sellos de confianza.
 *
 * El efectivo depende de la entrega, así que hace falta leer los métodos de
 * envío del canal. Se piden UNA vez por tienda y canal en la sesión, y sólo si
 * la tienda tiene WhatsApp (sin WhatsApp el checkout nunca ofrece efectivo).
 * `cash` es null mientras se leen; si la lectura falla vale 'none': sin
 * confirmar con qué entregas se cobra, el efectivo no se anuncia.
 */
const cache = new Map<string, Promise<CashScope>>();

function loadCashScope(companyId: string, channel: StoreChannel): Promise<CashScope> {
  const key = `${companyId}:${channel}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchCheckoutShippingOptions(companyId, channel)
      .then((options) => cashScope(options))
      .catch((err): CashScope => {
        console.warn('[useStorePayments] no se pudieron leer las entregas; no se anuncia efectivo', err);
        cache.delete(key);
        return 'none';
      });
    cache.set(key, p);
  }
  return p;
}

export function useStorePayFacts(): BadgeFacts {
  const config = useStore();
  const storeType = useStoreType();
  const channel: StoreChannel = storeType === 'wholesale' ? 'mayorista' : 'minorista';
  const methods = useMemo(
    () => storePayMethods(config),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.mercadopagoEnabled, config.gocuotasEnabled, Boolean(config.whatsapp), Boolean(config.transferAccount)],
  );
  const needsCash = methods.includes('efectivo');
  const [loaded, setLoaded] = useState<{ key: string; scope: CashScope } | null>(null);
  const key = `${config.companyId}:${channel}`;

  useEffect(() => {
    if (!needsCash || !config.companyId) return;
    let alive = true;
    loadCashScope(config.companyId, channel).then((scope) => {
      if (alive) setLoaded({ key, scope });
    });
    return () => {
      alive = false;
    };
  }, [needsCash, config.companyId, channel, key]);

  const cash: CashScope | null = !needsCash ? 'none' : loaded && loaded.key === key ? loaded.scope : null;
  const installments = installmentsOffer(config) !== null;
  const transferViaMp = transferViaMercadoPago(config);
  return useMemo(
    () => ({
      methods,
      cash,
      transferViaMp,
      installments,
      shippingPromiseExplicit: config.shippingPromiseTitleExplicit === true,
      defaultShippingTitle: DEFAULT_SHIPPING_PROMISE_TITLE,
    }),
    [methods, cash, transferViaMp, installments, config.shippingPromiseTitleExplicit],
  );
}

/**
 * Medios de pago para el pie (Classic y Momentum): exactamente los que ofrece el
 * checkout. Lista vacía = el pie no pinta la fila. Mientras se leen las
 * entregas el efectivo no se anuncia; el resto de la fila ya está, así que no
 * hay salto (el efectivo nunca va solo: con WhatsApp siempre está la
 * transferencia).
 */
export function useStorePayments(): string[] {
  const config = useStore();
  const { methods, cash } = useStorePayFacts();
  const icons = config.paymentMethods;
  return useMemo(() => footerPayments(methods, cash, icons), [methods, cash, icons]);
}
