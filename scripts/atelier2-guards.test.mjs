/**
 * Guardas de Atelier 2 (A4c). Las plantillas no llaman al carrito directo: leen
 * la bolsa con useCartView (shared/ui), que no expone updateQty, removeItem ni
 * los ítems crudos. Mismo criterio que template-cart.test.mjs aplica a Atelier
 * 1, Distrito y Momentum, extendido a todos los archivos de atelier2/.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/templates/atelier2');
const kitOnly = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f));
// VIS-03.A: el núcleo comercial (src/templates/core) que use Atelier 2 pasa por el mismo control.
const coreDir = resolve(dir, '../core');
const coreOnly = existsSync(coreDir)
  ? readdirSync(coreDir, { recursive: true }).map(String).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => resolve(coreDir, f))
  : [];
const files = [...kitOnly.map((f) => resolve(dir, f)), ...coreOnly];

test('Atelier 2 tiene archivos para revisar', () => {
  assert.ok(kitOnly.length >= 5, `sólo ${kitOnly.length} archivos en ${dir}`);
});

test('Atelier 2 no usa el carrito directo (useCart, updateQty, removeItem, CartContext)', () => {
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /\buseCart\s*\(/, `${f}: usar useCartView() de shared/ui`);
    // sessionStorage/localStorage.removeItem es del navegador, no del carrito.
    assert.doesNotMatch(src, /(?<!Storage\.)\b(updateQty|removeItem)\b/, `${f}: la bolsa se edita con las acciones de cada fila (useCartView)`);
    assert.doesNotMatch(src, /from\s+['"]@\/context\/CartContext['"]/, `${f}: no importar CartContext`);
  }
});
