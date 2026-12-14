#!/usr/bin/env node
/**
 * COMBOS de productos · reglas de negocio, medios de pago, mayorista y convivencia
 * con las otras promociones, en el navegador y con Supabase simulado.
 *
 *   # vite local (desde la raíz del repo):
 *   VITE_TEMPLATE_APPS=1 VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5253 --strictPort
 *   BASE=http://127.0.0.1:5253 OUT=<carpeta de capturas> node e2e/combos/reglas.mjs
 *
 * Cada caso arranca con un carrito guardado (como lo deja la ficha), mira la
 * página del carrito y llega hasta el pedido que recibe el servidor simulado:
 *
 *  R  reglas: 1 remera + 1 short = un combo; 2 remeras no; 2 + 1 = un combo y una
 *     remera a su precio; 2 + 2 = dos combos; 3 + 2 + gorra; una unidad nunca va en
 *     dos juegos; al quitar una prenda el descuento se va solo.
 *  M  medios de pago: contado contra tarjeta; combo atado a un medio (vale sólo con
 *     ese medio y el resto cobra el precio de siempre).
 *  W  mayorista: combo en la compra suelta; curvas y packs no entran ni cambian.
 *  X  otras promociones: promo automática (combo acumulable y no acumulable), promo
 *     por cantidad, cupón (combinable y no), outfit, «Lleva N» y dos combos a la vez.
 */
import path from 'node:path';
import {
  chromium, SOLO, outDir, installMock, VIEWPORTS, K_CART, K_CUPON, ORDER_ID, COMPANY, COMBO_ID, REMERA, SHORT, GORRA, CAMPERA,
  V_REMERA, V_SHORT_AZUL_M, V_GORRA, V_CAMPERA_S, V_CAMPERA_M, combo, linea, datos, check, cerrar, quieto, texto, visible, aLaVista,
  completarCheckout, confirmar, sinEmojis, sinDesborde, contrato, desgloseCierra,
} from './comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const OUT = outDir('combos-reglas');
const MP = { mercadopago_enabled: true };
const browser = await chromium.launch();

/**
 * Corre un caso: carrito guardado → (página del carrito) → checkout → pedido.
 * `enCarrito(page)` y `enCheckout(page)` permiten mirar cada pantalla.
 */
async function caso(id, { d = {}, carrito, cupon = null, metodo = 'transferencia', vista = 'escritorio', enCarrito, enCheckout, captura = false } = {}) {
  const pedidos = [];
  const ctx = await browser.newContext(VIEWPORTS[vista]);
  const rpc = { create_catalog_order_dedup: (body) => (pedidos.push(body?.p_order), ORDER_ID), ...(d.rpc ?? {}) };
  if (cupon) rpc.storefront_coupon_lookup = { estado: 'ok', code: cupon.code, discount_type: 'percent', discount_value: cupon.pct, min_subtotal: null, applies_to: 'all', applies_to_ids: [], sales_channel: 'ambos' };
  const log = await installMock(ctx, datos({ ...d, rpc }), { base: BASE });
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
  if (enCarrito || captura) {
    await page.goto(`${BASE}/carrito`);
    await quieto(page, 800);
    if (captura) await page.screenshot({ path: path.join(OUT, `${id}-${vista}-carrito.png`), fullPage: true });
    if (enCarrito) await enCarrito(page);
  }
  await page.goto(`${BASE}/checkout`);
  await quieto(page, 900);
  await completarCheckout(page, metodo);
  if (enCheckout) await enCheckout(page);
  if (captura) await page.screenshot({ path: path.join(OUT, `${id}-${vista}-checkout.png`), fullPage: true });
  await confirmar(page);
  for (let i = 0; i < 50 && pedidos.length === 0; i++) await page.waitForTimeout(200);
  const e = await sinEmojis(page);
  const o = await sinDesborde(page);
  check(`[${id}] llega un pedido, sin errores de página, sin escrituras, sin emojis ni desborde`, pedidos.length === 1 && errores.length === 0 && log.escrituras.length === 0 && e.ok && o.ok, `${pedidos.length} pedido(s) ${errores.join(' | ').slice(0, 200)} ${log.escrituras.join(',')} ${e.detalle} ${o.detalle}`.trim());
  await ctx.close();
  return pedidos[0] ?? {};
}
const corre = (id) => !SOLO || SOLO.test(id);
const ahorro = async (page) => texto(await visible(page.locator('[data-combo-savings]')));
const notas = (page) => aLaVista(page.locator('[data-combo-note]'));
const sugerencias = (page) => aLaVista(page.locator('[data-combo-suggestion]'));
const sinCamposDeCombo = (p) => (p.items ?? []).every((l) => !('combo_id' in l) && !('combo_group' in l) && !('combo_sets' in l)) && !('combos' in (p.price_breakdown ?? {}));
const res = (p) => (p.items ?? []).map((l) => `${l.name} ×${l.quantity} $${l.price}${l.combo_id ? '*' : ''}`).join(' · ') + ` = ${p.total}`;

