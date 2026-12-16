#!/usr/bin/env node
/**
 * COMBOS de productos en el navegador, con Supabase simulado (sin red real).
 *
 *   # vite local (desde la raíz del repo):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5251 --strictPort
 *   # pruebas (PW_DIR=<carpeta con node_modules/playwright>):
 *   BASE=http://127.0.0.1:5251 OUT=<carpeta de capturas> node e2e/combos/combos.mjs
 *
 * Classic, en escritorio y celular:
 *  C1 el combo es una fila de «Elegí cómo comprar» y se arma en un panel, sin salir de la ficha;
 *  C2 con la remera en el carrito aparece la sugerencia (cuánto se paga de más y cuánto
 *     se ahorra); «Agregar» abre el panel encima del carrito,
 *     el talle sin stock no se puede elegir, y al sumar el short el descuento se
 *     aplica solo («Combo: …» en cada línea y renglón «Combos»);
 *  C3 al quitar el short el descuento se va y la sugerencia vuelve;
 *  C4 /combo/<slug> arma el combo y lo suma entero;
 *  C5 el servidor rechaza con PC_COMBO_INVALIDO: aviso, sin perder los datos;
 *  C6 el pedido sale con combo_id, combo_group y combo_sets, y el desglose cierra.
 * C7 combo de cinco grupos con imagen del ERP: sigue en la ficha, su página muestra
 *    los cinco casilleros, la estimación antes de elegir y la portada cargada.
 * Sin combos (lista vacía y tabla inexistente): nada de combos a la vista y el
 * pedido sale sin ningún campo de combo.
 * Plantillas (Atelier, Atelier 2, Distrito, Momentum), en celular: el combo en
 * «Elegí cómo comprar» con su panel, sugerencia en el carrito, panel y descuento aplicado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { cerrarImagenes, imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5251';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/combos-e2e'));
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null;
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const ORDER_ID = '99999999-9999-4999-8999-999999999999';
const COMBO_ID = 'cccccccc-0000-4000-8000-000000000001';
const REMERA = '11111111-1111-4111-8111-111111111111';
const SHORT = '11111111-1111-4111-8111-222222222222';
const V_REMERA = '22222222-2222-4222-8222-000000000001';
const V_SHORT_AZUL_M = '22222222-2222-4222-8222-000000000002';
const V_SHORT_AZUL_L = '22222222-2222-4222-8222-000000000003';
const V_SHORT_ROJO_M = '22222222-2222-4222-8222-000000000004';
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const K_CART = 'procurva_storefront_cart_v1';

const imagenes = { 'remera.jpg': await imagen(800, 1000, 'Remera'), 'short.jpg': await imagen(800, 1000, 'Short', 20) };
const base = {
  company_id: COMPANY, description: 'Producto sintético para pruebas.', status: 'Activo', compare_at_price: null, product_media: [],
  catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00', is_featured: true, is_new_arrival: true, track_stock: true,
};
const remera = {
  ...base, id: REMERA, name: 'Remera lisa', retail_price: 20000, retail_price_transfer: 18000, retail_price_card: 20000,
  image_url: `${MOCK_URL}/img/remera.jpg`, images: [`${MOCK_URL}/img/remera.jpg`], categories: ['Remeras'],
  product_variants: [{ id: V_REMERA, company_id: COMPANY, size: 'Único', color: 'Negro', stock: 5, price: null, sku: null, image_url: null }],
};
const short = {
  ...base, id: SHORT, name: 'Short deportivo', retail_price: 15000, retail_price_transfer: 13500, retail_price_card: 15000,
  image_url: `${MOCK_URL}/img/short.jpg`, images: [`${MOCK_URL}/img/short.jpg`], categories: ['Shorts'],
  product_variants: [
    { id: V_SHORT_AZUL_M, company_id: COMPANY, size: 'M', color: 'Azul', stock: 3, price: null, sku: null, image_url: null },
    { id: V_SHORT_AZUL_L, company_id: COMPANY, size: 'L', color: 'Azul', stock: 0, price: null, sku: null, image_url: null },
    { id: V_SHORT_ROJO_M, company_id: COMPANY, size: 'M', color: 'Rojo', stock: 2, price: null, sku: null, image_url: null },
  ],
};
const combo = {
  id: COMBO_ID, company_id: COMPANY, name: 'Remera + short', slug: 'remera-short', description: 'Armá tu conjunto.', badge_text: null, image_url: null,
  groups: [
    { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
  ],
  benefit_type: 'price', benefit_value: 30000, benefit_target: 'all', benefit_group_id: null, channel: 'retail', payment_methods: null,
  stackable_with_promotions: false, stackable_with_coupons: true, starts_at: null, ends_at: null, is_active: true, apply_in_store: true, apply_in_pos: true, revision: 1,
};

/** Línea guardada de la remera, como la deja la ficha. */
const lineaRemera = {
  product_id: REMERA, variant_id: V_REMERA, name: remera.name, categories: ['Remeras'], size: 'Único', color: 'Negro',
  unit_price: 20000, unit_price_cash: 18000, qty: 1, image_url: remera.image_url,
};

