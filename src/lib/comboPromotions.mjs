// ============================================================================
// Motor de COMBOS de productos (tabla `ecommerce_combos`). Lógica pura: sin React,
// sin Supabase, sin fechas. Lo usan la tienda online (carrito y checkout) y el ERP
// (POS y Nueva Venta).
//
// ARCHIVO ESPEJO: vive byte a byte igual en los dos repos
//   procurva2/lib/comboPromotions.mjs            (canónico)
//   procurva-storefront/src/lib/comboPromotions.mjs
// y lo controla scripts/check-combo-engine-mirror.mjs en el prebuild de ambos.
// El servidor NO porta este motor: verifica lo que el cliente declara (función SQL
// combos.verificar_pedido), así que no hay un tercer lugar que mantener igual.
//
// Unidades: importes ENTEROS en centavos; porcentajes en puntos básicos
// (20 % = 2000). Cada unidad física participa a lo sumo de UN combo.
//
// Vocabulario:
//   regla   = un combo configurado (grupos + beneficio).
//   grupo   = "1 remera": cantidad requerida + selectores (producto, categoría o
//             producto+color). OR dentro del grupo, AND entre grupos.
//   juego   = una aplicación del combo (una remera + un short concretos).
//   precio  = cada línea trae el precio VIGENTE (lo que se cobraría sin el combo,
//             con sus otras promos) y el de LISTA (sin promos). Un combo acumulable
//             descuenta sobre el vigente; uno no acumulable arma el juego sobre la
//             lista y sólo se aplica si el juego queda más barato que lo vigente.
//   alt     = segundo modo de precio opcional (en la tienda: contado, mientras el
//             principal es tarjeta). Los juegos se arman UNA vez y se valorizan en
//             los dos modos, para que el carrito no cambie de prendas al cambiar
//             el medio de pago.
// ============================================================================

export const COMBO_LIMITS = Object.freeze({
  maxLines: 500,
  maxUnits: 2000,
  minGroups: 1,
  maxGroups: 12,
  maxGroupQty: 30,
  maxUnitsPerSet: 60,
  maxGroupItems: 500,
  maxRules: 50,
});

const safe = Number.isSafeInteger;
const isStr = (v) => typeof v === 'string' && v.length > 0 && v.length <= 256;
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const norm = (s) => s.trim().toLowerCase();

/** Pesos (con decimales) -> centavos enteros. */
export const toMinor = (n) => Math.round((Number(n) || 0) * 100);
/** Centavos enteros -> pesos. */
export const fromMinor = (n) => n / 100;

/**
 * Valida la forma de una regla. Devuelve null si está bien o el motivo:
 * 'shape' | 'group' | 'group_size' | 'benefit'.
 * Un combo necesita al menos 2 unidades en total (un grupo de 2, o 2 grupos).
 */
export function validateComboRule(rule) {
  if (!rule || !Array.isArray(rule.groups)) return 'shape';
  const groups = rule.groups;
  if (groups.length < COMBO_LIMITS.minGroups || groups.length > COMBO_LIMITS.maxGroups) return 'shape';
  const ids = new Set();
  let unitsPerSet = 0;
  for (const g of groups) {
    if (!g || !isStr(g.id) || ids.has(g.id)) return 'group';
    if (!safe(g.qty) || g.qty < 1 || g.qty > COMBO_LIMITS.maxGroupQty) return 'group';
    if (!Array.isArray(g.items) || g.items.length === 0 || g.items.length > COMBO_LIMITS.maxGroupItems) return 'group';
    for (const i of g.items) {
      if (!i || !['product', 'category', 'product_color'].includes(i.type) || !isStr(i.id)) return 'group';
      if (i.type === 'product_color' && !isStr(i.color)) return 'group';
    }
    ids.add(g.id);
    unitsPerSet += g.qty;
  }
  if (unitsPerSet < 2 || unitsPerSet > COMBO_LIMITS.maxUnitsPerSet) return 'group_size';
  const b = rule.benefit;
  if (!b || !['price', 'percent', 'amount'].includes(b.type) || !safe(b.value) || b.value < 0) return 'benefit';
  if (b.type === 'percent' && (b.value < 1 || b.value > 10000)) return 'benefit';
  if (b.type === 'amount' && b.value < 1) return 'benefit';
  if (!b.target || !['all', 'cheapest', 'group'].includes(b.target.type)) return 'benefit';
  if (b.type === 'price' && b.target.type !== 'all') return 'benefit';
  if (b.target.type === 'group' && !ids.has(b.target.groupId)) return 'benefit';
  return null;
}

