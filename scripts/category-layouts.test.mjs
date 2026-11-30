// Diseños de la sección personalizada «Categorías» (src/lib/categoryLayouts.ts).
//
// Corre con `npm run test:category-layouts`. Importa el .ts directo (Node ≥ 22.18
// le saca los tipos solo). Qué garantiza:
//  1. Una sección sin `layout` (todas las guardadas hasta hoy) o con cualquier
//     valor que no sea exactamente 'stripes' / 'editorial' es 'grid'.
//  2. El editorial: la primera siempre destacada, cada categoría con lugar, filas
//     completas en escritorio (6 columnas) y en el celular (2), sin una sola
//     categoría a media fila.
//  3. El render de la grilla en CustomCategoriesSection sigue LITERAL como en
//     main antes de este cambio: las tiendas que no eligen diseño no se mueven.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { editorialPlan, resolveCategoriesLayout } from '../src/lib/categoryLayouts.ts';

test('sin layout o valor raro → grid', () => {
  for (const raw of [undefined, null, '', 'grid', 'Stripes', ' stripes', 'editorial ', 'franjas', 'circle', 1, true, {}, []]) {
    assert.equal(resolveCategoriesLayout(raw), 'grid', `valor ${JSON.stringify(raw)}`);
  }
});

test("sólo 'stripes' y 'editorial' exactos cambian el diseño", () => {
  assert.equal(resolveCategoriesLayout('stripes'), 'stripes');
  assert.equal(resolveCategoriesLayout('editorial'), 'editorial');
});

test('editorial: casos chicos, a mano', () => {
  const d = (n) => editorialPlan(n).map((s) => s.desktop).join(',');
  const m = (n) => editorialPlan(n).map((s) => s.mobile).join(',');
  assert.equal(d(0), '');
  assert.equal(d(1), 'lead');
  assert.equal(d(2), 'lead,wide');
  assert.equal(d(3), 'lead,half,half');
  assert.equal(d(4), 'lead,third,third,third');
  assert.equal(d(5), 'lead,half,half,half,half');
  assert.equal(d(6), 'lead,half,half,third,third,third');
  assert.equal(m(2), 'lead,wide');
  assert.equal(m(3), 'lead,half,half');
  assert.equal(m(4), 'lead,half,half,wide');
  assert.equal(m(5), 'lead,half,half,half,half');
});

test('editorial: entradas inválidas no rompen', () => {
  for (const n of [-1, NaN, Infinity, -Infinity]) assert.deepEqual(editorialPlan(n), []);
  assert.equal(editorialPlan(3.7).length, 3);
});

const SPAN_D = { lead: 6, wide: 6, half: 3, third: 2 };
const SPAN_M = { lead: 2, wide: 2, half: 1 };
test('editorial: de 1 a 40 categorías, filas completas y la primera destacada', () => {
  for (let n = 1; n <= 40; n++) {
    const plan = editorialPlan(n);
    assert.equal(plan.length, n, `n=${n}`);
    assert.deepEqual(plan[0], { mobile: 'lead', desktop: 'lead' }, `n=${n}`);
    assert.ok(plan.slice(1).every((s) => s.desktop !== 'lead' && s.mobile !== 'lead'), `n=${n}: una sola destacada`);
    const fullRows = (spans) => {
      let acc = 0;
      for (const s of spans) {
        acc += s.span;
        if (acc > s.cols) return false;
        if (acc === s.cols) acc = 0;
      }
      return acc === 0;
    };
    assert.ok(fullRows(plan.map((s) => ({ span: SPAN_D[s.desktop], cols: 6 }))), `n=${n}: escritorio`);
    assert.ok(fullRows(plan.map((s) => ({ span: SPAN_M[s.mobile], cols: 2 }))), `n=${n}: celular`);
  }
});

test('la grilla de CustomCategoriesSection queda literal', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/components/home/CustomCategoriesSection.tsx', import.meta.url)), 'utf8');
  // Copia exacta del return de main (4b8ae2c) antes de los diseños nuevos.
  const GRID = `  return (
    <section className="mx-auto max-w-none px-6 py-8 md:py-16">
      {(heading || c.label) && <SectionHeader label={c.label} title={heading || 'Categorías'} />}
      {style === 'circle' ? (
        <CircleRow>
          {shown.map((cat) => (
            <CategoryCard key={cat.name} cat={cat} products={products} style={style} />
          ))}
        </CircleRow>
      ) : (
        <div className={\`grid gap-3 \${COLS_CLASS[columns]}\`}>
          {shown.map((cat) => (
            <CategoryCard key={cat.name} cat={cat} products={products} style={style} />
          ))}
        </div>
      )}
    </section>
  );
}`;
  assert.ok(src.replace(/\r\n/g, '\n').includes(GRID), 'el bloque de la grilla cambió');
  assert.match(src, /if \(layout !== 'grid'\)/);
});
