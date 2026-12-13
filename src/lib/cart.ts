import type { CartItem, StoreType } from './types';
import { applyPromoToPrice, promoUsesCardBase, type QtyPromoLineResult } from './promotions';

/**
 * Clave de línea del carrito. En mayorista, una misma variante puede estar como
 * 'suelto', 'curva' o dentro de distintos packs (precios distintos): por eso la
 * clave incluye el source (y el packId en packs). En retail (source undefined →
 * 'suelto') es idéntico al comportamiento previo.
 */
export function cartLineKey(
  item: Pick<CartItem, 'variant_id' | 'source' | 'packId' | 'lineId' | 'product_id' | 'tierGroupId'>,
): string {
  if (item.source === 'pack') return `${item.variant_id}::pack::${item.packId ?? ''}`;
  // Curva surtida: sin variant_id; cada línea es única (lineId) y no se fusiona.
  if (item.source === 'curva_surtida') return `surtida::${item.lineId ?? item.product_id}`;
  // Tier (volume tiers retail): la clave incluye el grupo para no fusionar líneas
  // de distintos escalones; dentro del mismo grupo, misma variante suma qty.
  if (item.source === 'tier') return `tier::${item.tierGroupId ?? item.product_id}::${item.variant_id}`;
  return `${item.variant_id}::${item.source ?? 'suelto'}`;
}

/**
 * Items con la promo POR CANTIDAD ya aplicada al precio (lo que se cobra y se
 * serializa en la orden). Las líneas activas bajan unit_price/unit_price_cash y
 * guardan el tracking en los campos promo_* existentes (sin migración). Lo usan
 * el checkout y el carrito (total con cupón), para que den el mismo número.
 *
 * La promo por cantidad NO se acumula con un descuento que la línea ya trae
 * (promo automática, combo de outfit): en cada medio de pago queda el precio más
 * conveniente entre el que ya tenía y la promo por cantidad calculada sobre la
 * lista de ESE medio (tarjeta: unit_price_original; contado:
 * unit_price_cash_original). Si la de cantidad no mejora nada, la línea queda
 * igual, con los datos de su promo.
 *
 * Excepción: promo con `discount_base = 'card'`. El contado NO recibe el % sobre
 * su propio precio: paga el menor entre lo que ya tenía y el precio de tarjeta
 * con la promo (newCard). Así el descuento de contado y el de la promo no se suman.
 */
export function priceCartItems(
  items: CartItem[],
  byLine: Map<string, QtyPromoLineResult>,
  storeType: StoreType,
): CartItem[] {
  return items.map((it) => {
    const r = byLine.get(cartLineKey(it));
    if (!r?.active || !r.promo) return it;
    const cardBase = it.unit_price_original ?? it.unit_price;
    const newCard = Math.min(it.unit_price, applyPromoToPrice(cardBase, r.promo, storeType));
    const hasCash = typeof it.unit_price_cash === 'number';
    const cash = it.unit_price_cash as number;
    // ¿La línea ya viene rebajada? Entonces su contado no es el de lista.
    const preDiscounted = it.unit_price_original != null && it.unit_price_original > it.unit_price;
    const cashBase = preDiscounted ? it.unit_price_cash_original : cash;
    // Sin contado de lista (carritos guardados antes, combos de outfit) no hay
    // base para la promo en contado: conserva su precio, con tope en la tarjeta.
    const newCash = !hasCash
      ? cash
      : promoUsesCardBase(r.promo)
        ? Math.min(cash, newCard)
        : typeof cashBase === 'number'
        ? Math.min(cash, applyPromoToPrice(cashBase, r.promo, storeType))
        : Math.min(cash, newCard);
    if (newCard >= it.unit_price && (!hasCash || newCash >= cash)) return it;
    return {
      ...it,
      unit_price: newCard,
      ...(hasCash ? { unit_price_cash: newCash } : {}),
      unit_price_original: cardBase,
      promo_id: r.promo.id,
      promo_name: r.promo.name,
      promo_stackable: r.promo.stackable_with_coupons !== false,
    };
  });
}

/**
 * Resultado de evaluar el mínimo de compra mayorista contra el estado actual del
 * carrito. `active` indica que hay algún mínimo configurado y aplica (tienda
 * mayorista); `ok` que se cumple el criterio elegido. Los `missing*` son cuánto
 * falta de cada dimensión (0 si esa dimensión ya está OK o no se exige).
 */
export interface MinOrderEval {
  active: boolean;
  ok: boolean;
  mode: 'units' | 'amount' | 'both';
  minUnits: number;
  minAmount: number;
  unitsOk: boolean;
  amountOk: boolean;
  missingUnits: number;
  missingAmount: number;
}

