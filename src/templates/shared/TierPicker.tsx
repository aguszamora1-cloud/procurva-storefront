import { useId, useState, type ComponentType } from 'react';
import { useStore } from '@/context/StoreProvider';
import { formatPrice } from '@/lib/utils';
import { cardAvailable } from '@/lib/payMethods';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { ComboRows, ComboSheetHost, savingsText } from '@/components/purchase/PurchaseOptions';
import type { TierPurchase } from '@/hooks/useTierPurchase';
import type { PurchaseOptionsState } from '@/hooks/usePurchaseOptions';
import type { ComboOption } from '@/lib/purchaseOptions';
import type { Product } from '@/lib/types';
import type { PdpState } from './commerce';
import { StoreSurface, type TemplateInk } from './StoreContent';

/**
 * Escalones «Lleva N» en las plantillas (P1.2-B2). Sólo presentación: los números
 * (precio por unidad, tarjeta, ahorro, destacado) llegan YA CALCULADOS por
 * useTierPurchase, el mismo hook de Classic. Respeta los ajustes del comercio que
 * usa QuantityTierSelector (mostrar ahorro, mostrar tarjeta, tarjetas o lista).
 *
 * Cada plantilla le da su estilo con su prefijo de clases (`at`, `di`, `mo`).
 * Las opciones son radios nativos dentro de labels: se recorren con flechas y
 * el lector de pantalla las anuncia como un grupo, igual que en Classic.
 */
