#!/usr/bin/env node
/**
 * COMBOS de productos · paridad con el código de antes: una tienda SIN combos
 * aplicables arma EXACTAMENTE el mismo pedido y muestra el mismo checkout que el
 * código de main. Es la prueba funcional que respalda las guardas «cobros sin
 * cambios» de CLASSIC-FIX-01 (ver docs/combos/GUARDAS-CLASSIC-FIX-01.md).
 *
 * Necesita DOS vite con Supabase simulado: el de la rama y el del código de
 * referencia (main, extraído con `git archive` a una carpeta aparte):
 *
 *   BASE=http://127.0.0.1:5253 BASE_REF=http://127.0.0.1:5252 node e2e/combos/paridad.mjs
 *
 * Por cada caso corre el mismo carrito y el mismo medio de pago en los dos y
 * compara, campo por campo, el pedido que recibe el servidor simulado
 * (create_catalog_order_dedup) y el texto del resumen del checkout. En la rama
 * cada caso corre tres veces: sin combos cargados, con la tabla de combos sin
 * crear y con un combo vigente que no alcanza al carrito.
 */
import {
  chromium, SOLO, installMock, VIEWPORTS, K_CART, K_CUPON, ORDER_ID, COMPANY, REMERA, SHORT, GORRA, CAMPERA,
  V_REMERA, V_SHORT_AZUL_M, V_GORRA, V_CAMPERA_S, V_CAMPERA_M, combo, linea, datos, check, cerrar, quieto, completarCheckout, confirmar,
} from './comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const BASE_REF = process.env.BASE_REF || 'http://127.0.0.1:5252';
const MP = { mercadopago_enabled: true };
const browser = await chromium.launch();

/**
 * Lo único que se iguala antes de comparar, medido en la primera corrida (todo lo
 * demás tiene que coincidir tal cual): el `id` del pedido (un UUID al azar que
 * genera el navegador; sólo el del objeto que lleva `items`), el sello de tiempo
 * de la atribución (`attribution.captured_at`) y el puerto del servidor local, que aparece en
 * `attribution.client.page` porque cada código corre en su propio vite.
 */
function normal(v, base) {
  if (Array.isArray(v)) return v.map((x) => normal(x, base));
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => k !== 'captured_at' && !(k === 'id' && 'items' in v))
        .map(([k, x]) => [k, normal(x, base)]),
    );
  }
  return typeof v === 'string' ? v.split(base).join('http://tienda') : v;
}

async function pedir(base, { d = {}, carrito, cupon = null, metodo = 'transferencia', vista = 'escritorio' }) {
  const pedidos = [];
  const ctx = await browser.newContext(VIEWPORTS[vista]);
  const rpc = { create_catalog_order_dedup: (body) => (pedidos.push(body), ORDER_ID) };
  if (cupon) rpc.storefront_coupon_lookup = { estado: 'ok', code: cupon.code, discount_type: 'percent', discount_value: cupon.pct, min_subtotal: null, applies_to: 'all', applies_to_ids: [], sales_channel: 'ambos' };
  await installMock(ctx, datos({ ...d, rpc }), { base });
  await ctx.addInitScript(
    ([k, cart, kc, c]) => {
      if (sessionStorage.getItem('sembrado')) return;
      sessionStorage.setItem('sembrado', '1');
      localStorage.setItem(k, cart);
      if (c) localStorage.setItem(kc, c);
    },
    [K_CART, JSON.stringify(carrito), K_CUPON, cupon ? JSON.stringify({ code: cupon.code, applied: true }) : null],
  );
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (err) => errores.push(err.message));
  await page.goto(`${base}/checkout`);
  await quieto(page, 900);
  await completarCheckout(page, metodo);
  // Resumen del pedido tal como lo ve el cliente (productos, descuentos, total y medios de pago).
  const resumen = await page.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' ').trim() ?? document.body.innerText.replace(/\s+/g, ' ').trim());
  await confirmar(page);
  for (let i = 0; i < 50 && pedidos.length === 0; i++) await page.waitForTimeout(200);
  await ctx.close();
  return { cuerpo: normal(pedidos[0] ?? null, base), resumen, errores, n: pedidos.length };
}

const PROMO = {
  id: 'aaaaaaaa-0000-4000-8000-0000000000a1', company_id: COMPANY, name: '20% en remeras', description: null, promo_type: 'automatic', min_quantity: null, quantity_message: null,
  discount_type: 'percentage', discount_value_minorista: 20, discount_value_mayorista: 0, channel: 'both', scope: 'categories', starts_at: null, ends_at: null,
  stackable_with_coupons: false, min_purchase_amount: null, max_discount_amount: null, badge_text: null, badge_color: null, show_countdown: false, banner_image_url: null, is_active: true,
  ecommerce_promotion_items: [{ item_type: 'category', item_id: 'Remeras' }],
};
const QTY = { ...PROMO, id: 'aaaaaaaa-0000-4000-8000-0000000000a2', name: '10% llevando 2 remeras', promo_type: 'quantity', min_quantity: 2, discount_value_minorista: 10, stackable_with_coupons: true };
const remeraPromo = { ...linea.remera(1), unit_price: 16000, unit_price_cash: 14400, promo_id: PROMO.id, promo_name: PROMO.name, unit_price_original: 20000, unit_price_cash_original: 18000, promo_stackable: false };
const escalon = { ...linea.remera(3), source: 'tier', tierGroupId: 'tg-1', tierLabel: 'Lleva 3', unit_price: 17000, unit_price_cash: 15300, unit_price_original: 20000 };
const deOutfit = { ...linea.estampada(1), outfit_id: 'bbbbbbbb-0000-4000-8000-0000000000b1', unit_price: 19000, unit_price_cash: 17100, unit_price_original: 22000 };
const MAYORISTA = { store_type: 'wholesale', mode: 'wholesale', store_key: 'wholesale' };
const carritoM = [
  { product_id: REMERA, variant_id: V_REMERA, name: 'Remera lisa', size: 'Único', color: 'Negro', unit_price: 12000, qty: 2, image_url: null, source: 'suelto' },
  { product_id: SHORT, variant_id: V_SHORT_AZUL_M, name: 'Short deportivo', size: 'M', color: 'Azul', unit_price: 9000, qty: 1, image_url: null, source: 'suelto' },
  { product_id: CAMPERA, variant_id: V_CAMPERA_S, name: 'Campera rompeviento', size: 'S', color: 'Verde', unit_price: 33000, qty: 1, image_url: null, source: 'curva', curves: 1 },
  { product_id: CAMPERA, variant_id: V_CAMPERA_M, name: 'Campera rompeviento', size: 'M', color: 'Verde', unit_price: 33000, qty: 1, image_url: null, source: 'curva', curves: 1 },
  { product_id: GORRA, variant_id: V_GORRA, name: 'Gorra trucker', size: 'Único', color: 'Negro', unit_price: 5000, qty: 6, image_url: null, source: 'pack', packId: 'pack-gorras-6', packs: 1, packLabel: 'Pack x6' },
];

