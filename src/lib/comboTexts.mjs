// ============================================================================
// Textos de los COMBOS: los mismos en la tienda, el POS y Nueva Venta.
// ARCHIVO ESPEJO (procurva2/lib ↔ procurva-storefront/src/lib), controlado por
// scripts/check-combo-engine-mirror.mjs. Puro: recibe el formateador de moneda.
// ============================================================================

const clean = (s) => String(s ?? '').trim();

/** Artículo por defecto para una etiqueta ("remera" -> "una", "short" -> "un"). */
export function defaultComboArticle(label) {
  const first = clean(label).toLowerCase().split(/\s+/)[0] || '';
  return /(a|ión|dad|tud|umbre)$/.test(first) && !/(pijama|mapa|día)$/.test(first) ? 'una' : 'un';
}

/** Plural simple en español, tolerante con los nombres de prendas en inglés. */
export function pluralizeComboLabel(label) {
  const words = clean(label).split(/\s+/);
  if (!words[0]) return '';
  const w = words[0];
  const lower = w.toLowerCase();
  let plural;
  if (/[sx]$/.test(lower)) plural = w;
  else if (/z$/.test(lower)) plural = w.slice(0, -1) + 'ces';
  else if (/ón$/.test(lower)) plural = w.slice(0, -2) + 'ones';
  else if (/[aeiouáéó]$/.test(lower)) plural = w + 's';
  else if (/(or|al|el|il|ol|ul|ad|ed|ud|ar|er|ir|ur|an|en|in|un)$/.test(lower)) plural = w + 'es';
  else plural = w + 's'; // short, jean, sweater se resuelven arriba o acá: shorts, tops, packs
  // Préstamos habituales del rubro que la regla castellana pluraliza mal.
  const loan = { sweater: 'sweaters', jean: 'jeans', blazer: 'blazers', jogger: 'joggers', bóxer: 'bóxers', boxer: 'boxers', short: 'shorts', top: 'tops', body: 'bodies', pullover: 'pullovers', cardigan: 'cardigans', cárdigan: 'cárdigans', trench: 'trenchs', bermuda: 'bermudas' };
  if (loan[lower]) plural = w[0] + loan[lower].slice(1);
  return [plural, ...words.slice(1)].join(' ');
}

/** Etiqueta visible de un grupo (o un genérico si el comercio no la cargó). */
export function comboGroupLabel(group, index = 0) {
  return clean(group && group.label) || `producto ${index + 1}`;
}

/** "un short", "una remera", "2 shorts". */
export function comboGroupPhrase(group, qty, index = 0) {
  const label = comboGroupLabel(group, index).toLowerCase();
  if (qty === 1) {
    const article = group && (group.article === 'un' || group.article === 'una') ? group.article : defaultComboArticle(label);
    return `${article} ${label}`;
  }
  return `${qty} ${pluralizeComboLabel(label)}`;
}

const joinY = (parts) =>
  parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;

/** "1 remera + 1 short": lo que hay que llevar. */
export function comboRequirementText(row) {
  return (row.groups || [])
    .map((g, i) => `${g.qty} ${g.qty === 1 ? comboGroupLabel(g, i).toLowerCase() : pluralizeComboLabel(comboGroupLabel(g, i).toLowerCase())}`)
    .join(' + ');
}

const pct = (v) => {
  const n = Number(v) || 0;
  return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')) + '%';
};

const targetGroup = (row) => {
  const i = (row.groups || []).findIndex((g) => g.id === row.benefit_group_id);
  return i >= 0 ? { group: row.groups[i], index: i } : null;
};

/** Sobre qué recae el beneficio, para completar la frase ("" si es todo el combo). */
function targetSuffix(row) {
  if (row.benefit_type === 'price') return '';
  if (row.benefit_target === 'cheapest') return ' en la prenda de menor precio';
  if (row.benefit_target === 'group') {
    const t = targetGroup(row);
    if (!t) return '';
    const label = comboGroupLabel(t.group, t.index).toLowerCase();
    return t.group.qty === 1
      ? ` en ${defaultArticleDefinite(t.group, label)} ${label}`
      : ` en ${defaultArticleDefinite(t.group, label, true)} ${pluralizeComboLabel(label)}`;
  }
  return '';
}

