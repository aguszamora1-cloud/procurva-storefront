import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '@/context/CartContext';
import { useProducts } from '@/hooks/useProducts';
import type { CartComboSuggestion } from '@/lib/cartCombos';
import { suggestionCompletable, takenUnits } from '@/lib/comboPick';
import type { CartItem } from '@/lib/types';
import { ComboGroupPicker } from './ComboGroupPicker';

/** Cuántos combos se sugieren a la vez en el carrito. */
const MAX_SUGGESTIONS = 2;

/**
 * Lista de combos a completar, con el selector de producto, color y talle. Se
 * descarga aparte (ver ComboCartSuggestions): sólo llega al navegador cuando el
 * carrito tiene algo para sugerir.
 */
export default function ComboSuggestionList({ list, className }: { list: CartComboSuggestion[]; className: string }) {
  const { items, addItem: add, isOpen: drawerOpen, close } = useCart();
  // Sumar desde la página del carrito no abre el carrito lateral encima.
  const addItem = (line: CartItem) => {
    add(line);
    if (!drawerOpen) close();
  };
  const onNavigate = close;
  const { products } = useProducts();
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => {
    const taken = takenUnits(items);
    return list.filter((s) => suggestionCompletable(s, products, taken)).slice(0, MAX_SUGGESTIONS);
  }, [list, products, items]);
  if (shown.length === 0) return null;

  return (
    <section className={`space-y-2 ${className}`} aria-label="Combos para completar">
      {shown.map((s) => {
        const isOpen = open === s.combo.id;
        const next = s.missing[0];
        const groupIndex = s.combo.groups.findIndex((g) => g.id === next.groupId);
        const group = s.combo.groups[groupIndex];
        return (
          <div key={s.combo.id} className="rounded-lg border border-line p-3" data-combo-suggestion={s.combo.slug}>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1.5px] text-subtle">Combo</p>
                <p className="text-[calc(13px_*_var(--font-scale,1))] font-semibold leading-snug text-text">{s.text}</p>
                <Link
                  to={`/combo/${s.combo.slug}`}
                  onClick={onNavigate}
                  className="mt-0.5 inline-block text-[calc(12px_*_var(--font-scale,1))] text-subtle underline underline-offset-4 hover:text-text"
                >
                  Ver el combo
                </Link>
              </div>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : s.combo.id)}
                className="min-h-[44px] flex-shrink-0 rounded-button border border-text px-4 text-[calc(13px_*_var(--font-scale,1))] font-bold text-text transition-colors hover:bg-primary hover:text-on-primary"
              >
                {isOpen ? 'Cerrar' : 'Agregar'}
              </button>
            </div>
            {isOpen && group && (
              <div className="mt-3 border-t border-line pt-3">
                <ComboGroupPicker key={group.id} group={group} groupIndex={groupIndex} cta="Sumar al carrito" onAdd={addItem} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
