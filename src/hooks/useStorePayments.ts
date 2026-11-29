import { useEffect, useMemo, useState } from 'react';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { fetchCheckoutShippingOptions, type StoreChannel } from '@/lib/shipping';
import { cashScope, footerPayments, storePayMethods, type CashScope } from '@/lib/payMethods';

/**
 * Medios de pago para el pie (Classic, Atelier 2 y Momentum), CLASSIC-FIX-01:
 * exactamente los que ofrece el checkout. Lista vacía = el pie no pinta la fila.
 *
 * El efectivo depende de la entrega, así que hace falta leer los métodos de
 * envío del canal. Se piden UNA vez por tienda y canal en la sesión, y sólo si
 * la tienda tiene WhatsApp (sin WhatsApp el checkout nunca ofrece efectivo).
 * Mientras cargan, o si la consulta falla, el efectivo no se anuncia: el resto
 * de la fila ya está, así que no hay salto (el efectivo nunca va solo, porque
 * con WhatsApp siempre está la transferencia).
 */
const cache = new Map<string, Promise<CashScope | null>>();

function loadCashScope(companyId: string, channel: StoreChannel): Promise<CashScope | null> {
  const key = `${companyId}:${channel}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchCheckoutShippingOptions(companyId, channel)
      .then((options) => cashScope(options))
      .catch((err) => {
        console.warn('[useStorePayments] no se pudieron leer las entregas; el pie no anuncia efectivo', err);
        cache.delete(key);
        return null;
      });
    cache.set(key, p);
  }
  return p;
}

export function useStorePayments(): string[] {
  const config = useStore();
  const storeType = useStoreType();
  const channel: StoreChannel = storeType === 'wholesale' ? 'mayorista' : 'minorista';
  const methods = useMemo(
    () => storePayMethods(config),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.mercadopagoEnabled, config.gocuotasEnabled, Boolean(config.whatsapp), Boolean(config.transferAccount)],
  );
  const needsCash = methods.includes('efectivo');
  const [cash, setCash] = useState<{ key: string; scope: CashScope | null } | null>(null);
  const key = `${config.companyId}:${channel}`;

  useEffect(() => {
    if (!needsCash || !config.companyId) return;
    let alive = true;
    loadCashScope(config.companyId, channel).then((scope) => {
      if (alive) setCash({ key, scope });
    });
    return () => {
      alive = false;
    };
  }, [needsCash, config.companyId, channel, key]);

  const scope = cash && cash.key === key ? cash.scope : null;
  const icons = config.paymentMethods;
  return useMemo(() => footerPayments(methods, scope, icons), [methods, scope, icons]);
}