function datos({ combos = [combo], sinTabla = false, rpc } = {}) {
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
      slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
      settings: {
        color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false,
        transfer_enabled: true, transfer_account: ACCOUNT, whatsapp: '5493415550000',
      },
    },
    tablas: { products: [remera, short], ecommerce_combos: combos, catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
    tablasInexistentes: sinTabla ? ['ecommerce_combos'] : [],
    envios: [RETIRO],
    imagenes,
    rpc: { create_catalog_order_dedup: rpc ?? ORDER_ID },
  };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const quieto = async (page, ms = 500) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
};
const texto = (loc) => loc.first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const pesos = (t) => Number((t.match(/\$\s?([\d.]+)/)?.[1] ?? '').replace(/\./g, ''));

/** Completa el selector de un grupo dentro de `scope`: color y, si hace falta, talle. */
async function elegir(scope, { color, size }) {
  const picker = scope.locator('[data-combo-picker]').first();
  await picker.waitFor({ timeout: 10000 });
  // Una tarjeta por color («Short - Azul»): el color se elige tocando su tarjeta.
  if (color) {
    const card = picker.locator(`[data-combo-card$="::${color}"]`);
    if (await card.count()) await card.first().click();
    else await picker.getByRole('group', { name: 'Color' }).getByRole('button', { name: color, exact: true }).click();
  }
  if (size) await picker.getByRole('group', { name: 'Talle' }).getByRole('button', { name: size, exact: true }).click();
  return picker;
}

async function completarYConfirmar(page) {
  await page.fill('input[name="name"]', 'Ana Prueba');
  await page.fill('input[name="tel"]', '3415550000');
  await page.fill('input[name="email"]', 'ana@example.com');
  const retiro = page.getByText('Retiro en el local').first();
  if (await retiro.count()) await retiro.click().catch(() => {});
  await page.locator('input[name="metodo-pago"][value="transferencia"]').check({ force: true }).catch(() => {});
  await page.waitForTimeout(300);
}
const confirmar = (page) => page.getByRole('button', { name: /confirmar pedido/i }).last().click();

