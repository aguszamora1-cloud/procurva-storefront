/**
 * VIS-03.A · C6 · Bloques propios editables en el diseñador.
 *
 * El diseñador del ERP selecciona una sección haciendo clic en la vista previa:
 * la tienda marca cada sección con `data-pc-section` (lib/previewInspect.ts,
 * SECTION_ATTR) a través de <PreviewSection>, que sólo lo emite dentro del marco
 * del diseñador. Las secciones con etiqueta permanente son LABELED_SECTIONS
 * (hero, categories, featured, new_arrivals, offers).
 *
 * ESTRICTO:
 *  - Classic: cada sección de la portada pasa por PreviewSection.
 *  - Las secciones extra del comercio en las plantillas (useStoreHomeExtras) también.
 *  - Las recetas (src/templates/recipes, desde A.10) envuelven cada bloque propio
 *    en NativeBlock/PreviewSection con una clave de LABELED_SECTIONS.
 * INFORME (A.1): qué kits actuales emiten la marca en sus bloques propios.
 * Estado conocido: ninguno (falta P23 en la matriz de paridad).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, read, report, stripComments, table } from './lib.mjs';

const LABELED = (() => {
  const m = read('src/lib/previewInspect.ts').match(/export const LABELED_SECTIONS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(m, 'LABELED_SECTIONS');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
})();

test('C6.1 · las secciones etiquetadas siguen siendo las de la portada', () => {
  assert.deepEqual(LABELED, ['hero', 'categories', 'featured', 'new_arrivals', 'offers']);
  assert.match(read('src/lib/previewInspect.ts'), /export const SECTION_ATTR = 'data-pc-section'/);
});

test('C6.2 · Classic y las secciones extra de las plantillas pasan por PreviewSection', () => {
  assert.match(stripComments(read('src/pages/Home.tsx')), /<PreviewSection\b/);
  assert.match(stripComments(read('src/templates/shared/StoreContent.tsx')), /<PreviewSection\b/);
});

test('C6.3 · las recetas envuelven cada bloque propio (estricto cuando existan)', () => {
  const recipeFiles = files('src/templates/recipes', /\.tsx$/);
  for (const f of recipeFiles) {
    const src = stripComments(read(f));
    if (!/\bdata-native\b|\bnativeKey\b/.test(src)) continue;
    assert.match(src, /<(NativeBlock|PreviewSection)\b/, `${f}: bloques propios sin NativeBlock`);
  }
});

test('C6 · informe: bloques propios seleccionables por kit', () => {
  const rows = [];
  for (const kit of ['atelier', 'atelier2', 'distrito', 'momentum']) {
    const src = files(`src/templates/${kit}`, /\.tsx$/).map((f) => stripComments(read(f))).join('\n');
    const wraps = /<(NativeBlock|PreviewSection)\b/.test(src);
    const keys = LABELED.filter((k) => new RegExp(`['"]${k}['"]`).test(src));
    rows.push({ kit, bloques_propios: keys.join(', '), seleccionables: wraps ? 'sí' : 'NO' });
  }
  report('C6 · selección de bloques propios en el diseñador', table(rows, ['kit', 'bloques_propios', 'seleccionables']));
});
