/**
 * COSTO-INFRA I4 · Almacén compartido del catálogo (src/lib/catalogStore.ts).
 * Corre con `npm run test:catalog-store`.
 *
 * Garantiza:
 *  1. Deduplicación: N lecturas concurrentes de la misma clave = 1 pedido; claves
 *     distintas (otra tienda, otro filtro, hide0) no se mezclan.
 *  2. Errores: con datos se conservan; sin datos se informa; el reintento limpia.
 *  3. sessionStorage (seed) pinta pero queda vencido: se revalida igual.
 *  4. Productos borrados u ocultos desaparecen al revalidar.
 *  5. useProducts usa el almacén y conserva la consulta (guardas estáticas).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/catalog-store-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/catalogStore.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'silent',
});
const M = await import(pathToFileURL(outfile).href);

/** Pedido controlable: cuenta llamadas y se resuelve a mano. */
function lector(respuestas) {
  const pendientes = [];
  const f = () => {
    f.llamadas++;
    return new Promise((ok) => pendientes.push(ok));
  };
  f.llamadas = 0;
  f.responder = (r = respuestas?.shift?.() ?? { data: ['a'] }) => pendientes.shift()(r);
  f.pendientes = pendientes;
  return f;
}
const tic = () => new Promise((r) => setImmediate(r));

test('1a. diez lecturas concurrentes de la misma clave hacen UN pedido y todas ven el mismo resultado', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const f = lector();
  const vistos = [];
  for (let i = 0; i < 10; i++) s.subscribe('k', () => vistos.push(s.getSnapshot('k')));
  const ps = Array.from({ length: 10 }, () => s.ensure('k', f));
  assert.equal(f.llamadas, 1);
  assert.equal(s.getSnapshot('k').pending, true);
  f.responder({ data: ['p1', 'p2'] });
  await Promise.all(ps);
  assert.deepEqual(s.getSnapshot('k').data, ['p1', 'p2']);
  assert.equal(s.getSnapshot('k').pending, false);
  assert.ok(vistos.length > 0);
});

test('1b. claves distintas (otra tienda, otro filtro, hide0) piden por separado', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const f = lector();
  s.ensure('cia:retail:all', f);
  s.ensure('cia:wholesale:all', f);
  s.ensure('cia:retail:all|hide0', f);
  s.ensure('cia:retail:brand:A', f);
  s.ensure('cia:retail:all', f);
  assert.equal(f.llamadas, 4);
});

test('1c. el snapshot cambia de identidad en cada cambio y no cambia si no hay cambios', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const vacio = s.getSnapshot('k');
  assert.equal(s.getSnapshot('k'), vacio);
  const f = lector();
  const p = s.ensure('k', f);
  const enVuelo = s.getSnapshot('k');
  assert.notEqual(enVuelo, vacio);
  assert.equal(s.getSnapshot('k'), enVuelo);
  f.responder();
  await p;
  assert.notEqual(s.getSnapshot('k'), enVuelo);
});

test('1d. con TTL 0 un montaje posterior (pedido ya terminado) vuelve a pedir', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const f = lector();
  const p = s.ensure('k', f);
  f.responder();
  await p;
  s.ensure('k', f);
  assert.equal(f.llamadas, 2);
});

test('2a. error SIN datos: se informa; el reintento limpia el error mientras carga', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const f = lector();
  const p = s.ensure('k', f);
  f.responder({ error: 'Failed to fetch' });
  await p;
  assert.equal(s.getSnapshot('k').error, 'Failed to fetch');
  assert.equal(s.getSnapshot('k').data, null);
  const p2 = s.ensure('k', f, { force: true });
  assert.equal(s.getSnapshot('k').error, null);
  f.responder({ data: ['ok'] });
  await p2;
  assert.deepEqual(s.getSnapshot('k').data, ['ok']);
});

test('2b. error CON datos: se conservan los datos y no se muestra error; fetchedAt no avanza', async () => {
  let t = 1000;
  const s = M.createCatalogStore({ ttlMs: 30_000, now: () => t });
  const f = lector();
  let p = s.ensure('k', f);
  f.responder({ data: ['viejo'] });
  await p;
  const leido = s.getSnapshot('k').fetchedAt;
  t += 40_000;
  p = s.ensure('k', f);
  f.responder({ error: 'timeout' });
  await p;
  assert.deepEqual(s.getSnapshot('k').data, ['viejo']);
  assert.equal(s.getSnapshot('k').error, null);
  assert.equal(s.getSnapshot('k').fetchedAt, leido);
});

test('2c. un fetcher que tira excepción se trata como error y libera el pedido en vuelo', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  await s.ensure('k', async () => { throw new Error('boom'); });
  assert.equal(s.getSnapshot('k').error, 'boom');
  assert.equal(s.getSnapshot('k').pending, false);
  const f = lector();
  s.ensure('k', f);
  assert.equal(f.llamadas, 1);
});

test('3. seed (sessionStorage) pinta pero queda vencido y se revalida; no pisa datos de memoria', async () => {
  const s = M.createCatalogStore({ ttlMs: 30_000 });
  s.seed('k', ['de-sesion']);
  assert.deepEqual(s.getSnapshot('k').data, ['de-sesion']);
  assert.equal(s.getSnapshot('k').fetchedAt, 0);
  const f = lector();
  const p = s.ensure('k', f);
  assert.equal(f.llamadas, 1);
  f.responder({ data: ['fresco'] });
  await p;
  s.seed('k', ['de-sesion']);
  assert.deepEqual(s.getSnapshot('k').data, ['fresco']);
});

test('4. un producto borrado u ocultado desaparece al revalidar (se reemplaza la lista entera)', async () => {
  const s = M.createCatalogStore({ ttlMs: 0 });
  const f = lector();
  let p = s.ensure('k', f);
  f.responder({ data: [{ id: 1 }, { id: 2 }, { id: 3 }] });
  await p;
  p = s.ensure('k', f);
  f.responder({ data: [{ id: 1 }, { id: 3 }] });
  await p;
  assert.deepEqual(s.getSnapshot('k').data.map((x) => x.id), [1, 3]);
});

test('5. useProducts lee por el almacén compartido y conserva la consulta del catálogo', () => {
  const src = readFileSync(resolve(repoRoot, 'src/hooks/useProducts.ts'), 'utf8');
  assert.match(src, /catalogoTienda\.ensure\(key, fetcher\)/, 'el efecto revalida por el almacén');
  assert.match(src, /catalogoTienda\.ensure\(key, fetcher, \{ force: true \}\)/, 'reload fuerza la revalidación');
  assert.match(src, /useSyncExternalStore/, 'todas las instancias se suscriben al mismo snapshot');
  // La consulta sigue igual: mismas tablas, filtros y orden.
  for (const frag of [".from('products')", ".eq('company_id', companyId)", ".eq('catalog_visible', true)", 'applyListablePrice(', 'applyProductFilter(', 'applyStoreStatusList(', 'writeProductsCache(key, next)']) {
    assert.ok(src.includes(frag), `falta ${frag}`);
  }
  // Ninguna instancia pide por su cuenta: no queda un useState de productos.
  assert.doesNotMatch(src, /useState<Product\[\]>/);
});