const browser = await chromium.launch();
try {
  // ── Classic: recorrido completo ─────────────────────────────────────────────
  for (const [vista, opts] of Object.entries(VIEWPORTS)) {
    if (SOLO && !SOLO.test(`classic-${vista}`)) continue;
    const tag = `[classic · ${vista}]`;
    const pedidos = [];
    let rechazar = true;
    const ctx = await browser.newContext(opts);
    const log = await installMock(
      ctx,
      datos({
        rpc: (body) => {
          pedidos.push(body?.p_order);
          if (rechazar) {
            rechazar = false;
            return { status: 400, error: { code: 'P0001', message: 'PC_COMBO_INVALIDO', details: 'PC_COMBO_PRECIO', hint: 'El combo cambió.' } };
          }
          return ORDER_ID;
        },
      }),
      { base: BASE },
    );
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (err) => errores.push(err.message));

    // C1 · ficha: el combo es una opción de «Elegí cómo comprar» y se arma en un panel
    await page.goto(`${BASE}/producto/${REMERA}`);
    await quieto(page);
    const fila = page.locator('[data-combo-hint="remera-short"]');
    const filaTxt = await texto(fila);
    check(`${tag} C1 «Elegí cómo comprar» con la unidad y el combo`, (await page.locator('[data-purchase-options] [data-option="u1"] input:checked').count()) === 1 && /remera/i.test(filaTxt) && /short/i.test(filaTxt) && /\$\s?30\.000/.test(filaTxt), filaTxt);
    check(`${tag} C1 la fila del combo abre un panel (no enlaza)`, (await fila.first().getAttribute('aria-haspopup')) === 'dialog' && (await fila.first().getAttribute('href')) === null);
    const alto = await fila.first().boundingBox().then((b) => b?.height ?? 0).catch(() => 0);
    check(`${tag} C1 fila táctil (≥ 44 px)`, alto >= 44, `${Math.round(alto)} px`);
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-1-ficha.png`) });
    await fila.first().click();
    const panelFicha = page.locator('[data-combo-sheet] [role="dialog"]');
    await panelFicha.waitFor({ timeout: 10000 }).catch(() => {});
    check(`${tag} C1 panel abierto sin salir de la ficha`, (await panelFicha.count()) === 1 && page.url().endsWith(`/producto/${REMERA}`), page.url());
    await elegir(panelFicha, { color: 'Azul' });
    await page.waitForTimeout(300);
    const totalPanel = await texto(panelFicha.locator('[data-combo-total]'));
    check(`${tag} C1 el panel muestra el total del combo y el ahorro`, /\$\s?30\.000/.test(totalPanel) && /Ahorrás \$\s?1\.500/.test(totalPanel), totalPanel);
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-1b-panel.png`) });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check(`${tag} C1 Escape cierra el panel`, (await page.locator('[data-combo-sheet]').count()) === 0);

    // C2 · sugerencia en el carrito y selector
    await page.getByRole('button', { name: /agregar al carrito/i }).first().click();
    const drawer = page.getByRole('dialog', { name: 'Carrito' });
    const sug = drawer.locator('[data-combo-suggestion="remera-short"]');
    await sug.waitFor({ timeout: 10000 }).catch(() => {});
    const sugTxt = await texto(sug);
    check(`${tag} C2 sugerencia en el carrito`, /Sumá un short y pagá \$\s?30\.000 por el combo/.test(sugTxt), sugTxt);
    // $30.000 del combo − $18.000 de la remera (contado) = $12.000 más; sin combo serían $13.500.
    check(`${tag} C2 cuánto se paga de más y cuánto se ahorra`, /Pagás \$\s?12\.000 más/.test(sugTxt) && /Ahorrás \$\s?1\.500/.test(sugTxt), sugTxt);
    check(`${tag} C2 sin descuento todavía`, (await drawer.locator('[data-combo-savings]').count()) === 0 && (await drawer.locator('[data-combo-note]').count()) === 0);
    const antes = pesos(await texto(drawer.getByText('Subtotal').locator('..')));
    const btnAgregar = sug.getByRole('button', { name: 'Agregar' });
    const bb = await btnAgregar.boundingBox();
    check(`${tag} C2 botón «Agregar» táctil (≥ 44 px)`, (bb?.height ?? 0) >= 44, `${Math.round(bb?.height ?? 0)} px`);
    await btnAgregar.click();
    // El panel se abre encima del carrito, que sigue abierto debajo.
    const panel = page.locator('[data-combo-sheet] [role="dialog"]');
    const picker = panel.locator('[data-combo-picker]');
    await picker.locator('[data-combo-card]').first().waitFor({ timeout: 10000 });
    const sumar = panel.locator('footer button');
    check(`${tag} C2 sin color no se puede sumar`, (await sumar.isDisabled()) && /Elegí/i.test(await texto(sumar)), await texto(sumar));
    await elegir(panel, { color: 'Azul' });
    const talles = picker.getByRole('group', { name: 'Talle' });
    check(`${tag} C2 el talle sin stock no se puede elegir`, await talles.getByRole('button', { name: 'L', exact: true }).isDisabled());
    // Del azul sólo queda el M: queda elegido solo.
    check(`${tag} C2 el único talle con stock queda elegido`, (await talles.getByRole('button', { name: 'M', exact: true }).getAttribute('aria-pressed')) === 'true');
    await panel.locator('[data-combo-total]', { hasText: 'Pagás de más' }).waitFor({ timeout: 5000 }).catch(() => {});
    const pagas = await texto(panel.locator('[data-combo-total]'));
    check(`${tag} C2 el panel dice cuánto se paga de más`, /Pagás de más \$\s?12\.000/.test(pagas) && /Ahorrás \$\s?1\.500/.test(pagas), pagas);
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-2-selector.png`) });
    await panel.getByRole('button', { name: 'Sumar al carrito' }).click();
    await page.waitForTimeout(500);
    check(`${tag} C2 se cierra el panel y el carrito sigue abierto`, (await page.locator('[data-combo-sheet]').count()) === 0 && (await drawer.isVisible()));
    const notas = await drawer.locator('[data-combo-note]').allInnerTexts();
    check(`${tag} C2 «Combo: Remera + short» en las dos líneas`, notas.length === 2 && notas.every((n) => n.trim() === 'Combo: Remera + short'), notas.join(' | '));
    const ahorro = await texto(drawer.locator('[data-combo-savings]'));
    // $18.000 + $13.500 de contado pasan a $30.000: se informa el ahorro que vale con cualquier medio.
    check(`${tag} C2 renglón «Combos» con el descuento`, /^Combos −\$\s?1\.500$/.test(ahorro), ahorro);
    const despues = pesos(await texto(drawer.getByText('Subtotal').locator('..')));
    check(`${tag} C2 el subtotal es el precio del combo`, despues === 30000, `antes ${antes} · después ${despues}`);
    check(`${tag} C2 combo completo: ya no se sugiere`, (await drawer.locator('[data-combo-suggestion]').count()) === 0);
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-3-aplicado.png`) });

    // C3 · se quita solo
    await drawer.getByRole('button', { name: 'Eliminar' }).nth(1).click();
    await page.waitForTimeout(400);
    check(
      `${tag} C3 al quitar el short el descuento se va y la sugerencia vuelve`,
      (await drawer.locator('[data-combo-savings]').count()) === 0 && (await drawer.locator('[data-combo-note]').count()) === 0 && (await drawer.locator('[data-combo-suggestion]').count()) === 1,
    );

    // C4 · página del combo
    await page.goto(`${BASE}/combo/remera-short`);
    await quieto(page);
    const h1 = await texto(page.locator('h1'));
    check(`${tag} C4 título de la página del combo`, /^Remera \+ short por \$\s?30\.000$/.test(h1), h1);
    // Un botón a la vista: en el resumen lateral (escritorio) o en la barra fija (celular).
    const cta = page.locator('[data-combo-cta]:visible');
    check(`${tag} C4 un solo botón a la vista, siempre accesible`, (await cta.count()) === 1 && (await cta.boundingBox().then((b) => !!b && b.y + b.height <= opts.viewport.height + 1 || vista === 'escritorio').catch(() => false)));
    check(`${tag} C4 no se suma hasta elegir cada prenda`, await cta.isDisabled(), await texto(cta));
    const estimado = await texto(page.locator('[data-combo-total]:visible'));
    check(`${tag} C4 antes de elegir ya se ve el precio (combo a precio fijo: sin «desde»)`, /\$\s?30\.000/.test(estimado) && !/desde/i.test(estimado), estimado);
    await elegir(page.locator('[data-combo-slot="g2#0"]'), { color: 'Rojo' });
    await page.waitForTimeout(300);
    const total = await texto(page.locator('[data-combo-total]:visible'));
    // $18.000 + $13.500 de contado = $31.500 → $30.000: ahorro real de $1.500.
    check(`${tag} C4 total del combo con precio original y ahorro real`, /\$\s?31\.500/.test(total) && /\$\s?30\.000/.test(total) && /Ahorrás \$\s?1\.500/.test(total), total);
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-4-pagina.png`), fullPage: true });
    await cta.click();
    await page.waitForTimeout(600);
    const carrito = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);
    const resumen = carrito.map((i) => `${i.name} ${i.color}/${i.size} ×${i.qty}`).join(' · ');
    check(
      `${tag} C4 el combo entra entero al carrito (2 remeras, 1 short) sin guardar precios de combo`,
      carrito.length === 2 && carrito.find((i) => i.variant_id === V_REMERA)?.qty === 2 && carrito.find((i) => i.variant_id === V_SHORT_ROJO_M)?.qty === 1 && carrito.every((i) => !('combo' in i) && (i.unit_price === 20000 || i.unit_price === 15000)),
      resumen,
    );
    await page.goto(`${BASE}/combo/no-existe`);
    await quieto(page);
    check(`${tag} C4 combo inexistente: estado vacío`, /Este combo ya no está disponible/i.test(await texto(page.locator('h1'))));

    // C5 · rechazo del servidor
    await page.goto(`${BASE}/checkout`);
    await quieto(page, 800);
    await completarYConfirmar(page);
    check(`${tag} C5 resumen del checkout con «Combos»`, /Combos\s*-\$\s?1\.500/.test(await texto(page.locator('[data-combo-savings]'))), await texto(page.locator('[data-combo-savings]')));
    await confirmar(page);
    await page.getByText('El combo de tu carrito cambió').first().waitFor({ timeout: 10000 }).catch(() => {});
    const aviso = (await page.getByText('El combo de tu carrito cambió. Actualizamos los precios: revisá el total antes de confirmar.').count()) > 0;
    check(`${tag} C5 rechazo PC_COMBO_INVALIDO: aviso al cliente`, aviso);
    const form = await page.evaluate(() => ({ n: document.querySelector('input[name="name"]')?.value, t: document.querySelector('input[name="tel"]')?.value, e: document.querySelector('input[name="email"]')?.value }));
    check(`${tag} C5 no se pierden los datos ni se sale del checkout`, form.n === 'Ana Prueba' && form.t === '3415550000' && form.e === 'ana@example.com' && page.url().endsWith('/checkout'));
    await page.screenshot({ path: path.join(OUT, `classic-${vista}-5-rechazo.png`), fullPage: true });

    // C6 · pedido
    await confirmar(page);
    await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
    check(`${tag} C6 el pedido se confirma al reintentar`, page.url().includes('/checkout/success'), page.url());
    const p = pedidos[pedidos.length - 1] ?? {};
    const items = p.items ?? [];
    const deCombo = items.filter((l) => l.combo_id === COMBO_ID);
    const comunes = items.filter((l) => !('combo_id' in l));
    check(
      `${tag} C6 líneas de combo con combo_id, combo_group y combo_sets (Σq = quantity)`,
      deCombo.length === 2 &&
        deCombo.every((l) => ['g1', 'g2'].includes(l.combo_group) && Array.isArray(l.combo_sets) && l.combo_sets.reduce((s, x) => s + x.q, 0) === l.quantity && l.source === 'suelto' && Number.isInteger(l.price) && l.price_original > 0),
      JSON.stringify(deCombo.map((l) => ({ g: l.combo_group, s: l.combo_sets, q: l.quantity, p: l.price, o: l.price_original }))),
    );
    check(`${tag} C6 el juego cobra el precio del combo`, deCombo.reduce((s, l) => s + l.price * l.quantity, 0) === 30000);
    check(
      `${tag} C6 la remera suelta va como línea común de la misma variante`,
      comunes.length === 1 && comunes[0].variant_id === V_REMERA && comunes[0].quantity === 1 && comunes[0].price === 18000 && !('combo_sets' in comunes[0]),
      JSON.stringify(comunes),
    );
    const pb = p.price_breakdown ?? {};
    check(
      `${tag} C6 desglose: cierra y trae el combo`,
      pb.list_subtotal - pb.promo_discount - pb.payment_discount - pb.coupon_discount + pb.shipping === pb.total && pb.total === p.total && p.total === 48000 &&
        JSON.stringify(pb.combos) === JSON.stringify([{ combo_id: COMBO_ID, name: 'Remera + short', sets: 1, discount: 1500 }]) && pb.promo_name === 'Remera + short',
      JSON.stringify({ l: pb.list_subtotal, pr: pb.promo_discount, pa: pb.payment_discount, t: pb.total, combos: pb.combos, n: pb.promo_name }),
    );
    check(`${tag} C6 medio de pago del pedido`, p.payment_method === 'Transferencia', p.payment_method);
    check(`${tag} dos intentos de pedido (rechazo y confirmación)`, pedidos.length === 2, String(pedidos.length));
    check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 300));
    check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
    await ctx.close();
  }

  // ── C7 · combo de cinco grupos con imagen del ERP ───────────────────────────
  // Más de cuatro grupos: no desaparece de la ficha ni de su página, la estimación
  // sale antes de elegir y el precio es el del motor. La portada es la imagen que
  // el comercio cargó en el ERP (image_url).
  for (const [vista, opts] of Object.entries(VIEWPORTS)) {
    if (SOLO && !SOLO.test(`cinco-${vista}`)) continue;
    const tag = `[cinco grupos · ${vista}]`;
    const cinco = {
      ...combo, id: 'cccccccc-0000-4000-8000-000000000005', name: 'Equipo completo', slug: 'equipo-completo', image_url: `${MOCK_URL}/img/combo.jpg`,
      groups: [
        // El quinto grupo pide elegir color: su estimación no puede salir de una elección automática.
        { id: 'r1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
        { id: 'r2', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
        { id: 'r3', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
        { id: 's1', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
        { id: 's2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
      ],
      benefit_value: 80000,
    };
    const ctx = await browser.newContext(opts);
    const base5 = datos({ combos: [cinco] });
    const log = await installMock(ctx, { ...base5, imagenes: { ...imagenes, 'combo.jpg': await imagen(1200, 900, 'Combo', 200) } }, { base: BASE });
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (err) => errores.push(err.message));

    await page.goto(`${BASE}/producto/${REMERA}`);
    await quieto(page);
    const fila = page.locator('[data-combo-hint="equipo-completo"]');
    const filaTxt = await texto(fila);
    check(`${tag} C7 el combo de 5 grupos sigue en «Elegí cómo comprar»`, (await fila.count()) >= 1 && /\$\s?80\.000/.test(filaTxt), filaTxt);

    await page.goto(`${BASE}/combo/equipo-completo`);
    await quieto(page, 800);
    check(`${tag} C7 la página muestra los cinco casilleros`, (await page.locator('[data-combo-slot]').count()) === 5, String(await page.locator('[data-combo-slot]').count()));
    const estimado = await texto(page.locator('[data-combo-total]:visible'));
    // 3 remeras ($18.000) + 2 shorts ($13.500) de contado = $81.000 → $80.000.
    check(`${tag} C7 antes de elegir ya se ve el precio del motor`, /\$\s?80\.000/.test(estimado) && /Ahorrás \$\s?1\.000/.test(estimado), estimado);
    const portada = await page.locator('[data-combo-page] section img').first().getAttribute('src').catch(() => '');
    check(`${tag} C7 la portada es la imagen cargada en el ERP`, /combo\.jpg/.test(portada ?? ''), portada ?? '');
    for (const slot of ['s1#0', 's2#0']) await elegir(page.locator(`[data-combo-slot="${slot}"]`), { color: slot === 's1#0' ? 'Azul' : 'Rojo' });
    await page.waitForTimeout(400);
    const cta = page.locator('[data-combo-cta]:visible');
    check(`${tag} C7 con todo elegido se puede sumar`, !(await cta.isDisabled()), await texto(cta));
    const total = await texto(page.locator('[data-combo-total]:visible'));
    check(`${tag} C7 total final del combo`, /\$\s?81\.000/.test(total) && /\$\s?80\.000/.test(total) && /Ahorrás \$\s?1\.000/.test(total), total);
    await page.screenshot({ path: path.join(OUT, `cinco-${vista}-pagina.png`), fullPage: true });
    check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 300));
    check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
    await ctx.close();
  }

  // ── Sin combos: nada cambia ─────────────────────────────────────────────────
  for (const [id, extra] of [['sin-combos', { combos: [] }], ['sin-tabla', { sinTabla: true }]]) {
    if (SOLO && !SOLO.test(id)) continue;
    const tag = `[${id} · celular]`;
    const pedidos = [];
    const ctx = await browser.newContext(VIEWPORTS.celular);
    const log = await installMock(ctx, datos({ ...extra, rpc: (body) => (pedidos.push(body?.p_order), ORDER_ID) }), { base: BASE });
    const page = await ctx.newPage();
    const errores = [];
    const consola = [];
    page.on('pageerror', (err) => errores.push(err.message));
    page.on('console', (m) => m.type() === 'error' && /combo/i.test(m.text()) && consola.push(m.text()));
    await page.goto(`${BASE}/producto/${REMERA}`);
    await quieto(page);
    check(`${tag} ficha sin cartel de combo`, (await page.locator('[data-combo-hint]').count()) === 0);
    await page.getByRole('button', { name: /agregar al carrito/i }).first().click();
    await page.waitForTimeout(500);
    check(`${tag} carrito sin sugerencias ni renglón de combos`, (await page.locator('[data-combo-suggestion], [data-combo-savings], [data-combo-note]').count()) === 0);
    await page.goto(`${BASE}/checkout`);
    await quieto(page, 800);
    await completarYConfirmar(page);
    await confirmar(page);
    await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
    const p = pedidos[0] ?? {};
    check(
      `${tag} el pedido sale igual que siempre (sin campos de combo)`,
      page.url().includes('/checkout/success') &&
        JSON.stringify(p.items) === JSON.stringify([{ name: 'Remera lisa', product_id: REMERA, variant_id: V_REMERA, image_url: remera.image_url, size: 'Único', color: 'Negro', quantity: 1, price: 18000, price_card: 20000, source: 'suelto' }]) &&
        !('combos' in (p.price_breakdown ?? {})) && p.price_breakdown?.promo_discount === 0 && p.price_breakdown?.payment_discount === 2000 && p.total === 18000,
      JSON.stringify({ items: p.items, pb: p.price_breakdown && { pr: p.price_breakdown.promo_discount, pa: p.price_breakdown.payment_discount, t: p.price_breakdown.total } }),
    );
    check(`${tag} sin errores a la vista ni de página`, errores.length === 0 && consola.length === 0, [...errores, ...consola].join(' | ').slice(0, 300));
    check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
    await ctx.close();
  }

  // ── Plantillas ──────────────────────────────────────────────────────────────
  const PLANTILLAS = {
    atelier: '?pc_dev_tpl=atelier',
    atelier2: '?pc_dev_tpl=atelier&pc_dev_atelier=2',
    distrito: '?pc_dev_tpl=distrito',
    momentum: '?pc_dev_tpl=momentum',
  };
  for (const [tpl, q] of Object.entries(PLANTILLAS)) {
    if (SOLO && !SOLO.test(tpl)) continue;
    const tag = `[${tpl} · celular]`;
    const ctx = await browser.newContext(VIEWPORTS.celular);
    await installMock(ctx, datos(), { base: BASE });
    await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [K_CART, JSON.stringify([lineaRemera])]);
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (err) => errores.push(err.message));

    await page.goto(`${BASE}/producto/${REMERA}${q}`);
    await quieto(page, 800);
    const cartel = page.locator('[data-combo-hint="remera-short"]');
    const cartelTxt = await texto(cartel);
    check(`${tag} el combo es una opción de «Elegí cómo comprar»`, (await page.locator('[data-purchase-options] [data-combo-hint="remera-short"]').count()) === 1 && /short/i.test(cartelTxt) && /\$\s?30\.000/.test(cartelTxt), cartelTxt);
    if (await cartel.count()) {
      await cartel.first().scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: path.join(OUT, `${tpl}-1-ficha.png`) });
      await cartel.first().click();
      const panelFicha = page.locator('[data-combo-sheet] [role="dialog"]');
      await panelFicha.waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} el panel se abre sin salir de la ficha`, (await panelFicha.count()) === 1 && page.url().includes(`/producto/${REMERA}`), page.url());
      await page.screenshot({ path: path.join(OUT, `${tpl}-1b-panel.png`) });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }

    await page.goto(`${BASE}/carrito${q}`);
    await quieto(page, 800);
    const sug = page.locator('[data-combo-suggestion="remera-short"]');
    check(`${tag} sugerencia en el carrito`, /Sumá un short/.test(await texto(sug)), await texto(sug));
    if (await sug.count()) {
      await sug.first().scrollIntoViewIfNeeded().catch(() => {});
      await sug.getByRole('button', { name: 'Agregar' }).click();
      const panel = page.locator('[data-combo-sheet] [role="dialog"]');
      await elegir(panel, { color: 'Azul', size: 'M' });
      await page.screenshot({ path: path.join(OUT, `${tpl}-2-selector.png`) });
      await panel.getByRole('button', { name: 'Sumar al carrito' }).click();
      await page.waitForTimeout(600);
    }
    const notas = await page.locator('[data-combo-note]').allInnerTexts();
    const ahorro = await texto(page.locator('[data-combo-savings]'));
    check(`${tag} descuento aplicado: nota por línea y «Combos −$X»`, notas.length >= 2 && notas.every((n) => /Combo: Remera \+ short/i.test(n)) && /Combos −\$\s?1\.500/i.test(ahorro), `${notas.join(' | ')} · ${ahorro}`);
    check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 300));
    await page.screenshot({ path: path.join(OUT, `${tpl}-3-aplicado.png`), fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  await cerrarImagenes();
}
const malas = results.filter((r) => !r.ok);
console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
process.exit(malas.length ? 1 : 0);
