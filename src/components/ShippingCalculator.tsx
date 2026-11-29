import { useMemo, useState } from 'react';
import { Truck } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useCart } from '@/context/CartContext';
import { useCorreoLiveRates } from '@/hooks/useCorreoLiveRates';
import { Spinner } from '@/components/Spinner';
import { formatPrice, whatsappLink } from '@/lib/utils';
import { useFreeShippingProducts } from '@/hooks/useFreeShippingProducts';
import { effectiveShippingCost, etaBadgeColors, evalFreeShipping, fetchShippingOptions, hasOwnZoneCoverage, methodAvailableForPostalCode, normalizePostalCode, type ShippingOption } from '@/lib/shipping';
import { SHIPPING_ICONS } from '@/lib/shippingIcons';
import { FeaturedShippingTag } from '@/components/FeaturedShippingTag';
import { useTypography } from '@/hooks/useTypography';
import { useInk } from '@/hooks/useInk';

type Status = 'idle' | 'loading' | 'done' | 'empty' | 'error';

/**
 * Calculadora de envío del detalle de producto: el cliente ingresa su CP y ve
 * las opciones configuradas por el negocio (misma fuente que el checkout).
 *
 * `productId`: el producto de la ficha. Los métodos cotizados en vivo (MiCorreo)
 * se cotizan para el carrito actual MÁS este producto (1 unidad si todavía no
 * está en el carrito): es el envío que pagaría si lo suma y va a comprar.
 */