export function TierPicker({
  tier,
  prefix,
  purchase,
  product,
  pdp,
  ink,
}: {
  tier: TierPurchase;
  prefix: string;
  /** «Elegí cómo comprar» (cantidades + combos). Sin esto, los escalones de antes. */
  purchase?: PurchaseOptionsState;
  product?: Product;
  pdp?: PdpState;
  ink?: TemplateInk;
}) {
  const config = useStore();
  const name = `${prefix}-tiers-${useId()}`;
  if (purchase && product && pdp && ink) {
    return purchase.show ? <TplPurchaseOptions state={purchase} prefix={prefix} name={name} product={product} pdp={pdp} ink={ink} /> : null;
  }
  if (!tier.hasTiers) return null;
  const list = config.quantityTiersLayout === 'list';
  return (
    <fieldset className={`${prefix}-tiers`} data-layout={list ? 'list' : 'cards'} data-count={tier.tierOptions.length}>
      <legend>Elegí cuántas llevás</legend>
      <div className={`${prefix}-tiers__opts`}>
        {tier.tierOptions.map((o) => (
          <label key={o.units} className={`${prefix}-tier`} data-active={o.isActive || undefined}>
            <input type="radio" className="tpl-sr" name={name} checked={!!o.isActive} onChange={() => tier.setTierUnits(o.units)} />
            <span className={`${prefix}-tier__head`}>
              <span className={`${prefix}-tier__units`}>Lleva {o.units}</span>
              {o.discountPct > 0 && <span className={`${prefix}-tier__off`}>{o.discountPct}% OFF</span>}
            </span>
            <span className={`${prefix}-tier__price`}>
              {o.strikePrice != null && <s>{formatPrice(o.strikePrice)}</s>}
              <b>{formatPrice(o.unitPrice)}</b> c/u
            </span>
            {config.quantityTiersShowCardPrice && cardAvailable(config) && o.cardPrice != null && (
              <span className={`${prefix}-tier__card`}>{formatPrice(o.cardPrice)} con tarjeta c/u</span>
            )}
            {config.quantityTiersShowSavings && (o.savings ?? 0) > 0 && (
              <span className={`${prefix}-tier__save`}>Ahorrás {formatPrice(o.savings as number)} en total</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * «Elegí cómo comprar» en las plantillas: las mismas opciones que Classic
 * (hooks/usePurchaseOptions, números del carrito), con las clases de los
 * escalones de cada plantilla para que conserve su estilo. Los combos abren el
 * panel para armarlo sin salir de la ficha, con la paleta de la plantilla.
 */
function TplPurchaseOptions({ state, prefix, name, product, pdp, ink }: { state: PurchaseOptionsState; prefix: string; name: string; product: Product; pdp: PdpState; ink: TemplateInk }) {
  const config = useStore();
  const [open, setOpen] = useState<ComboOption | null>(null);
  const variants = product.product_variants ?? [];
  const showSave = config.quantityTiersShowSavings !== false;
  return (
    <>
      <fieldset className={`${prefix}-tiers`} data-layout="list" data-count={state.units.length} data-purchase-options>
        <legend>Elegí cómo comprar</legend>
        <div className={`${prefix}-tiers__opts`}>
          {state.units.map((o) => {
            const active = state.activeUnits === o.units;
            const save = showSave ? savingsText(o) : null;
            return (
              <label key={o.key} className={`${prefix}-tier`} data-active={active || undefined} data-option={o.key}>
                <input type="radio" className="tpl-sr" name={name} checked={active} onChange={() => state.selectUnits(o.units)} />
                <span className={`${prefix}-tier__head`}>
                  <span className={`${prefix}-tier__units`}>{o.label}</span>
                </span>
                <span className={`${prefix}-tier__price`}>
                  {o.strike != null && <s>{formatPrice(o.strike)}</s>}
                  <b>{formatPrice(o.pair.big)}</b>
                </span>
                {active && state.showCardLine && o.pair.small != null && (
                  <span className={`${prefix}-tier__card`}>
                    {formatPrice(o.pair.small)} {o.pair.smallLabel}
                  </span>
                )}
                {save && <span className={`${prefix}-tier__save`}>{save}</span>}
              </label>
            );
          })}
          {state.comboHints.length > 0 && (
            <ComboRows
              hints={state.comboHints}
              product={product}
              variants={variants}
              color={pdp.color}
              size={pdp.size}
              render={(o) => (
                <button
                  key={o.key}
                  type="button"
                  className={`${prefix}-tier ${prefix}-tier--combo`}
                  aria-haspopup="dialog"
                  data-option={o.key}
                  data-combo-hint={o.combo.slug}
                  onClick={() => setOpen(o)}
                >
                  <span className={`${prefix}-tier__head`}>
                    <span className="tpl-combo-thumbs" aria-hidden="true">
                      {o.thumbs.map((src, i) => (
                        <FotoMiniatura key={src + i} src={src} alt="" style={{ left: `${i * 20}px` }} />
                      ))}
                    </span>
                    <span className={`${prefix}-tier__units`}>{o.label}</span>
                  </span>
                  <span className={`${prefix}-tier__price`}>
                    {o.totalFrom ? <small>desde </small> : o.strike != null && !o.savingsUpTo && <s>{formatPrice(o.strike)}</s>}
                    <b>{formatPrice(o.pair.big)}</b>
                  </span>
                  <span className={`${prefix}-tier__save`}>{savingsText(o) ?? 'Combo'}</span>
                </button>
              )}
            />
          )}
        </div>
      </fieldset>
      {open && (
        <StoreSurface ink={ink} bare>
          <ComboSheetHost
            option={open}
            own={{
              product,
              variants,
              color: pdp.color,
              size: pdp.size,
              groupId: open.ownGroupId,
              onColor: (c) => c && pdp.setColor(c),
              onSize: (s) => pdp.setSizeRaw(s),
            }}
            onClose={() => setOpen(null)}
          />
        </StoreSurface>
      )}
    </>
  );
}

/** Lo que recibe el selector de color y talle de cada plantilla. */
export interface ChoicesProps {
  colors: string[];
  sizes: string[];
  color: string | null;
  size: string | null;
  onColor: (c: string) => void;
  onSize: (s: string) => void;
  colorDisabled: (c: string) => boolean;
  sizeDisabled: (s: string) => boolean;
}

/**
 * Filas por unidad: una por unidad del escalón, cada una con el selector de
 * color y talle PROPIO de la plantilla. Mismas reglas que UnitVariantRows de
 * Classic: cambiar el color de una unidad borra su talle; los talles se
 * deshabilitan según el color de esa unidad.
 */
export function TierUnits({ tier, pdp, prefix, Choices }: { tier: TierPurchase; pdp: PdpState; prefix: string; Choices: ComponentType<ChoicesProps> }) {
  if (!tier.perUnitOpen) return null;
  return (
    <div className={`${prefix}-units`}>
      {tier.tierSelections.map((sel, i) => (
        <fieldset key={i} className={`${prefix}-unit`} data-unit={i}>
          <legend>Unidad {i + 1}</legend>
          <Choices
            colors={pdp.colors}
            sizes={pdp.unitSizes}
            color={sel.color}
            size={sel.size}
            onColor={(c) => tier.updateTierUnit(i, { color: c, size: null })}
            onSize={(s) => tier.updateTierUnit(i, { size: s })}
            colorDisabled={pdp.colorDisabled}
            sizeDisabled={tier.sizeDisabledFor(sel.color)}
          />
        </fieldset>
      ))}
    </div>
  );
}
