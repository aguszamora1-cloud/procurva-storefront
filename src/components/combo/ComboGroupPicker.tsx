import { LegPrecio } from '@/components/LegComercial';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import { useCart } from '@/context/CartContext';
import { useStore, useStoreType } from '@/context/StoreProvider';
import { useWholesalePricing } from '@/context/WholesalePricingContext';
import { useProducts } from '@/hooks/useProducts';
import { useProductVariants } from '@/hooks/useProductVariants';
import { groupCandidates, groupVariants, pickKey, stockLeft, takenUnits } from '@/lib/comboPick';
import { minUnitKind } from '@/lib/complementarios';
import { comboGroupLabel, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { applyStockOverrides } from '@/lib/productStatus';
import { formatPrice, getPriceInfo, productAsColorCard, resolvePricePair, sortSizes } from '@/lib/utils';
import type { CartItem, Product, Variant } from '@/lib/types';
import { useComboLine } from './useComboLine';

// La línea suelta vive aparte (la usan también las filas de combo de la ficha).
export { useComboLine };

/**
 * Productos de la tienda que se pueden sumar sueltos a un grupo del combo, con
 * stock. En mayorista quedan afuera los que sólo se venden por curva o pack.
 */
export function useComboCandidates(group: ComboRowGroup | null, reserved?: Record<string, number>): { candidates: Product[]; taken: Map<string, number>; isLoading: boolean } {
  const { items } = useCart();
  const { products, isLoading } = useProducts();
  const storeType = useStoreType() ?? 'retail';
  const { curveTiers, curveDistributions, productPacks } = useWholesalePricing();
  const taken = useMemo(() => takenUnits(items, reserved), [items, reserved]);
  const candidates = useMemo(() => {
    if (!group) return [];
    const list = groupCandidates(group, products, taken);
    if (storeType !== 'wholesale') return list.filter((p) => getPriceInfo(p).mainPrice > 0);
    return list.filter(
      (p) =>
        (p.wholesale_price ?? 0) > 0 &&
        minUnitKind(p, { tiers: curveTiers[p.id] ?? [], dist: curveDistributions[p.id] ?? [], packs: productPacks[p.id] ?? [] }) === 'unit',
    );
  }, [group, products, taken, storeType, curveTiers, curveDistributions, productPacks]);
  return { candidates, taken, isLoading };
}

/** Talles con stock en alguno de los productos del grupo (para el filtro por talle). */
export function groupSizesInStock(group: ComboRowGroup, products: Product[], taken: Map<string, number>): string[] {
  const out = new Set<string>();
  for (const p of products) {
    for (const v of groupVariants(group, p, p.product_variants ?? [])) {
      if (v.size && stockLeft(p.id, v, taken) > 0) out.add(v.size);
    }
  }
  return sortSizes(Array.from(out));
}

interface Props {
  group: ComboRowGroup;
  groupIndex: number;
  /** Unidades ya elegidas en pantalla (página del combo), por pickKey. */
  reserved?: Record<string, number>;
  /** Texto del botón. Sin `onAdd` no hay botón: la elección se informa con `onChange`. */
  cta?: string;
  onAdd?: (line: CartItem) => void;
  onChange?: (line: CartItem | null, available: number) => void;
  /** Qué falta elegir en este grupo (para que el botón del combo lo diga). */
  onStage?: (stage: ComboPickStage) => void;
  /** Cuántos productos mostrar antes de «Ver más». */
  pageSize?: number;
  /** Sólo los productos con stock en este talle (y viene elegido). */
  sizeFilter?: string | null;
  /** Columnas de la grilla en pantallas anchas (en el celular siempre van 2). */
  columns?: 2 | 3 | 4;
}

const chip = (on: boolean, off: boolean): string =>
  `inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-button border px-3 text-[calc(13px_*_var(--font-scale,1))] font-semibold transition-colors ${
    on ? 'border-primary bg-primary text-on-primary' : 'border-line text-text hover:border-text'
  } ${off ? 'cursor-not-allowed opacity-40 line-through' : ''}`;

const COLS: Record<2 | 3 | 4, string> = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' };

/** Lo que falta elegir en un grupo del combo. */
export type ComboPickStage = 'producto' | 'cargando' | 'color' | 'talle' | 'sin_stock' | 'listo';

/**
 * Texto del botón del combo según lo que falta: «Elegí tu short», «Elegí el
 * color de tu short», «Elegí el talle del short 2». `title` es el del casillero
 * («Tu short», «Short 2»).
 */
export function comboMissingText(stage: ComboPickStage | undefined, title: string): string {
  const t = title.toLowerCase();
  const of = t.startsWith('tu ') ? `de ${t}` : `del ${t}`;
  if (stage === 'color') return `Elegí el color ${of}`;
  if (stage === 'talle' || stage === 'cargando') return `Elegí el talle ${of}`;
  if (stage === 'sin_stock') return `Elegí otro talle ${of}`;
  return `Elegí ${t}`;
}

// Dos casilleros pueden autoseleccionar la última unidad en el mismo render.
// Validar contra el estado más reciente evita reservarla dos veces.
export function assignPick(prev: Record<string, CartItem | null>, key: string, line: CartItem | null, limit: number) {
  if (line) {
    const id = pickKey(line.product_id, line.color, line.size);
    const used = Object.entries(prev).filter(([k, v]) => k !== key && v && pickKey(v.product_id, v.color, v.size) === id).length;
    if (used >= limit) line = null;
  }
  return (prev[key] ?? null) === line ? prev : { ...prev, [key]: line };
}

/** Pocas unidades: se avisa en la tarjeta («Últimas 2»). */
const LOW_STOCK = 3;

/** Una tarjeta de la grilla: un producto, o un color de un producto que tiene varios. */
interface PickCard {
  key: string;
  product: Product;
  /** Color fijo de la tarjeta (null: el producto no tiene colores, o tiene uno solo). */
  color: string | null;
  name: string;
  image: string | null;
  unitsLeft: number;
}

/**
 * Una tarjeta por color, como en el catálogo («Short Nike - Negro», con la foto
 * de ese color): así se ven todas las opciones de una y al tocar una sólo queda
 * elegir el talle. Sólo los colores del grupo que tienen stock.
 */
function colorCards(group: ComboRowGroup, products: Product[], taken: Map<string, number>, sizeFilter: string | null): PickCard[] {
  const out: PickCard[] = [];
  for (const p of products) {
    const vs = groupVariants(group, p, p.product_variants ?? []).filter(
      (v) => stockLeft(p.id, v, taken) > 0 && (!sizeFilter || v.size === sizeFilter),
    );
    if (!vs.length) continue;
    const colors: string[] = [];
    for (const v of vs) if (v.color && !colors.includes(v.color)) colors.push(v.color);
    const units = (c: string | null) => vs.filter((v) => c == null || v.color === c).reduce((n, v) => n + stockLeft(p.id, v, taken), 0);
    if (colors.length <= 1) {
      out.push({ key: p.id, product: p, color: null, name: p.name, image: p.image_url ?? null, unitsLeft: units(null) });
      continue;
    }
    for (const c of colors) {
      const card = productAsColorCard(p, c);
      out.push({ key: `${p.id}::${c}`, product: p, color: c, name: card.name, image: card.image_url ?? null, unitsLeft: units(c) });
    }
  }
  return out;
}

/**
 * Elegir una prenda de un grupo del combo: la foto de cada opción grande, y al
 * tocar una, su color y talle con el stock que queda de verdad (el de la tienda
 * menos lo que ya está en el carrito y lo elegido en pantalla). No navega ni abre
 * otra pantalla.
 */
export function ComboGroupPicker({ group, groupIndex, reserved, cta, onAdd, onChange, onStage, pageSize = 6, sizeFilter = null, columns = 2 }: Props) {
  const config = useStore();
  const storeType = useStoreType() ?? 'retail';
  const { candidates: all, taken, isLoading } = useComboCandidates(group, reserved);
  const buildLine = useComboLine();
  const [cardKey, setCardKey] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(sizeFilter);
  const [showAll, setShowAll] = useState(false);

  // Una tarjeta por color; con filtro por talle, sólo los colores con ese talle en stock.
  const cards = useMemo(() => colorCards(group, all, taken, sizeFilter), [group, all, taken, sizeFilter]);
  useEffect(() => {
    if (sizeFilter) setSize(sizeFilter);
  }, [sizeFilter]);

  const card = cards.find((c) => c.key === cardKey) ?? (cards.length === 1 ? cards[0] : null);
  const product = card?.product ?? null;
  const ids = useMemo(() => (product ? [product.id] : []), [product?.id]);
  const { variantsByProduct, isLoading: loadingVariants } = useProductVariants(ids);

  // Variantes completas (con id) del producto elegido, acotadas a los colores del grupo.
  const variants = useMemo(() => {
    if (!product) return [];
    const fetched = variantsByProduct[product.id] ?? [];
    const full = applyStockOverrides({ ...product, product_variants: fetched });
    return groupVariants(group, product, full.product_variants as Variant[]).filter((v) => !sizeFilter || v.size === sizeFilter);
  }, [product, variantsByProduct, group, sizeFilter]);

  const left = (v: Variant) => (product ? stockLeft(product.id, v, taken) : 0);
  const colors = useMemo(() => Array.from(new Set(variants.filter((v) => v.color).map((v) => v.color as string))), [variants]);
  const colorsLeft = colors.filter((c) => variants.some((v) => v.color === c && left(v) > 0));
  // La tarjeta de un color deja ese color elegido: sólo falta el talle.
  const lockedColor = card?.color != null && colors.includes(card.color) ? card.color : null;
  const effColor =
    colors.length === 0 ? null : lockedColor ?? (colorsLeft.length === 1 ? colorsLeft[0] : color != null && colorsLeft.includes(color) ? color : null);
  const ofColor = variants.filter((v) => colors.length === 0 || v.color === effColor);
  const sizes = sortSizes(Array.from(new Set(ofColor.filter((v) => v.size).map((v) => v.size as string))));
  const sizesLeft = sizes.filter((s) => ofColor.some((v) => v.size === s && left(v) > 0));
  const effSize = sizes.length === 0 ? null : sizesLeft.length === 1 ? sizesLeft[0] : size != null && sizesLeft.includes(size) ? size : null;
  const variant =
    product && (colors.length === 0 || effColor != null) && (sizes.length === 0 || effSize != null)
      ? (ofColor.find((v) => (sizes.length === 0 || v.size === effSize) && left(v) > 0) ?? null)
      : null;

  // Al tocar una prenda, su color y talle se abren justo debajo de su fila y quedan
  // a la vista (dentro del panel, de la página o del contenedor que se desplace).
  const choiceRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!cardKey) return;
    const id = window.requestAnimationFrame(() => choiceRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return () => window.cancelAnimationFrame(id);
  }, [cardKey, effColor]);

  const line = useMemo(() => (product && variant ? buildLine(product, variant) : null), [product, variant, buildLine]);
  const lineKey = line ? pickKey(line.product_id, line.color, line.size) : '';
  // Capacidad común de los casilleros, ya descontado el carrito.
  const available = variant && line ? left(variant) + (reserved?.[lineKey] ?? 0) : 0;
  useEffect(() => {
    onChange?.(line, available);
    // La línea se rearma en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey, available, onChange]);

  const stage: ComboPickStage = !product
    ? 'producto'
    : loadingVariants && variants.length === 0
      ? 'cargando'
      : colors.length > 0 && effColor == null
        ? 'color'
        : sizes.length > 0 && effSize == null
          ? 'talle'
          : variant
            ? 'listo'
            : 'sin_stock';
  useEffect(() => {
    onStage?.(stage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const label = comboGroupLabel(group, groupIndex).toLowerCase();
  if (isLoading && all.length === 0) {
    return (
      <div className={`grid gap-3 ${COLS[columns]}`} aria-busy="true" aria-label="Buscando opciones">
        {[0, 1].map((i) => (
          <span key={i} className="block aspect-[4/5] animate-pulse rounded-lg bg-secondary" />
        ))}
      </div>
    );
  }
  if (cards.length === 0) {
    return (
      <p className="py-3 text-[calc(13px_*_var(--font-scale,1))] text-subtle">
        {sizeFilter ? `No quedan ${label} en talle ${sizeFilter} para este combo.` : `Por ahora no hay stock de ${label} para este combo.`}
      </p>
    );
  }

  const shown = showAll ? cards : cards.slice(0, pageSize);
  const missing = !product
    ? `Elegí ${label}`
    : loadingVariants && variants.length === 0
      ? 'Cargando talles…'
      : colors.length > 0 && effColor == null
        ? 'Elegí un color'
        : sizes.length > 0 && effSize == null
          ? 'Elegí un talle'
          : !variant
            ? 'Sin stock'
            : null;

  const priceOf = (p: Product) => {
    if (storeType === 'wholesale') return { big: p.wholesale_price ?? 0, small: null as number | null, smallLabel: '' };
    const { mainPrice, cashPrice } = getPriceInfo(p);
    return resolvePricePair(config, cashPrice, mainPrice);
  };

  // Color y talle de la prenda elegida, con la confirmación cuando ya está todo.
  const choice = product && card ? (
    <li
      ref={choiceRef}
      key={`elegir:${card.key}`}
      className="col-span-full scroll-mt-4 scroll-mb-28 rounded-lg border-2 border-primary bg-secondary p-3 animate-fade-in"
      data-combo-choice={product.id}
    >
      <p className="flex items-center gap-2.5 text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text">
        {card.image && <FotoMiniatura src={card.image} alt="" className="h-10 w-8 shrink-0 rounded object-cover" />}
        <span className="min-w-0 flex-1 truncate">{card.name}</span>
      </p>
      {colors.length > 1 && lockedColor == null && (
        <div role="group" aria-label="Color" className="mt-3 flex flex-wrap gap-2">
          {colors.map((c) => {
            const off = !colorsLeft.includes(c);
            return (
              <button
                key={c}
                type="button"
                disabled={off}
                aria-pressed={effColor === c}
                onClick={() => {
                  setColor(c);
                  setSize(sizeFilter);
                }}
                className={chip(effColor === c, off)}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}
      {sizes.length > 1 && (colors.length === 0 || effColor != null) && (
        <div role="group" aria-label="Talle" className="mt-3 flex flex-wrap gap-2">
          {sizes.map((s) => {
            const off = !sizesLeft.includes(s);
            return (
              <button key={s} type="button" disabled={off} aria-pressed={effSize === s} onClick={() => setSize(s)} className={chip(effSize === s, off)}>
                {s}
              </button>
            );
          })}
        </div>
      )}
      <p role="status" aria-live="polite" className="mt-3 text-[calc(13px_*_var(--font-scale,1))] font-semibold">
        {variant ? (
          <span className="flex items-center gap-2 text-text" data-combo-ready>
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary" aria-hidden="true">
              <Check className="h-3.5 w-3.5" />
            </span>
            Listo: {[variant.color, variant.size].filter(Boolean).join(' · ') || 'elegida'}
          </span>
        ) : (
          <span className="text-subtle">{missing}</span>
        )}
      </p>
    </li>
  ) : null;

  return (
    <div className="space-y-4" data-combo-picker={group.id}>
      {/* Grilla densa: el bloque de color y talle va justo después de la tarjeta
          elegida y ocupa todo el ancho; las tarjetas que seguían en esa fila
          completan su lugar, así el bloque queda debajo de la fila tocada. */}
      <ul className={`grid grid-flow-row-dense gap-3 ${COLS[columns]}`}>
        {shown.flatMap((c) => {
          const p = c.product;
          const on = card?.key === c.key;
          const price = priceOf(p);
          const unitsLeft = c.unitsLeft;
          const tile = (
            <li key={c.key}>
              <button
                type="button"
                aria-pressed={on}
                data-combo-card={c.key}
                onClick={() => {
                  setCardKey(c.key);
                  setColor(c.color);
                  setSize(sizeFilter);
                }}
                className={`group block w-full text-left transition-opacity ${product && !on ? 'opacity-60 hover:opacity-100' : ''}`}
              >
                <span
                  className={`relative block overflow-hidden rounded-lg bg-secondary transition-shadow ${on ? 'ring-[3px] ring-primary ring-offset-2 ring-offset-background' : ''}`}
                >
                  {c.image ? (
                    <StoreImage
                      src={c.image}
                      alt=""
                      transformWidth={480}
                      sizes="(min-width: 640px) 240px, 45vw"
                      proporcionCaja={4 / 5}
                      className="aspect-[4/5] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="block aspect-[4/5] w-full" />
                  )}
                  {on && (
                    <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-primary text-on-primary" aria-hidden="true">
                      <Check className="h-4 w-4" />
                    </span>
                  )}
                  {unitsLeft <= LOW_STOCK && (
                    <span className="absolute bottom-2 left-2 rounded-pill bg-background px-2 py-0.5 text-[calc(11px_*_var(--font-scale,1))] font-semibold text-text">
                      {unitsLeft === 1 ? 'Última unidad' : `Últimas ${unitsLeft}`}
                    </span>
                  )}
                </span>
                <span className="mt-2 block text-[calc(13px_*_var(--font-scale,1))] font-semibold leading-snug text-text [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden">
                  {c.name}
                </span>
                <span className="mt-0.5 block text-[calc(13px_*_var(--font-scale,1))] tabular-nums text-muted">
                  {formatPrice(price.big)}
                  {price.small != null && <span className="text-subtle"> · {formatPrice(price.small)} {price.smallLabel}</span>}
                </span>
                <LegPrecio inline precio={price.big} className="block text-xs font-normal leading-snug" />
              </button>
            </li>
          );
          return on && choice ? [tile, choice] : [tile];
        })}
      </ul>
      {cards.length > pageSize && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="min-h-[44px] text-[calc(13px_*_var(--font-scale,1))] font-semibold text-text underline underline-offset-4"
        >
          Ver las {cards.length} opciones
        </button>
      )}

      {onAdd && (
        <button
          type="button"
          disabled={!line}
          onClick={() => line && onAdd(line)}
          className="min-h-[48px] w-full rounded-button bg-primary px-4 text-[calc(14px_*_var(--font-scale,1))] font-bold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {missing ?? cta ?? 'Sumar al carrito'}
        </button>
      )}
    </div>
  );
}
