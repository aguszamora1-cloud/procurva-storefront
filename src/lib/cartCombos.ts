// ============================================================================
// COMBOS de productos sobre el carrito de la tienda (tabla `ecommerce_combos`).
//
// Función PURA (sin React ni Supabase): recibe las líneas ya valorizadas por
// priceCartItems (promos automáticas y por cantidad) y devuelve las mismas líneas
// con los combos aplicados. El motor es comboPromotions.mjs (espejo del ERP); acá
// sólo se arma su entrada desde el carrito y se traduce su salida.
//
// El carrito guardado NO cambia de forma: el descuento es estado derivado, así que
// se aplica y se quita solo según lo que hay en el carrito. Una línea cuyas
// unidades quedan con precios distintos se PARTE en tramos de la misma variante
// (misma clave de línea, sin SKUs ficticios); cada tramo lleva `combo`.
//
// Dinero: pesos ENTEROS (la tienda no cobra centavos), o sea, escala 1 del motor.
// Modo principal = tarjeta (unit_price); `alt` = contado (unit_price_cash).
// Los importes de cada tramo salen del motor tal cual: acá no se redondea ni se
// recalcula nada.
// ============================================================================
import {
  COMBO_LIMITS,
  calculateCombos,
  comboAllowsAnyMethod,
  comboAllowsMethod,
  comboIsLive,
  comboMatchesChannel,
  comboRowToRule,
  type ComboLine,
  type ComboRule,
} from './comboPromotions.mjs';
import { comboSuggestionText, type ComboRow } from './comboTexts.mjs';
import { cartLineKey } from './cart';
import { formatMoney } from './regional';
import type { CartItem, CartItemCombo, StoreType } from './types';

export type { ComboRow } from './comboTexts.mjs';

/** Etiqueta del medio de pago del checkout (la misma que se guarda en el pedido). */
export type ComboPayLabel = 'Transferencia' | 'Efectivo' | 'Tarjeta' | 'GoCuotas' | 'Dinero en cuenta';

/** Medios que cobran a precio de contado (modo `alt` del motor). */
const CASH_LABELS: ComboPayLabel[] = ['Transferencia', 'Efectivo', 'GoCuotas', 'Dinero en cuenta'];

export interface CartCombosOptions {
  storeType: StoreType;
  /** La tienda cobra «Dinero en cuenta» a precio de tarjeta (mpCuentaPriceMode 'card'). */
  accountMoneyAtCard?: boolean;
  /**
   * Medio de pago ya elegido (checkout). Sin esto (carrito) el combo se valoriza
   * en los dos modos con los medios que cada modo agrupa.
   */
  payment?: { label: ComboPayLabel; mode: 'cash' | 'card' } | null;
  /**
   * Las líneas del carrito ANTES de priceCartItems (misma clave). Sólo se usan
   * para conocer el contado de lista de una línea a la que la promo por cantidad
   * ya le bajó el contado (priceCartItems no lo conserva).
   */
  rawItems?: CartItem[];
  /** Categorías por producto, para líneas guardadas sin ellas (carritos viejos, mayorista). */
  categoriesByProduct?: Record<string, string[]>;
  now?: number;
  fmt?: (pesos: number) => string;
}

/** Un combo con al menos un juego aplicado en el carrito. */
export interface AppliedCombo {
  id: string;
  name: string;
  slug: string;
  /** Juegos que descuentan en cada modo de pago y cuánto ahorran contra el precio vigente. */
  setsCard: number;
  setsCash: number;
  discountCard: number;
  discountCash: number;
  /** false = no se combina con cupones. */
  coupons: boolean;
}

/** Un combo al que le falta poco, con el texto listo para mostrar. */
export interface CartComboSuggestion {
  combo: ComboRow;
  /** Unidades del próximo juego que ya están en el carrito. */
  have: number;
  missing: { groupId: string; qty: number }[];
  text: string;
}

