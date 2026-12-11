import { lazy, Suspense } from 'react';
import { useStore } from '@/context/StoreProvider';
import { useCartCoupon } from '@/hooks/useCartCoupon';
import { comboSavingsShown } from '@/lib/comboLines';
import { formatPrice } from '@/lib/utils';

// La lista y el selector de producto, color y talle se descargan recién cuando
// hay algo para sugerir: una tienda sin combos no los baja nunca.
const ComboSuggestionList = lazy(() => import('./ComboSuggestionList'));

/**
 * Combos a los que les falta poco, en el carrito: qué sumar y cuánto se paga. El
 * botón «Agregar» abre ahí mismo el selector de producto, color y talle; al
 * sumarlo, el descuento se aplica solo. No se sugiere un combo ya completo ni
 * uno que no se puede completar con el stock que queda.
 */
export function ComboCartSuggestions({ className = '' }: { className?: string }) {
  const { combos } = useCartCoupon();
  if (combos.suggestions.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <ComboSuggestionList list={combos.suggestions} className={className} />
    </Suspense>
  );
}

/**
 * Renglón «Combos −$X» del resumen del carrito, en la misma base que el subtotal
 * que se muestra. Nada si no hay combos aplicados.
 */
export function ComboSavingsRow({ className = '' }: { className?: string }) {
  const coupon = useCartCoupon();
  const config = useStore();
  const shown = comboSavingsShown(coupon.combos, coupon, config);
  if (!shown) return null;
  return (
    <p className={`flex items-baseline justify-between gap-3 text-[calc(13px_*_var(--font-scale,1))] ${className}`} data-combo-savings>
      <span className="text-muted">Combos{shown.note ? ` (${shown.note})` : ''}</span>
      <span className="font-semibold text-accent">−{formatPrice(shown.amount)}</span>
    </p>
  );
}
