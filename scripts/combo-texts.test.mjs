// Textos de los combos y paso de la fila de la base a la regla del motor.
// ARCHIVO ESPEJO: igual en los dos repos; los imports se resuelven solos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const lib = (f) => pathToFileURL([resolve(here, '../lib', f), resolve(here, '../src/lib', f)].find(existsSync)).href;
const T = await import(lib('comboTexts.mjs'));
const E = await import(lib('comboPromotions.mjs'));

const fmt = (n) => '$' + Math.round(n).toLocaleString('es-AR');
const fila = (extra = {}) => ({
  id: 'c1', name: 'Combo verano', slug: 'combo-verano',
  groups: [
    { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
  ],
  benefit_type: 'price', benefit_value: 35000, benefit_target: 'all', benefit_group_id: null,
  channel: 'retail', payment_methods: null, stackable_with_promotions: false,
  starts_at: null, ends_at: null, is_active: true,
  ...extra,
});

test('sugerencias del carrito, como las pidió el comercio', () => {
  const falta = [{ groupId: 'g2', qty: 1 }];
  assert.equal(T.comboSuggestionText(fila(), falta, fmt), '¡Sumá un short y pagá $35.000 por el combo!');
  assert.equal(T.comboSuggestionText(fila({ benefit_type: 'percent', benefit_value: 20 }), falta, fmt), '¡Sumá un short y obtené 20% OFF!');
  assert.equal(T.comboSuggestionText(fila({ benefit_type: 'amount', benefit_value: 5000 }), falta, fmt), '¡Sumá un short y ahorrá $5.000!');
  assert.equal(T.comboSuggestionText(fila(), [{ groupId: 'g1', qty: 1 }], fmt), '¡Sumá una remera y pagá $35.000 por el combo!');
  assert.equal(T.comboSuggestionText(fila(), [], fmt), '');
});

test('destino del beneficio en la frase', () => {
  const falta = [{ groupId: 'g2', qty: 1 }];
  assert.equal(
    T.comboSuggestionText(fila({ benefit_type: 'percent', benefit_value: 50, benefit_target: 'group', benefit_group_id: 'g2' }), falta, fmt),
    '¡Sumá un short y obtené 50% OFF en el short!',
  );
  assert.equal(
    T.comboSuggestionText(fila({ benefit_type: 'percent', benefit_value: 50, benefit_target: 'cheapest' }), falta, fmt),
    '¡Sumá un short y obtené 50% OFF en la prenda de menor precio!',
  );
  assert.equal(T.comboBenefitLabel(fila({ benefit_type: 'percent', benefit_value: 12.5 }), fmt), '12,5% OFF');
});

test('cantidades, plurales y artículos', () => {
  const f = fila();
  f.groups[0].qty = 2;
  assert.equal(T.comboRequirementText(f), '2 remeras + 1 short');
  assert.equal(T.comboMissingPhrase(f, [{ groupId: 'g1', qty: 2 }, { groupId: 'g2', qty: 1 }]), '2 remeras y un short');
  assert.equal(T.pluralizeComboLabel('pantalón'), 'pantalones');
  assert.equal(T.pluralizeComboLabel('jean'), 'jeans');
  assert.equal(T.pluralizeComboLabel('sweater'), 'sweaters');
  assert.equal(T.pluralizeComboLabel('buzo canguro'), 'buzos canguro');
  assert.equal(T.defaultComboArticle('camisa'), 'una');
  assert.equal(T.defaultComboArticle('buzo'), 'un');
  assert.equal(T.comboGroupPhrase({ id: 'x', label: 'Jean', article: 'un', qty: 1, items: [] }, 1), 'un jean');
  assert.equal(T.comboGroupPhrase({ id: 'x', label: '', qty: 1, items: [] }, 1, 2), 'un producto 3');
});

test('títulos y aviso de la ficha', () => {
  assert.equal(T.comboHeadline(fila(), fmt), 'Remera + short por $35.000');
  assert.equal(T.comboHeadline(fila({ benefit_type: 'percent', benefit_value: 20 }), fmt), 'Remera + short con 20% OFF');
  assert.equal(T.comboBenefitLabel(fila(), fmt), '$35.000 el combo');
  assert.equal(T.comboProductHint(fila(), 'g1', fmt), 'Llevalo con un short y pagá $35.000 por el combo');
  const tres = fila({ groups: [{ id: 'g', label: 'Remera', qty: 3, items: [{ type: 'category', id: 'Remeras' }] }] });
  assert.equal(T.comboProductHint(tres, 'g', fmt), 'Llevalo con 2 remeras y pagá $35.000 por el combo');
  assert.equal(T.comboSlugFromName('  Combo Verano: ¡Remera + Short!  '), 'combo-verano-remera-short');
});

test('fila -> regla del motor: pesos a centavos y % a puntos básicos', () => {
  const r = E.comboRowToRule(fila());
  assert.equal(r.benefit.value, 3500000);
  assert.equal(r.stackable, false);
  assert.deepEqual(r.benefit.target, { type: 'all' });
  const p = E.comboRowToRule(fila({ benefit_type: 'percent', benefit_value: 12.5, benefit_target: 'group', benefit_group_id: 'g2' }));
  assert.equal(p.benefit.value, 1250);
  assert.deepEqual(p.benefit.target, { type: 'group', groupId: 'g2' });
  // Filas rotas no rompen el carrito: se descartan.
  assert.equal(E.comboRowToRule(fila({ groups: [] })), null);
  assert.equal(E.comboRowToRule(fila({ benefit_type: 'percent', benefit_value: 150 })), null);
  assert.equal(E.comboRowToRule(fila({ benefit_target: 'group', benefit_type: 'percent', benefit_value: 10, benefit_group_id: 'no-existe' })), null);
  assert.equal(E.comboRowToRule(null), null);
});

test('vigencia, canal y medios de pago', () => {
  const ahora = Date.parse('2026-12-11T15:00:00-03:00');
  assert.equal(E.comboIsLive(fila(), ahora), true);
  assert.equal(E.comboIsLive(fila({ is_active: false }), ahora), false);
  assert.equal(E.comboIsLive(fila({ starts_at: '2026-12-12T00:00:00-03:00' }), ahora), false);
  assert.equal(E.comboIsLive(fila({ ends_at: '2026-12-10T23:59:59-03:00' }), ahora), false);
  assert.equal(E.comboIsLive(fila({ starts_at: '2026-12-01T00:00:00-03:00', ends_at: '2026-12-31T23:59:59-03:00' }), ahora), true);
  assert.equal(E.comboMatchesChannel(fila(), 'retail'), true);
  assert.equal(E.comboMatchesChannel(fila(), 'wholesale'), false);
  assert.equal(E.comboMatchesChannel(fila({ channel: 'both' }), 'wholesale'), true);
  assert.equal(E.comboAllowsMethod(fila(), 'Tarjeta'), true);
  const soloContado = fila({ payment_methods: ['Transferencia', 'Efectivo'] });
  assert.equal(E.comboAllowsMethod(soloContado, ' transferencia '), true);
  assert.equal(E.comboAllowsMethod(soloContado, 'Tarjeta'), false);
  assert.equal(E.comboAllowsMethod(soloContado, null), false);
  assert.equal(E.comboAllowsAnyMethod(soloContado, ['Tarjeta', 'Efectivo']), true);
});