/**
 * Evalúa el mínimo de compra de la tienda mayorista. Solo aplica cuando
 * `isWholesale`; retail nunca tiene mínimo. Según `minOrderMode` se exige el
 * mínimo por unidades, por monto, o ambos a la vez. El `amount` es el subtotal
 * de mercadería del carrito (a precio de lista, sin envío). Pura — sin formato.
 */
export function evalMinOrder(
  cfg: { minOrderQuantity: number; minOrderAmount: number; minOrderMode: 'units' | 'amount' | 'both' },
  isWholesale: boolean,
  units: number,
  amount: number,
): MinOrderEval {
  const mode = cfg.minOrderMode || 'units';
  const minUnits = isWholesale && (mode === 'units' || mode === 'both') ? Math.max(0, cfg.minOrderQuantity || 0) : 0;
  const minAmount = isWholesale && (mode === 'amount' || mode === 'both') ? Math.max(0, cfg.minOrderAmount || 0) : 0;
  const unitsOk = minUnits <= 0 || units >= minUnits;
  const amountOk = minAmount <= 0 || amount >= minAmount;
  return {
    active: minUnits > 0 || minAmount > 0,
    ok: unitsOk && amountOk,
    mode,
    minUnits,
    minAmount,
    unitsOk,
    amountOk,
    missingUnits: unitsOk ? 0 : minUnits - units,
    missingAmount: amountOk ? 0 : minAmount - amount,
  };
}

/** Fila de display del carrito (agrupa las curvas en una sola línea por producto+color). */
export interface CartDisplayRow {
  key: string;
  productId: string;
  name: string;
  image: string | null;
  detail: string;
  source: 'suelto' | 'curva' | 'curva_surtida' | 'pack' | 'tier';
  units: number;
  lineTotal: number;
  // Total a precio de lista (sin el descuento del escalón), para el tachado.
  // Solo lo setean las filas 'tier'; undefined en el resto.
  originalTotal?: number;
  // Total equivalente en efectivo/transferencia (ya con el descuento del escalón).
  // Solo filas 'tier' con precio de efectivo; undefined/null si no aplica.
  cashTotal?: number | null;
  // lineKeys que componen la fila (para eliminar; una curva agrupa varias variantes).
  removeKeys: string[];
  // qty editable inline (suelto/retail). Las curvas se editan desde el producto.
  editable: boolean;
  // Items del carrito que componen la fila (1 en 'suelto', N en curva/pack/tier).
  // Los tiene el consumidor que necesita el detalle fino —el desglose de talles
  // del mensaje de WhatsApp, o un total a precio de contado— sin volver a agrupar.
  items: CartItem[];
}

/**
 * Agrupa los items del carrito para mostrarlos. Los 'curva' se agrupan por
 * (producto, color) y los 'pack' por (producto, packId) en una sola fila; el
 * resto queda 1:1.
 */