/** Valida las líneas. Devuelve null o 'line' | 'cart_size' | 'shape'. */
export function validateComboLines(lines) {
  if (!Array.isArray(lines) || lines.length > COMBO_LIMITS.maxLines) return 'shape';
  const keys = new Set();
  let qty = 0;
  let subtotal = 0;
  const okPrice = (v) => safe(v) && v >= 0;
  for (const l of lines) {
    if (!l || !isStr(l.key) || keys.has(l.key) || !isStr(l.productId)) return 'line';
    if (!Array.isArray(l.categories) || !l.categories.every(isStr)) return 'line';
    if (!safe(l.qty) || l.qty < 1 || !okPrice(l.unitPrice)) return 'line';
    if (l.listPrice != null && !okPrice(l.listPrice)) return 'line';
    if (l.color != null && typeof l.color !== 'string') return 'line';
    if (l.priceEdited != null && typeof l.priceEdited !== 'boolean') return 'line';
    if (l.excluded != null && typeof l.excluded !== 'boolean') return 'line';
    if (l.alt != null) {
      if (typeof l.alt !== 'object' || !okPrice(l.alt.unitPrice)) return 'line';
      if (l.alt.listPrice != null && !okPrice(l.alt.listPrice)) return 'line';
    }
    keys.add(l.key);
    qty += l.qty;
    subtotal += Math.max(l.unitPrice, l.listPrice ?? 0) * l.qty;
    if (qty > COMBO_LIMITS.maxUnits || !safe(subtotal)) return 'cart_size';
  }
  return null;
}

/** ¿La línea (producto, categorías, color) entra en el grupo? */
export function lineMatchesComboGroup(line, group) {
  return group.items.some((i) => {
    if (i.type === 'category') return line.categories.includes(i.id);
    if (i.id !== line.productId) return false;
    if (i.type === 'product') return true;
    return typeof line.color === 'string' && norm(line.color) === norm(i.color);
  });
}

/** ¿Un producto (sin color elegido todavía) puede participar del grupo? */
export function productMatchesComboGroup(product, group) {
  return group.items.some((i) =>
    i.type === 'category' ? (product.categories || []).includes(i.id) : i.id === product.id,
  );
}

/** Colores a los que el grupo acota un producto (vacío = cualquiera). */
export function comboGroupColorsForProduct(group, productId, categories) {
  let anyColor = false;
  const colors = [];
  for (const i of group.items) {
    if (i.type === 'category') {
      if ((categories || []).includes(i.id)) anyColor = true;
    } else if (i.id === productId) {
      if (i.type === 'product') anyColor = true;
      else colors.push(i.color);
    }
  }
  return anyColor ? [] : colors;
}

const isEligible = (l) => !l.priceEdited && !l.excluded && l.unitPrice > 0;

/**
 * Asignación de unidades a requisitos (flujo máximo con capacidades, Edmonds–Karp).
 * `eligible` ya viene ordenado; `capacities[i]` son las unidades libres de la línea.
 * Devuelve cuántas unidades se ubicaron, cuánto le falta a cada grupo y la matriz
 * línea × grupo de unidades asignadas.
 */
