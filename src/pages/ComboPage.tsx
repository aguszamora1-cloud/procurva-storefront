import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useStore, useStoreStatus } from '@/context/StoreProvider';
import { ComboGroupPicker } from '@/components/combo/ComboGroupPicker';
import { Seo } from '@/components/Seo';
import { useTypography } from '@/hooks/useTypography';
import { cartLineKey } from '@/lib/cart';
import { sumCartSubtotals } from '@/lib/cartAmounts';
import { applyCartCombos } from '@/lib/cartCombos';
import { pickKey } from '@/lib/comboPick';
import { comboGroupPhrase, comboHeadline, type ComboRow, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { formatPrice, resolvePricePair } from '@/lib/utils';
import type { CartItem } from '@/lib/types';

/** Vigencia a la vista sólo si el combo termina dentro de estos días. */
const ENDS_SOON_DAYS = 7;

function endsSoonText(row: ComboRow, now: number): string | null {
  if (!row.ends_at) return null;
  const end = Date.parse(row.ends_at);
  if (!Number.isFinite(end) || end <= now || end - now > ENDS_SOON_DAYS * 86_400_000) return null;
  const day = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(end);
  return `Disponible hasta el ${day}`;
}

const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * Página propia de un combo: qué lleva, cuánto se paga y, grupo por grupo, el
 * selector de producto, color y talle para armarlo y sumarlo entero al carrito.
 * Destino de banners, del cartel de la ficha y de enlaces compartidos.
 *
 * El combo sale de los VIGENTES que ya cargó CombosProvider. Si no existe,
 * venció o no aplica en esta tienda, la página lo dice y manda al catálogo.
 */
export function ComboPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const config = useStore();
  const { storeType } = useStoreStatus();
  const { combos, ready } = useCombos();
  const { ty } = useTypography();

  useFirstPaintGate('combo-page', !ready);

  const combo = useMemo(() => combos.find((c) => c.slug === slug.trim().toLowerCase()) ?? null, [combos, slug]);

  if (!ready) return <div className="mx-auto max-w-3xl px-6 py-24" aria-busy="true" />;

  if (!combo) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-center md:py-24">
        <Seo title={`Combo no disponible · ${config.name}`} slug={config.slug} siteName={config.name} noindex />
        <h1 className={ty('font-heading text-[calc(28px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1px] text-text', 'page-title', 'text-text')}>
          Este combo ya no está disponible
        </h1>
        <p className="mt-3 text-[calc(15px_*_var(--font-scale,1))] text-muted">Terminó o todavía no empezó. Mirá el resto de la tienda.</p>
        <Link
          to="/productos"
          className="mt-8 inline-block rounded-button bg-primary px-6 py-3 text-[calc(14px_*_var(--font-scale,1))] font-medium text-on-primary transition-colors hover:bg-accent hover:text-on-accent"
        >
          Ver productos
        </Link>
      </div>
    );
  }

  return <ComboBuilder key={combo.id} combo={combo} storeType={storeType ?? 'retail'} />;
}

interface Slot {
  key: string;
  group: ComboRowGroup;
  groupIndex: number;
  /** Número de la prenda dentro del grupo (1…qty). */
  n: number;
}