try {
  // ── R · reglas de negocio ───────────────────────────────────────────────────
  if (corre('R1')) {
    const p = await caso('R1', {
      carrito: [linea.remera(1), linea.short(1)], vista: 'celular', captura: true,
      enCarrito: async (page) => check('[R1] carrito: nota en las dos líneas y «Combos −$1.500»', (await notas(page)).length === 2 && /−\$\s?1\.500/.test(await ahorro(page)), await ahorro(page)),
    });
    const c = contrato(p, { unidades: { [V_REMERA]: 1, [V_SHORT_AZUL_M]: 1 } });
    check('[R1] 1 remera + 1 short = un combo', c.ok && c.juegos.size === 1 && c.deCombo.length === 2 && c.comunes.length === 0 && p.total === 30000, c.detalle);
    check('[R1] el desglose cierra', desgloseCierra(p).ok, desgloseCierra(p).detalle);
  }
  if (corre('R2')) {
    const p = await caso('R2', {
      carrito: [linea.remera(2)], vista: 'celular', captura: true,
      enCarrito: async (page) => check('[R2] carrito: sin descuento, se sugiere el short', (await notas(page)).length === 0 && (await aLaVista(page.locator('[data-combo-savings]'))).length === 0 && /Sumá un short/.test((await sugerencias(page)).join(' ')), (await sugerencias(page)).join(' | ')),
    });
    check('[R2] dos remeras no son un combo: pedido sin ningún campo de combo', sinCamposDeCombo(p) && p.items?.length === 1 && p.items[0].quantity === 2 && p.items[0].price === 18000 && p.total === 36000, res(p));
  }
  if (corre('R3')) {
    const p = await caso('R3', {
      carrito: [linea.remera(2), linea.short(1)], captura: true,
      enCarrito: async (page) => {
        const filas = await page.getByRole('button', { name: 'Eliminar' }).evaluateAll((els) => els.filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > 0 && b.left < innerWidth; }).length);
        check('[R3] carrito: la remera sigue siendo UNA fila (×2) y el ahorro es de un solo combo', filas === 2 && (await notas(page)).length === 2 && /−\$\s?1\.500/.test(await ahorro(page)), `${filas} filas · ${await ahorro(page)}`);
      },
    });
    const c = contrato(p, { unidades: { [V_REMERA]: 2, [V_SHORT_AZUL_M]: 1 } });
    check('[R3] 2 remeras + 1 short = un combo y una remera sin descuento (misma variante en dos renglones)', c.ok && c.juegos.size === 1 && c.deCombo.length === 2 && c.comunes.length === 1 && c.comunes[0].variant_id === V_REMERA && c.comunes[0].quantity === 1 && c.comunes[0].price === 18000 && p.total === 48000, c.detalle);
    check('[R3] el desglose cierra', desgloseCierra(p).ok, desgloseCierra(p).detalle);
  }
  if (corre('R4')) {
    const p = await caso('R4', { carrito: [linea.remera(2), linea.short(2)], captura: true });
    const c = contrato(p, { unidades: { [V_REMERA]: 2, [V_SHORT_AZUL_M]: 2 } });
    check('[R4] 2 + 2 = dos combos', c.ok && c.juegos.size === 2 && c.comunes.length === 0 && p.total === 60000 && p.price_breakdown?.combos?.[0]?.sets === 2 && p.price_breakdown?.combos?.[0]?.discount === 3000, c.detalle);
    check('[R4] cada juego cobra $30.000', [...c.juegos.values()].every((j) => j.total === 30000), [...c.juegos.values()].map((j) => j.total).join(', '));
  }
  if (corre('R5')) {
    const p = await caso('R5', { carrito: [linea.remera(3), linea.short(2), linea.gorra(1)] });
    const c = contrato(p, { unidades: { [V_REMERA]: 3, [V_SHORT_AZUL_M]: 2, [V_GORRA]: 1 } });
    const enJuegos = c.deCombo.reduce((s, l) => s + l.quantity, 0);
    check('[R5] 3 remeras + 2 shorts + gorra: dos combos, una remera y la gorra a su precio; ninguna unidad en dos juegos', c.ok && c.juegos.size === 2 && enJuegos === 4 && p.total === 60000 + 18000 + 9000, c.detalle);
  }
  if (corre('R6')) {
    const p = await caso('R6', {
      carrito: [linea.remera(1), linea.short(1)],
      enCarrito: async (page) => {
        const antes = await ahorro(page);
        await (await visible(page.getByRole('button', { name: 'Restar' }).nth(1))).click();
        await page.waitForTimeout(500);
        check('[R6] al quitar el short (restando su única unidad) el descuento se va solo', /1\.500/.test(antes) && (await aLaVista(page.locator('[data-combo-savings]'))).length === 0 && (await notas(page)).length === 0 && (await sugerencias(page)).length === 1, antes);
      },
    });
    check('[R6] el pedido sale sin combo y con el precio de siempre', sinCamposDeCombo(p) && p.total === 18000, res(p));
  }

  // ── M · medios de pago ──────────────────────────────────────────────────────
  if (corre('M1')) {
    const pct = [combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true })];
    const cash = await caso('M1-contado', { d: { combos: pct, s: MP }, carrito: [linea.remera(1), linea.short(1)] });
    const card = await caso('M1-tarjeta', {
      d: { combos: pct, s: MP }, carrito: [linea.remera(1), linea.short(1)], metodo: 'tarjeta', captura: true,
      enCheckout: async (page) => check('[M1] checkout con tarjeta: «Combos -$3.500»', /Combos\s*-\$\s?3\.500/.test(await ahorro(page)), await ahorro(page)),
    });
    const cc = contrato(cash, { comboRow: pct[0] });
    const ct = contrato(card, { comboRow: pct[0] });
    check('[M1] 10 % de contado: sobre el precio de contado ($31.500 → $28.350)', cc.ok && cash.total === 28350 && cash.payment_method === 'Transferencia' && cc.deCombo.every((l) => l.price < l.price_card), cc.detalle);
    check('[M1] 10 % con tarjeta: sobre el precio de tarjeta ($35.000 → $31.500), price = price_card', ct.ok && card.total === 31500 && card.payment_method === 'Tarjeta' && ct.deCombo.every((l) => l.price === l.price_card) && card.price_breakdown?.payment_discount === 0, ct.detalle);
    check('[M1] los dos desgloses cierran', desgloseCierra(cash).ok && desgloseCierra(card).ok, `${desgloseCierra(cash).detalle} ${desgloseCierra(card).detalle}`);
  }
  if (corre('M2')) {
    const soloTransf = [combo({ payment_methods: ['Transferencia'] })];
    const d = { combos: soloTransf, s: MP };
    const t = await caso('M2-transferencia', {
      d, carrito: [linea.remera(1), linea.short(1)], captura: true,
      enCarrito: async (page) => check('[M2] carrito: el ahorro aclara con qué medio vale', /Combos \(.+\) −\$\s?1\.500/.test(await ahorro(page)), await ahorro(page)),
    });
    const tarjeta = await caso('M2-tarjeta', {
      d, carrito: [linea.remera(1), linea.short(1)], metodo: 'tarjeta',
      enCheckout: async (page) => check('[M2] checkout con tarjeta: sin renglón ni nota de combo', (await aLaVista(page.locator('[data-combo-savings]'))).length === 0 && (await notas(page)).length === 0),
    });
    const cuenta = await caso('M2-dinero-en-cuenta', { d, carrito: [linea.remera(1), linea.short(1)], metodo: 'mp_cuenta' });
    check('[M2] combo sólo con transferencia: vale pagando por transferencia', contrato(t, { comboRow: soloTransf[0] }).ok && t.total === 30000 && t.payment_method === 'Transferencia' && contrato(t).deCombo.length === 2, res(t));
    check('[M2] con tarjeta no vale: precio de tarjeta de siempre y ningún campo de combo', sinCamposDeCombo(tarjeta) && tarjeta.total === 35000 && tarjeta.payment_method === 'Tarjeta', res(tarjeta));
    check('[M2] con dinero en cuenta (otro medio de contado) tampoco: contado de siempre', sinCamposDeCombo(cuenta) && cuenta.total === 31500 && cuenta.payment_method === 'Dinero en cuenta', res(cuenta));
  }
  if (corre('M3')) {
    const soloTarjeta = [combo({ payment_methods: ['tarjeta'] })];
    const d = { combos: soloTarjeta, s: MP };
    const t = await caso('M3-transferencia', { d, carrito: [linea.remera(1), linea.short(1)] });
    const tarjeta = await caso('M3-tarjeta', { d, carrito: [linea.remera(1), linea.short(1)], metodo: 'tarjeta' });
    check('[M3] combo sólo con tarjeta (sin distinguir mayúsculas): por transferencia no vale', sinCamposDeCombo(t) && t.total === 31500, res(t));
    check('[M3] con tarjeta vale: $35.000 → $30.000', contrato(tarjeta, { comboRow: soloTarjeta[0] }).ok && contrato(tarjeta).deCombo.length === 2 && tarjeta.total === 30000 && tarjeta.price_breakdown?.combos?.[0]?.discount === 5000, res(tarjeta));
  }

  // ── W · mayorista: compra suelta, curvas y packs ────────────────────────────
  const MAYORISTA = { store_type: 'wholesale', mode: 'wholesale', store_key: 'wholesale' };
  const sueltoM = (prod, variante, nombre, precio, size, color, qty = 1) => ({ product_id: prod, variant_id: variante, name: nombre, size, color, unit_price: precio, qty, image_url: null, source: 'suelto' });
  const curvaCampera = [
    { product_id: CAMPERA, variant_id: V_CAMPERA_S, name: 'Campera rompeviento', size: 'S', color: 'Verde', unit_price: 33000, qty: 1, image_url: null, source: 'curva', curves: 1 },
    { product_id: CAMPERA, variant_id: V_CAMPERA_M, name: 'Campera rompeviento', size: 'M', color: 'Verde', unit_price: 33000, qty: 1, image_url: null, source: 'curva', curves: 1 },
  ];
  const packGorra = [{ product_id: GORRA, variant_id: V_GORRA, name: 'Gorra trucker', size: 'Único', color: 'Negro', unit_price: 5000, qty: 6, image_url: null, source: 'pack', packId: 'pack-gorras-6', packs: 1, packLabel: 'Pack x6' }];
  const carritoM = [sueltoM(REMERA, V_REMERA, 'Remera lisa', 12000, 'Único', 'Negro'), sueltoM(SHORT, V_SHORT_AZUL_M, 'Short deportivo', 9000, 'M', 'Azul'), ...curvaCampera, ...packGorra];
  const noSueltas = (p) => JSON.stringify((p.items ?? []).filter((l) => l.source !== 'suelto'));
  if (corre('W')) {
    const comboM = combo({ channel: 'both', benefit_value: 18000 });
    const sin = await caso('W0-sin-combos', { d: { combos: [], tienda: MAYORISTA }, carrito: carritoM });
    const con = await caso('W1-mayorista', {
      d: { combos: [comboM], tienda: MAYORISTA }, carrito: carritoM, vista: 'celular', captura: true,
      enCarrito: async (page) => check('[W1] carrito mayorista: nota sólo en las dos líneas sueltas y «Combos −$3.000»', (await notas(page)).length === 2 && /−\$\s?3\.000/.test(await ahorro(page)), `${(await notas(page)).length} notas · ${await ahorro(page)}`),
    });
    const c = contrato(con, { comboRow: comboM });
    check('[W1] mayorista: el combo toma la compra suelta ($21.000 → $18.000), un solo precio (price = price_card)', c.ok && c.deCombo.length === 2 && c.deCombo.every((l) => l.price === l.price_card) && c.deCombo.reduce((s, l) => s + l.price * l.quantity, 0) === 18000 && con.total === sin.total - 3000, c.detalle);
    check('[W1] curvas y packs viajan EXACTAMENTE igual que sin combos (source, curves, pack_id, precios)', noSueltas(con) === noSueltas(sin) && (con.items ?? []).filter((l) => l.source === 'curva').length === 2 && (con.items ?? []).filter((l) => l.source === 'pack').length === 1, noSueltas(con).slice(0, 260));
    check('[W1] el desglose cierra', desgloseCierra(con).ok, desgloseCierra(con).detalle);
    // Un combo cuyos grupos coinciden con las categorías de la curva y del pack: no entran.
    const comboCurva = combo({ channel: 'both', benefit_value: 1000, groups: [{ id: 'g1', label: 'Campera', qty: 1, items: [{ type: 'category', id: 'Camperas' }] }, { id: 'g2', label: 'Gorra', qty: 1, items: [{ type: 'category', id: 'Accesorios' }] }] });
    const curva = await caso('W2-curva-y-pack', {
      d: { combos: [comboCurva], tienda: MAYORISTA }, carrito: carritoM,
      enCarrito: async (page) => check('[W2] carrito: ni nota ni ahorro sobre curvas y packs', (await notas(page)).length === 0 && (await aLaVista(page.locator('[data-combo-savings]'))).length === 0),
    });
    check('[W2] curvas y packs no entran en combos: pedido idéntico al de sin combos', JSON.stringify(curva.items) === JSON.stringify(sin.items) && curva.total === sin.total && sinCamposDeCombo(curva), res(curva));
    const soloMinorista = await caso('W3-combo-minorista', { d: { combos: [combo({ benefit_value: 18000 })], tienda: MAYORISTA }, carrito: carritoM });
    check('[W3] un combo del canal minorista no vale en la tienda mayorista', JSON.stringify(soloMinorista.items) === JSON.stringify(sin.items) && sinCamposDeCombo(soloMinorista), res(soloMinorista));
  }

  // ── X · convivencia con otras promociones ───────────────────────────────────
  const PROMO = {
    id: 'aaaaaaaa-0000-4000-8000-0000000000a1', company_id: COMPANY, name: '20% en remeras', description: null, promo_type: 'automatic', min_quantity: null, quantity_message: null,
    discount_type: 'percentage', discount_value_minorista: 20, discount_value_mayorista: 0, channel: 'both', scope: 'categories', starts_at: null, ends_at: null,
    stackable_with_coupons: true, min_purchase_amount: null, max_discount_amount: null, badge_text: null, badge_color: null, show_countdown: false, banner_image_url: null, is_active: true,
    ecommerce_promotion_items: [{ item_type: 'category', item_id: 'Remeras' }],
  };
  // La remera como la deja la ficha con la promo automática del 20 %.
  const remeraPromo = { ...linea.remera(1), unit_price: 16000, unit_price_cash: 14400, promo_id: PROMO.id, promo_name: PROMO.name, unit_price_original: 20000, unit_price_cash_original: 18000, promo_stackable: true };
  if (corre('X1')) {
    const d = { s: MP, tablas: { ecommerce_promotions: [PROMO] } };
    const t = await caso('X1-contado', {
      d, carrito: [remeraPromo, linea.short(1)], captura: true,
      enCarrito: async (page) => check('[X1] carrito: el ahorro del combo se anuncia sólo para tarjeta', /Combos \(con tarjeta\) −\$\s?1\.000/.test(await ahorro(page)), await ahorro(page)),
    });
    const tarjeta = await caso('X1-tarjeta', { d, carrito: [remeraPromo, linea.short(1)], metodo: 'tarjeta' });
    check('[X1] combo NO acumulable + promo automática, de contado: gana la promo ($27.900 < $30.000), sin combo y con su promotion_id', sinCamposDeCombo(t) && t.total === 27900 && t.items?.find((l) => l.variant_id === V_REMERA)?.promotion_id === PROMO.id, res(t));
    const ct = contrato(tarjeta);
    const rem = tarjeta.items?.find((l) => l.variant_id === V_REMERA) ?? {};
    check('[X1] con tarjeta gana el combo ($31.000 → $30.000): sobre el precio de lista y sin la promo en esa línea', ct.ok && ct.deCombo.length === 2 && tarjeta.total === 30000 && rem.price_original === 20000 && !('promotion_id' in rem), ct.detalle);
    check('[X1] el desglose cierra en los dos medios', desgloseCierra(t).ok && desgloseCierra(tarjeta).ok, `${desgloseCierra(t).detalle} ${desgloseCierra(tarjeta).detalle}`);
  }
  if (corre('X2')) {
    const acumulable = [combo({ benefit_type: 'percent', benefit_value: 10, stackable_with_promotions: true })];
    const p = await caso('X2', { d: { combos: acumulable, tablas: { ecommerce_promotions: [PROMO] } }, carrito: [remeraPromo, linea.short(1)], captura: true });
    const c = contrato(p, { comboRow: acumulable[0] });
    const rem = p.items?.find((l) => l.variant_id === V_REMERA) ?? {};
    check('[X2] combo ACUMULABLE + promo automática: 10 % sobre el precio ya rebajado ($27.900 → $25.110), conserva la promo', c.ok && c.deCombo.length === 2 && p.total === 25110 && rem.promotion_id === PROMO.id && rem.price_original === 14400 && rem.price === 12960, c.detalle);
    check('[X2] el desglose cierra', desgloseCierra(p).ok, desgloseCierra(p).detalle);
  }
  if (corre('X3')) {
    const p = await caso('X3', {
      carrito: [linea.remera(1), linea.short(1)], cupon: { code: 'PROMO10', pct: 10 }, captura: true,
      enCheckout: async (page) => check('[X3] checkout: combo y cupón a la vez', /Combos\s*-\$\s?1\.500/.test(await ahorro(page)) && (await page.getByText(/PROMO10/).count()) > 0, await ahorro(page)),
    });
    const c = contrato(p);
    check('[X3] combo combinable con cupones: el cupón descuenta sobre el precio del combo ($30.000 → $27.000)', c.ok && c.deCombo.length === 2 && p.total === 27000 && p.price_breakdown?.coupon_discount === 3000, `${c.detalle} · cupón ${p.price_breakdown?.coupon_discount}`);
    check('[X3] el desglose cierra', desgloseCierra(p).ok, desgloseCierra(p).detalle);
  }
  if (corre('X4')) {
    const p = await caso('X4', {
      d: { combos: [combo({ stackable_with_coupons: false })] }, carrito: [linea.remera(1), linea.short(1)], cupon: { code: 'PROMO10', pct: 10 }, captura: true,
      enCheckout: async (page) => check('[X4] checkout: avisa que no se combina con cupones', (await page.getByText('No se puede combinar con cupones').count()) > 0),
    });
    const c = contrato(p, { comboRow: combo({ stackable_with_coupons: false }) });
    check('[X4] combo NO combinable con cupones: el cupón no descuenta ni viaja', c.ok && c.deCombo.length === 2 && p.total === 30000 && p.price_breakdown?.coupon_discount === 0 && !p.coupon_code && !p.coupon, `${c.detalle} · cupón ${JSON.stringify(p.coupon ?? p.coupon_code ?? null)}`);
  }
  if (corre('X5')) {
    const QTY = { ...PROMO, id: 'aaaaaaaa-0000-4000-8000-0000000000a2', name: '10% llevando 2 remeras', promo_type: 'quantity', min_quantity: 2, discount_value_minorista: 10 };
    const d = { s: MP, tablas: { ecommerce_promotions: [QTY] } };
    const t = await caso('X5-contado', { d, carrito: [linea.remera(2), linea.short(1)], captura: true });
    const tarjeta = await caso('X5-tarjeta', { d, carrito: [linea.remera(2), linea.short(1)], metodo: 'tarjeta' });
    check('[X5] promo por cantidad + combo no acumulable, de contado: conviene la promo (2 × $16.200 + $13.500), sin combo', sinCamposDeCombo(t) && t.total === 45900, res(t));
    const ct = contrato(tarjeta, { unidades: { [V_REMERA]: 2, [V_SHORT_AZUL_M]: 1 } });
    check('[X5] con tarjeta: el combo se aplica después de la promo por cantidad, un juego a $30.000 y la otra remera con su promo', ct.ok && ct.juegos.size === 1 && [...ct.juegos.values()][0].total === 30000 && tarjeta.total === 48000, ct.detalle);
    check('[X5] el desglose cierra en los dos medios', desgloseCierra(t).ok && desgloseCierra(tarjeta).ok, `${desgloseCierra(t).detalle} ${desgloseCierra(tarjeta).detalle}`);
  }
  if (corre('X6')) {
    const deOutfit = { ...linea.remera(1), outfit_id: 'bbbbbbbb-0000-4000-8000-0000000000b1', unit_price: 17000, unit_price_cash: 15300, unit_price_original: 20000 };
    const sin = await caso('X6-sin-combos', { d: { combos: [] }, carrito: [deOutfit, linea.short(1)] });
    const con = await caso('X6-outfit', { carrito: [deOutfit, linea.short(1)] });
    check('[X6] una prenda que viene de un outfit no entra en combos: pedido idéntico al de sin combos', JSON.stringify(con.items) === JSON.stringify(sin.items) && con.total === sin.total && sinCamposDeCombo(con), res(con));
  }
  if (corre('X7')) {
    const escalon = { ...linea.remera(3), source: 'tier', tierGroupId: 'tg-1', tierLabel: 'Lleva 3', unit_price: 17000, unit_price_cash: 15300, unit_price_original: 20000 };
    const sin = await caso('X7-sin-combos', { d: { combos: [] }, carrito: [escalon, linea.short(1)] });
    const con = await caso('X7-lleva-n', { carrito: [escalon, linea.short(1)], captura: true });
    check('[X7] un escalón «Lleva N» no entra en combos: pedido idéntico al de sin combos', JSON.stringify(con.items) === JSON.stringify(sin.items) && con.total === sin.total && sinCamposDeCombo(con), res(con));
  }
  if (corre('X8')) {
    const B = '0c0c0c0c-0000-4000-8000-000000000002';
    const accesorios = combo({
      id: B, name: '2 accesorios 20% OFF', slug: 'dos-accesorios', stackable_with_promotions: true, benefit_type: 'percent', benefit_value: 20,
      groups: [{ id: 'a', label: 'Accesorio', qty: 2, items: [{ type: 'category', id: 'Accesorios' }] }],
    });
    const p = await caso('X8', {
      d: { combos: [combo(), accesorios] }, carrito: [linea.remera(1), linea.short(1), linea.gorra(2)], vista: 'celular', captura: true,
      enCarrito: async (page) => check('[X8] carrito: tres líneas con su combo', (await notas(page)).length === 3, (await notas(page)).join(' | ')),
    });
    const a = contrato({ items: (p.items ?? []).filter((l) => l.combo_id !== B) });
    const b = contrato({ items: (p.items ?? []).filter((l) => l.combo_id === B) }, { comboRow: accesorios });
    check('[X8] dos combos a la vez (uno acumulable y otro no): cada unidad en uno solo', a.ok && b.ok && a.deCombo.length === 2 && b.deCombo.length === 1 && b.deCombo[0].quantity === 2 && p.total === 30000 + 14400 && p.price_breakdown?.combos?.length === 2, `${a.detalle} || ${b.detalle}`);
    check('[X8] el desglose cierra', desgloseCierra(p).ok, desgloseCierra(p).detalle);
  }
} catch (e) {
  // Sin esto, un error a mitad de camino terminaba en «N/N OK» con salida 0 (cerrar() sale con el resultado).
  check('el arnés corre todos los casos sin errores', false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await cerrar(browser, OUT);
}