function allocate(eligible, groups, matches, sets, capacities) {
  const N = eligible.length;
  const G = groups.length;
  const source = 0;
  const firstLine = 1;
  const firstGroup = 1 + N;
  const sink = 1 + N + G;
  const graph = Array.from({ length: sink + 1 }, () => []);
  const edge = (from, to, cap) => {
    const e = { to, cap, rev: graph[to].length };
    graph[from].push(e);
    graph[to].push({ to: from, cap: 0, rev: graph[from].length - 1 });
    return e;
  };
  const refs = eligible.map((_, i) => {
    edge(source, firstLine + i, capacities[i]);
    return groups.map((_, j) => (matches[i][j] ? edge(firstLine + i, firstGroup + j, capacities[i]) : null));
  });
  const ends = groups.map((g, j) => edge(firstGroup + j, sink, g.qty * sets));
  let flow = 0;
  for (;;) {
    const prev = Array(graph.length).fill(null);
    const queue = [source];
    prev[source] = [-1, -1];
    for (let h = 0; h < queue.length && !prev[sink]; h++) {
      const u = queue[h];
      for (let i = 0; i < graph[u].length; i++) {
        const e = graph[u][i];
        if (e.cap > 0 && !prev[e.to]) {
          prev[e.to] = [u, i];
          queue.push(e.to);
          if (e.to === sink) break;
        }
      }
    }
    if (!prev[sink]) break;
    let d = Infinity;
    for (let v = sink; v !== source; ) {
      const [u, i] = prev[v];
      d = Math.min(d, graph[u][i].cap);
      v = u;
    }
    for (let v = sink; v !== source; ) {
      const [u, i] = prev[v];
      const e = graph[u][i];
      e.cap -= d;
      graph[v][e.rev].cap += d;
      v = u;
    }
    flow += d;
  }
  return {
    flow,
    missing: ends.map((e) => e.cap),
    counts: refs.map((row) => row.map((e) => (e ? graph[e.to][e.rev].cap : 0))),
  };
}

/**
 * Reparto del descuento de UN juego entre sus unidades.
 * `prices[i]` = precio base de la unidad i; `groupIds[i]` = su grupo;
 * `tieKeys[i]` = desempate estable (clave de línea).
 * Devuelve el descuento por unidad (suma exacta = descuento del juego, sin perder
 * centavos: reparto proporcional con resto mayor, desempate por orden).
 *  - price:   el juego termina costando `value` (nunca sube el precio).
 *  - percent: `value` puntos básicos sobre la base del destino.
 *  - amount:  `value` centavos por juego, con tope en la base del destino.
 * Destino: todo el juego, la unidad más barata, o un grupo.
 */
export function comboSetDiscounts(prices, groupIds, tieKeys, benefit) {
  const n = prices.length;
  const out = Array(n).fill(0);
  let targets = prices.map((_, i) => i);
  if (benefit.target.type === 'group') targets = targets.filter((i) => groupIds[i] === benefit.target.groupId);
  if (benefit.target.type === 'cheapest') {
    targets = [
      targets
        .slice()
        .sort((a, c) => prices[a] - prices[c] || cmp(tieKeys[a], tieKeys[c]) || cmp(groupIds[a], groupIds[c]) || a - c)[0],
    ];
  }
  const base = targets.reduce((s, i) => s + prices[i], 0);
  if (!(base > 0)) return out;
  const original = prices.reduce((s, p) => s + p, 0);
  let discount =
    benefit.type === 'price'
      ? Math.max(0, original - benefit.value)
      : benefit.type === 'amount'
        ? benefit.value
        : Number((BigInt(base) * BigInt(benefit.value) + 5000n) / 10000n);
  discount = Math.min(base, discount);
  if (!(discount > 0)) return out;
  const B = BigInt(base);
  const shares = targets.map((i, order) => {
    const p = BigInt(discount) * BigInt(prices[i]);
    out[i] = Number(p / B);
    return { i, order, rem: p % B };
  });
  const rest = discount - targets.reduce((s, i) => s + out[i], 0);
  shares.sort((a, c) => (a.rem === c.rem ? a.order - c.order : a.rem > c.rem ? -1 : 1));
  for (let k = 0; k < rest; k++) out[shares[k].i]++;
  return out;
}

/**
 * Arma los juegos de UNA regla sobre las unidades libres. No valoriza.
 * Prioridad estable (no depende del orden del carrito): precio vigente más alto
 * primero, después la clave de línea. Maximiza la CANTIDAD de juegos completos.
 */
