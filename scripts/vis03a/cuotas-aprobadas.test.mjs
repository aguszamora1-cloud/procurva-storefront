import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BASE, BASE_LEG, gitShow, read } from './lib.mjs';
import { COMMERCE, approvedCommerce } from './cuotas-aprobadas.mjs';

const lf = file => read(file).replace(/\r\n/g, '\n');
const hash = source => createHash('sha256').update(source).digest('hex');

for (const ref of [BASE_LEG, BASE]) {
  test('F · comercio completo desde ' + ref + ' rechaza reversión, contado, cambio extra y base alterada', () => {
    const previous = gitShow(ref, COMMERCE);
    const expected = approvedCommerce(previous);
    const actual = lf(COMMERCE);
    assert.equal(actual, expected);
    assert.throws(() => approvedCommerce(previous + '\n'), /base comercial histórica/);
    for (const invalid of [
      previous,
      actual.replace('onPromo ? card : info.cardPrice', 'cash'),
      actual.replace('info.hasCard ? installmentsLabel', 'true ? installmentsLabel'),
      actual.replace('Math.round', 'Math.floor'),
    ]) {
      assert.notEqual(invalid, actual, 'la mutación debe afectar el archivo');
      assert.notEqual(invalid, expected);
    }
  });
}

test('F · la entrada FIN0 de PriceStack sólo admite la sustitución autorizada', () => {
  const file = 'src/components/PriceStack.tsx';
  const previous = gitShow('69d7b6ec5eaaeb0df620f7f1354958a1f569ea6b', file);
  const before = 'installmentsLabel(config, cardPrice)';
  const after = 'installmentsLabel(config, onPromo ? shownCard : cardPrice)';
  assert.equal(previous.split(before).length, 2);
  const expected = previous.replace(before, after);
  const registry = lf('scripts/template-fin0.test.mjs');
  const approved = '36f9023fd41b99f6d3a0292d51aec1284dbe7e55a36bf1490579c38d0e4a713c';
  assert.equal(hash(expected), approved);
  assert.equal(registry.split("  '" + file + "': '").length, 2);
  assert.ok(registry.includes("  '" + file + "': '" + approved + "'"));
  assert.equal(lf(file), expected);
  for (const invalid of [
    previous,
    expected.replace(after, 'installmentsLabel(config, shownCash)'),
    expected.replace("variant !== 'compact' && hasCard", 'hasCard'),
    expected + '\n',
  ]) {
    assert.notEqual(hash(invalid), approved);
  }
});
