/**
 * Mostrador · bolsa lateral y página /carrito.
 *
 * Sin lógica comercial propia (la misma bolsa común que Atelier 2):
 *  - filas, precios, subtotal y envío gratis: useCartView / useCartPanel (shared/ui →
 *    core/cart/rows → lib/cartAmounts, lo mismo que cobra el checkout); escalones,
 *    curvas y packs son una fila indivisible, sin cantidad editable;
 *  - «Ahorrás $X»: quantitySavings de useCartPromos, igual que Classic;
 *  - avisos de ahorro por cantidad: TemplateCartNudges (el texto de Classic);
 *  - envío gratis y cupón: TemplateCartTools; complementarios: TemplateCartComplementary.
 * «Iniciar compra» lleva al checkout de Classic, sin cambios.
 */

import { LegPrecio } from '@/components/LegComercial';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { StoreImage } from '@/components/StoreImage';
import { Seo } from '@/components/Seo';
import { formatPrice } from '@/lib/utils';
import { useCartCoupon } from '@/hooks/useCartCoupon';
import { comboSavingsShown } from '@/lib/comboLines';
import { TemplateCartComplementary, TemplateCartNudges, TemplateCartTools } from '../shared/ClassicExtras';
import { useCartPanel } from '../shared/useCartPanel';
import { unitsLabel, useCartView, useCloseOnRoute, useOverlay } from '../shared/ui';
import { useMostradorPalette } from './palette';

