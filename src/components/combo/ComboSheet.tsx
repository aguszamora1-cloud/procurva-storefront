import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { comboGroupLabel, comboHeadline, type ComboRow, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { pickKey, stockLeft, takenUnits } from '@/lib/comboPick';
import { comboPayLabels, comboTotals, extraToPay } from '@/lib/comboPurchase';
import type { CartSimContext } from '@/lib/purchaseOptions';
import { formatPrice, sortSizes, type PricePair } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';
import { assignPick, ComboGroupPicker, comboMissingText, useComboLine, type ComboPickStage } from './ComboGroupPicker';

/** La prenda de la ficha, ya elegida: entra al combo con su color y talle. */
export interface ComboSheetOwn {
  product: Product;
  /** Variantes completas (con id y stock) del producto de la ficha. */
  variants: Variant[];
  color: string | null;
  size: string | null;
  /** Grupo del combo que ocupa. */
  groupId: string;
  /** Avisa a la ficha si el cliente cambia color o talle acá (la ficha queda igual que el panel). */
  onColor?: (c: string | null) => void;
  onSize?: (s: string | null) => void;
}

interface Props {
  combo: ComboRow;
  /** Desde la ficha: la prenda que ya se está mirando. Sin esto (carrito), sólo lo que falta. */
  own?: ComboSheetOwn | null;
  /** Desde el carrito: lo que falta para completar el combo, por grupo. */
  missing?: { groupId: string; qty: number }[];
  onClose: () => void;
  /** Total estimado antes de elegir (la opción de la ficha), para que el pie no quede vacío. */
  estimate?: { big: number; strike: number | null; savings: number; from: boolean; upTo: boolean; pay?: { pair: PricePair; cash: number; card: number } } | null;
}

interface Slot {
  key: string;
  group: ComboRowGroup;
  groupIndex: number;
}

const chip = (on: boolean, off: boolean): string =>
  `inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-button border px-3 text-[calc(13px_*_var(--font-scale,1))] font-semibold transition-colors ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-line text-text hover:border-text'
  } ${off ? 'cursor-not-allowed opacity-40 line-through' : ''}`;

/**
 * Panel para armar un combo sin dejar la página: lateral en escritorio, desde
 * abajo en el celular. Conserva la prenda de la ficha (con su color y talle),
 * muestra las que la completan con fotos grandes y stock real, el total con el
 * ahorro, y suma todo junto al carrito. El total sale del motor de combos sobre
 * las prendas elegidas (el mismo cálculo del carrito y del checkout).
 */
export default function ComboSheet({ combo, own = null, missing, onClose, estimate = null }: Props) {
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { items: cartItems, addItem, isOpen: drawerOpen, close: closeDrawer } = useCart();
  const { engine, categoriesByProduct } = useCombos();
  const { promotions } = usePromotions();
  const buildLine = useComboLine();
  const panelRef = useRef<HTMLDivElement>(null);
  // Se monta en la superficie de la plantilla (sus colores) o en el body: dentro del
  // carrito lateral, que se desliza con transform, un panel fijo quedaría encerrado.
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setHost((anchorRef.current?.closest('.tpl-store') as HTMLElement | null) ?? document.body), []);
  const [color, setColor] = useState<string | null>(own?.color ?? null);
  const [size, setSize] = useState<string | null>(own?.size ?? null);
  const [picked, setPicked] = useState<Record<string, CartItem | null>>({});
  const [stages, setStages] = useState<Record<string, ComboPickStage>>({});

  // Prendas a elegir: los grupos del combo con su cantidad, menos la prenda de la
  // ficha (o, desde el carrito, sólo lo que falta).
  const slots = useMemo<Slot[]>(() => {
    const out: Slot[] = [];
    combo.groups.forEach((group, groupIndex) => {
      let qty = Math.max(1, Math.min(30, Number(group.qty) || 1));
      if (missing) qty = missing.find((m) => m.groupId === group.id)?.qty ?? 0;
      else if (own && group.id === own.groupId) qty -= 1;
      for (let i = 0; i < qty; i++) out.push({ key: `${group.id}#${i}`, group, groupIndex });
    });
    return out;
  }, [combo, own, missing]);

  // La prenda de la ficha.
  const ownColors = useMemo(() => (own ? Array.from(new Set(own.variants.filter((v) => v.color).map((v) => v.color as string))) : []), [own]);
  // Un solo color (o talle) posible: viene elegido, igual que en la ficha.
  const effColor = ownColors.length === 1 ? ownColors[0] : color;
  const ownSizes = useMemo(() => {
    if (!own) return [];
    return sortSizes(Array.from(new Set(own.variants.filter((v) => v.size && (ownColors.length === 0 || v.color === effColor)).map((v) => v.size as string))));
  }, [own, ownColors.length, effColor]);
  const effSize = ownSizes.length === 1 ? ownSizes[0] : size;
  const inCart = useMemo(() => takenUnits(cartItems), [cartItems]);
  const ownLeft = (v: Variant) => (own ? stockLeft(own.product.id, v, inCart) : 0);
  const ownVariant = own
    ? (own.variants.find((v) => (ownColors.length === 0 || v.color === effColor) && (ownSizes.length === 0 || v.size === effSize) && ownLeft(v) > 0) ?? null)
    : null;
  const ownLine = own && ownVariant ? buildLine(own.product, ownVariant) : null;

  const lines = slots.map((s) => picked[s.key] ?? null);
  const complete = (!own || !!ownLine) && lines.every(Boolean);
  const chosen = [...(ownLine ? [ownLine] : []), ...(lines.filter(Boolean) as CartItem[])];

  const ctx: CartSimContext = { promotions, storeType, combos: [combo], engine, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', categoriesByProduct };
  const totals = useMemo(() => {
    if (!complete || !engine) return null;
    if (missing) {
      const r = extraToPay(cartItems, chosen, ctx, config);
      return { kind: 'extra' as const, big: r.extra, savings: r.savings, strike: null as number | null, small: null as number | null, pay: comboPayLabels(r.ref, r.refCash, r.refCard, config, combo) };
    }
    const t = comboTotals(chosen, combo, ctx, config);
    return { kind: 'total' as const, big: t.pair.big, savings: t.savings, strike: t.savings > 0 ? t.full : null, small: t.pair.small, pay: comboPayLabels(t.pair, t.cash, t.card, config, combo) };
    // `chosen` se rearma en cada render: alcanza con lo elegido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, engine, picked, ownLine?.variant_id, cartItems, combo, config, promotions, storeType, categoriesByProduct]);

  // Teclado y foco: Escape cierra, el foco entra al panel y vuelve a donde estaba.
  // Una sola vez por apertura (onClose puede cambiar de identidad en cada render).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // En captura y sin propagar: Escape cierra el panel, no también el carrito lateral.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = body;
      prev?.focus?.();
    };
  }, []);
  // El panel existe recién cuando el portal tiene dónde montarse.
  useEffect(() => {
    if (host) panelRef.current?.focus();
  }, [host]);

  const add = () => {
    if (!complete) return;
    const wasOpen = drawerOpen;
    for (const l of chosen) addItem(l);
    // Desde el carrito lateral, el carrito sigue abierto; desde la página del
    // carrito no se abre el lateral encima.
    if (missing && !wasOpen) closeDrawer();
    onClose();
  };

  const onPick = useCallback((key: string, line: CartItem | null, limit: number) => setPicked((prev) => assignPick(prev, key, line, limit)), []);
  const onStage = useCallback((key: string, stage: ComboPickStage) => setStages((prev) => (prev[key] === stage ? prev : { ...prev, [key]: stage })), []);
  const headline = comboHeadline(combo, formatPrice);
  const nextMissing = own && !ownLine ? `Elegí ${effColor || ownColors.length === 0 ? 'el talle' : 'el color'} de tu ${comboGroupLabel(combo.groups.find((g) => g.id === own.groupId) ?? combo.groups[0], 0).toLowerCase()}` : null;
  const firstEmpty = slots.find((s) => !picked[s.key]);
  // El botón dice exactamente qué falta: la prenda, su color o su talle.
  const cta = complete
    ? missing
      ? 'Sumar al carrito'
      : 'Agregar el combo'
    : (nextMissing ?? (firstEmpty ? comboMissingText(stages[firstEmpty.key], slotTitle(firstEmpty, slots)) : 'Elegí cada prenda'));
  const pay = totals?.pay ?? (estimate?.pay ? comboPayLabels(estimate.pay.pair, estimate.pay.cash, estimate.pay.card, config, combo) : null);

  const sheet = (
    <div className="fixed inset-0 z-[70]" data-combo-sheet={combo.slug}>
      <button type="button" aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-black/45 animate-fade-in" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={headline}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-2xl bg-background text-text shadow-2xl outline-none animate-fade-in md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[480px] md:rounded-none"
      >
        <header className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-[2px] text-subtle">{(combo.badge_text ?? '').trim() || 'Combo'}</p>
            <h2 className="mt-1 font-heading text-[calc(20px_*_var(--font-scale,1))] font-bold leading-tight text-text">{headline}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text hover:bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto overscroll-contain px-5 py-5">
          {own && (
            <section
              aria-label="Tu prenda"
              data-combo-own={ownLine ? 'lista' : 'falta'}
              className={`flex gap-4 rounded-lg ${ownLine ? '' : 'border-2 border-primary bg-secondary p-3'}`}
            >
              {own.product.image_url ? (
                <StoreImage
                  src={ownVariant?.image_url || own.variants.find((v) => v.color === effColor && v.image_url)?.image_url || own.product.image_url}
                  // self-start: sin esto la foto se estira al alto de los talles y se recorta.
                  alt="" transformWidth={240} sizes="96px" proporcionCaja={4 / 5} className="aspect-[4/5] w-24 shrink-0 self-start rounded-lg object-cover" />
              ) : (
                <span className="block aspect-[4/5] w-24 shrink-0 self-start rounded-lg bg-secondary" />
              )}
              <div className="min-w-0 flex-1 space-y-2.5">
                <p className="flex items-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-subtle">
                  {ownLine && <Check className="h-3.5 w-3.5 text-text" aria-hidden="true" />}
                  Tu {comboGroupLabel(combo.groups.find((g) => g.id === own.groupId) ?? combo.groups[0], 0).toLowerCase()}
                </p>
                <p className="text-[calc(14px_*_var(--font-scale,1))] font-semibold leading-snug text-text">{own.product.name}</p>
                {ownColors.length > 1 && (
                  <div role="group" aria-label="Color de tu prenda" className="flex flex-wrap gap-1.5">
                    {ownColors.map((c) => {
                      const off = !own.variants.some((v) => v.color === c && ownLeft(v) > 0);
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={off}
                          aria-pressed={color === c}
                          onClick={() => {
                            setColor(c);
                            own.onColor?.(c);
                            const keep = own.variants.some((v) => v.color === c && v.size === size && ownLeft(v) > 0);
                            if (!keep) {
                              setSize(null);
                              own.onSize?.(null);
                            }
                          }}
                          className={chip(color === c, off)}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                )}
                {ownSizes.length > 1 && (
                  <div role="group" aria-label="Talle de tu prenda" className="flex flex-wrap gap-1.5">
                    {ownSizes.map((s) => {
                      const off = !own.variants.some((v) => v.size === s && (ownColors.length === 0 || v.color === effColor) && ownLeft(v) > 0);
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={off}
                          aria-pressed={effSize === s}
                          onClick={() => {
                            setSize(s);
                            own.onSize?.(s);
                          }}
                          className={chip(effSize === s, off)}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p role="status" aria-live="polite" className="text-[calc(13px_*_var(--font-scale,1))] font-semibold">
                  {ownLine ? (
                    <span className="flex items-center gap-2 text-text" data-combo-ready>
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary" aria-hidden="true">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      Listo: {[ownLine.color, ownLine.size].filter(Boolean).join(' · ') || 'elegida'}
                    </span>
                  ) : (
                    <span className="text-text">{nextMissing} para completar el combo</span>
                  )}
                </p>
              </div>
            </section>
          )}

          {slots.map((slot) => (
            <section key={slot.key} aria-label={`Elegí ${comboGroupLabel(slot.group, slot.groupIndex).toLowerCase()}`} data-combo-slot={slot.key}>
              <h3 className="mb-3 flex items-center gap-2 text-[calc(15px_*_var(--font-scale,1))] font-bold text-text">
                {picked[slot.key] && <Check className="h-4 w-4" aria-hidden="true" />}
                Elegí {slotTitle(slot, slots).toLowerCase()}
              </h3>
              <SlotPicker slot={slot} slots={slots} picked={picked} ownKey={ownLine ? pickKey(ownLine.product_id, ownLine.color, ownLine.size) : null} onPick={onPick} onStage={onStage} />
            </section>
          ))}
        </div>

        <footer className="border-t border-line bg-background px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
          <div className="mb-3 flex items-end justify-between gap-3" data-combo-total>
            <div className="min-w-0">
              {totals ? (
                totals.kind === 'extra' ? (
                  <>
                    <p className="text-[calc(12px_*_var(--font-scale,1))] text-subtle">Pagás de más</p>
                    <p className="text-[calc(22px_*_var(--font-scale,1))] font-extrabold tabular-nums text-text">{formatPrice(totals.big)}</p>
                  </>
                ) : (
                  <>
                    {totals.strike != null && <p className="text-[calc(13px_*_var(--font-scale,1))] tabular-nums text-subtle line-through">{formatPrice(totals.strike)}</p>}
                    <p className="text-[calc(22px_*_var(--font-scale,1))] font-extrabold tabular-nums text-text">{formatPrice(totals.big)}</p>
                  </>
                )
              ) : estimate ? (
                <>
                  {estimate.strike != null && !estimate.from && !estimate.upTo && <p className="text-[calc(13px_*_var(--font-scale,1))] tabular-nums text-subtle line-through">{formatPrice(estimate.strike)}</p>}
                  <p className="text-[calc(22px_*_var(--font-scale,1))] font-extrabold tabular-nums text-text">
                    {estimate.from && <span className="mr-1 text-[calc(13px_*_var(--font-scale,1))] font-semibold text-subtle">desde</span>}
                    {formatPrice(estimate.big)}
                  </p>
                </>
              ) : null}
              {(totals || estimate) && pay && (
                <div className="text-[calc(12px_*_var(--font-scale,1))] leading-snug text-subtle" data-combo-pay>
                  <p>{pay.big}</p>
                  {totals?.small != null && pay.small && (
                    <p className="tabular-nums">
                      {formatPrice(totals.small)} {pay.small}
                    </p>
                  )}
                </div>
              )}
            </div>
            {(totals?.savings ?? estimate?.savings ?? 0) > 0 && (
              <p className="shrink-0 rounded-pill bg-[color:color-mix(in_srgb,var(--color-accent)_12%,transparent)] px-3 py-1 text-[calc(13px_*_var(--font-scale,1))] font-bold tabular-nums text-accent">
                {!totals && estimate?.upTo ? 'Ahorrás hasta ' : 'Ahorrás '}
                {formatPrice((totals?.savings ?? estimate?.savings) as number)}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={!complete}
            onClick={add}
            className="flex min-h-[52px] w-full items-center justify-center rounded-button bg-primary px-6 text-[calc(15px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cta}
          </button>
        </footer>
      </div>
    </div>
  );

  return (
    <>
      <span ref={anchorRef} hidden />
      {host && createPortal(sheet, host)}
    </>
  );
}

/** «Tu short», «Short 2». */
function slotTitle(slot: Slot, slots: Slot[]): string {
  const label = comboGroupLabel(slot.group, slot.groupIndex);
  return slots.filter((s) => s.group.id === slot.group.id).length > 1 ? `${label} ${Number(slot.key.split('#')[1]) + 1}` : `Tu ${label.toLowerCase()}`;
}

function SlotPicker({
  slot,
  slots,
  picked,
  ownKey,
  onPick,
  onStage,
}: {
  slot: Slot;
  slots: Slot[];
  picked: Record<string, CartItem | null>;
  ownKey: string | null;
  onPick: (key: string, line: CartItem | null, limit: number) => void;
  onStage: (key: string, stage: ComboPickStage) => void;
}) {
  // Unidades que ya tomaron la prenda de la ficha y los otros casilleros (para no pasarse del stock).
  const others = [
    ...(ownKey ? [ownKey] : []),
    ...slots.filter((o) => o.key !== slot.key && picked[o.key]).map((o) => {
      const l = picked[o.key] as CartItem;
      return pickKey(l.product_id, l.color, l.size);
    }),
  ]
    .sort()
    .join('\n');
  const reserved = useMemo(() => {
    const r: Record<string, number> = {};
    for (const k of others ? others.split('\n') : []) r[k] = (r[k] ?? 0) + 1;
    return r;
  }, [others]);
  const onChange = useCallback((line: CartItem | null, available: number) => {
    const same = line && ownKey === pickKey(line.product_id, line.color, line.size);
    onPick(slot.key, line, available - (same ? 1 : 0));
  }, [onPick, slot.key, ownKey]);
  const onSlotStage = useCallback((stage: ComboPickStage) => onStage(slot.key, stage), [onStage, slot.key]);
  return <ComboGroupPicker group={slot.group} groupIndex={slot.groupIndex} reserved={reserved} onChange={onChange} onStage={onSlotStage} pageSize={6} columns={2} />;
}