function ComboBuilder({ combo, storeType }: { combo: ComboRow; storeType: 'retail' | 'wholesale' }) {
  const config = useStore();
  const { addItem } = useCart();
  const { ty } = useTypography();
  const [picked, setPicked] = useState<Record<string, CartItem | null>>({});
  const [added, setAdded] = useState(false);
  const [round, setRound] = useState(0);

  const slots = useMemo<Slot[]>(
    () =>
      (combo.groups ?? []).flatMap((group, groupIndex) =>
        Array.from({ length: Math.max(1, Math.min(30, Number(group.qty) || 1)) }, (_, i) => ({ key: `${group.id}#${i}`, group, groupIndex, n: i + 1 })),
      ),
    [combo],
  );

  const headline = comboHeadline(combo, formatPrice);
  const description = (combo.description ?? '').trim();
  const endsSoon = endsSoonText(combo, Date.now());
  const lines = slots.map((s) => picked[s.key] ?? null);
  const complete = lines.every(Boolean);

  // Lo elegido, fusionado por variante, y lo que costaría con el combo aplicado.
  const total = useMemo(() => {
    if (!complete) return null;
    const merged = new Map<string, CartItem>();
    for (const l of lines as CartItem[]) {
      const k = cartLineKey(l);
      const prev = merged.get(k);
      merged.set(k, prev ? { ...prev, qty: prev.qty + l.qty } : l);
    }
    const items = Array.from(merged.values());
    const before = sumCartSubtotals(items);
    const after = sumCartSubtotals(
      applyCartCombos(items, [combo], { storeType, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', rawItems: items }).items,
    );
    const pair = resolvePricePair(config, after.cashSubtotal, after.cardSubtotal);
    const pairBefore = resolvePricePair(config, before.cashSubtotal, before.cardSubtotal);
    return { items, pair, strike: pairBefore.isCash === pair.isCash && pairBefore.big > pair.big ? pairBefore.big : null };
    // `lines` se rearma en cada render: alcanza con lo elegido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, complete, combo, storeType, config]);

  const addAll = () => {
    if (!total) return;
    total.items.forEach(addItem);
    // Lo sumado ya cuenta como stock tomado por el carrito: los casilleros arrancan de nuevo.
    setPicked({});
    setRound((r) => r + 1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2500);
  };

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-10 md:py-14">
      <Seo
        title={`${combo.name} · ${config.name}`}
        description={description || `${headline} — ${config.name}.`}
        image={combo.image_url || config.ogImageUrl}
        slug={config.slug}
        siteName={config.name}
      />

      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-12">
        <header>
          {combo.image_url && <img src={combo.image_url} alt={combo.name} className="mb-6 aspect-[4/5] w-full rounded-lg object-cover" loading="eager" />}
          <span className={ty('text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-[2px] text-subtle', 'eyebrow', 'text-subtle')}>
            {(combo.badge_text ?? '').trim() || 'Combo'}
          </span>
          <h1 className={ty('mt-2 font-heading text-[calc(30px_*_var(--font-scale,1))] font-semibold tracking-[-0.5px] text-text md:text-[calc(40px_*_var(--font-scale,1))]', 'page-title', 'mt-2 text-text')}>
            {headline}
          </h1>
          {/* El nombre que le puso el comercio, salvo que el título ya lo diga. */}
          {combo.name.trim() && !headline.toLowerCase().includes(combo.name.trim().toLowerCase()) && <p className="mt-2 text-[calc(15px_*_var(--font-scale,1))] font-semibold text-text">{combo.name}</p>}
          {description && <p className="mt-3 max-w-xl whitespace-pre-line text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-muted">{description}</p>}
          {endsSoon && <p className="mt-3 text-[calc(13px_*_var(--font-scale,1))] text-subtle">{endsSoon}</p>}
        </header>

        <div>
          <ol className="space-y-6">
            {slots.map((slot, i) => (
              <SlotPicker
                key={`${slot.key}:${round}`}
                slot={slot}
                step={i + 1}
                chosen={!!picked[slot.key]}
                // Unidades que ya eligieron los otros casilleros (para no pasarse del stock).
                others={slots
                  .filter((o) => o.key !== slot.key && picked[o.key])
                  .map((o) => {
                    const l = picked[o.key] as CartItem;
                    return pickKey(l.product_id, l.color, l.size);
                  })
                  .sort()
                  .join('\n')}
                onPick={setPicked}
              />
            ))}
          </ol>

          <div className="mt-8 border-t border-line pt-6">
            {total && (
              <p className="mb-4 flex items-baseline justify-between gap-3" data-combo-total>
                <span className="text-[calc(14px_*_var(--font-scale,1))] text-muted">Total del combo</span>
                <span className="text-right">
                  {total.strike != null && <span className="mr-2 text-[calc(14px_*_var(--font-scale,1))] text-subtle line-through">{formatPrice(total.strike)}</span>}
                  <span className="text-[calc(22px_*_var(--font-scale,1))] font-extrabold text-text">{formatPrice(total.pair.big)}</span>
                  {total.pair.small != null && (
                    <span className="block text-[calc(12px_*_var(--font-scale,1))] text-subtle">
                      {formatPrice(total.pair.small)} {total.pair.smallLabel}
                    </span>
                  )}
                </span>
              </p>
            )}
            <button
              type="button"
              disabled={!complete}
              onClick={addAll}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-button bg-accent px-6 text-[calc(14px_*_var(--font-scale,1))] font-bold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {added && <Check className="h-4 w-4" aria-hidden="true" />}
              {added ? 'Combo agregado' : complete ? 'Sumar el combo al carrito' : 'Elegí cada prenda para sumarlo'}
            </button>
            <p className="mt-3 text-[calc(12px_*_var(--font-scale,1))] text-subtle">El descuento se aplica solo en el carrito cuando el combo está completo.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SlotPicker({
  slot,
  step,
  chosen,
  others,
  onPick,
}: {
  slot: Slot;
  step: number;
  chosen: boolean;
  others: string;
  onPick: (update: (prev: Record<string, CartItem | null>) => Record<string, CartItem | null>) => void;
}) {
  const reserved = useMemo(() => {
    const r: Record<string, number> = {};
    for (const k of others ? others.split('\n') : []) r[k] = (r[k] ?? 0) + 1;
    return r;
  }, [others]);
  const onChange = useCallback((line: CartItem | null) => onPick((prev) => ({ ...prev, [slot.key]: line })), [onPick, slot.key]);
  const title = cap(comboGroupPhrase(slot.group, 1, slot.groupIndex));
  return (
    <li data-combo-slot={slot.key}>
      <p className="mb-3 flex items-center gap-2 text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line text-[calc(12px_*_var(--font-scale,1))] text-subtle" aria-hidden="true">
          {chosen ? <Check className="h-3.5 w-3.5" /> : step}
        </span>
        {title}
        {slot.group.qty > 1 && <span className="font-normal text-subtle">({slot.n} de {slot.group.qty})</span>}
      </p>
      <ComboGroupPicker group={slot.group} groupIndex={slot.groupIndex} reserved={reserved} onChange={onChange} pageSize={6} />
    </li>
  );
}