export interface CartCombosResult {
  /** Las líneas que cobra el checkout: iguales a las recibidas si no hay combos. */
  items: CartItem[];
  applied: AppliedCombo[];
  suggestions: CartComboSuggestion[];
  /** Ahorro total por combos contra el precio vigente, en cada modo. */
  savingsCard: number;
  savingsCash: number;
  /** Hay un combo aplicado que no se combina con cupones (por modo de pago). */
  blocksCouponCard: boolean;
  blocksCouponCash: boolean;
}

const int = (n: unknown): number => Math.max(0, Math.round(Number(n) || 0));
const okText = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 256;

/**
 * ¿La línea puede entrar en un combo? Sólo las comunes: suelto (o sin `source`),
 * que no sean la oferta antes de pagar ni vengan de un outfit. Escalones «Lleva
 * N», curvas, packs y curvas surtidas tienen su propio precio y quedan afuera.
 */
export function comboEligibleLine(it: CartItem): boolean {
  return (it.source == null || it.source === 'suelto') && !it.order_bump && !it.outfit_id && !it.packMixed;
}

/** Combos que la tienda puede mostrar y aplicar ahora en este canal. */
export function liveCombos(combos: ComboRow[] | null | undefined, storeType: StoreType, now: number = Date.now()): ComboRow[] {
  return (combos ?? []).filter(
    (row) => !!row && row.apply_in_store !== false && comboIsLive(row, now) && comboMatchesChannel(row, storeType),
  );
}

interface Piece {
  ruleId: string;
  groupId: string;
  main: boolean;
  alt: boolean;
  base: number;
  final: number;
  altBase: number;
  altFinal: number;
  qty: number;
  sets: Map<number, number>;
}

/**
 * Aplica los combos vigentes a las líneas valorizadas del carrito.
 * Ante cualquier dato que el motor no acepte devuelve las líneas como vinieron:
 * un combo mal cargado nunca rompe el carrito.
 */
