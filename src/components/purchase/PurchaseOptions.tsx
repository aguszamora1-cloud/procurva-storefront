import { lazy, Suspense, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import type { PurchaseOptionsState } from '@/hooks/usePurchaseOptions';
import type { ComboSheetOwn } from '@/components/combo/ComboSheet';
import type { ComboRowsProps } from './ComboRows';
import type { ComboOption, UnitsOption } from '@/lib/purchaseOptions';
import { formatPrice } from '@/lib/utils';
import type { Product, Variant } from '@/lib/types';

// Las filas de combo (catálogo, selector y cálculo del combo) se descargan sólo
// si el producto participa de algún combo, y el panel para armarlo, al abrirlo:
// una tienda sin combos no pide nada de esto.
const ComboRowsLazy = lazy(() => import('./ComboRows'));
const ComboSheet = lazy(() => import('@/components/combo/ComboSheet'));

/** Las opciones de combo de la ficha, pintadas con `render` (cada plantilla con lo suyo). */
export function ComboRows(props: ComboRowsProps) {
  if (props.hints.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <ComboRowsLazy {...props} />
    </Suspense>
  );
}
/** El panel del combo abierto desde la ficha (descarga diferida). */
export function ComboSheetHost({ option, own, onClose }: { option: ComboOption; own: ComboSheetOwn; onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <ComboSheet
        combo={option.combo}
        own={own}
        onClose={onClose}
        estimate={{
          big: option.pair.big,
          strike: option.strike,
          savings: option.savings,
          from: option.totalFrom,
          upTo: option.savingsUpTo,
          pay: { pair: option.pair, cash: option.totalCash, card: option.totalCard },
        }}
      />
    </Suspense>
  );
}

/** «Ahorrás $X» / «Ahorrás hasta $X». */
export const savingsText = (o: UnitsOption | ComboOption): string | null =>
  o.savings > 0 ? `Ahorrás ${o.kind === 'combo' && o.savingsUpTo ? 'hasta ' : ''}${formatPrice(o.savings)}` : null;

interface Props {
  state: PurchaseOptionsState;
  product: Product;
  variants: Variant[];
  color: string | null;
  size: string | null;
  onColor: (c: string | null) => void;
  onSize: (s: string | null) => void;
  /** «Ahorrás $X» en las cantidades (el comercio lo puede apagar). */
  showSavings?: boolean;
}

/**
 * «Elegí cómo comprar» de Classic: una sola lista con las cantidades (escalones o
 * promos por cantidad) y los combos del producto, cada una con su total y su
 * ahorro real. Una unidad viene elegida. Tocar un combo abre el panel para
 * armarlo ahí mismo, sin perder el color y el talle elegidos.
 */
export function PurchaseOptions({ state, product, variants, color, size, onColor, onSize, showSavings = true }: Props) {
  const [open, setOpen] = useState<ComboOption | null>(null);
  if (!state.show) return null;
  const units = state.units;

  return (
    <div className="space-y-2" data-purchase-options>
      <p className="text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text">Elegí cómo comprar</p>
      <div className="overflow-hidden rounded-lg border border-line">
        <div role="radiogroup" aria-label="Elegí cómo comprar" className="divide-y divide-line">
          {units.map((o) => {
            const active = state.activeUnits === o.units;
            const save = showSavings ? savingsText(o) : null;
            return (
              <label
                key={o.key}
                data-option={o.key}
                className={`flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-accent ${
                  active ? 'bg-[color:color-mix(in_srgb,var(--color-accent)_6%,transparent)]' : 'hover:bg-secondary'
                }`}
              >
                <input type="radio" name="purchase-option" className="sr-only" checked={active} onChange={() => state.selectUnits(o.units)} />
                <span aria-hidden="true" className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${active ? 'border-accent' : 'border-line'}`}>
                  {active && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text">{o.label}</span>
                  {save && <span className="block text-[calc(12px_*_var(--font-scale,1))] font-semibold text-accent">{save}</span>}
                </span>
                <span className="shrink-0 text-right leading-tight">
                  {o.strike != null && <span className="block text-[calc(12px_*_var(--font-scale,1))] tabular-nums text-subtle line-through">{formatPrice(o.strike)}</span>}
                  <span className="block text-[calc(16px_*_var(--font-scale,1))] font-bold tabular-nums text-text">{formatPrice(o.pair.big)}</span>
                  {active && state.showCardLine && o.pair.small != null && (
                    <span className="block text-[calc(11px_*_var(--font-scale,1))] tabular-nums text-subtle">
                      {formatPrice(o.pair.small)} {o.pair.smallLabel}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        {state.comboHints.length > 0 && (
          <ComboRows
            hints={state.comboHints}
            product={product}
            variants={variants}
            color={color}
            size={size}
            render={(o) => (
              <button
                key={o.key}
                type="button"
                aria-haspopup="dialog"
                data-option={o.key}
                data-combo-hint={o.combo.slug}
                onClick={() => setOpen(o)}
                className="flex min-h-[68px] w-full items-center gap-3 border-t border-line px-4 py-3 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
              >
                <span className="relative flex h-11 w-[58px] shrink-0" aria-hidden="true">
                  {o.thumbs.map((src, i) => (
                    <FotoMiniatura
                      key={src + i}
                      src={src}
                      alt=""
                      className={`absolute top-0 h-11 w-9 rounded-md border-2 border-background object-cover ${i === 0 ? 'left-0' : 'left-[22px]'}`}
                    />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text">{o.label}</span>
                  <span className="block text-[calc(12px_*_var(--font-scale,1))] font-semibold text-accent">{savingsText(o) ?? 'Combo'}</span>
                </span>
                <span className="shrink-0 text-right leading-tight">
                  {/* Tachado sólo si el número es uno solo: con «desde» o «hasta» no cerraría la cuenta. */}
                  {o.strike != null && !o.totalFrom && !o.savingsUpTo && <span className="block text-[calc(12px_*_var(--font-scale,1))] tabular-nums text-subtle line-through">{formatPrice(o.strike)}</span>}
                  <span className="block text-[calc(16px_*_var(--font-scale,1))] font-bold tabular-nums text-text">
                    {o.totalFrom && <span className="mr-1 text-[calc(11px_*_var(--font-scale,1))] font-semibold text-subtle">desde</span>}
                    {formatPrice(o.pair.big)}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
              </button>
            )}
          />
        )}
      </div>
      {open && (
        <ComboSheetHost
          option={open}
          own={{ product, variants, color, size, groupId: open.ownGroupId, onColor, onSize }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