export function ShippingCalculator({ productId }: { productId?: string } = {}) {
  const { ty } = useTypography();
  const config = useStore();
  // Verde «envío gratis» y error (C5): tokens de estado en v2 dentro del ámbito
  // (la ficha); en el carrito, que queda afuera, lo de siempre.
  const ink = useInk();
  const { items } = useCart();
  const [cp, setCp] = useState('');
  // CP con el que se calcularon las opciones (el input puede seguir cambiando).
  const [calculatedCp, setCalculatedCp] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [options, setOptions] = useState<ShippingOption[]>([]);

  const correoItems = useMemo(() => {
    const list = items.map((i) => ({ product_id: i.product_id, quantity: i.qty }));
    if (productId && !items.some((i) => i.product_id === productId)) list.push({ product_id: productId, quantity: 1 });
    return list;
  }, [items, productId]);
  // Mismo paso que el checkout: después del filtro por CP/canal, antes de mostrar
  // el costo. Sin métodos en vivo devuelve las opciones tal cual.
  const { options: liveOptions, loading: quoting } = useCorreoLiveRates(
    options,
    config.companyId,
    status === 'done' ? calculatedCp : null,
    correoItems,
    0,
  );
  // "Envío gratis" marcado en la ficha: si este producto y todo lo que ya está
  // en el carrito lo tienen, el envío sale gratis (misma regla que el checkout).
  const allProductsFree = useFreeShippingProducts(
    config.companyId,
    useMemo(() => correoItems.map((i) => i.product_id), [correoItems]),
  );
  const quotedOptions = useMemo(() => {
    const promo = evalFreeShipping(0, 0, allProductsFree);
    return liveOptions.map((o) => ({ ...o, listCost: o.cost, cost: effectiveShippingCost(o, promo) }));
  }, [liveOptions, allProductsFree]);

  const waHref = config.whatsapp
    ? whatsappLink(
        config.whatsapp,
        `¡Hola ${config.name}! Quería consultar el costo de envío${cp ? ` a mi código postal ${cp}` : ''}.`,
      )
    : '';

  const calcular = async () => {
    if (status === 'loading' || cp.length === 0) return;
    setStatus('loading');
    try {
      // El canal importa dos veces: acota qué métodos se ofrecen y, si el negocio
      // le puso precio propio a la tienda mayorista, cuánto sale cada uno.
      const all = await fetchShippingOptions(
        config.companyId,
        config.storeType === 'wholesale' ? 'mayorista' : 'minorista',
      );
      // Filtramos por CP: el retiro en local y los métodos sin restricción siempre
      // aparecen; los envíos sólo si cubren la zona del cliente. Si el CP está en la
      // zona de reparto propio (cadete), se ocultan las transportadoras nacionales.
      // Si nada cubre la zona se cae al estado vacío (con CTA a WhatsApp).
      const cpNum = normalizePostalCode(cp);
      const ownZone = hasOwnZoneCoverage(all, cpNum);
      const matched = all.filter((o) => methodAvailableForPostalCode(o, cpNum, ownZone));
      if (matched.length === 0) {
        setOptions([]);
        setStatus('empty');
        return;
      }
      setOptions(matched);
      setCalculatedCp(cp);
      setStatus('done');
    } catch (e) {
      console.error('[ShippingCalculator] error calculando envío:', e);
      setStatus('error');
    }
  };

  return (
    <div data-clarity-mask="true" className="border-t border-line pt-6">
      <p className={ty('mb-2 text-[calc(13px_*_var(--font-scale,1))] font-semibold text-subtle', 'block-title', 'mb-2 text-text')}>Calculá tu envío</p>

      {/* La promo se anuncia acá, con el precio del producto a la vista: es
          donde el cliente todavía puede decidir sumar algo más al carrito. */}
      {allProductsFree ? (
        <p className={ink.aa ? 'mb-3 flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-[color:var(--color-success-ink)]' : 'mb-3 flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-[#1e8449]'}>
          <Truck className="h-3.5 w-3.5 shrink-0" />
          Este producto tiene envío gratis
        </p>
      ) : config.freeShippingFrom > 0 && (
        <p className={ink.aa ? 'mb-3 flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-[color:var(--color-success-ink)]' : 'mb-3 flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-[#1e8449]'}>
          <Truck className="h-3.5 w-3.5 shrink-0" />
          {/* Umbral 1 = "Hacer gratis todos los envíos" del panel: cualquier compra
              lo alcanza, así que "desde $1" se leía raro (LAS POPAS, 02/11/2026). */}
          {config.freeShippingFrom <= 1
            ? 'Envío gratis en todas las compras'
            : `Envío gratis en compras desde ${formatPrice(config.freeShippingFrom)}`}
        </p>
      )}

      <div className="flex gap-2">
        <input
          value={cp}
          onChange={(e) => setCp(e.target.value.replace(/\D/g, '').slice(0, 4))}
          onKeyDown={(e) => { if (e.key === 'Enter') calcular(); }}
          inputMode="numeric"
          maxLength={4}
          placeholder="Tu código postal"
          className="w-full rounded-button border border-line bg-background px-3.5 py-2.5 text-[calc(16px_*_var(--font-scale,1))] text-text outline-none transition-colors focus:border-accent"
        />
        <button
          type="button"
          onClick={calcular}
          disabled={status === 'loading' || cp.length === 0}
          className="flex shrink-0 items-center justify-center rounded-button bg-[#111] px-5 text-[calc(13px_*_var(--font-scale,1))] font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
        >
          {status === 'loading' ? <Spinner size={14} /> : 'Calcular'}
        </button>
      </div>

      <a
        href="https://www.correoargentino.com.ar/formularios/cpa"
        target="_blank"
        rel="noreferrer"
        className="mt-1.5 inline-block text-[calc(12px_*_var(--font-scale,1))] text-subtle underline hover:text-accent"
      >
        No sé mi código postal
      </a>

      {status === 'loading' && (
        <div className="mt-4 flex items-center gap-2 text-[calc(13px_*_var(--font-scale,1))] text-muted">
          <Spinner size={14} /> Calculando…
        </div>
      )}

      {status === 'done' && (
        <div className="mt-4 space-y-2">
          {quotedOptions.map((o) => {
            const badge = o.eta ? etaBadgeColors(o.eta) : null;
            const Icon = SHIPPING_ICONS[o.icon];
            // Cotización en vivo pendiente: ni plazo ni precio provisorios.
            const optQuoting = quoting && !!o.liveCarrier;
            return (
              <div
                key={o.id}
                className="rounded-lg border border-[#eee] transition-colors hover:border-[#111]"
                style={{ padding: '14px 16px' }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-[calc(14px_*_var(--font-scale,1))] font-bold text-text">
                      <Icon className="h-4 w-4 shrink-0 text-muted" />{o.name}
                      {o.featured && <FeaturedShippingTag />}
                    </p>
                    {o.description && <p className="mt-0.5 text-[calc(12px_*_var(--font-scale,1))] text-muted">{o.description}</p>}
                    {optQuoting ? (
                      <span className="mt-1.5 flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] text-muted">
                        <Spinner size={12} /> Cotizando con Correo Argentino…
                      </span>
                    ) : (
                      o.eta && badge && (
                        <span
                          className="mt-1.5 inline-block rounded px-2 py-0.5 text-[calc(11px_*_var(--font-scale,1))] font-semibold"
                          style={{ background: badge.bg, color: badge.color }}
                        >
                          {o.eta}
                        </span>
                      )
                    )}
                  </div>
                  {optQuoting ? (
                    <span className="shrink-0 text-[calc(14px_*_var(--font-scale,1))] font-bold text-subtle">…</span>
                  ) : (
                    <span className="flex shrink-0 items-baseline gap-1.5">
                      {o.cost === 0 && typeof o.listCost === 'number' && o.listCost > 0 && (
                        <span className="text-[calc(12px_*_var(--font-scale,1))] text-subtle line-through">{formatPrice(o.listCost)}</span>
                      )}
                      <span
                        className="text-[calc(14px_*_var(--font-scale,1))] font-bold text-text"
                        style={o.cost === 0 ? { color: '#2e7d32' } : undefined}
                      >
                        {o.cost === 0 ? 'GRATIS' : o.cost == null ? 'A coordinar' : formatPrice(o.cost)}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {quotedOptions.some((o) => o.cost == null && !(quoting && o.liveCarrier)) && (
            <p className="pt-1 text-[calc(12px_*_var(--font-scale,1))] text-muted">
              {waHref ? (
                <a href={waHref} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">Consultá el costo exacto a tu zona por WhatsApp</a>
              ) : (
                'Consultá el costo exacto a tu zona por WhatsApp.'
              )}
            </p>
          )}
        </div>
      )}

      {status === 'empty' && (
        <p className="mt-4 text-[calc(13px_*_var(--font-scale,1))] text-muted">
          No hay envíos disponibles para tu zona.{' '}
          {waHref ? (
            <a href={waHref} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">Contactanos por WhatsApp.</a>
          ) : (
            'Contactanos por WhatsApp.'
          )}
        </p>
      )}

      {status === 'error' && (
        <p className={ink.aa ? 'mt-4 text-[calc(13px_*_var(--font-scale,1))] text-[color:var(--color-danger-ink)]' : 'mt-4 text-[calc(13px_*_var(--font-scale,1))] text-red-600'}>No pudimos calcular el envío. Intentá de nuevo.</p>
      )}
    </div>
  );
}