export function applyCartCombos(priced: CartItem[], combos: ComboRow[] | null | undefined, opts: CartCombosOptions): CartCombosResult {
  const none: CartCombosResult = {
    items: priced, applied: [], suggestions: [], savingsCard: 0, savingsCash: 0, blocksCouponCard: false, blocksCouponCash: false,
  };
  if (!priced.length || !combos || !combos.length) return none;

  const pay = opts.payment ?? null;
  const cardLabels: ComboPayLabel[] = opts.accountMoneyAtCard ? ['Tarjeta', 'Dinero en cuenta'] : ['Tarjeta'];
  const rules: ComboRule[] = [];
  const rowById = new Map<string, ComboRow>();
  for (const row of liveCombos(combos, opts.storeType, opts.now)) {
    if (rules.length >= COMBO_LIMITS.maxRules) break;
    if (rowById.has(row.id)) continue;
    // Con el medio ya elegido, en SU modo el combo vale sólo con ese medio; el otro
    // modo sigue estimándose como en el carrito (para el total de las otras opciones).
    const main = pay?.mode === 'card' ? comboAllowsMethod(row, pay.label) : comboAllowsAnyMethod(row, cardLabels);
    const alt = pay?.mode === 'cash' ? comboAllowsMethod(row, pay.label) : comboAllowsAnyMethod(row, CASH_LABELS);
    if (!main && !alt) continue;
    const rule = comboRowToRule(row, { main, alt }, 1);
    if (!rule) continue;
    rules.push(rule);
    rowById.set(row.id, row);
  }
  if (!rules.length) return none;

  const rawByKey = new Map((opts.rawItems ?? []).map((r) => [cartLineKey(r), r]));
  const seen = new Set<string>();
  const keys: string[] = [];
  const lines: ComboLine[] = [];
  for (let i = 0; i < priced.length; i++) {
    const it = priced[i];
    if (!Number.isSafeInteger(it.qty) || it.qty < 1) return none;
    const lineKey = cartLineKey(it);
    let key = lineKey;
    if (seen.has(key) || !okText(key)) key = `${lineKey.slice(0, 200)}#${i}`;
    seen.add(key);
    keys.push(key);
    const excluded = !comboEligibleLine(it);
    const unit = int(it.unit_price);
    const list = Math.max(unit, int(it.unit_price_original ?? it.unit_price));
    const hasCash = typeof it.unit_price_cash === 'number';
    const cash = hasCash ? int(it.unit_price_cash) : unit;
    const raw = rawByKey.get(lineKey);
    // Contado de lista: el de la línea; si no lo trae, el contado de antes de la
    // promo por cantidad; sin precio de contado, la lista es la de tarjeta.
    const cashList = hasCash
      ? Math.max(cash, int(it.unit_price_cash_original ?? raw?.unit_price_cash_original ?? raw?.unit_price_cash ?? cash))
      : list;
    const categories = Array.isArray(it.categories) ? it.categories : opts.categoriesByProduct?.[it.product_id];
    lines.push({
      key,
      productId: okText(it.product_id) ? it.product_id : 'sin-producto',
      categories: (categories ?? []).filter(okText),
      color: typeof it.color === 'string' ? it.color : null,
      qty: it.qty,
      unitPrice: unit,
      listPrice: list,
      alt: { unitPrice: cash, listPrice: cashList },
      ...(excluded ? { excluded: true } : {}),
    });
  }

  const res = calculateCombos(lines, rules);
  if (res.status !== 'ok') return none;

  const fmt = opts.fmt ?? formatMoney;
  const suggestions: CartComboSuggestion[] = res.suggestions
    .map((s) => {
      const combo = rowById.get(s.ruleId) as ComboRow;
      return { combo, have: s.have, missing: s.missing, text: comboSuggestionText(combo, s.missing, fmt) };
    })
    .filter((s) => !!s.text)
    // Primero al que menos le falta (orden estable: a igual falta, el orden de las reglas).
    .map((s, i) => ({ s, i, falta: s.missing.reduce((n, m) => n + m.qty, 0) }))
    .sort((a, b) => a.falta - b.falta || a.i - b.i)
    .map((x) => x.s);

  if (!res.applications.length) return { ...none, suggestions };

  // Tramos por línea: unidades del mismo combo, grupo y precios (en los dos modos).
  const byLine = new Map<string, Map<string, Piece>>();
  const applied = new Map<string, AppliedCombo>();
  for (const app of res.applications) {
    const row = rowById.get(app.ruleId) as ComboRow;
    const main = app.savings > 0;
    const alt = (app.alt?.savings ?? 0) > 0;
    const a =
      applied.get(row.id) ??
      (applied
        .set(row.id, {
          id: row.id, name: row.name, slug: row.slug, setsCard: 0, setsCash: 0, discountCard: 0, discountCash: 0,
          coupons: row.stackable_with_coupons !== false,
        })
        .get(row.id) as AppliedCombo);
    if (main) {
      a.setsCard++;
      a.discountCard += app.savings;
    }
    if (alt) {
      a.setsCash++;
      a.discountCash += app.alt?.savings ?? 0;
    }
    for (const u of app.units) {
      const ua = u.alt ?? u;
      const k = [app.ruleId, u.groupId, main ? 1 : 0, alt ? 1 : 0, u.base, u.final, ua.base, ua.final].join('|');
      const line = byLine.get(u.lineKey) ?? (byLine.set(u.lineKey, new Map()).get(u.lineKey) as Map<string, Piece>);
      const piece = line.get(k);
      if (piece) {
        piece.qty++;
        piece.sets.set(app.setIndex, (piece.sets.get(app.setIndex) ?? 0) + 1);
      } else {
        line.set(k, {
          ruleId: app.ruleId, groupId: u.groupId, main, alt,
          base: u.base, final: u.final, altBase: ua.base, altFinal: ua.final,
          qty: 1, sets: new Map([[app.setIndex, 1]]),
        });
      }
    }
  }

  const items: CartItem[] = [];
  priced.forEach((it, i) => {
    const pieces = byLine.get(keys[i]);
    if (!pieces) {
      items.push(it);
      return;
    }
    const hasCash = typeof it.unit_price_cash === 'number';
    let used = 0;
    for (const p of pieces.values()) {
      used += p.qty;
      const row = rowById.get(p.ruleId) as ComboRow;
      const combo: CartItemCombo = {
        id: row.id,
        name: row.name,
        group: p.groupId,
        sets: Array.from(p.sets, ([s, q]) => ({ s, q })).sort((x, y) => x.s - y.s),
        base_card: p.base,
        base_cash: p.altBase,
        card: p.main,
        cash: p.alt,
        coupons: row.stackable_with_coupons !== false,
      };
      // Combo no acumulable con promos: el tramo se cobra desde la lista, así que
      // la promo de la línea ya no está aplicada (ni bloquea el cupón por su cuenta).
      const inMode = pay?.mode === 'cash' ? p.alt : p.main;
      const { promo_id: _id, promo_name: _name, promo_stackable: _stackable, ...sinPromo } = it;
      const base: CartItem = row.stackable_with_promotions !== true && inMode ? sinPromo : it;
      items.push({
        ...base,
        qty: p.qty,
        unit_price: p.final,
        ...(hasCash || p.altFinal !== p.final ? { unit_price_cash: p.altFinal } : {}),
        // Precio de tarjeta de antes del combo: es el «de lista» del desglose del pedido.
        unit_price_original: it.unit_price_original ?? it.unit_price,
        combo,
      });
    }
    if (it.qty - used > 0) items.push({ ...it, qty: it.qty - used });
  });

  const list = Array.from(applied.values());
  return {
    items,
    applied: list,
    suggestions,
    savingsCard: res.savings,
    savingsCash: res.altSavings,
    blocksCouponCard: list.some((a) => !a.coupons && a.setsCard > 0),
    blocksCouponCash: list.some((a) => !a.coupons && a.setsCash > 0),
  };
}

