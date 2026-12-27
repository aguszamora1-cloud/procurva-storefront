import { StoreSurface } from '../shared/StoreContent';
import { useStyle } from './context';
import { useEffect, useMemo, useState } from 'react';
import { useStore, useStoreType } from '@/context/StoreProvider';

import { useProducts } from '@/hooks/useProducts';
import { useCartCoupon } from '@/hooks/useCartCoupon';
import { useCartPromos } from '@/hooks/useCartPromos';
import { CouponCartBox } from '@/components/CouponCartBox';
import { FreeShippingProgress } from '@/components/FreeShippingProgress';
import { ComboCartSuggestions, ComboSavingsRow } from '@/components/combo/ComboCartSuggestions';
import { revalidarCatalogoCritico } from '@/lib/catalogoTienda';
import { evalMinOrder } from '@/lib/cart';
import type { CartItem } from '@/lib/types';
import { pickKey, stockLeft, takenUnits } from '@/lib/comboPick';
import { freeShippingBase, cartSubtotalAmount } from '@/lib/cartAmounts';
import { EditLine } from './EditLine';
import { Link } from 'react-router-dom';
import { StoreImage } from '@/components/StoreImage';
import { formatPrice } from '@/lib/utils';
import { unitsLabel } from '../shared/ui';
import { useCartPanel } from '../shared/useCartPanel';

