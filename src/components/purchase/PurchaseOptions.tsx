import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { representativeVariant, type PurchaseOptionsState } from '@/hooks/usePurchaseOptions';
import { useComboLine } from '@/components/combo/ComboGroupPicker';
import type { ComboSheetOwn } from '@/components/combo/ComboSheet';
import type { ComboHint } from '@/components/combo/ComboProductHint';
import { groupCandidates, groupVariants, takenUnits } from '@/lib/comboPick';
import { comboOption, lineBig, type ComboOption, type UnitsOption } from '@/lib/purchaseOptions';
import { formatPrice, getPriceInfo, productCategories } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';

// El panel para armar el combo se descarga recién al abrirlo.
const ComboSheet = lazy(() => import('@/components/combo/ComboSheet'));

/**
 * Opciones de combo de la ficha, con total y ahorro estimados con las prendas
 * reales que lo completan (la más barata y la más cara con stock). Usa el
 * catálogo: por eso vive en un componente que sólo se monta si el producto
 * participa de algún combo, y una tienda sin combos no lo pide.
 */
export function useComboOptions(hints: ComboHint[], product: Product, variants: Variant[], color: string | null, size: string | null): ComboOption[] {
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { products } = useProducts();
  const { items } = useCart();
  const { engine, categoriesByProduct } = useCombos();
  const { promotions } = usePromotions();
  const buildLine = useComboLine();

  return useMemo(() => {
    if (!engine || hints.length === 0) return [];
    const taken = takenUnits(items);
    const categories = productCategories(product);
    const out: ComboOption[] = [];
    for (const { combo } of hints) {
      const own = combo.groups.find((g) =>
        color ? engine.lineMatchesComboGroup({ productId: product.id, categories, color }, g) : engine.productMatchesComboGroup({ id: product.id, categories }, g),
      );
      if (!own) continue;
      const ownV = representativeVariant(groupVariants(own, product, variants), color, size);
      if (!ownV) continue;
      const ownLine = buildLine(product, ownV);
      const cheapest: CartItem[] = [];
      const priciest: CartItem[] = [];
      const thumbs: string[] = [];
      let ok = true;
      for (const g of combo.groups) {
        const need = g.id === own.id ? g.qty - 1 : g.qty;
        if (need <= 0) continue;
        const lines = groupCandidates(g, products, taken)
          .filter((p) => getPriceInfo(p).mainPrice > 0)
          .map((p) => {
            const v = groupVariants(g, p, p.product_variants ?? []).find((x) => (x.stock ?? 0) > 0);
            return v ? { p, line: { ...buildLine(p, { ...v, id: v.id ?? '' } as Variant), qty: need } } : null;
          })
          .filter((x): x is { p: Product; line: CartItem } => !!x)
          .sort((a, b) => lineBig(a.line, config) - lineBig(b.line, config));
        if (lines.length === 0) {
          ok = false;
          break;
        }
        cheapest.push(lines[0].line);
        priciest.push(lines[lines.length - 1].line);
        if (lines[0].p.image_url) thumbs.push(lines[0].p.image_url);
      }
      if (!ok) continue;
      const opt = comboOption({
        combo,
        ownGroupId: own.id,
        ownLine,
        cheapest,
        priciest,
        thumbs: [ownV.image_url || product.image_url || '', ...thumbs].filter(Boolean).slice(0, 2),
        ctx: { promotions, storeType, combos: [combo], engine, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', categoriesByProduct },
        config,
      });
      if (opt) out.push(opt);
    }
    return out;
  }, [engine, hints, items, product, variants, color, size, products, promotions, storeType, config, categoriesByProduct, buildLine]);
}

/** Calcula las opciones de combo y las pinta con `render` (cada plantilla con lo suyo). */
export function ComboRows({
  hints,
  product,
  variants,
  color,
  size,
  render,
}: {
  hints: ComboHint[];
  product: Product;
  variants: Variant[];
  color: string | null;
  size: string | null;
  render: (o: ComboOption) => ReactNode;
}) {
  const options = useComboOptions(hints, product, variants, color, size);
  return <>{options.map(render)}</>;
}

/** El panel del combo abierto desde la ficha (descarga diferida). */
export function ComboSheetHost({ option, own, onClose }: { option: ComboOption; own: ComboSheetOwn; onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <ComboSheet
        combo={option.combo}
        own={own}
        onClose={onClose}
        estimate={{ big: option.pair.big, strike: option.strike, savings: option.savings, from: option.totalFrom, upTo: option.savingsUpTo }}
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
