// F · 28/12. C11 y C14 mantienen sus bases independientes y el archivo entero.
// El único cambio admitido en commerce.ts es el argumento aprobado en a8306f0.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const COMMERCE = 'src/templates/shared/commerce.ts';
const before = "    installments: info.hasCard ? installmentsLabel(config, info.cardPrice) : '',";
const after = "    installments: info.hasCard ? installmentsLabel(config, onPromo ? card : info.cardPrice) : '',";
const sha = text => createHash('sha256').update(text).digest('hex');

export function approvedCommerce(historical) {
  assert.equal(sha(historical), 'cb10ed7de261be2e96c8e70ff249ceb31a9f4020b8d7135008817117503e808f', 'base comercial histórica');
  assert.equal(historical.split(before).length, 2, 'una única línea histórica de cuotas');
  const expected = historical.replace(before, after);
  assert.equal(sha(expected), '0af9707364a01ee34837b8d5071a91bd06c67f70e61e57b3bf991d0483dc6d24', 'única sustitución de F');
  return expected;
}