function buildSets(lines, rule, freeByKey) {
  const groups = rule.groups;
  const eligible = lines
    .filter((l) => isEligible(l) && (freeByKey.get(l.key) ?? 0) > 0 && groups.some((g) => lineMatchesComboGroup(l, g)))
    .slice()
    .sort((a, b) => b.unitPrice - a.unitPrice || cmp(a.key, b.key));
  const unitsPerSet = groups.reduce((s, g) => s + g.qty, 0);
  const matches = eligible.map((l) => groups.map((g) => lineMatchesComboGroup(l, g)));
  const capacities = eligible.map((l) => freeByKey.get(l.key) ?? 0);
  let lo = 0;
  let hi = Math.floor(capacities.reduce((a, v) => a + v, 0) / unitsPerSet);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (allocate(eligible, groups, matches, mid, capacities).flow === mid * unitsPerSet) lo = mid;
    else hi = mid - 1;
  }
  const count = lo;
  const assigned = count > 0 ? allocate(eligible, groups, matches, count, capacities).counts : eligible.map(() => groups.map(() => 0));
  const sets = [];
  for (let index = 0; index < count; index++) {
    const units = [];
    for (let j = 0; j < groups.length; j++) {
      let needed = groups[j].qty;
      for (let i = 0; i < eligible.length && needed; i++) {
        const take = Math.min(needed, assigned[i][j]);
        for (let u = 0; u < take; u++) units.push({ line: eligible[i], groupId: groups[j].id });
        assigned[i][j] -= take;
        needed -= take;
      }
    }
    sets.push(units);
  }
  return { eligible, matches, unitsPerSet, sets };
}

/** Lo que falta para UN juego más con las unidades libres (sólo si ya hay algo). */
function missingForNextSet(lines, rule, freeByKey) {
  const groups = rule.groups;
  const eligible = lines.filter(
    (l) => isEligible(l) && (freeByKey.get(l.key) ?? 0) > 0 && groups.some((g) => lineMatchesComboGroup(l, g)),
  );
  if (!eligible.length) return { have: 0, missing: [] };
  eligible.sort((a, b) => b.unitPrice - a.unitPrice || cmp(a.key, b.key));
  const unitsPerSet = groups.reduce((s, g) => s + g.qty, 0);
  const matches = eligible.map((l) => groups.map((g) => lineMatchesComboGroup(l, g)));
  const partial = allocate(eligible, groups, matches, 1, eligible.map((l) => freeByKey.get(l.key) ?? 0));
  if (!(partial.flow > 0) || partial.flow >= unitsPerSet) return { have: partial.flow, missing: [] };
  return {
    have: partial.flow,
    missing: groups.map((g, i) => ({ groupId: g.id, qty: partial.missing[i] })).filter((g) => g.qty > 0),
  };
}

/**
 * Valoriza un juego en un modo de precio. `pick(line)` devuelve
 * { current, list } de la línea en ese modo, o null si la línea no lo tiene.
 * Devuelve null si el modo no está disponible para todas las unidades.
 */
function priceSet(units, rule, pick, enabled) {
  const cur = [];
  const list = [];
  for (const u of units) {
    const p = pick(u.line);
    if (!p) return null;
    cur.push(p.current);
    list.push(p.list);
  }
  const current = cur.reduce((s, v) => s + v, 0);
  const none = { base: cur, discount: cur.map(() => 0), final: cur.slice(), current: cur, savings: 0, applied: false };
  if (!enabled) return none;
  const base = rule.stackable ? cur : list;
  const groupIds = units.map((u) => u.groupId);
  const tieKeys = units.map((u) => u.line.key);
  const discount = comboSetDiscounts(base, groupIds, tieKeys, rule.benefit);
  const final = base.map((b, i) => b - discount[i]);
  const total = final.reduce((s, v) => s + v, 0);
  // Nunca encarece: si el juego no mejora lo vigente, en este modo no se aplica.
  if (!(total < current)) return none;
  return { base, discount, final, current: cur, savings: current - total, applied: true };
}