function defaultArticleDefinite(group, label, plural = false) {
  const fem = (group.article === 'una') || (group.article !== 'un' && defaultComboArticle(label) === 'una');
  return plural ? (fem ? 'las' : 'los') : fem ? 'la' : 'el';
}

/**
 * Beneficio en corto, para chips y listados:
 *   "$35.000 el combo" · "20% OFF" · "$5.000 OFF" · "50% OFF en el short".
 * `fmt` formatea pesos (p. ej. n => '$' + n.toLocaleString('es-AR')).
 */
export function comboBenefitLabel(row, fmt) {
  const v = Number(row.benefit_value) || 0;
  if (row.benefit_type === 'price') return `${fmt(v)} el combo`;
  if (row.benefit_type === 'percent') return `${pct(v)} OFF${targetSuffix(row)}`;
  return `${fmt(v)} OFF${targetSuffix(row)}`;
}

/** Título comercial: "Remera + short por $35.000" · "Remera + short con 20% OFF". */
export function comboHeadline(row, fmt) {
  const req = (row.groups || [])
    .map((g, i) => {
      const label = comboGroupLabel(g, i).toLowerCase();
      return g.qty === 1 ? label : `${g.qty} ${pluralizeComboLabel(label)}`;
    })
    .join(' + ');
  const cap = req ? req[0].toUpperCase() + req.slice(1) : 'Combo';
  const v = Number(row.benefit_value) || 0;
  if (row.benefit_type === 'price') return `${cap} por ${fmt(v)}`;
  if (row.benefit_type === 'percent') return `${cap} con ${pct(v)} OFF${targetSuffix(row)}`;
  return `${cap} con ${fmt(v)} de descuento${targetSuffix(row)}`;
}

/** "un short", "un short y 2 remeras": lo que falta, en palabras. */
export function comboMissingPhrase(row, missing) {
  const parts = [];
  (row.groups || []).forEach((g, i) => {
    const m = (missing || []).find((x) => x.groupId === g.id);
    if (m && m.qty > 0) parts.push(comboGroupPhrase(g, m.qty, i));
  });
  return joinY(parts);
}

/**
 * Sugerencia del carrito:
 *   "¡Sumá un short y pagá $35.000 por el combo!"
 *   "¡Sumá un short y obtené 20% OFF!"
 *   "¡Sumá un short y ahorrá $5.000!"
 */
export function comboSuggestionText(row, missing, fmt) {
  const falta = comboMissingPhrase(row, missing);
  if (!falta) return '';
  const v = Number(row.benefit_value) || 0;
  if (row.benefit_type === 'price') return `¡Sumá ${falta} y pagá ${fmt(v)} por el combo!`;
  if (row.benefit_type === 'percent') return `¡Sumá ${falta} y obtené ${pct(v)} OFF${targetSuffix(row)}!`;
  return `¡Sumá ${falta} y ahorrá ${fmt(v)}${targetSuffix(row)}!`;
}

/** Aviso de la ficha: "Llevalo con un short y pagá $35.000 por el combo". */
export function comboProductHint(row, ownGroupId, fmt) {
  const others = [];
  (row.groups || []).forEach((g, i) => {
    const qty = g.id === ownGroupId ? g.qty - 1 : g.qty;
    if (qty > 0) others.push(comboGroupPhrase(g, qty, i));
  });
  const con = joinY(others);
  const v = Number(row.benefit_value) || 0;
  const lead = con ? `Llevalo con ${con}` : 'Llevalo en combo';
  if (row.benefit_type === 'price') return `${lead} y pagá ${fmt(v)} por el combo`;
  if (row.benefit_type === 'percent') return `${lead} y obtené ${pct(v)} OFF${targetSuffix(row)}`;
  return `${lead} y ahorrá ${fmt(v)}${targetSuffix(row)}`;
}

/** Slug de la página del combo a partir del nombre. */
export function comboSlugFromName(name) {
  return clean(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
