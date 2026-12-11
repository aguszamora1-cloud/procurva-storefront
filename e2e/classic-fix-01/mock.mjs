/**
 * CLASSIC-FIX-01 · Supabase simulado para probar la tienda con configuraciones
 * sintéticas, sin tocar ningún proyecto real.
 *
 * El vite local corre con VITE_SUPABASE_URL=http://supabase.mock.test (host que
 * no existe) y esta ruta de Playwright contesta como PostgREST: la tienda
 * (get_storefront_by_slug), sus tablas y las RPC de lectura. Todo lo que no sea
 * el vite local, este host o Google Fonts se corta (nada de analítica).
 * Las escrituras (POST/PATCH/DELETE a tablas) se rechazan y quedan anotadas.
 */
export const MOCK_HOST = 'supabase.mock.test';
export const MOCK_URL = `http://${MOCK_HOST}`;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,HEAD,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

const RPC_LECTURA = {
  get_company_colors: [],
  get_home_section_pins: [],
  get_top_selling_products: [],
  get_product_reviews: [],
  get_product_rating_summary: null,
  tryon_available: false,
  storefront_coupon_lookup: null,
  catalog_cart_stock_shortfalls: [],
};

function parseValue(raw) {
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return raw;
}

function applyFilters(rows, params) {
  let out = rows;
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    const m = /^(not\.)?(eq|neq|in|is|cs|ov|gt|gte|lt|lte|ilike|like)\.(.*)$/.exec(v);
    if (!m) continue;
    const [, not, op, val] = m;
    const test = (row) => {
      const cell = row[k];
      switch (op) {
        case 'eq':
          return String(cell) === val;
        case 'neq':
          return String(cell) !== val;
        case 'is':
          return cell === parseValue(val);
        case 'in':
          return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(cell));
        case 'cs':
        case 'ov': {
          const want = val.replace(/^[{(]|[})]$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''));
          const arr = Array.isArray(cell) ? cell.map(String) : [];
          return op === 'cs' ? want.every((w) => arr.includes(w)) : want.some((w) => arr.includes(w));
        }
        default:
          return true;
      }
    };
    out = out.filter((r) => (not ? !test(r) : test(r)));
  }
  return out;
}

/**
 * @param {import('playwright').BrowserContext} context
 * @param {{ tienda: object, tablas: Record<string, object[]>, envios: object[] }} data
 * @param {{ base: string }} opts
 */
export async function installMock(context, data, { base }) {
  const log = { escrituras: [], desconocidas: new Set(), externas: new Set() };
  const baseHost = new URL(base).host;
  const json = (route, body, status = 200, extra = {}) =>
    route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, ...extra }, body: JSON.stringify(body) });

  await context.route(
    (u) => {
      const h = u.host;
      return h !== baseHost && h !== MOCK_HOST && h !== 'fonts.googleapis.com' && h !== 'fonts.gstatic.com';
    },
    (route) => {
      log.externas.add(new URL(route.request().url()).host);
      return route.abort();
    },
  );

  await context.route(`${MOCK_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = url.pathname;
    if (path.startsWith('/img/')) {
      const img = data.imagenes?.[path.slice(5)];
      if (img) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: CORS, body: img });
      return route.fulfill({ status: 404, headers: CORS });
    }
    if (path.startsWith('/functions/v1/')) return json(route, {});
    const rpc = /^\/rest\/v1\/rpc\/([a-z0-9_]+)$/i.exec(path)?.[1];
    if (rpc) {
      if (rpc === 'get_storefront_by_slug' || rpc === 'get_storefront_by_custom_domain') return json(route, data.tienda);
      if (rpc === 'get_catalog_shipping_methods') return json(route, data.envios ?? []);
      if (data.rpc && rpc in data.rpc) {
        const answer = data.rpc[rpc];
        // Una función decide la respuesta según el cuerpo (p. ej. rechazar un pedido):
        // devuelve el valor, o { error, status } para contestar como PostgREST ante un RAISE.
        if (typeof answer === 'function') {
          const out = await answer(req.postDataJSON());
          if (out && typeof out === 'object' && out.error) return json(route, out.error, out.status ?? 400);
          return json(route, out);
        }
        return json(route, answer);
      }
      if (rpc in RPC_LECTURA) return json(route, RPC_LECTURA[rpc]);
      log.desconocidas.add(`rpc ${rpc}`);
      return json(route, null);
    }
    const table = /^\/rest\/v1\/([a-z0-9_]+)$/i.exec(path)?.[1];
    if (!table) {
      log.desconocidas.add(path);
      return json(route, []);
    }
    if (method !== 'GET' && method !== 'HEAD') {
      log.escrituras.push(`${method} ${table}`);
      return json(route, { code: '42501', message: 'mock: escritura bloqueada' }, 403);
    }
    // Tabla que la base todavía no tiene (migración sin aplicar): PostgREST contesta 404.
    if (data.tablasInexistentes?.includes(table)) {
      return json(route, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` }, 404);
    }
    let all = data.tablas[table];
    if (table === 'product_variants') all = (data.tablas.products ?? []).flatMap((p) => (p.product_variants ?? []).map((v) => ({ ...v, product_id: p.id })));
    if (!all) all = [];
    const rows = applyFilters(all, url.searchParams);
    const range = rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0';
    if ((req.headers().accept ?? '').includes('vnd.pgrst.object')) {
      if (rows.length === 1) return json(route, rows[0], 200, { 'content-range': range });
      return json(route, { code: 'PGRST116', message: 'no rows' }, 406);
    }
    return json(route, rows, 200, { 'content-range': range });
  });
  return log;
}