const pickMain = (l) => ({ current: l.unitPrice, list: l.listPrice ?? l.unitPrice });
const pickAlt = (l) => (l.alt ? { current: l.alt.unitPrice, list: l.alt.listPrice ?? l.alt.unitPrice } : null);

/** Evalúa UNA regla sobre las unidades libres: juegos valorizados que convienen. */
function evaluateRule(lines, rule, freeByKey) {
  const built = buildSets(lines, rule, freeByKey);
  const modes = rule.modes || {};
  const mainOn = modes.main !== false;
  const altOn = modes.alt !== false;
  const applied = [];
  let savings = 0;
  let altSavings = 0;
  for (const units of built.sets) {
    const main = priceSet(units, rule, pickMain, mainOn);
    const alt = priceSet(units, rule, pickAlt, altOn);
    if (!main.applied && !(alt && alt.applied)) continue;
    applied.push({ units, main, alt });
    savings += main.savings;
    altSavings += alt ? alt.savings : 0;
  }
  return { applied, savings, altSavings };
}

/**
 * Entrada principal: aplica VARIAS reglas a un carrito.
 *
 * lines: [{ key, productId, categories[], color?, qty, unitPrice, listPrice?,
 *           alt?: { unitPrice, listPrice? }, priceEdited?, excluded? }]
 * rules: [{ id, groups, benefit, stackable?, modes?: { main?, alt? } }]
 *        ya filtradas por la integración (vigencia, canal, empresa, activa).
 *        El orden de `rules` es el desempate entre campañas.
 *
 * Varias campañas: se elige primero la que más ahorra sobre las unidades libres,
 * se consumen sus unidades y se repite con las demás. Una unidad nunca entra en
 * dos juegos, ni de la misma campaña ni de campañas distintas.
 *
 * Devuelve:
 *   applications: un elemento por juego aplicado, con sus unidades y el descuento
 *                 efectivo de cada una (y el modo alt si existe).
 *   segments:     por línea, tramos de unidades con un mismo precio final:
 *                 { qty, ruleId|null, groupId|null, setIndexes[], base, discount,
 *                   final, current, alt?: { base, discount, final, current } }.
 *                 Las unidades sin combo quedan en un tramo con ruleId null.
 *   suggestions:  campañas a las que les falta poco: { ruleId, have, missing[] }.
 *   savings / altSavings: ahorro total contra el precio vigente.
 */