export function groupCartItems(items: CartItem[]): CartDisplayRow[] {
  const rows: CartDisplayRow[] = [];
  const curveGroups = new Map<string, CartItem[]>();
  const packGroups = new Map<string, CartItem[]>();
  const tierGroups = new Map<string, CartItem[]>();

  for (const it of items) {
    if (it.source === 'tier') {
      // Volume tiers: agrupa las N unidades del escalón por tierGroupId.
      const gk = it.tierGroupId ?? cartLineKey(it);
      (tierGroups.get(gk) ?? tierGroups.set(gk, []).get(gk)!).push(it);
    } else if (it.source === 'curva') {
      const gk = `${it.product_id}::${it.color ?? ''}`;
      (curveGroups.get(gk) ?? curveGroups.set(gk, []).get(gk)!).push(it);
    } else if (it.source === 'curva_surtida') {
      // Curva surtida: una fila propia por línea (no agrupa). Los colores se
      // asignan al confirmar, así que la fila no es editable inline.
      const curves = it.curves ?? 1;
      rows.push({
        key: cartLineKey(it),
        productId: it.product_id,
        name: it.name,
        image: it.image_url,
        detail: `${curves} ${curves === 1 ? 'curva surtida' : 'curvas surtidas'} · colores a asignar`,
        source: 'curva_surtida',
        units: it.qty,
        lineTotal: it.unit_price * it.qty,
        removeKeys: [cartLineKey(it)],
        editable: false,
        items: [it],
      });
    } else if (it.source === 'pack') {
      const gk = `${it.product_id}::${it.packId ?? ''}`;
      (packGroups.get(gk) ?? packGroups.set(gk, []).get(gk)!).push(it);
    } else {
      // Tramos de una misma línea (combos, lib/cartCombos.ts): la línea se parte en
      // varias con precios distintos pero se muestra como UNA fila, con la suma.
      // Sólo se juntan tramos de combo: sin combos ninguna línea trae `combo` y
      // este paso no hace nada (cada línea es su fila, como siempre).
      const prev = it.order_bump
        ? undefined
        : rows.find(
            (r) =>
              r.source === 'suelto' &&
              r.key === cartLineKey(it) &&
              !r.items[0].order_bump &&
              (it.combo != null || r.items.some((p) => p.combo != null)),
          );
      if (prev) {
        prev.items.push(it);
        prev.units += it.qty;
        prev.lineTotal += it.unit_price * it.qty;
        const cash = prev.items.reduce((s, p) => s + (p.unit_price_cash ?? p.unit_price) * p.qty, 0);
        prev.cashTotal = prev.items.some((p) => p.unit_price_cash != null) && cash < prev.lineTotal ? cash : null;
        continue;
      }
      // Total de contado de la línea (efectivo/transferencia), si hay descuento.
      const cashTotal =
        it.unit_price_cash != null && it.unit_price_cash < it.unit_price ? it.unit_price_cash * it.qty : null;
      rows.push({
        key: cartLineKey(it),
        productId: it.product_id,
        name: it.name,
        image: it.image_url,
        detail: [it.color, it.size].filter(Boolean).join(' · '),
        source: 'suelto',
        units: it.qty,
        lineTotal: it.unit_price * it.qty,
        cashTotal,
        removeKeys: [cartLineKey(it)],
        editable: true,
        items: [it],
      });
    }
  }

  for (const group of curveGroups.values()) {
    const first = group[0];
    const units = group.reduce((s, i) => s + i.qty, 0);
    const lineTotal = group.reduce((s, i) => s + i.unit_price * i.qty, 0);
    const curves = first.curves ?? 1;
    rows.push({
      key: `curva::${first.product_id}::${first.color ?? ''}`,
      productId: first.product_id,
      name: first.name,
      image: first.image_url,
      detail: `${curves} ${curves === 1 ? 'curva' : 'curvas'}${first.color ? ` × ${first.color}` : ''}`,
      source: 'curva',
      units,
      lineTotal,
      removeKeys: group.map(cartLineKey),
      editable: false,
      items: group,
    });
  }

  for (const group of tierGroups.values()) {
    const first = group[0];
    const units = group.reduce((s, i) => s + i.qty, 0);
    // Total con tarjeta ya con el descuento del escalón (unit_price = descontado).
    const lineTotal = group.reduce((s, i) => s + i.unit_price * i.qty, 0);
    // Total a precio de lista (unit_price_original), para el tachado. Fallback a
    // unit_price si alguna línea no lo trae (escalón sin descuento).
    const originalTotal = group.reduce((s, i) => s + (i.unit_price_original ?? i.unit_price) * i.qty, 0);
    // Total en efectivo/transferencia (unit_price_cash ya descontado), solo si TODAS
    // las líneas del grupo lo tienen y es más barato que la tarjeta.
    const hasCash = group.every((i) => i.unit_price_cash != null);
    const cashTotalRaw = hasCash ? group.reduce((s, i) => s + (i.unit_price_cash as number) * i.qty, 0) : null;
    const cashTotal = cashTotalRaw != null && cashTotalRaw < lineTotal ? cashTotalRaw : null;
    // Sub-detalle de las variantes elegidas ("M/Negro · L/Rojo ×2 · ...").
    const variantSummary = group
      .map((i) => {
        const v = [i.size, i.color].filter(Boolean).join('/') || 'Variante';
        return i.qty > 1 ? `${v} ×${i.qty}` : v;
      })
      .join(' · ');
    rows.push({
      key: `tier::${first.tierGroupId ?? first.product_id}`,
      productId: first.product_id,
      name: first.name,
      image: first.image_url,
      detail: [first.tierLabel, variantSummary].filter(Boolean).join(' — '),
      source: 'tier',
      units,
      lineTotal,
      originalTotal,
      cashTotal,
      removeKeys: group.map(cartLineKey),
      editable: false,
      items: group,
    });
  }

  for (const group of packGroups.values()) {
    const first = group[0];
    const units = group.reduce((s, i) => s + i.qty, 0);
    const lineTotal = group.reduce((s, i) => s + i.unit_price * i.qty, 0);
    const packs = first.packs ?? 1;
    const label = first.packLabel ?? 'Pack';
    rows.push({
      key: `pack::${first.product_id}::${first.packId ?? ''}`,
      productId: first.product_id,
      name: first.name,
      image: first.image_url,
      detail: packs > 1 ? `${packs} × ${label}` : label,
      source: 'pack',
      units,
      lineTotal,
      removeKeys: group.map(cartLineKey),
      editable: false,
      items: group,
    });
  }

  return rows;
}
