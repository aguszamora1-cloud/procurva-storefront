// Motor de combos, entrada principal (calculateCombos): varias campañas, precio
// vigente vs. de lista (acumulación), segundo modo de precio (contado) y tramos
// por unidad. ARCHIVO ESPEJO: igual en los dos repos; el import se resuelve solo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const enginePath = [resolve(here, '../lib/comboPromotions.mjs'), resolve(here, '../src/lib/comboPromotions.mjs')].find(existsSync);
const { calculateCombos, comboSetDiscounts, validateComboRule, lineMatchesComboGroup, comboGroupColorsForProduct, toMinor } =
  await import(pathToFileURL(enginePath).href);

const grupos = () => [
  { id: 'remeras', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
  { id: 'shorts', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
];
const regla = (extra = {}) => ({
  id: 'verano',
  groups: grupos(),
  benefit: { type: 'price', value: toMinor(35000), target: { type: 'all' } },
  stackable: true,
  ...extra,
});
const linea = (key, cat, precio, qty = 1, extra = {}) => ({
  key, productId: key, categories: [cat], qty, unitPrice: toMinor(precio), ...extra,
});
const remera = (qty = 1, extra = {}) => linea('remera', 'Remeras', 22000, qty, extra);
const short = (qty = 1, extra = {}) => linea('short', 'Shorts', 25000, qty, extra);
const unidadesUsadas = (out) => {
  const uso = {};
  for (const a of out.applications) for (const u of a.units) uso[u.lineKey] = (uso[u.lineKey] || 0) + 1;
  return uso;
};

test('reglas comerciales: remera + short completa un combo a $35.000', () => {
  const out = calculateCombos([remera(), short()], [regla()]);
  assert.equal(out.applications.length, 1);
  assert.equal(out.applications[0].total, toMinor(35000));
  assert.equal(out.savings, toMinor(12000));
});

test('reglas comerciales: dos remeras no completan el combo y sugieren el short', () => {
  const out = calculateCombos([remera(2)], [regla()]);
  assert.equal(out.applications.length, 0);
  assert.equal(out.savings, 0);
  assert.deepEqual(out.suggestions, [{ ruleId: 'verano', have: 1, missing: [{ groupId: 'shorts', qty: 1 }] }]);
});

test('reglas comerciales: dos remeras + un short = un combo y una remera sin descuento', () => {
  const out = calculateCombos([remera(2), short()], [regla()]);
  assert.equal(out.applications.length, 1);
  const tramos = out.segments.remera;
  assert.equal(tramos.length, 2);
  const conCombo = tramos.find((t) => t.ruleId === 'verano');
  const sinCombo = tramos.find((t) => t.ruleId === null);
  assert.equal(conCombo.qty, 1);
  assert.equal(sinCombo.qty, 1);
  assert.equal(sinCombo.final, toMinor(22000));
  assert.equal(sinCombo.discount, 0);
  assert.ok(conCombo.final < toMinor(22000));
  // La remera suelta sugiere sumar otro short.
  assert.deepEqual(out.suggestions[0].missing, [{ groupId: 'shorts', qty: 1 }]);
});

test('reglas comerciales: dos remeras + dos shorts = dos combos', () => {
  const out = calculateCombos([remera(2), short(2)], [regla()]);
  assert.equal(out.applications.length, 2);
  assert.equal(out.savings, toMinor(24000));
  assert.deepEqual(unidadesUsadas(out), { remera: 2, short: 2 });
  assert.equal(out.suggestions.length, 0);
});

test('una unidad no participa dos veces: la misma prenda en dos grupos no arma combo sola', () => {
  const ambas = { key: 'x', productId: 'x', categories: ['Remeras', 'Shorts'], qty: 1, unitPrice: toMinor(50000) };
  assert.equal(calculateCombos([ambas], [regla()]).applications.length, 0);
  // Con dos unidades sí: una por grupo, cada una usada una sola vez.
  const out = calculateCombos([{ ...ambas, qty: 2 }], [regla()]);
  assert.equal(out.applications.length, 1);
  assert.deepEqual(unidadesUsadas(out), { x: 2 });
});

test('grupo único con cantidad (3 remeras por un precio)', () => {
  const r = {
    id: 'tres', stackable: true,
    groups: [{ id: 'g', qty: 3, items: [{ type: 'category', id: 'Remeras' }] }],
    benefit: { type: 'price', value: toMinor(50000), target: { type: 'all' } },
  };
  assert.equal(validateComboRule(r), null);
  const out = calculateCombos([remera(4)], [r]);
  assert.equal(out.applications.length, 1);
  assert.equal(out.applications[0].total, toMinor(50000));
  assert.equal(out.segments.remera.find((t) => t.ruleId === null).qty, 1);
  // Un grupo de una sola unidad no es un combo.
  assert.equal(validateComboRule({ ...r, groups: [{ ...r.groups[0], qty: 1 }] }), 'group_size');
});

test('beneficios: porcentaje, monto fijo, prenda de menor precio y grupo específico', () => {
  const con = (benefit) => calculateCombos([remera(), short()], [regla({ benefit })]);
  assert.equal(con({ type: 'percent', value: 2000, target: { type: 'all' } }).savings, toMinor(9400));
  assert.equal(con({ type: 'amount', value: toMinor(10000), target: { type: 'all' } }).savings, toMinor(10000));
  const barata = con({ type: 'percent', value: 5000, target: { type: 'cheapest' } });
  assert.equal(barata.savings, toMinor(11000));
  assert.equal(barata.segments.short[0].discount, 0);
  const grupo = con({ type: 'percent', value: 5000, target: { type: 'group', groupId: 'shorts' } });
  assert.equal(grupo.savings, toMinor(12500));
  assert.equal(grupo.segments.remera[0].discount, 0);
});

test('precio fijo más caro que la suma normal: no se aplica (nunca encarece)', () => {
  const out = calculateCombos([remera(), short()], [regla({ benefit: { type: 'price', value: toMinor(60000), target: { type: 'all' } } })]);
  assert.equal(out.applications.length, 0);
  assert.equal(out.savings, 0);
});

test('no pierde centavos: la suma de los descuentos por unidad es el descuento del juego', () => {
  for (let a = 1; a <= 25; a++) {
    for (let b = 1; b <= 25; b++) {
      const d = comboSetDiscounts([a * 137, b * 91, a + b], ['g1', 'g2', 'g2'], ['a', 'b', 'c'], { type: 'percent', value: 3333, target: { type: 'all' } });
      const base = a * 137 + b * 91 + a + b;
      assert.equal(d.reduce((s, v) => s + v, 0), Math.round((base * 3333) / 10000));
      assert.ok(d.every((v, i) => v >= 0 && v <= [a * 137, b * 91, a + b][i]));
    }
  }
});

test('precio editado a mano y líneas excluidas (curva, pack) quedan fuera', () => {
  assert.equal(calculateCombos([remera(1, { priceEdited: true }), short()], [regla()]).applications.length, 0);
  assert.equal(calculateCombos([remera(1, { excluded: true }), short()], [regla()]).applications.length, 0);
});

test('no depende del orden del carrito', () => {
  const a = calculateCombos([remera(2), short(), linea('r2', 'Remeras', 30000)], [regla()]);
  const b = calculateCombos([linea('r2', 'Remeras', 30000), short(), remera(2)], [regla()]);
  assert.deepEqual(a.applications, b.applications);
  // Entra la remera más cara: es la que más le conviene al cliente con precio fijo.
  assert.deepEqual(unidadesUsadas(a), { r2: 1, short: 1 });
});

test('no acumulable: el combo se arma sobre la lista y sólo si mejora lo vigente', () => {
  // Remera con 50 % de otra promo (vigente 11.000, lista 22.000). Combo 10 % no acumulable.
  const r = regla({ stackable: false, benefit: { type: 'percent', value: 1000, target: { type: 'all' } } });
  const peor = calculateCombos([remera(1, { unitPrice: toMinor(11000), listPrice: toMinor(22000) }), short()], [r]);
  // Lista 47.000 − 10 % = 42.300 > vigente 36.000: el combo no entra, queda la otra promo.
  assert.equal(peor.applications.length, 0);
  // Con 40 % sí conviene: 47.000 − 40 % = 28.200 < 36.000.
  const r40 = regla({ stackable: false, benefit: { type: 'percent', value: 4000, target: { type: 'all' } } });
  const mejor = calculateCombos([remera(1, { unitPrice: toMinor(11000), listPrice: toMinor(22000) }), short()], [r40]);
  assert.equal(mejor.applications.length, 1);
  assert.equal(mejor.applications[0].total, toMinor(28200));
  assert.equal(mejor.savings, toMinor(36000 - 28200));
  assert.equal(mejor.applications[0].units.find((u) => u.lineKey === 'remera').base, toMinor(22000));
});

test('acumulable: descuenta sobre el precio vigente', () => {
  const r = regla({ stackable: true, benefit: { type: 'percent', value: 1000, target: { type: 'all' } } });
  const out = calculateCombos([remera(1, { unitPrice: toMinor(11000), listPrice: toMinor(22000) }), short()], [r]);
  assert.equal(out.applications[0].total, toMinor(32400));
});

test('dos modos de precio: mismos juegos, cada modo con su descuento', () => {
  const r = regla({ benefit: { type: 'percent', value: 2000, target: { type: 'all' } } });
  const out = calculateCombos(
    [remera(1, { alt: { unitPrice: toMinor(20000) } }), short(1, { alt: { unitPrice: toMinor(22000) } })],
    [r],
  );
  assert.equal(out.savings, toMinor(9400));
  assert.equal(out.altSavings, toMinor(8400));
  assert.equal(out.applications[0].alt.total, toMinor(33600));
  assert.equal(out.segments.remera[0].alt.final, toMinor(16000));
});

test('medio de pago: una regla sólo de contado no toca el precio de tarjeta', () => {
  const r = regla({ modes: { main: false, alt: true } });
  const out = calculateCombos(
    [remera(1, { alt: { unitPrice: toMinor(20000) } }), short(1, { alt: { unitPrice: toMinor(22000) } })],
    [r],
  );
  assert.equal(out.savings, 0);
  assert.equal(out.altSavings, toMinor(7000));
  assert.equal(out.segments.remera[0].final, toMinor(22000));
  assert.equal(out.applications[0].alt.total, toMinor(35000));
  // Sin modo alt en las líneas y con el principal apagado, no hay nada que aplicar.
  assert.equal(calculateCombos([remera(), short()], [r]).applications.length, 0);
});

test('varias campañas: gana la que más ahorra y ninguna unidad se repite', () => {
  const chico = regla({ id: 'chico', benefit: { type: 'percent', value: 1000, target: { type: 'all' } } });
  const grande = regla({ id: 'grande', benefit: { type: 'percent', value: 3000, target: { type: 'all' } } });
  const out = calculateCombos([remera(2), short(1)], [chico, grande]);
  assert.deepEqual(out.applications.map((a) => a.ruleId), ['grande']);
  assert.deepEqual(unidadesUsadas(out), { remera: 1, short: 1 });
  // Empate exacto: gana la primera de la lista.
  const gemela = { ...grande, id: 'gemela' };
  assert.equal(calculateCombos([remera(), short()], [grande, gemela]).applications[0].ruleId, 'grande');
  assert.equal(calculateCombos([remera(), short()], [gemela, grande]).applications[0].ruleId, 'gemela');
});

test('varias campañas sobre prendas distintas conviven', () => {
  const buzos = {
    id: 'buzos', stackable: true,
    groups: [{ id: 'b', qty: 2, items: [{ type: 'category', id: 'Buzos' }] }],
    benefit: { type: 'percent', value: 1500, target: { type: 'all' } },
  };
  const out = calculateCombos([remera(), short(), linea('buzo', 'Buzos', 40000, 2)], [regla(), buzos]);
  assert.deepEqual(out.applications.map((a) => a.ruleId).sort(), ['buzos', 'verano']);
  assert.equal(out.savings, toMinor(12000 + 12000));
});

test('conservación en barrido: totales, unidades y centavos cierran', () => {
  const r = regla({ benefit: { type: 'percent', value: 3333, target: { type: 'all' } } });
  for (let i = 1; i <= 12; i++) {
    for (let j = 1; j <= 12; j++) {
      const lines = [linea('a', 'Remeras', i * 1.37, j), linea('b', 'Shorts', j * 2.11, i)];
      const out = calculateCombos(lines, [r]);
      assert.equal(out.status, 'ok');
      assert.equal(out.applications.length, Math.min(i, j));
      const uso = unidadesUsadas(out);
      assert.ok((uso.a || 0) <= j && (uso.b || 0) <= i);
      let ahorro = 0;
      for (const a of out.applications) {
        assert.equal(a.units.reduce((s, u) => s + u.final, 0), a.total);
        assert.equal(a.units.reduce((s, u) => s + u.discount, 0), a.discount);
        assert.ok(a.units.every((u) => u.final >= 0));
        ahorro += a.savings;
      }
      assert.equal(ahorro, out.savings);
      // Los tramos de cada línea suman su cantidad y su importe final.
      for (const l of lines) {
        const tramos = out.segments[l.key] || [];
        if (tramos.length) assert.equal(tramos.reduce((s, t) => s + t.qty, 0), l.qty);
      }
    }
  }
});

test('selectores: producto, categoría y producto + color', () => {
  const g = { id: 'g', qty: 1, items: [{ type: 'product_color', id: 'p1', color: 'Negro' }, { type: 'category', id: 'Shorts' }] };
  assert.equal(lineMatchesComboGroup({ productId: 'p1', categories: [], color: ' negro ' }, g), true);
  assert.equal(lineMatchesComboGroup({ productId: 'p1', categories: [], color: 'Blanco' }, g), false);
  assert.equal(lineMatchesComboGroup({ productId: 'p1', categories: [], color: null }, g), false);
  assert.equal(lineMatchesComboGroup({ productId: 'p2', categories: ['Shorts'], color: null }, g), true);
  assert.deepEqual(comboGroupColorsForProduct(g, 'p1', []), ['Negro']);
  assert.deepEqual(comboGroupColorsForProduct(g, 'p1', ['Shorts']), []);
});

test('entradas inválidas se rechazan sin lanzar', () => {
  assert.equal(calculateCombos([remera(), remera()], [regla()]).status, 'invalid');
  assert.equal(calculateCombos([remera(1, { unitPrice: 1.5 })], [regla()]).status, 'invalid');
  assert.equal(calculateCombos([remera()], [regla(), regla()]).status, 'invalid');
  assert.equal(calculateCombos([remera()], [regla({ benefit: { type: 'percent', value: 10001, target: { type: 'all' } } })]).status, 'invalid');
  assert.equal(calculateCombos(null, []).status, 'invalid');
  assert.equal(calculateCombos([], []).status, 'ok');
});

test('rendimiento: 200 líneas y 20 campañas en menos de un segundo', () => {
  const lines = [];
  for (let i = 0; i < 200; i++) lines.push(linea('l' + i, i % 2 ? 'Remeras' : 'Shorts', 10000 + i * 13, 1 + (i % 4)));
  const rules = [];
  for (let k = 0; k < 20; k++) rules.push(regla({ id: 'r' + k, benefit: { type: 'percent', value: 500 + k * 100, target: { type: 'all' } } }));
  const t0 = performance.now();
  const out = calculateCombos(lines, rules);
  const ms = performance.now() - t0;
  assert.equal(out.status, 'ok');
  assert.ok(out.applications.length > 0);
  assert.ok(ms < 1000, `tardó ${ms.toFixed(0)} ms`);
});