export function calculateCombos(lines, rules) {
  const invalid = (reason, ruleId) => ({
    status: 'invalid', reason, ruleId: ruleId ?? null,
    applications: [], segments: {}, suggestions: [], savings: 0, altSavings: 0,
  });
  const lineError = validateComboLines(lines);
  if (lineError) return invalid(lineError);
  if (!Array.isArray(rules) || rules.length > COMBO_LIMITS.maxRules) return invalid('shape');
  const ruleIds = new Set();
  for (const r of rules) {
    if (!r || !isStr(r.id) || ruleIds.has(r.id)) return invalid('rule');
    ruleIds.add(r.id);
    const err = validateComboRule(r);
    if (err) return invalid(err, r.id);
  }

  const free = new Map(lines.map((l) => [l.key, l.qty]));
  const pending = rules.slice();
  const applications = [];
  let savings = 0;
  let altSavings = 0;

  while (pending.length) {
    let best = null;
    for (let i = 0; i < pending.length; i++) {
      const ev = evaluateRule(lines, pending[i], free);
      if (!ev.applied.length) continue;
      const score = ev.savings > 0 ? ev.savings : ev.altSavings;
      const bestScore = best ? (best.ev.savings > 0 ? best.ev.savings : best.ev.altSavings) : -1;
      // Empate: gana la que viene antes en `rules` (i menor), o sea, no se reemplaza.
      if (!best || (ev.savings > 0) > (best.ev.savings > 0) || ((ev.savings > 0) === (best.ev.savings > 0) && score > bestScore)) {
        best = { i, ev };
      }
    }
    if (!best) break;
    const rule = pending[best.i];
    pending.splice(best.i, 1);
    best.ev.applied.forEach((set, setIndex) => {
      const units = set.units.map((u, k) => {
        free.set(u.line.key, free.get(u.line.key) - 1);
        return {
          lineKey: u.line.key,
          groupId: u.groupId,
          base: set.main.base[k],
          discount: set.main.discount[k],
          final: set.main.final[k],
          current: set.main.current[k],
          ...(set.alt
            ? { alt: { base: set.alt.base[k], discount: set.alt.discount[k], final: set.alt.final[k], current: set.alt.current[k] } }
            : {}),
        };
      });
      const sum = (f) => units.reduce((s, u) => s + f(u), 0);
      applications.push({
        ruleId: rule.id,
        setIndex,
        units,
        base: sum((u) => u.base),
        discount: sum((u) => u.discount),
        total: sum((u) => u.final),
        savings: set.main.savings,
        ...(set.alt
          ? { alt: { base: sum((u) => u.alt.base), discount: sum((u) => u.alt.discount), total: sum((u) => u.alt.final), savings: set.alt.savings } }
          : {}),
      });
    });
    savings += best.ev.savings;
    altSavings += best.ev.altSavings;
  }

  // Tramos por línea: unidades con igual campaña, grupo y precios finales.
  const segments = {};
  const byLine = new Map();
  for (const app of applications) {
    for (const u of app.units) {
      const k = [app.ruleId, u.groupId, u.base, u.final, u.alt ? u.alt.base : '', u.alt ? u.alt.final : ''].join('|');
      const line = byLine.get(u.lineKey) ?? byLine.set(u.lineKey, new Map()).get(u.lineKey);
      const seg = line.get(k);
      if (seg) {
        seg.qty++;
        const inSet = seg.sets.find((x) => x.index === app.setIndex);
        if (inSet) inSet.qty++;
        else {
          seg.setIndexes.push(app.setIndex);
          seg.sets.push({ index: app.setIndex, qty: 1 });
        }
      } else {
        line.set(k, {
          qty: 1, ruleId: app.ruleId, groupId: u.groupId, setIndexes: [app.setIndex], sets: [{ index: app.setIndex, qty: 1 }],
          base: u.base, discount: u.discount, final: u.final, current: u.current,
          ...(u.alt ? { alt: { ...u.alt } } : {}),
        });
      }
    }
  }
  for (const l of lines) {
    const segs = byLine.has(l.key) ? Array.from(byLine.get(l.key).values()) : [];
    const used = segs.reduce((s, x) => s + x.qty, 0);
    if (!segs.length) continue;
    if (l.qty - used > 0) {
      segs.push({
        qty: l.qty - used, ruleId: null, groupId: null, setIndexes: [], sets: [],
        base: l.unitPrice, discount: 0, final: l.unitPrice, current: l.unitPrice,
        ...(l.alt ? { alt: { base: l.alt.unitPrice, discount: 0, final: l.alt.unitPrice, current: l.alt.unitPrice } } : {}),
      });
    }
    segments[l.key] = segs;
  }

  // Sugerencias: con lo que quedó libre, ¿a qué campaña le falta poco?
  const suggestions = [];
  for (const rule of rules) {
    const m = missingForNextSet(lines, rule, free);
    if (m.missing.length) suggestions.push({ ruleId: rule.id, have: m.have, missing: m.missing });
  }

  return { status: 'ok', applications, segments, suggestions, savings, altSavings };
}

/**
 * Una sola regla, forma histórica (COMBO-1). Se conserva para las pruebas de las
 * reglas comerciales y como referencia mínima del motor.
 * lines: [{ key, productId, categories, color?, qty, unitPrice, priceEdited? }]
 */
