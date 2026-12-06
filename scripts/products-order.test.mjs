/**
 * R16-b · Orden del catálogo con fechas de creación repetidas.
 *
 * useProducts (src/hooks/useProducts.ts) pide los productos ordenados por
 * created_at (más nuevos primero). Productos con la MISMA fecha (p. ej. una
 * importación masiva) quedaban en el orden que eligiera Postgres, que puede
 * cambiar entre cargas: la grilla, los rieles del home y el corte de 1000 filas
 * de la API se movían. La consulta desempata por id.
 *
 * La prueba toma de la fuente REAL la cadena de .order(...) de la consulta del
 * catálogo y la aplica como lo haría Postgres sobre productos con fechas
 * idénticas, entrando en distintas permutaciones (que es lo que puede pasar
 * sin desempate). El resultado tiene que ser siempre el mismo, también después
 * del sort estable por stock que hace el hook y de los órdenes del listado.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(resolve(root, 'src/hooks/useProducts.ts'), 'utf8');

/** La consulta del catálogo: desde `.from('products')` hasta el `;` que cierra runQuery. */
function catalogQuery() {
  const i = src.indexOf(".from('products')");
  assert.ok(i > 0, 'useProducts consulta products');
  // Sin comentarios: un `;` dentro de un comentario no cierra la consulta.
  const rest = src.slice(i).replace(/\/\/.*$/gm, '');
  return rest.slice(0, rest.indexOf(';'));
}

/** Cadena de .order('col', { ascending: x }) de la consulta, en orden. */
function orderSpec() {
  const q = catalogQuery();
  return [...q.matchAll(/\.order\(\s*'([a-z_]+)'\s*,\s*\{\s*ascending:\s*(true|false)\s*\}\s*\)/g)].map((m) => ({ column: m[1], ascending: m[2] === 'true' }));
}

/** Postgres ORDER BY con esa cadena. Sin desempate, el orden de las filas empatadas es el de entrada (cualquiera). */
function pgOrder(rows, spec) {
  return [...rows].sort((a, b) => {
    for (const { column, ascending } of spec) {
      if (a[column] < b[column]) return ascending ? -1 : 1;
      if (a[column] > b[column]) return ascending ? 1 : -1;
    }
    return 0;
  });
}

function permutations(list) {
  if (list.length <= 1) return [list];
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]));
}

const SAME = '2026-11-20T15:04:05.123456+00:00';
const ROWS = [
  { id: '9f1c2a00-0000-4000-8000-000000000001', name: 'BUZOS CLASICO', created_at: SAME, stock: 3, price: 45000 },
  { id: '0a7d3b00-0000-4000-8000-000000000002', name: 'JEANS CHILENOS LISO Y ROTURA', created_at: SAME, stock: 2, price: 60000 },
  { id: '5e2b9c00-0000-4000-8000-000000000003', name: 'JEANS CHILENOS ESTAMPADOS', created_at: SAME, stock: 0, price: 60000 },
  { id: 'c3d4e500-0000-4000-8000-000000000004', name: 'REMERA JORDAN CON STRAS', created_at: SAME, stock: 5, price: 35000 },
  { id: '77aa8800-0000-4000-8000-000000000005', name: 'BERMUDA DIAMOND', created_at: '2026-11-21T10:00:00+00:00', stock: 1, price: 42000 },
];

test('R16-b · la consulta del catálogo ordena por created_at (más nuevos primero) y desempata por id', () => {
  assert.deepEqual(orderSpec(), [
    { column: 'created_at', ascending: false },
    { column: 'id', ascending: true },
  ]);
});

test('R16-b · con fechas idénticas el orden es el mismo en cualquier orden de llegada (120 permutaciones)', () => {
  const spec = orderSpec();
  const outs = new Set(permutations(ROWS).map((p) => pgOrder(p, spec).map((r) => r.id).join(',')));
  assert.equal(outs.size, 1, `órdenes distintos: ${[...outs].join(' | ')}`);
  const ids = [...outs][0].split(',');
  assert.equal(ids[0], ROWS[4].id, 'el más nuevo sigue primero');
});

test('R16-b · el orden se mantiene después del sort estable por stock y de los órdenes por precio del listado', () => {
  const spec = orderSpec();
  const hasStock = (p) => p.stock > 0;
  const views = {
    hook: (rows) => [...rows].sort((a, b) => Number(hasStock(b)) - Number(hasStock(a))),
    precio_asc: (rows) => [...rows].sort((a, b) => a.price - b.price),
    precio_desc: (rows) => [...rows].sort((a, b) => b.price - a.price),
  };
  for (const [name, view] of Object.entries(views)) {
    const outs = new Set(permutations(ROWS).map((p) => view(pgOrder(p, spec)).map((r) => r.id).join(',')));
    assert.equal(outs.size, 1, `${name}: el orden cambia según cómo lleguen las filas`);
  }
});

test('R16-b · control: sin el desempate, el orden de los empatados depende de cómo lleguen', () => {
  // Prueba que la de arriba detecta el problema: sólo created_at deja varios órdenes posibles.
  const outs = new Set(permutations(ROWS).map((p) => pgOrder(p, [{ column: 'created_at', ascending: false }]).map((r) => r.id).join(',')));
  assert.ok(outs.size > 1);
});

// Catálogo de más de 1000 productos: la consulta no pide límite ni rango (el corte
// lo pone la API en 1000 filas) y hay 8 productos con la misma fecha justo en el corte.
const API_CAP = 1000;
const hex = (n) => n.toString(16).padStart(12, '0');
const BIG = [
  ...Array.from({ length: 995 }, (_, i) => ({ id: `aaaaaaaa-0000-4000-8000-${hex(i)}`, created_at: new Date(Date.UTC(2026, 10, 1) + (995 - i) * 60000).toISOString() })),
  ...Array.from({ length: 8 }, (_, i) => ({ id: `${(0xf0 - i * 0x11).toString(16)}000000-0000-4000-8000-${hex(i)}`, created_at: '2026-10-31T12:00:00.000Z' })),
];
function shuffled(list, seed) {
  const out = [...list];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const cut = (spec, seed) => pgOrder(shuffled(BIG, seed), spec).slice(0, API_CAP);

test('R16-b · más de 1000 productos: la consulta no pide límite ni rango, y el corte de la API es siempre el mismo', () => {
  assert.doesNotMatch(catalogQuery(), /\.(limit|range)\(/, 'la consulta del catálogo no cambia el límite');
  const spec = orderSpec();
  const sets = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const rows = cut(spec, seed);
    // Las fechas distintas mantienen su prioridad: los 995 más nuevos entran siempre y primero.
    assert.deepEqual(rows.slice(0, 995).map((r) => r.id), BIG.slice(0, 995).map((r) => r.id));
    sets.add(rows.map((r) => r.id).join(','));
  }
  assert.equal(sets.size, 1, 'qué empatados entran en el corte cambia según cómo lleguen las filas');
});

test('R16-b · control: sin el desempate, el corte de 1000 deja entrar empatados distintos', () => {
  const sets = new Set();
  for (let seed = 1; seed <= 40; seed++) sets.add(cut([{ column: 'created_at', ascending: false }], seed).slice(995).map((r) => r.id).sort().join(','));
  assert.ok(sets.size > 1);
});
