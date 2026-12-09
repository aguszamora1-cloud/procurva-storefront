/**
 * showPoweredBy (lib/storeConfig.ts): «Powered by ProCurva» en el pie.
 *
 * Ocultarlo es del plan Profesional. El plan viene del servidor, así que un
 * show_powered_by=false guardado con otro plan (o que quedó de cuando la tienda
 * era Profesional) no oculta nada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/powered-by-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `storeConfig-${process.pid}.mjs`);
await build({
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  alias: { '@': resolve(repoRoot, 'src') },
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent',
  jsx: 'automatic',
  stdin: { contents: `export { normalizeStoreConfig } from './src/lib/storeConfig.ts';`, resolveDir: repoRoot, loader: 'ts' },
  outfile,
});
const { normalizeStoreConfig } = await import(pathToFileURL(outfile).href);

const cfg = (plan, settings) =>
  normalizeStoreConfig({ company_id: 'c1', name: 'Tienda', slug: 't', plan, settings });

test('sin el ajuste se muestra con cualquier plan', () => {
  for (const plan of ['starter', 'TIENDA', 'PROFESIONAL', null]) {
    assert.equal(cfg(plan, {}).showPoweredBy, true, String(plan));
  }
});

test('Profesional lo oculta con show_powered_by=false', () => {
  assert.equal(cfg('PROFESIONAL', { show_powered_by: false }).showPoweredBy, false);
  assert.equal(cfg(' profesional\n', { show_powered_by: false }).showPoweredBy, false);
  assert.equal(cfg('PROFESIONAL', { show_powered_by: true }).showPoweredBy, true);
});

test('otro plan no lo puede ocultar aunque el ajuste diga false', () => {
  for (const plan of ['starter', 'STARTER', 'TIENDA', null]) {
    assert.equal(cfg(plan, { show_powered_by: false }).showPoweredBy, true, String(plan));
  }
});
