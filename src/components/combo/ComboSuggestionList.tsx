import { lazy, Suspense, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import type { CartComboSuggestion } from '@/lib/cartCombos';
import { groupCandidates, groupVariants, stockLeft, suggestionCompletable, takenUnits } from '@/lib/comboPick';
import { extraToPay } from '@/lib/comboPurchase';
import { lineBig } from '@/lib/purchaseOptions';
import { formatPrice, getPriceInfo } from '@/lib/utils';
import type { CartItem, Variant } from '@/lib/types';
import { useComboLine } from './ComboGroupPicker';

// El panel para elegir lo que falta se descarga recién al tocar «Agregar».
const ComboSheet = lazy(() => import('./ComboSheet'));

/** Cuántos combos se sugieren a la vez en el carrito. */
const MAX_SUGGESTIONS = 2;

interface Row {
  s: CartComboSuggestion;
  thumbs: string[];
  /** Lo que se paga de más y lo que se ahorra, con la opción más barata que lo completa. */
  extra: number;
  savings: number;
  /** El monto cambia según la prenda que se elija. */
  from: boolean;
  upTo: boolean;
}

/**
 * Combos a completar en el carrito: un renglón por combo, con la foto de lo que
 * falta, cuánto se paga de más y cuánto se ahorra. «Agregar» abre el panel del
 * combo ahí mismo (sin salir del carrito) con sólo lo que falta. Se descarga
 * aparte (ver ComboCartSuggestions): sólo llega cuando hay algo para sugerir.
 */
export default function ComboSuggestionList({ list, className }: { list: CartComboSuggestion[]; className: string }) {
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { items } = useCart();
  const { products } = useProducts();
  const { engine, categoriesByProduct } = useCombos();
  const { promotions } = usePromotions();
  const buildLine = useComboLine();
  const [open, setOpen] = useState<CartComboSuggestion | null>(null);

  const rows = useMemo<Row[]>(() => {
    const taken = takenUnits(items);
    const out: Row[] = [];
    for (const s of list) {
      if (out.length >= MAX_SUGGESTIONS) break;
      if (!suggestionCompletable(s, products, taken)) continue;
      // La opción más barata y la más cara de cada grupo que falta.
      const low: CartItem[] = [];
      const high: CartItem[] = [];
      const thumbs: string[] = [];
      for (const m of s.missing) {
        const g = s.combo.groups.find((x) => x.id === m.groupId);
        if (!g) continue;
        const lines = groupCandidates(g, products, taken)
          .filter((p) => getPriceInfo(p).mainPrice > 0)
          .map((p) => {
            const v = groupVariants(g, p, p.product_variants ?? []).find((x) => stockLeft(p.id, x, taken) >= m.qty);
            return v ? { line: { ...buildLine(p, { ...v, id: v.id ?? '' } as Variant), qty: m.qty }, img: v.image_url || p.image_url || '' } : null;
          })
          .filter((x): x is { line: CartItem; img: string } => !!x)
          .sort((a, b) => lineBig(a.line, config) - lineBig(b.line, config));
        if (lines.length === 0) continue;
        low.push(lines[0].line);
        high.push(lines[lines.length - 1].line);
        // Dos fotos de opciones distintas para mostrar qué se puede sumar.
        for (const l of lines.slice(0, 2)) if (l.img && thumbs.length < 2) thumbs.push(l.img);
      }
      let extra = 0;
      let savings = 0;
      let from = false;
      let upTo = false;
      if (engine && low.length > 0) {
        const ctx = { promotions, storeType, combos: [s.combo], engine, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', categoriesByProduct };
        const a = extraToPay(items, low, ctx, config);
        const b = extraToPay(items, high, ctx, config);
        extra = a.extra;
        savings = Math.max(a.savings, b.savings);
        from = a.extra !== b.extra;
        upTo = a.savings !== b.savings;
      }
      out.push({ s, thumbs, extra, savings, from, upTo });
    }
    return out;
  }, [list, products, items, engine, promotions, storeType, config, categoriesByProduct, buildLine]);

  if (rows.length === 0) return null;

  return (
    <section className={`space-y-2 ${className}`} aria-label="Combos para completar">
      {rows.map(({ s, thumbs, extra, savings, from, upTo }) => (
        <div key={s.combo.id} className="flex items-center gap-3 rounded-lg bg-secondary p-2.5" data-combo-suggestion={s.combo.slug}>
          <span className="relative flex h-14 shrink-0" style={{ width: `${40 + Math.max(0, thumbs.length - 1) * 24}px` }} aria-hidden="true">
            {thumbs.length > 0 ? (
              thumbs.map((src, i) => (
                <FotoMiniatura
                  key={src + i}
                  src={src}
                  alt=""
                  className="absolute top-0 h-14 w-10 rounded-md border-2 border-secondary object-cover"
                  style={{ left: `${i * 24}px`, zIndex: thumbs.length - i }}
                />
              ))
            ) : (
              <span className="flex h-14 w-10 items-center justify-center rounded-md border border-dashed border-line text-subtle">
                <Plus className="h-4 w-4" />
              </span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[calc(13px_*_var(--font-scale,1))] font-semibold leading-snug text-text">{s.text}</p>
            {engine && extra > 0 && (
              <p className="mt-0.5 text-[calc(12px_*_var(--font-scale,1))] tabular-nums text-subtle" data-combo-extra>
                <span className="font-semibold text-text">
                  {from ? 'Desde ' : 'Pagás '}
                  {formatPrice(extra)} más
                </span>
                {savings > 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-accent">Ahorrás {upTo ? 'hasta ' : ''}{formatPrice(savings)}</span>
                  </>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(s)}
            className="min-h-[44px] shrink-0 rounded-button bg-primary px-4 text-[calc(13px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90"
          >
            Agregar
          </button>
        </div>
      ))}
      {open && (
        <Suspense fallback={null}>
          <ComboSheet combo={open.combo} missing={open.missing} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  );
}