export function Cart({ drawer = false }: { drawer?: boolean }) {
  const { ink } = useStyle();
  const { rows, close, clear, itemCount, quantitySavings } = useCartPanel();
  const config = useStore(),
    storeType = useStoreType() ?? 'retail',
    coupon = useCartCoupon();
  const { adjustedSubtotal, nudges } = useCartPromos();
  const items = coupon.pricedItems;
  const { products, isLoading } = useProducts();
  const min = evalMinOrder(config, false, itemCount, adjustedSubtotal);
  const subtotal = cartSubtotalAmount(coupon, config);
  const taken = takenUnits(items);
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => {
    if (!drawer) revalidarCatalogoCritico();
  }, [drawer]);
  // useProducts omite los IDs de variante. Usamos la misma clave de producto,
  // color y talle que las reservas del combo. Un ID disponible tiene prioridad.
  const byProduct = useMemo(() => new Map(products.map((p) => [p.id, p.product_variants])), [products]);
  const variantOf = (it: CartItem) => {
    const variants = byProduct.get(it.product_id);
    const key = pickKey(it.product_id, it.color, it.size);
    return (
      variants?.find((v) => v.id && v.id === it.variant_id) ??
      variants?.find((v) => !v.id && pickKey(it.product_id, v.color, v.size) === key)
    );
  };
  const atLimit = (it: CartItem) => {
    const variant = variantOf(it);
    return !!variant && stockLeft(it.product_id, variant, taken) === 0;
  };
  const excess = items.some((it) => {
    const variant = variantOf(it);
    return variant && stockLeft(it.product_id, variant, takenUnits(items.filter((i) => i !== it))) < it.qty;
  });
  const blocked = !min.ok || !!excess || isLoading;

  return (
    <section className={drawer ? 'ga-bag' : 'ga-page ga-bag'}>
      {!drawer && <h1>Bolsa</h1>}
      {!rows.length ? (
        <>
          <p>Tu bolsa está vacía.</p>
          <Link to="/productos" className="ga-btn" onClick={close}>
            Ver la colección
          </Link>
        </>
      ) : (
        <>
          {rows.map((r) => (
            <div key={r.key} className="ga-item">
              <Link to={'/producto/' + r.productId} aria-label={r.name}>
                {r.image && (
                  <StoreImage
                    sizes="100px"
                    transformWidth={240}
                    width={100}
                    height={130}
                    src={r.image}
                    alt=""
                  />
                )}
              </Link>
              <div>
                <Link to={'/producto/' + r.productId}>{r.name}</Link>
                <p>{r.item ? [r.item.color, r.item.size].filter(Boolean).join(' / ') : r.detail}</p>
                {r.item && !r.group && (r.item.size || r.item.color) && (
                  <button className="ga-change" onClick={() => setEdit(edit === r.key ? null : r.key)}>
                    Cambiar variante
                  </button>
                )}
                {edit === r.key && r.item && (
                  <EditLine remove={r.remove} item={r.item} done={() => setEdit(null)} />
                )}
                {r.combo && <small data-combo-note>{r.combo}</small>}
                <div className="ga-units">
                  {r.qty ? (
                    <>
                      <button onClick={r.qty.dec} aria-label={'Restar ' + r.name}>
                        −
                      </button>
                      <span>{r.units}</span>
                      <button
                        disabled={!!r.item && atLimit(r.item)}
                        onClick={r.qty.inc}
                        aria-label={'Sumar ' + r.name}
                      >
                        +
                      </button>
                    </>
                  ) : (
                    unitsLabel(r.units)
                  )}
                  <button className="ga-link" onClick={r.remove}>
                    {r.group ? 'Quitar grupo' : 'Quitar'}
                  </button>
                </div>
              </div>
              <div>
                {r.price.strike != null && <s>{formatPrice(r.price.strike)}</s>}
                <p>{formatPrice(r.price.big)}</p>
              </div>
            </div>
          ))}
          <div className="ga-summary">
            {/* ComboSheet busca .tpl-store como destino de su portal. Debe quedar dentro del diálogo modal. */}
            <StoreSurface ink={ink} bare>
              <ComboCartSuggestions />
            </StoreSurface>
            {nudges.map((n) => (
              <p key={n.key}>
                {n.productName} · {n.message}
              </p>
            ))}
            {quantitySavings > 0 && <p>Por cantidad −{formatPrice(quantitySavings)}</p>}
            {coupon.combos.savingsCard > 0 &&
            coupon.combos.savingsCash > 0 &&
            coupon.combos.savingsCard !== coupon.combos.savingsCash ? (
              <div data-combo-savings>
                <strong>Ahorro por combos incluido en el subtotal</strong>
                <div>{formatPrice(coupon.combos.savingsCard)} si pagás con tarjeta</div>
                <div>{formatPrice(coupon.combos.savingsCash)} si pagás con {config.cashLabel}</div>
              </div>
            ) : (
              <ComboSavingsRow />
            )}
            <FreeShippingProgress subtotal={freeShippingBase(coupon)} />
            <CouponCartBox
              items={coupon.pricedItems}
              storeType={storeType}
              hasNonStackablePromo={coupon.hasNonStackablePromo}
            />
            {subtotal.strike != null && <s>{formatPrice(subtotal.strike)}</s>}
          </div>
          <p className="ga-between">
            Subtotal <strong>{formatPrice(subtotal.big)}</strong>
          </p>
          {subtotal.small != null && (
            <p>
              {formatPrice(subtotal.small)} {subtotal.smallLabel}
            </p>
          )}
          {excess && <p role="alert">El stock cambió. Revisá las cantidades.</p>}
          {!min.ok && (
            <p role="status">
              Pedido mínimo {min.minUnits ? min.minUnits + ' unidades ' : ''}
              {min.minAmount ? formatPrice(min.minAmount) : ''}
            </p>
          )}
          {blocked ? (
            <button className="ga-btn" disabled>
              Continuar la compra
            </button>
          ) : (
            <Link className="ga-btn" to="/checkout" onClick={close}>
              Continuar la compra
            </Link>
          )}
          {!drawer && (
            <button className="ga-link" onClick={clear}>
              Vaciar bolsa
            </button>
          )}
          {drawer ? (
            <Link className="ga-link" to="/carrito" onClick={close}>
              Ver bolsa completa
            </Link>
          ) : (
            <Link to="/productos" className="ga-link">
              Seguir comprando
            </Link>
          )}
        </>
      )}
    </section>
  );
}