/** ¿El tramo es de combo pagando en este modo? (lo que se declara en el pedido). */
export function comboInMode(it: CartItem, mode: 'cash' | 'card'): CartItemCombo | null {
  const c = it.combo;
  if (!c) return null;
  return (mode === 'cash' ? c.cash : c.card) ? c : null;
}

/**
 * Campos del contrato del pedido para un tramo de combo (los verifica el
 * servidor: combos.verificar_pedido). Vacío si la línea no es de combo en el modo
 * de pago elegido: va como línea común, igual que siempre.
 *  - combo_id / combo_group: el combo y el grupo que ocupa el tramo;
 *  - combo_sets: [{ s: índice del juego, q: unidades }], Σq = quantity;
 *  - price_original: precio unitario sobre el que se calculó el combo, en el modo.
 */
export function comboOrderFields(
  it: CartItem,
  mode: 'cash' | 'card',
): { combo_id: string; combo_group: string; combo_sets: { s: number; q: number }[]; price_original: number } | Record<string, never> {
  const c = comboInMode(it, mode);
  if (!c) return {};
  return {
    combo_id: c.id,
    combo_group: c.group,
    combo_sets: c.sets.map(({ s, q }) => ({ s, q })),
    price_original: mode === 'cash' ? c.base_cash : c.base_card,
  };
}

/** Combos aplicados en el modo de pago elegido, para `price_breakdown.combos`. */
export function comboBreakdown(
  applied: AppliedCombo[],
  mode: 'cash' | 'card',
): { combo_id: string; name: string; sets: number; discount: number }[] {
  return applied
    .map((a) => ({
      combo_id: a.id,
      name: a.name,
      sets: mode === 'cash' ? a.setsCash : a.setsCard,
      discount: mode === 'cash' ? a.discountCash : a.discountCard,
    }))
    .filter((c) => c.sets > 0);
}

/** Nombre del combo (o combos) de cada línea del carrito, por clave de línea. */
export function comboNamesByLine(items: CartItem[]): Map<string, string> {
  const names = new Map<string, string[]>();
  for (const it of items) {
    if (!it.combo) continue;
    const key = cartLineKey(it);
    const list = names.get(key) ?? (names.set(key, []).get(key) as string[]);
    if (!list.includes(it.combo.name)) list.push(it.combo.name);
  }
  return new Map(Array.from(names, ([k, v]) => [k, v.join(' · ')]));
}
