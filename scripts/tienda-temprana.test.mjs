/**
 * STOREFRONT-PERF-01 · Pedido temprano de la tienda (src/lib/tiendaTemprana.ts).
 * Corre con `npm run test:tienda-temprana`.
 *
 * Garantiza:
 *  1. La RPC del pedido temprano es la misma que resolvía StoreProvider (slug, dominio propio,
 *     hosts genéricos sin pedido).
 *  2. StoreProvider sólo usa la respuesta temprana si coincide función Y parámetros; ante red
 *     caída, 5xx o JSON roto cae al camino normal (null); un 4xx se informa como error.
 *  3. Sin URL o sin llave no sale ningún pedido.
 *  4. Guardas estáticas: StoreProvider usa rpcDeLaTienda + tomarTiendaTemprana, index.html tiene
 *     el marcador ANTES del CSS y de los módulos, y el plugin lo reemplaza.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/tienda-temprana-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/tiendaTemprana.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'silent',
  define: { 'import.meta.env.VITE_DEV_SLUG': '""', 'import.meta.env.VITE_DEV_DOMAIN': '""' },
});
const m = await import(pathToFileURL(outfile).href);

function conVentana(hostname, fetchFalso) {
  globalThis.window = { location: { hostname } };
  globalThis.fetch = fetchFalso;
}
const respuesta = (status, texto) => Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(texto) });

test('1. misma RPC que StoreProvider: slug, dominio propio y hosts genéricos', () => {
  assert.deepEqual(m.rpcDeLaTienda('RosarioSportwear.procurva.app'), { fn: 'get_storefront_by_slug', params: { p_slug: 'rosariosportwear' } });
  assert.deepEqual(m.rpcDeLaTienda('www.RosarioSportwear.com'), { fn: 'get_storefront_by_custom_domain', params: { p_domain: 'www.rosariosportwear.com' } });
  assert.deepEqual(m.rpcDeLaTienda('laspopas.com.ar'), { fn: 'get_storefront_by_custom_domain', params: { p_domain: 'laspopas.com.ar' } });
  for (const h of ['procurva.app', 'www.procurva.app', 'app.procurva.app', 'procurva-storefront.vercel.app', 'localhost']) {
    assert.equal(m.rpcDeLaTienda(h), null, h);
  }
});

test('2a. pedido temprano: mismo pedido que supabase.rpc y respuesta usable', async () => {
  const pedidos = [];
  conVentana('rosariosportwear.procurva.app', (url, init) => { pedidos.push({ url, init }); return respuesta(200, '{"company_id":"c1","slug":"rosariosportwear"}'); });
  m.iniciarTiendaTemprana('https://x.supabase.co', 'llave-publica');
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].url, 'https://x.supabase.co/rest/v1/rpc/get_storefront_by_slug');
  assert.equal(pedidos[0].init.method, 'POST');
  assert.equal(pedidos[0].init.body, '{"p_slug":"rosariosportwear"}');
  assert.equal(pedidos[0].init.headers.apikey, 'llave-publica');
  assert.equal(pedidos[0].init.headers.Authorization, 'Bearer llave-publica');
  const r = await m.tomarTiendaTemprana('get_storefront_by_slug', { p_slug: 'rosariosportwear' });
  assert.deepEqual(r, { data: { company_id: 'c1', slug: 'rosariosportwear' }, error: null });
  // Se puede volver a tomar (StrictMode / re-montaje): misma respuesta.
  assert.deepEqual(await m.tomarTiendaTemprana('get_storefront_by_slug', { p_slug: 'rosariosportwear' }), r);
});

test('2b. no coincide función o parámetros → null (StoreProvider pide como siempre)', async () => {
  conVentana('rosariosportwear.procurva.app', () => respuesta(200, '{}'));
  m.iniciarTiendaTemprana('https://x.supabase.co', 'k');
  assert.equal(m.tomarTiendaTemprana('get_storefront_by_custom_domain', { p_slug: 'rosariosportwear' }), null);
  assert.equal(m.tomarTiendaTemprana('get_storefront_by_slug', { p_slug: 'otra' }), null);
});

test('2c. red caída, 5xx o JSON roto → null; 4xx → error informado; cuerpo vacío → data null', async () => {
  const casos = [
    [() => Promise.reject(new TypeError('offline')), null],
    [() => respuesta(503, '{"message":"down"}'), null],
    [() => respuesta(200, '<html>'), null],
    [() => respuesta(200, ''), { data: null, error: null }],
    [() => respuesta(200, 'null'), { data: null, error: null }],
  ];
  for (const [f, esperado] of casos) {
    conVentana('laspopas.com.ar', f);
    m.iniciarTiendaTemprana('https://x.supabase.co', 'k');
    assert.deepEqual(await m.tomarTiendaTemprana('get_storefront_by_custom_domain', { p_domain: 'laspopas.com.ar' }), esperado);
  }
  conVentana('laspopas.com.ar', () => respuesta(404, '{"message":"no existe","code":"PGRST202"}'));
  m.iniciarTiendaTemprana('https://x.supabase.co', 'k');
  const r = await m.tomarTiendaTemprana('get_storefront_by_custom_domain', { p_domain: 'laspopas.com.ar' });
  assert.equal(r.data, null);
  assert.equal(r.error.code, 'PGRST202');
  assert.equal(r.error.message, 'no existe');
});

test('3. sin URL, sin llave o host genérico: no sale ningún pedido', () => {
  for (const [host, url, llave] of [['a.procurva.app', '', 'k'], ['a.procurva.app', 'https://x', ''], ['procurva.app', 'https://x', 'k']]) {
    let n = 0;
    conVentana(host, () => { n++; return respuesta(200, '{}'); });
    delete globalThis.window.__pcTiendaTemprana;
    m.iniciarTiendaTemprana(url, llave);
    assert.equal(n, 0, `${host} ${url} ${llave}`);
    assert.equal(globalThis.window.__pcTiendaTemprana, undefined);
  }
});

test('4. guardas estáticas: StoreProvider, index.html y plugin', () => {
  const sp = readFileSync(resolve(repoRoot, 'src/context/StoreProvider.tsx'), 'utf8');
  assert.match(sp, /const rpcResuelta = rpcDeLaTienda\(\);/);
  assert.match(sp, /tomarTiendaTemprana\(rpcCall\.fn, rpcCall\.params\)/);
  assert.match(sp, /temprana \?\? \(await supabase\.rpc\(rpcCall\.fn, rpcCall\.params\)\)/);
  const html = readFileSync(resolve(repoRoot, 'index.html'), 'utf8');
  const marca = html.indexOf('<!-- arranque -->');
  assert.ok(marca > 0, 'falta el marcador en index.html');
  assert.equal(html.split('<!-- arranque -->').length, 2, 'el marcador tiene que estar una sola vez');
  assert.ok(marca < html.indexOf('<script type="module"'), 'el arranque va antes de los módulos');
  const vite = readFileSync(resolve(repoRoot, 'vite.config.ts'), 'utf8');
  assert.match(vite, /plugins: \[arranqueEnLinea\(\), react\(\)\],/);
  assert.match(vite, /configResolved\(config\) \{\s+env = config\.env;/, 'las VITE_* son las que resolvió Vite');
  assert.match(vite, /src\/arranque\.ts/);
});