const CASOS = [
  { id: 'p01-transferencia', carrito: [linea.remera(2), linea.short(1)] },
  { id: 'p02-tarjeta', d: { s: MP }, carrito: [linea.remera(2), linea.short(1)], metodo: 'tarjeta' },
  { id: 'p03-dinero-en-cuenta', d: { s: MP }, carrito: [linea.remera(1), linea.short(1)], metodo: 'mp_cuenta' },
  { id: 'p04-dinero-en-cuenta-a-precio-de-tarjeta', d: { s: { ...MP, mp_cuenta_price_mode: 'card' } }, carrito: [linea.remera(1), linea.short(1)], metodo: 'mp_cuenta' },
  { id: 'p05-efectivo', carrito: [linea.remera(1), linea.gorra(3)], metodo: 'efectivo', vista: 'celular' },
  { id: 'p06-cupon', carrito: [linea.remera(1), linea.short(2)], cupon: { code: 'PROMO10', pct: 10 } },
  { id: 'p07-promo-automatica-no-acumulable-y-cupon', d: { tablas: { ecommerce_promotions: [PROMO] } }, carrito: [remeraPromo, linea.short(1)], cupon: { code: 'PROMO10', pct: 10 } },
  { id: 'p08-promo-por-cantidad', d: { s: MP, tablas: { ecommerce_promotions: [QTY] } }, carrito: [linea.remera(2), linea.short(1)], metodo: 'tarjeta' },
  { id: 'p09-promo-por-cantidad-contado', d: { tablas: { ecommerce_promotions: [QTY] } }, carrito: [linea.remera(3), linea.gorra(1)], vista: 'celular' },
  { id: 'p10-escalon-y-outfit', carrito: [escalon, deOutfit, linea.short(1)] },
  { id: 'p11-mayorista-suelto-curva-pack', d: { tienda: MAYORISTA }, carrito: carritoM },
];
// Un combo vigente que NO alcanza a ningún carrito de arriba (otro canal / categoría que no existe).
const ajeno = (d) => [combo({ channel: d?.tienda ? 'retail' : 'wholesale' }), combo({ id: '0c0c0c0c-0000-4000-8000-0000000000ff', slug: 'otro', channel: 'both', groups: [{ id: 'z', label: 'Bufanda', qty: 2, items: [{ type: 'category', id: 'Bufandas' }] }], benefit_type: 'percent', benefit_value: 50 })];

try {
  for (const c of CASOS) {
    if (SOLO && !SOLO.test(c.id)) continue;
    const ref = await pedir(BASE_REF, { ...c, d: { ...c.d, combos: [] } });
    check(`[${c.id}] referencia (main): llega un pedido`, ref.n === 1 && ref.errores.length === 0, `${ref.n} · total ${ref.cuerpo?.p_order?.total}`);
    for (const [variante, extra] of [['sin combos', { combos: [] }], ['tabla sin crear', { sinTabla: true }], ['combo que no alcanza', { combos: ajeno(c.d) }]]) {
      const rama = await pedir(BASE, { ...c, d: { ...c.d, ...extra } });
      const igual = JSON.stringify(rama.cuerpo) === JSON.stringify(ref.cuerpo);
      let detalle = `total ${rama.cuerpo?.p_order?.total}`;
      if (!igual) {
        const a = rama.cuerpo?.p_order ?? {};
        const b = ref.cuerpo?.p_order ?? {};
        detalle = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])?.slice(0, 300)} ≠ ${JSON.stringify(b[k])?.slice(0, 300)}`).join(' || ');
      }
      check(`[${c.id}] ${variante}: pedido idéntico al de main`, rama.n === 1 && igual && rama.errores.length === 0, detalle);
      check(`[${c.id}] ${variante}: mismo checkout a la vista`, rama.resumen === ref.resumen, rama.resumen === ref.resumen ? `${rama.resumen.length} caracteres` : `rama «${rama.resumen.slice(0, 200)}» ≠ main «${ref.resumen.slice(0, 200)}»`);
    }
  }
} catch (e) {
  // Sin esto, un error a mitad de camino terminaba en «N/N OK» con salida 0 (cerrar() sale con el resultado).
  check('el arnés corre todos los casos sin errores', false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await cerrar(browser);
}