function Lines() {
  const { rows } = useCartView();
  return (
    <ul className="ms-lines">
      {rows.map((row) => (
        <li key={row.key} className="ms-line" data-group={row.group ?? undefined}>
          <Link to={`/producto/${row.productId}`} className="ms-line__img" tabIndex={-1} aria-hidden="true">
            {row.image ? <StoreImage src={row.image} alt="" transformWidth={240} width={96} height={120} /> : <span />}
          </Link>
          <div className="ms-line__b">
            <Link to={`/producto/${row.productId}`} className="ms-line__n">
              {row.name}
            </Link>
            {row.item ? (
              <p className="ms-line__v">{[row.item.color, row.item.size && `talle ${row.item.size}`].filter(Boolean).join(', ')}</p>
            ) : (
              row.detail && <p className="ms-line__v">{row.detail}</p>
            )}
            {row.combo && <p className="ms-line__v ms-line__combo" data-combo-note>Combo: {row.combo}</p>}
            <div className="ms-line__a">
              {row.qty ? (
                <div className="ms-qty" role="group" aria-label={`Cantidad de ${row.name}`}>
                  <button type="button" onClick={row.qty.dec} aria-label={`Restar una unidad de ${row.name}`}>
                    –
                  </button>
                  <span aria-live="polite">{row.units}</span>
                  <button type="button" onClick={row.qty.inc} aria-label={`Sumar una unidad de ${row.name}`}>
                    +
                  </button>
                </div>
              ) : (
                <p className="ms-line__v">{unitsLabel(row.units)}</p>
              )}
              <button type="button" className="ms-link ms-line__x" onClick={row.remove} aria-label={`Quitar ${row.name}${row.group ? ' (todo el grupo)' : ''}`}>
                Quitar
              </button>
            </div>
          </div>
          <div className="ms-line__p">
            <span className="ms-sr">Precio: </span>
            {row.price.strike != null && (
              <s>
                <span className="ms-sr">Antes </span>
                {formatPrice(row.price.strike)}
              </s>
            )}
            <b>{formatPrice(row.price.big)}</b>
            {row.unit != null && <small>{formatPrice(row.unit)} c/u</small>}
            {row.price.small != null && (
              <small>
                {formatPrice(row.price.small)} {row.price.smallLabel}
              </small>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Resumen: subtotal (con el cupón si bajó), la segunda línea de la tienda, «Ahorrás» y el cupón aplicado. */
function Totals() {
  const { subtotal, couponCode, quantitySavings, itemCount } = useCartPanel();
  // «Combos −$X»: el mismo número que TemplateComboSavings (lib/comboLines), en filas del resumen.
  const coupon = useCartCoupon();
  const config = useStore();
  const combo = comboSavingsShown(coupon.combos, coupon, config);
  return (
    <dl className="ms-sum__dl">
      <dt>Subtotal, {itemCount === 1 ? '1 producto' : `${itemCount} productos`}</dt>
      <dd>
        {subtotal.strike != null && (
          <s>
            <span className="ms-sr">Antes </span>
            {formatPrice(subtotal.strike)}
          </s>
        )}{' '}
        <b>{formatPrice(subtotal.big)}</b>
        <LegPrecio inline precio={subtotal.big} className="block text-xs font-normal leading-snug" />
      </dd>
      {subtotal.small != null && (
        <>
          <dt className="ms-sum__soft">{subtotal.smallLabel}</dt>
          <dd className="ms-sum__soft">{formatPrice(subtotal.small)}</dd>
        </>
      )}
      {quantitySavings > 0 && (
        <>
          <dt className="ms-sum__save">Ahorrás</dt>
          <dd className="ms-sum__save">{formatPrice(quantitySavings)}</dd>
        </>
      )}
      {combo && (
        // Término y monto juntos («Combos −$X», como TemplateComboSavings): un div dentro del dl es válido.
        <div className="ms-sum__grp" data-combo-savings>
          <dt className="ms-sum__save">Combos{combo.note ? ` (${combo.note})` : ''}</dt>
          <dd className="ms-sum__save">−{formatPrice(combo.amount)}</dd>
        </div>
      )}
      {couponCode && (
        <>
          <dt className="ms-sum__soft">Cupón</dt>
          <dd className="ms-sum__soft">{couponCode}</dd>
        </>
      )}
    </dl>
  );
}

function Empty({ onClose }: { onClose?: () => void }) {
  return (
    <div className="ms-empty">
      <h2>Tu bolsa está vacía</h2>
      <p>Cuando agregues un producto lo vas a ver acá.</p>
      <Link to="/productos" className="ms-btn ms-btn--auto" onClick={onClose}>
        Ver productos
      </Link>
    </div>
  );
}

/** Bolsa lateral: se abre al agregar un producto (como en Classic) y con el botón del encabezado. */
export function MostradorBag() {
  const { isOpen, close, rows, itemCount } = useCartView();
  const { ink } = useMostradorPalette();
  const ref = useRef<HTMLElement>(null);
  useOverlay(isOpen, close, ref);
  useCloseOnRoute(close);
  if (!isOpen) return null;
  return (
    <>
      <div className="ms-scrim" onClick={close} aria-hidden="true" />
      <aside className="ms-bag" role="dialog" aria-modal="true" aria-labelledby="ms-bag-t" ref={ref}>
        <div className="ms-bag__h">
          <h2 id="ms-bag-t">
            Tu bolsa{itemCount > 0 && <span> ({itemCount})</span>}
          </h2>
          <button type="button" className="ms-ib" onClick={close} aria-label="Cerrar la bolsa">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="ms-bag__b">
          {rows.length === 0 ? (
            <Empty onClose={close} />
          ) : (
            <>
              <TemplateCartNudges className="ms-nudge" />
              <Lines />
              <TemplateCartTools ink={ink} className="ms-classic" />
              <TemplateCartComplementary ink={ink} className="ms-classic" />
            </>
          )}
        </div>
        {rows.length > 0 && (
          <div className="ms-bag__f">
            <Totals />
            <Link to="/checkout" className="ms-btn" onClick={close}>
              Iniciar compra
            </Link>
            <Link to="/carrito" className="ms-link ms-bag__all" onClick={close}>
              Ver la bolsa completa
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}

/** Página /carrito: líneas a la izquierda y resumen fijo a la derecha (en celular, debajo). */
export function MostradorCartPage() {
  const config = useStore();
  const { ink } = useMostradorPalette();
  const { rows, clear } = useCartView();
  return (
    <div className="ms-wrap ms-cartp">
      <Seo title={`Bolsa · ${config.name}`} slug={config.slug} siteName={config.name} path="/carrito" noindex />
      <h1>{rows.length === 0 ? 'Tu bolsa está vacía' : 'Tu bolsa'}</h1>
      {rows.length === 0 ? (
        <div className="ms-empty ms-empty--top">
          <p>Cuando agregues un producto lo vas a ver acá.</p>
          <Link to="/productos" className="ms-btn ms-btn--auto">
            Ver productos
          </Link>
        </div>
      ) : (
        <div className="ms-cartp__g">
          <div>
            <TemplateCartNudges className="ms-nudge" />
            <Lines />
            <button type="button" className="ms-link ms-cartp__clear" onClick={clear}>
              Vaciar bolsa
            </button>
            <TemplateCartComplementary ink={ink} className="ms-classic" />
          </div>
          <aside className="ms-sum" aria-label="Resumen">
            <h2>Resumen</h2>
            <Totals />
            <p className="ms-sum__note">El envío y los descuentos por medio de pago se calculan en el checkout.</p>
            <TemplateCartTools ink={ink} className="ms-classic" />
            <Link to="/checkout" className="ms-btn">
              Iniciar compra
            </Link>
            <Link to="/productos" className="ms-link ms-sum__more">
              Seguir comprando
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
