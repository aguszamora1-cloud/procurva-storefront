/**
 * Filtros del listado clásico en la URL (src/lib/listFilters.ts).
 *
 * El link que se comparte tiene que abrir el listado con los mismos filtros:
 * `/productos?talle=40`. Lo escribe una persona, así que se acepta sin
 * distinguir mayúsculas, tildes ni espacios, y varios valores van repitiendo
 * el parámetro (hay categorías con coma y talles como "39,5").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/list-filters-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `list-filters-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/listFilters.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'silent',
});
const F = await import(pathToFileURL(outfile).href);

const SIZES = ['38', '39', '39,5', '40', 'XL', 'Único'];

test('?talle=40 marca el talle 40', () => {
  const p = new URLSearchParams('talle=40');
  assert.deepEqual([...F.resolveFilterValues(p.getAll('talle'), SIZES)], ['40']);
});

test('el link se acepta sin distinguir mayúsculas, tildes ni espacios', () => {
  assert.deepEqual([...F.resolveFilterValues(['xl'], SIZES)], ['XL']);
  assert.deepEqual([...F.resolveFilterValues([' unico '], SIZES)], ['Único']);
  assert.deepEqual([...F.resolveFilterValues(['NEGRO'], ['Azul', 'Negro'])], ['Negro']);
});

test('varios talles van repitiendo el parámetro; la coma es parte del valor', () => {
  const p = new URLSearchParams('talle=39&talle=40');
  assert.deepEqual([...F.resolveFilterValues(p.getAll('talle'), SIZES)], ['39', '40']);
  const half = new URLSearchParams('talle=39%2C5');
  assert.deepEqual([...F.resolveFilterValues(half.getAll('talle'), SIZES)], ['39,5']);
});

test('un valor que no existe no filtra nada', () => {
  assert.equal(F.resolveFilterValues(['99'], SIZES).size, 0);
  assert.equal(F.resolveFilterValues([''], SIZES).size, 0);
  // Antes de que cargue el catálogo no hay opciones: tampoco filtra.
  assert.equal(F.resolveFilterValues(['40'], []).size, 0);
});

test('la categoría se conserva aunque todavía no esté entre las opciones', () => {
  assert.deepEqual([...F.resolveFilterValues(['Remeras, musculosas'], [], true)], ['Remeras, musculosas']);
  assert.deepEqual([...F.resolveFilterValues(['zapatillas'], ['Zapatillas'], true)], ['Zapatillas']);
});

test('marcar y desmarcar un filtro escribe la URL y conserva el resto', () => {
  const start = new URLSearchParams('q=bota&orden=precio_asc&talle=39');
  const selected = F.resolveFilterValues(start.getAll('talle'), SIZES);
  const added = F.toggleFilterValue(start, 'talle', selected, '40');
  assert.equal(added.toString(), 'q=bota&orden=precio_asc&talle=39&talle=40');
  const removed = F.toggleFilterValue(added, 'talle', F.resolveFilterValues(added.getAll('talle'), SIZES), '39');
  assert.equal(removed.toString(), 'q=bota&orden=precio_asc&talle=40');
  // Ida y vuelta: lo que se escribe se vuelve a leer igual.
  assert.deepEqual([...F.resolveFilterValues(removed.getAll('talle'), SIZES)], ['40']);
});

test('«Limpiar filtros» saca los filtros y deja búsqueda, orden y sección', () => {
  const p = new URLSearchParams('q=bota&orden=az&seccion=ofertas&categoria=A&segmento=B&marca=C&talle=40&color=Negro&precio_min=10&precio_max=20');
  assert.equal(F.withoutFilters(p).toString(), 'q=bota&orden=az&seccion=ofertas');
});

test('el precio de la URL sólo acepta números no negativos', () => {
  assert.equal(F.priceParam('15000'), '15000');
  assert.equal(F.priceParam(' 15000 '), '15000');
  assert.equal(F.priceParam('abc'), '');
  assert.equal(F.priceParam('-5'), '');
  assert.equal(F.priceParam(null), '');
});

test('el listado clásico lee los filtros de la URL, no de estado propio', () => {
  const src = readFileSync(resolve(repoRoot, 'src/pages/ProductList.tsx'), 'utf8');
  assert.match(src, /searchParams\.getAll\(FILTER_PARAMS\.sizes\)/);
  assert.doesNotMatch(src, /setSelectedSizes|setSelectedColors|setSelectedCats/);
});

test('mismo nombre de parámetro de talle que las plantillas nuevas', () => {
  const commerce = readFileSync(resolve(repoRoot, 'src/templates/shared/commerce.ts'), 'utf8');
  assert.match(commerce, /params\.get\('talle'\)/);
  assert.equal(F.FILTER_PARAMS.sizes, 'talle');
});