export function calculateCombo(lines, rule) {
  const invalid = (reason) => ({ status: 'invalid', reason, combos: [], missing: [], savings: 0 });
  const single = rule && Array.isArray(rule.groups) ? { ...rule, id: 'r', stackable: true } : rule;
  if (single && Array.isArray(single.groups) && single.groups.length < 2) return invalid('shape');
  const ruleError = validateComboRule(single);
  if (ruleError) return invalid(ruleError);
  const out = calculateCombos(lines, [single]);
  if (out.status !== 'ok') return invalid(out.reason);
  const combos = out.applications.map((a) => ({
    index: a.setIndex,
    original: a.base,
    discount: a.discount,
    total: a.total,
    units: a.units.map((u) => ({
      lineKey: u.lineKey, groupId: u.groupId, unitOriginal: u.base, discount: u.discount, unitFinal: u.final,
    })),
  }));
  return {
    status: 'ok',
    combos,
    missing: out.suggestions.length ? out.suggestions[0].missing : [],
    savings: out.savings,
  };
}

// ============================================================================
// De la fila de `ecommerce_combos` a la regla del motor
// ============================================================================
// Fila (lo que guarda el ERP y lee la tienda):
//   { id, name, slug, groups:[{ id, label, article, qty, items }],
//     benefit_type:'price'|'percent'|'amount', benefit_value (pesos o %),
//     benefit_target:'all'|'cheapest'|'group', benefit_group_id,
//     channel:'retail'|'wholesale'|'both', payment_methods: string[]|null,
//     stackable_with_promotions, stackable_with_coupons,
//     starts_at, ends_at, is_active, apply_in_store, apply_in_pos }

/** ¿Vigente ahora? Sin fechas = permanente (manda is_active). */
export function comboIsLive(row, now = Date.now()) {
  if (!row || row.is_active !== true) return false;
  if (row.starts_at && new Date(row.starts_at).getTime() > now) return false;
  if (row.ends_at && new Date(row.ends_at).getTime() < now) return false;
  return true;
}

/** ¿Aplica al canal ('retail' | 'wholesale')? */
export function comboMatchesChannel(row, storeType) {
  const channel = row.channel || 'retail';
  return channel === 'both' || channel === storeType;
}

const normMethod = (s) => String(s ?? '').trim().toLowerCase();

/** ¿El combo vale con este medio de pago? Sin lista = todos. */
export function comboAllowsMethod(row, method) {
  const list = Array.isArray(row.payment_methods) ? row.payment_methods.filter((m) => normMethod(m)) : [];
  if (!list.length) return true;
  const m = normMethod(method);
  return !!m && list.some((x) => normMethod(x) === m);
}

/** ¿Vale con alguno de estos medios? (para un modo de precio que agrupa varios). */
export function comboAllowsAnyMethod(row, methods) {
  return methods.some((m) => comboAllowsMethod(row, m));
}

/**
 * Fila -> regla del motor (centavos y puntos básicos). `modes` dice en qué modo de
 * precio vale según los medios de pago. Devuelve null si la fila no es una regla
 * válida (así una fila rota nunca tira abajo el carrito).
 * `scale` = unidades del motor por peso: 100 (centavos, ERP) o 1 (pesos enteros,
 * la tienda, que cobra sin centavos). Los precios de las líneas van en la misma unidad.
 */
export function comboRowToRule(row, modes, scale = 100) {
  if (!row || !isStr(row.id) || !Array.isArray(row.groups)) return null;
  const value = Number(row.benefit_value);
  if (!Number.isFinite(value)) return null;
  const rule = {
    id: row.id,
    groups: row.groups.map((g) => ({
      id: g && g.id,
      qty: g && Number(g.qty),
      items: g && Array.isArray(g.items) ? g.items.map((i) => ({ type: i && i.type, id: i && i.id, ...(i && i.color ? { color: i.color } : {}) })) : [],
    })),
    benefit: {
      type: row.benefit_type,
      // El porcentaje va siempre en puntos básicos; los montos, en la unidad del llamador.
      value: row.benefit_type === 'percent' ? Math.round(value * 100) : Math.round(value * scale),
      target: {
        type: row.benefit_type === 'price' ? 'all' : row.benefit_target || 'all',
        ...(row.benefit_target === 'group' ? { groupId: row.benefit_group_id } : {}),
      },
    },
    stackable: row.stackable_with_promotions === true,
    ...(modes ? { modes } : {}),
  };
  return validateComboRule(rule) ? null : rule;
}
