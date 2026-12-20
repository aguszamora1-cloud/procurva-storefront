import { LegPrecio } from '@/components/LegComercial';
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCombos } from '@/context/CombosContext';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useStore, useStoreStatus } from '@/context/StoreProvider';
import { assignPick, ComboGroupPicker, comboMissingText, groupSizesInStock, useComboCandidates, useComboLine, type ComboPickStage } from '@/components/combo/ComboGroupPicker';
import { Seo } from '@/components/Seo';
import { StoreImage } from '@/components/StoreImage';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { useTypography } from '@/hooks/useTypography';
import { cartLineKey } from '@/lib/cart';
import { applyCartCombos } from '@/lib/cartCombos';
import { groupVariants, pickKey, stockLeft } from '@/lib/comboPick';
import { comboGroupLabel, comboHeadline, type ComboRow, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { comboPayLabels, comboTotals } from '@/lib/comboPurchase';
import { lineBig, type CartSimContext } from '@/lib/purchaseOptions';
import { formatPrice } from '@/lib/utils';
import type { CartItem, Variant } from '@/lib/types';

/** Vigencia a la vista sólo si el combo termina dentro de estos días. */
const ENDS_SOON_DAYS = 7;

function endsSoonText(row: ComboRow, now: number): string | null {
  if (!row.ends_at) return null;
  const end = Date.parse(row.ends_at);
  if (!Number.isFinite(end) || end <= now || end - now > ENDS_SOON_DAYS * 86_400_000) return null;
  const day = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(end);
  return `Disponible hasta el ${day}`;
}

/**
 * Página propia de un combo: qué lleva, cuánto se paga y, prenda por prenda, las
 * opciones con foto grande para armarlo y sumarlo entero al carrito. Destino de
 * banners, de la ficha y de enlaces compartidos (la URL no cambia).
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

/** El motor de combos de la página (la ruta ya trae cartCombos en su chunk). */
const ENGINE = { applyCartCombos };

function ComboBuilder({ combo, storeType }: { combo: ComboRow; storeType: 'retail' | 'wholesale' }) {
  const config = useStore();
  const { addItem } = useCart();
  const { promotions } = usePromotions();
  const { categoriesByProduct } = useCombos();
  const { ty } = useTypography();
  const [picked, setPicked] = useState<Record<string, CartItem | null>>({});
  const [stages, setStages] = useState<Record<string, ComboPickStage>>({});
  const onStage = useCallback((key: string, stage: ComboPickStage) => setStages((prev) => (prev[key] === stage ? prev : { ...prev, [key]: stage })), []);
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
  const chosenCount = lines.filter(Boolean).length;

  // Por grupo, la opción más barata y la más cara con stock: portada y estimación.
  const { cheapest, probes } = useCheapestPerGroup(combo);

  // Total con el combo aplicado: con lo elegido y, en lo que falta, la opción más
  // barata y la más cara. Si el total no cambia (combo a precio fijo) se muestra
  // tal cual; si cambia, «desde». El ahorro, «hasta» si depende de la elección.
  // Mismo cálculo que el carrito y el checkout.
  const ctx: CartSimContext = { promotions, storeType, combos: [combo], engine: ENGINE, accountMoneyAtCard: config.mpCuentaPriceMode === 'card', categoriesByProduct };
  const summary = useMemo(() => {
    const totalsWith = (pick: 'line' | 'high') => {
      const fill = slots.map((s) => picked[s.key] ?? cheapest[s.group.id]?.[pick] ?? null);
      if (fill.some((l) => !l)) return null;
      const merged = new Map<string, CartItem>();
      for (const l of fill as CartItem[]) {
        const k = cartLineKey(l);
        const prev = merged.get(k);
        merged.set(k, prev ? { ...prev, qty: prev.qty + l.qty } : { ...l, qty: 1 });
      }
      const items = Array.from(merged.values());
      return { items, ...comboTotals(items, combo, ctx, config) };
    };
    const low = totalsWith('line');
    if (!low) return null;
    if (complete) return { ...low, estimate: false, from: false, upTo: false };
    const high = totalsWith('high') ?? low;
    const upTo = high.savings !== low.savings;
    return { ...low, savings: Math.max(low.savings, high.savings), estimate: true, from: high.pair.big !== low.pair.big, upTo };
    // `ctx` se rearma en cada render: alcanza con sus datos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, cheapest, slots, complete, combo, config, promotions, storeType, categoriesByProduct]);

  const addAll = () => {
    if (!complete || !summary) return;
    summary.items.forEach(addItem);
    // Lo sumado ya cuenta como stock tomado por el carrito: los casilleros arrancan de nuevo.
    setPicked({});
    setRound((r) => r + 1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2500);
  };

  const firstEmpty = slots.find((s) => !picked[s.key]);
  // El botón dice exactamente qué falta: la prenda, su color o su talle.
  const cta = added
    ? 'Combo agregado'
    : complete
      ? 'Sumar el combo al carrito'
      : firstEmpty
        ? comboMissingText(stages[firstEmpty.key], slotTitle(firstEmpty, slots))
        : 'Elegí cada prenda';
  const pay = summary ? comboPayLabels(summary.pair, summary.cash, summary.card, config, combo) : null;

  const cover = (combo.image_url ?? '').trim();
  const collage = slots
    .filter((s, i, all) => all.findIndex((o) => o.group.id === s.group.id) === i)
    .map((s) => ({ key: s.group.id, label: comboGroupLabel(s.group, s.groupIndex), src: cheapest[s.group.id]?.image ?? null }));

  const priceBlock = (big: boolean, mark = true) =>
    summary ? (
      <div className={big ? 'space-y-1' : 'min-w-0'} data-combo-total={mark ? '' : undefined}>
        {!summary.from && !summary.upTo && summary.savings > 0 && summary.full > summary.pair.big && (
          <p className={`tabular-nums text-subtle line-through ${big ? 'text-[calc(15px_*_var(--font-scale,1))]' : 'text-[calc(12px_*_var(--font-scale,1))] leading-none'}`}>{formatPrice(summary.full)}</p>
        )}
        <p className={`font-extrabold tabular-nums text-text ${big ? 'text-[calc(30px_*_var(--font-scale,1))] leading-none' : 'text-[calc(20px_*_var(--font-scale,1))] leading-tight'}`}>
          {summary.from && <span className="mr-1 align-middle text-[calc(12px_*_var(--font-scale,1))] font-semibold text-subtle">desde</span>}
          {formatPrice(summary.pair.big)}
        </p>
        <LegPrecio inline precio={summary.pair.big} className="block text-xs font-normal leading-snug" />
        {/* Con qué medios de pago se paga ese precio (configuración real de la tienda). */}
        <p className={`text-subtle ${big ? 'text-[calc(13px_*_var(--font-scale,1))]' : 'text-[calc(11px_*_var(--font-scale,1))] leading-tight'}`} data-combo-pay={mark ? '' : undefined}>
          {pay?.big}
        </p>
        {big && summary.pair.small != null && pay?.small && (
          <p className="text-[calc(13px_*_var(--font-scale,1))] tabular-nums text-subtle">
            {formatPrice(summary.pair.small)} {pay.small}
          </p>
        )}
        {summary.savings > 0 && (
          <p className={`inline-block rounded-pill bg-[color:color-mix(in_srgb,var(--color-accent)_12%,transparent)] font-bold tabular-nums text-accent ${big ? 'mt-2 px-3 py-1 text-[calc(14px_*_var(--font-scale,1))]' : 'mt-1 px-2 py-0.5 text-[calc(11px_*_var(--font-scale,1))]'}`}>
            Ahorrás {summary.upTo ? 'hasta ' : ''}
            {formatPrice(summary.savings)}
          </p>
        )}
      </div>
    ) : null;

  const ctaButton = (extra: string) => (
    <button
      type="button"
      disabled={!complete && !added}
      onClick={addAll}
      data-combo-cta
      className={`flex min-h-[52px] items-center justify-center gap-2 rounded-button bg-primary px-6 text-[calc(15px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${extra}`}
    >
      {added && <Check className="h-4 w-4" aria-hidden="true" />}
      {cta}
    </button>
  );

  return (
    <div className="pb-28 md:pb-0" data-combo-page={combo.slug}>
      {probes}
      <Seo
        title={`${combo.name} · ${config.name}`}
        description={description || `${headline} — ${config.name}.`}
        image={cover || config.ogImageUrl}
        slug={config.slug}
        siteName={config.name}
      />

      {/* Portada: la imagen del combo (cargada en el ERP) o las prendas que lo arman. */}
      <section className="mx-auto max-w-[1200px] px-4 pt-4 md:px-6 md:pt-8">
        <div className="grid items-end gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-12">
          <div className="relative overflow-hidden rounded-xl bg-secondary">
            {cover ? (
              <StoreImage src={cover} alt={combo.name} transformWidth={1200} sizes="(min-width: 768px) 56vw, 100vw" proporcionCaja={4 / 3} loading="eager" className="aspect-[4/3] w-full object-cover md:aspect-[5/4]" />
            ) : (
              <div className="grid aspect-[4/3] grid-cols-2 md:aspect-[5/4]" aria-hidden="true">
                {collage.slice(0, 2).map((c, i) => (
                  <div key={c.key} className="relative h-full overflow-hidden">
                    {c.src ? (
                      <StoreImage src={c.src} alt="" transformWidth={700} sizes="(min-width: 768px) 28vw, 50vw" proporcionCaja={3 / 4} loading={i === 0 ? 'eager' : 'lazy'} className="h-full w-full object-cover" />
                    ) : (
                      <span className="block h-full w-full bg-secondary" />
                    )}
                    <span className="absolute bottom-3 left-3 rounded-pill bg-[color:color-mix(in_srgb,var(--color-background)_90%,transparent)] px-2.5 py-1 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-text backdrop-blur">
                      {c.label}
                    </span>
                  </div>
                ))}
                {collage.length >= 2 && (
                  <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background text-text shadow-lg">
                    <Plus className="h-5 w-5" />
                  </span>
                )}
              </div>
            )}
          </div>

          <header className="pb-1">
            <span className={ty('text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-[2px] text-accent', 'eyebrow', 'text-accent')}>
              {(combo.badge_text ?? '').trim() || 'Combo'}
            </span>
            <h1 className={ty('mt-2 font-heading text-[calc(32px_*_var(--font-scale,1))] font-bold leading-[1.05] tracking-[-0.5px] text-text md:text-[calc(44px_*_var(--font-scale,1))]', 'page-title', 'mt-2 text-text')}>
              {headline}
            </h1>
            {/* El nombre que le puso el comercio, salvo que el título ya lo diga. */}
            {combo.name.trim() && !headline.toLowerCase().includes(combo.name.trim().toLowerCase()) && (
              <p className="mt-2 text-[calc(14px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1px] text-subtle">{combo.name}</p>
            )}
            {description && <p className="mt-3 max-w-md whitespace-pre-line text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-muted">{description}</p>}
            <div className="mt-6 hidden md:block">{priceBlock(true, false)}</div>
            {endsSoon && <p className="mt-4 text-[calc(13px_*_var(--font-scale,1))] text-subtle">{endsSoon}</p>}
          </header>
        </div>
      </section>

      {/* Armado: prenda por prenda; a la derecha, el resumen fijo con el botón. */}
      <div className="mx-auto mt-10 grid max-w-[1200px] gap-10 px-4 md:mt-14 md:grid-cols-[minmax(0,1fr)_320px] md:px-6 lg:gap-14">
        <ol className="space-y-12">
          {slots.map((slot, i) => (
            <SlotSection
              key={`${slot.key}:${round}`}
              slot={slot}
              step={i + 1}
              title={slotTitle(slot, slots)}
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
              onStage={onStage}
            />
          ))}
        </ol>

        <aside className="hidden md:block" aria-label="Tu combo">
          <div className="sticky top-24 rounded-xl border border-line p-5">
            <p className="text-[calc(12px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1.5px] text-subtle">Tu combo</p>
            <ul className="mt-4 space-y-3">
              {slots.map((s) => {
                const l = picked[s.key];
                return (
                  <li key={s.key} className="flex items-center gap-3">
                    {l?.image_url ? (
                      <FotoMiniatura src={l.image_url} alt="" className="h-14 w-11 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md border border-dashed border-line text-subtle" aria-hidden="true">
                        <Plus className="h-4 w-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[calc(12px_*_var(--font-scale,1))] text-subtle">{slotTitle(s, slots)}</span>
                      <span className="block truncate text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text">
                        {l ? [l.name, l.color, l.size].filter(Boolean).join(' · ') : 'Sin elegir'}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 border-t border-line pt-4">{priceBlock(true)}</div>
            {ctaButton('mt-4 w-full')}
            <p className="mt-2 text-center text-[calc(12px_*_var(--font-scale,1))] text-subtle">
              {chosenCount} de {slots.length} elegidas
            </p>
          </div>
        </aside>
      </div>

      {/* Celular: el total y el botón siempre a mano. */}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-background px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] md:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">{priceBlock(false)}</div>
          {ctaButton('min-w-[52%] shrink-0 px-4 text-[calc(14px_*_var(--font-scale,1))]')}
        </div>
      </div>
    </div>
  );
}

/** «Tu remera», «Remera 2». */
function slotTitle(slot: Slot, slots: Slot[]): string {
  const label = comboGroupLabel(slot.group, slot.groupIndex);
  return slots.filter((s) => s.group.id === slot.group.id).length > 1 ? `${label} ${slot.n}` : `Tu ${label.toLowerCase()}`;
}

type GroupPick = { line: CartItem; high: CartItem; image: string | null };

/**
 * Por grupo: la opción más barata y la más cara con stock (líneas listas para el
 * carrito) y la foto de la barata. Sin tope de grupos: cada grupo lo calcula su
 * propio componente invisible (un hook por grupo, sin cantidad fija de hooks).
 */
function useCheapestPerGroup(combo: ComboRow): { cheapest: Record<string, GroupPick>; probes: ReactElement[] } {
  const [cheapest, setCheapest] = useState<Record<string, GroupPick>>({});
  const report = useCallback((groupId: string, pick: GroupPick | null) => {
    setCheapest((prev) => {
      if (prev[groupId] === pick || (!pick && !(groupId in prev))) return prev;
      const next = { ...prev };
      if (pick) next[groupId] = pick;
      else delete next[groupId];
      return next;
    });
  }, []);
  const probes = (combo.groups ?? []).map((g) => <GroupCheapestProbe key={g.id} group={g} onResult={report} />);
  return { cheapest, probes };
}

function GroupCheapestProbe({ group, onResult }: { group: ComboRowGroup; onResult: (groupId: string, pick: GroupPick | null) => void }) {
  const config = useStore();
  const buildLine = useComboLine();
  const { candidates, taken } = useComboCandidates(group);
  const pick = useMemo<GroupPick | null>(() => {
    let best: { line: CartItem; image: string | null } | null = null;
    let top: CartItem | null = null;
    for (const p of candidates) {
      const v = groupVariants(group, p, p.product_variants ?? []).find((x) => stockLeft(p.id, x, taken) > 0);
      if (!v) continue;
      const line = { ...buildLine(p, { ...v, id: v.id ?? '' } as Variant), qty: 1 };
      if (!best || lineBig(line, config) < lineBig(best.line, config)) best = { line, image: v.image_url || p.image_url || null };
      if (!top || lineBig(line, config) > lineBig(top, config)) top = line;
    }
    return best ? { ...best, high: top ?? best.line } : null;
  }, [group, candidates, taken, buildLine, config]);
  useEffect(() => onResult(group.id, pick), [group.id, pick, onResult]);
  return null;
}

function SlotSection({
  slot,
  step,
  title,
  chosen,
  others,
  onPick,
  onStage,
}: {
  slot: Slot;
  step: number;
  title: string;
  chosen: boolean;
  others: string;
  onPick: (update: (prev: Record<string, CartItem | null>) => Record<string, CartItem | null>) => void;
  onStage: (key: string, stage: ComboPickStage) => void;
}) {
  const reserved = useMemo(() => {
    const r: Record<string, number> = {};
    for (const k of others ? others.split('\n') : []) r[k] = (r[k] ?? 0) + 1;
    return r;
  }, [others]);
  const { candidates, taken } = useComboCandidates(slot.group, reserved);
  const sizes = useMemo(() => groupSizesInStock(slot.group, candidates, taken), [slot.group, candidates, taken]);
  const [size, setSize] = useState<string | null>(null);
  const onChange = useCallback((line: CartItem | null, limit: number) => onPick((prev) => assignPick(prev, slot.key, line, limit)), [onPick, slot.key]);
  const onSlotStage = useCallback((stage: ComboPickStage) => onStage(slot.key, stage), [onStage, slot.key]);

  return (
    <li data-combo-slot={slot.key}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 className="flex items-center gap-3 font-heading text-[calc(22px_*_var(--font-scale,1))] font-bold leading-tight text-text">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[calc(14px_*_var(--font-scale,1))] ${chosen ? 'bg-primary text-on-primary' : 'border border-line text-subtle'}`}
            aria-hidden="true"
          >
            {chosen ? <Check className="h-4 w-4" /> : step}
          </span>
          {title}
        </h2>
        {(sizes.length > 1 || size !== null) && (
          <div role="group" aria-label={`Filtrar ${title.toLowerCase()} por talle`} className="flex flex-wrap items-center gap-1.5" data-combo-size-filter>
            <span className="mr-1 text-[calc(12px_*_var(--font-scale,1))] font-semibold text-subtle">Tu talle</span>
            {[null, ...sizes].map((s) => (
              <button
                key={s ?? 'todos'}
                type="button"
                aria-pressed={size === s}
                onClick={() => setSize(s)}
                className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-pill border px-3 text-[calc(12px_*_var(--font-scale,1))] font-semibold transition-colors ${
                  size === s ? 'border-primary bg-primary text-on-primary' : 'border-line text-text hover:border-text'
                }`}
              >
                {s ?? 'Todos'}
              </button>
            ))}
          </div>
        )}
      </div>
      <ComboGroupPicker group={slot.group} groupIndex={slot.groupIndex} reserved={reserved} onChange={onChange} onStage={onSlotStage} pageSize={8} columns={4} sizeFilter={size} />
    </li>
  );
}
