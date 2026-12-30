#!/usr/bin/env node
/**
 * «Mostrar en el producto»: las cantidades y los combos se pueden ocultar de la
 * ficha y del destacado; el descuento se sigue aplicando en el carrito.
 * Supabase simulado, sin red real. Mismo arranque que compra.mjs.
 *
 *  O1 por defecto se ve como siempre (cantidades y combo)
 *  O2 apagados los dos: ni opciones ni avisos; quedan color y talle
 *  O3 apagadas sólo las cantidades: el combo sigue
 *  O4 el carrito y el pedido son iguales con y sin las opciones a la vista
 */
import path from 'node:path';
import {
  COMPANY, K_CART, ORDER_ID, SHORT, VIEWPORTS, cerrar, check, chromium, completarCheckout, confirmar,
  datos, installMock, linea, outDir, quieto,
} from '../combos/comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5271';
const OUT = outDir('destacado-ocultar');
const PROMO = {
  id: 'aaaaaaaa-0000-4000-8000-0000000000a2', company_id: COMPANY, name: 'Shorts 2x15%', description: null, promo_type: 'quantity', min_quantity: 2, quantity_message: null,
  discount_type: 'percentage', discount_value_minorista: 15, discount_value_mayorista: 0, channel: 'both', scope: 'categories', starts_at: null, ends_at: null,
  stackable_with_coupons: true, min_purchase_amount: null, max_discount_amount: null, badge_text: null, badge_color: null, show_countdown: false, banner_image_url: null, is_active: true,
  ecommerce_promotion_items: [{ item_type: 'category', item_id: 'Shorts' }],
};
const DESTACADO = {
  id: '00000000-0000-4000-8000-0000000000fd', company_id: COMPANY, catalog_type: 'retail', store_key: 'retail', section_type: 'featured_product', label: 'Destacado',
  content: { items: [{ product_id: SHORT, label: 'Imperdible', body: '' }], image_side: 'left' }, is_visible: true, page_context: 'home', position: 1,
};
const d = (s) => datos({ s, tablas: { ecommerce_promotions: [PROMO], catalog_custom_sections: [DESTACADO] } });
const OFF = { show_quantity_on_product: false, show_combos_on_product: false };
const browser = await chromium.launch();
{ // Calentamiento: el primer pedido compila la tienda entera y tarda según la máquina.
  const { ctx, page } = await abrir('escritorio', {});
  for (const u of ['/', `/producto/${SHORT}`, '/carrito', '/checkout']) { await page.goto(BASE + u, { timeout: 120000 }); await quieto(page, 300); }
  await ctx.close();
}

async function abrir(vista, s, carrito, rpc) {
  const ctx = await browser.newContext(VIEWPORTS[vista]);
  const data = d(s);
  await installMock(ctx, { ...data, rpc: { ...data.rpc, ...rpc } }, { base: BASE });
  if (carrito) await ctx.addInitScript(([k, c]) => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem(k, c); } }, [K_CART, JSON.stringify(carrito)]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  return { ctx, page, errores };
}
const mirar = (scope) => scope.evaluate((el) => {
  const t = el.innerText.replace(/\s+/g, ' ');
  return {
    opciones: el.querySelectorAll('[data-purchase-options]').length, combos: el.querySelectorAll('[data-combo-hint]').length,
    cantidad: /llevando|llev[aá] \d|\b[23] (shorts|unidades)|15 ?%/i.test(t), color: /Azul/i.test(t) || !!el.querySelector('[aria-label*="Azul"]'),
    talle: /Talle M L/i.test(t), texto: t.slice(0, 260),
  };
});

async function pantallas(id, vista, s, espera) {
  const { ctx, page, errores } = await abrir(vista, s);
  for (const [donde, url] of [['ficha', `/producto/${SHORT}`], ['destacado', '/']]) {
    await page.goto(BASE + url);
    const scope = donde === 'ficha' ? page.locator('main').first() : page.locator('section', { hasText: /imperdible/i }).last();
    await scope.waitFor();
    if (donde === 'destacado') await scope.scrollIntoViewIfNeeded();
    await scope.getByText(/talle/i).first().waitFor();
    await quieto(page, 1200);
    const r = await mirar(scope);
    await page.screenshot({ path: path.join(OUT, `${id}-${vista}-${donde}.png`) });
    check(`[${id}] ${vista} · ${donde}: ${espera.nombre}`, espera.ok(r) && r.color && r.talle && !errores.length, JSON.stringify(r) + errores.join('|'));
  }
  await ctx.close();
}

async function compra(s, carrito) {
  const pedidos = [];
  const { ctx, page, errores } = await abrir('escritorio', s, carrito, { create_catalog_order_dedup: (b) => (pedidos.push(b?.p_order), ORDER_ID) });
  await page.goto(`${BASE}/carrito`);
  await quieto(page, 1200);
  const cart = (await page.locator('main').first().innerText()).replace(/\s+/g, ' ');
  await page.goto(`${BASE}/checkout`);
  await quieto(page, 900);
  await completarCheckout(page);
  await confirmar(page);
  for (let i = 0; i < 100 && !pedidos.length; i++) await page.waitForTimeout(200);
  await ctx.close();
  const p = pedidos[0] ?? {};
  return { cart, total: p.total, items: JSON.stringify(p.items), combo: (p.items ?? []).some((l) => l.combo_id), errores };
}

const DEF = { nombre: 'por defecto se ven cantidades y combo', ok: (r) => r.opciones > 0 && r.combos > 0 && r.cantidad };
const NADA = { nombre: 'apagados: sólo color y talle', ok: (r) => !r.opciones && !r.combos && !r.cantidad };
const SOLO_COMBO = { nombre: 'sin cantidades: el combo sigue', ok: (r) => r.combos > 0 && !r.cantidad };
await Promise.all([
  pantallas('O1', 'escritorio', {}, DEF), pantallas('O2', 'escritorio', OFF, NADA), pantallas('O2', 'celular', OFF, NADA),
  pantallas('O3', 'escritorio', { show_quantity_on_product: false }, SOLO_COMBO),
]);
const [q1, q2, c1, c2] = await Promise.all([
  compra({}, [linea.short(2)]), compra(OFF, [linea.short(2)]),
  compra({}, [linea.remera(1), linea.short(1)]), compra(OFF, [linea.remera(1), linea.short(1)]),
]);
// 2 shorts de contado: 2 × $13.500 − 15 % = $22.950. Remera + short: $30.000 el combo.
check('[O4] 2 shorts con todo oculto: 15 % aplicado, pedido y carrito idénticos', q2.total === 22950 && q1.total === q2.total && q1.items === q2.items && q1.cart === q2.cart && !q2.errores.length, `${q1.total} / ${q2.total}`);
check('[O4] remera + short con todo oculto: combo aplicado, pedido y carrito idénticos', c2.combo && c2.total === 30000 && c1.items === c2.items && c1.cart === c2.cart && !c2.errores.length, `${c1.total} / ${c2.total}`);
await cerrar(browser, OUT);
