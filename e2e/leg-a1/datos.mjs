#!/usr/bin/env node
/**
 * LEG A1 · Datos del comprador en el navegador, en el checkout real de Classic.
 *
 *   # vite local con Supabase simulado (desde la raíz del repo):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5241 --strictPort
 *   # pruebas (Playwright de cualquier instalación: PW_DIR=<carpeta con node_modules/playwright>)
 *   BASE=http://127.0.0.1:5241 OUT=<carpeta de capturas> node e2e/leg-a1/datos.mjs
 *
 * En escritorio y celular:
 *  E1 comprador nuevo: casilla desmarcada; compra → nada en localStorage, sí la
 *     copia de la pestaña; volver al checkout en la misma pestaña autocompleta;
 *     pestaña nueva, formulario vacío. El pedido sale con los mismos datos.
 *  E2 «Recordar»: compra → recuerdo con vencimiento; pestaña nueva autocompleta con
 *     la casilla marcada; «Borrar» lo elimina y deja el formulario como estaba.
 *  E3 datos del formato anterior: salen de localStorage; sin compra en curso
 *     comprobable se descartan sin usarse, con compra en curso autocompletan esa
 *     compra. Carrito, cupón y consentimiento intactos.
 *  E4 recuerdo vencido: no autocompleta y se borra al volver; visitar no renueva.
 * Sin red real: Supabase simulado, todo lo externo cortado.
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
const BASE = process.env.BASE || 'http://127.0.0.1:5241';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/leg-a1'));
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const ORDER_ID = '99999999-9999-4999-8999-999999999999';
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const imagenes = { 'prenda.jpg': await imagen(800, 1000, 'Prenda') };
const producto = {
  id: '11111111-1111-4111-8111-111111111111',
  company_id: COMPANY,
  name: 'Remera de prueba',
  description: 'Producto sintético para pruebas.',
  status: 'Activo',
  retail_price: 30000,
  retail_price_transfer: null,
  retail_price_card: null,
  compare_at_price: null,
  image_url: `${MOCK_URL}/img/prenda.jpg`,
  images: [`${MOCK_URL}/img/prenda.jpg`],
  product_media: [],
  categories: ['Remeras'],
  catalog_visible: true,
  created_at: '2026-11-20T12:00:00-03:00',
  is_featured: true,
  is_new_arrival: true,
  track_stock: false,
  product_variants: [{ id: '22222222-2222-4222-8222-222222222222', size: 'Único', color: 'Negro', stock: 0, image_url: null }],
};
const datos = {
  tienda: {
    company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
    slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
    settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false, transfer_enabled: true, transfer_account: ACCOUNT },
  },
  tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
  envios: [RETIRO],
  imagenes,
  rpc: { create_catalog_order_dedup: ORDER_ID },
};

const COMPRADOR = { name: 'Ana Prueba', phone: '3415550000', email: 'ana@example.com' };
const K_ANT = `procurva_checkout_customer:${COMPANY}`;
const K_REC = `pc_datos_comprador:${COMPANY}`;
const K_TAB = `pc_datos_comprador_pestana:${COMPANY}`;
const K_CART = 'procurva_storefront_cart_v1';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function agregarAlCarrito(page) {
  await page.goto(`${BASE}/producto/${producto.id}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.getByRole('button', { name: /agregar/i }).first().click();
  await page.waitForTimeout(500);
}

async function abrirCheckout(page) {
  await page.goto(`${BASE}/checkout`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.locator('[data-recordar-datos]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
}

const casilla = (page) => page.locator('[data-recordar-datos] input[type="checkbox"]');
const valores = (page) =>
  page.evaluate(() => ({
    name: document.querySelector('input[name="name"]')?.value ?? '',
    phone: document.querySelector('input[name="tel"]')?.value ?? '',
    email: document.querySelector('input[name="email"]')?.value ?? '',
  }));
const almacen = (page) =>
  page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));

/** Completa y confirma. Devuelve el cuerpo del pedido enviado a la RPC. */
async function comprar(page, ctx) {
  let cuerpo = null;
  const onReq = (req) => {
    if (req.url().includes('/rpc/create_catalog_order_dedup')) cuerpo = req.postDataJSON();
  };
  ctx.on('request', onReq);
  await page.fill('input[name="name"]', COMPRADOR.name);
  await page.fill('input[name="tel"]', COMPRADOR.phone);
  await page.fill('input[name="email"]', COMPRADOR.email);
  // Retiro en el local (única entrega) y transferencia.
  const opcionRetiro = page.getByText('Retiro en el local').first();
  if (await opcionRetiro.count()) await opcionRetiro.click().catch(() => {});
  const transf = page.locator('input[name="metodo-pago"][value="transferencia"]');
  if (await transf.count()) await transf.check({ force: true }).catch(() => {});
  await page.getByRole('button', { name: /confirmar pedido/i }).last().click();
  await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  ctx.off('request', onReq);
  if (!page.url().includes('/checkout/success')) {
    const t = await page.evaluate(() => document.body.innerText);
    console.log('   (no se confirmó; mensajes:', (t.match(/[^\n]*(Ingresá|Elegí|Indicá|Esperá|problema|Completá|válido)[^\n]*/g) ?? ['ninguno']).join(' | '), ')');
  }
  return cuerpo;
}

const browser = await chromium.launch();
try {
  for (const [vista, opts] of Object.entries(VIEWPORTS)) {
    // ── E1 · comprador nuevo, sin «Recordar» ──────────────────────────────────
    {
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      const tag = `[E1 · ${vista}]`;
      await agregarAlCarrito(page);
      await abrirCheckout(page);
      check(`${tag} casilla visible y desmarcada`, (await casilla(page).isVisible()) && !(await casilla(page).isChecked()));
      const ayuda = await page.locator('[data-recordar-datos]').innerText();
      check(`${tag} informa qué, dónde, para qué y vencimiento`, /nombre, teléfono, email y dirección/.test(ayuda) && /solo en este navegador/.test(ayuda) && /próxima/.test(ayuda) && /90 días/.test(ayuda), ayuda.replace(/\s+/g, ' ').slice(0, 160));
      check(`${tag} sin botón de borrar (no hay nada guardado)`, !/Borrar mis datos/.test(ayuda));
      await page.locator('[data-recordar-datos]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `e1-${vista}-checkout.png`), fullPage: vista === 'escritorio' });
      await page.locator('[data-recordar-datos]').screenshot({ path: path.join(OUT, `e1-${vista}-casilla.png`) });
      const cuerpo = await comprar(page, ctx);
      check(`${tag} pedido creado y página de éxito`, page.url().includes('/checkout/success') && cuerpo, page.url());
      const pOrder = cuerpo?.p_order ?? {};
      check(`${tag} el pedido lleva los datos del comprador`, pOrder.customer_name === COMPRADOR.name && pOrder.customer_phone === COMPRADOR.phone && pOrder.customer_email === COMPRADOR.email, JSON.stringify({ n: pOrder.customer_name, p: pOrder.customer_phone, e: pOrder.customer_email }));
      const a = await almacen(page);
      check(`${tag} nada del comprador en localStorage`, !(K_REC in a.local) && !(K_ANT in a.local) && !Object.values(a.local).some((v) => String(v).includes(COMPRADOR.email)), Object.keys(a.local).join(', '));
      check(`${tag} copia de la pestaña presente`, a.session[K_TAB]?.includes(COMPRADOR.email));
      // Reintento en la misma pestaña (p. ej. volver de un pago rechazado).
      await agregarAlCarrito(page);
      await abrirCheckout(page);
      const v1 = await valores(page);
      check(`${tag} misma pestaña: autocompleta para la compra en curso`, v1.name === COMPRADOR.name && v1.email === COMPRADOR.email, JSON.stringify(v1));
      check(`${tag} misma pestaña: casilla sigue desmarcada`, !(await casilla(page).isChecked()));
      // Pestaña nueva: nada.
      const p2 = await ctx.newPage();
      await agregarAlCarrito(p2);
      await abrirCheckout(p2);
      const v2 = await valores(p2);
      check(`${tag} pestaña nueva: formulario vacío`, !v2.name && !v2.phone && !v2.email, JSON.stringify(v2));
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }

    // ── E2 · con «Recordar», pestaña nueva y «Borrar» ─────────────────────────
    {
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      const tag = `[E2 · ${vista}]`;
      await agregarAlCarrito(page);
      await abrirCheckout(page);
      await casilla(page).check();
      const antes = Date.now();
      await comprar(page, ctx);
      const a = await almacen(page);
      let rec = null;
      try { rec = JSON.parse(a.local[K_REC]); } catch { /* sin recuerdo */ }
      const dias = rec ? (rec.venceEn - rec.guardadoEn) / 86400000 : null;
      check(`${tag} recuerdo guardado con vencimiento de 90 días`, rec?.datos?.email === COMPRADOR.email && dias === 90 && rec.guardadoEn >= antes - 5000, `días=${dias}`);
      check(`${tag} sin clave del formato anterior`, !(K_ANT in a.local));
      const p2 = await ctx.newPage();
      p2.on('pageerror', (e) => errores.push(e.message));
      await agregarAlCarrito(p2);
      await abrirCheckout(p2);
      const v = await valores(p2);
      check(`${tag} pestaña nueva: autocompleta`, v.name === COMPRADOR.name && v.phone === COMPRADOR.phone, JSON.stringify(v));
      check(`${tag} pestaña nueva: casilla marcada (lo eligió antes)`, await casilla(p2).isChecked());
      const borrar = p2.getByRole('button', { name: /borrar mis datos de este dispositivo/i });
      check(`${tag} botón «Borrar mis datos» visible`, await borrar.isVisible());
      await p2.locator('[data-recordar-datos]').screenshot({ path: path.join(OUT, `e2-${vista}-recordado.png`) });
      await borrar.click();
      await p2.waitForTimeout(200);
      const b = await almacen(p2);
      check(`${tag} «Borrar»: sin recuerdo ni copia de la pestaña`, !(K_REC in b.local) && !(K_TAB in b.session));
      const v2 = await valores(p2);
      check(`${tag} «Borrar»: el formulario de esta compra queda como estaba`, v2.name === COMPRADOR.name, JSON.stringify(v2));
      check(`${tag} «Borrar»: casilla desmarcada y aviso`, !(await casilla(p2).isChecked()) && (await p2.getByRole('status').filter({ hasText: /borramos tus datos/i }).count()) > 0);
      check(`${tag} «Borrar»: el carrito sigue`, (b.local[K_CART] ?? '[]') !== '[]');
      await p2.locator('[data-recordar-datos]').screenshot({ path: path.join(OUT, `e2-${vista}-borrado.png`) });
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── E3 · datos guardados con el formato anterior ──────────────────────────
    const VIEJOS = JSON.stringify({ ...COMPRADOR, address: 'Calle 1 234', city: 'Rosario', province: 'Santa Fe', zip: '2000', floor: '3B' });
    const otras = { [`procurva_saved_coupon:${COMPANY}`]: '{"code":"VERANO","applied":false}', pc_consent: '{"v":1,"c":{}}' };
    for (const conCompra of [false, true]) {
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      const tag = `[E3${conCompra ? 'b con compra en curso' : 'a sin compra en curso'} · ${vista}]`;
      await agregarAlCarrito(page);
      await page.evaluate(([k, v, otras, conCompra]) => {
        localStorage.setItem(k, v);
        for (const [a, b] of Object.entries(otras)) localStorage.setItem(a, b);
        // Rastro de un pedido ya creado en esta pestaña (pantalla de éxito).
        if (conCompra) sessionStorage.setItem('order_number_99999999-9999-4999-8999-999999999999', '57');
      }, [K_ANT, VIEJOS, otras, conCompra]);
      const carritoAntes = await page.evaluate((k) => localStorage.getItem(k), K_CART);
      await abrirCheckout(page);
      const v = await valores(page);
      if (conCompra) check(`${tag} autocompleta para terminar esa compra`, v.name === COMPRADOR.name && v.email === COMPRADOR.email, JSON.stringify(v));
      else check(`${tag} NO autocompleta: se descartan sin usarse`, !v.name && !v.phone && !v.email, JSON.stringify(v));
      check(`${tag} casilla desmarcada (nunca lo eligió)`, !(await casilla(page).isChecked()));
      const a = await almacen(page);
      check(`${tag} sale de localStorage`, !(K_ANT in a.local) && !(K_REC in a.local));
      check(`${tag} copia de la pestaña ${conCompra ? 'presente' : 'ausente'}`, conCompra ? a.session[K_TAB]?.includes(COMPRADOR.email) : !(K_TAB in a.session));
      check(`${tag} carrito intacto`, a.local[K_CART] === carritoAntes, `antes=${carritoAntes?.length} después=${a.local[K_CART]?.length}`);
      check(`${tag} consentimiento intacto`, a.local.pc_consent === otras.pc_consent, String(a.local.pc_consent));
      check(`${tag} cupón guardado intacto`, a.local[`procurva_saved_coupon:${COMPANY}`] === otras[`procurva_saved_coupon:${COMPANY}`], String(a.local[`procurva_saved_coupon:${COMPANY}`]));
      if (!conCompra) {
        // Pestaña que no pasa por el checkout: la limpieza al abrir la tienda los descarta.
        await page.evaluate(([k, v]) => localStorage.setItem(k, v), [K_ANT, VIEJOS]);
        const p2 = await ctx.newPage();
        p2.on('pageerror', (e) => errores.push(e.message));
        await p2.goto(`${BASE}/`);
        await p2.waitForLoadState('networkidle').catch(() => {});
        await p2.waitForTimeout(2000);
        const b = await almacen(p2);
        check(`${tag} al abrir la tienda: se descartan sin copia`, !(K_ANT in b.local) && !(K_TAB in b.session));
      }
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── E4 · recuerdo vencido ────────────────────────────────────────────────
    {
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      const tag = `[E4 · ${vista}]`;
      const ahora = Date.now();
      const vencido = JSON.stringify({ v: 1, guardadoEn: ahora - 91 * 86400000, venceEn: ahora - 86400000, datos: COMPRADOR });
      const vigente = JSON.stringify({ v: 1, guardadoEn: ahora - 10 * 86400000, venceEn: ahora + 80 * 86400000, datos: COMPRADOR });
      // Al volver a la tienda (portada): la limpieza lo borra sin pasar por el checkout.
      await page.goto(`${BASE}/`);
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [K_REC, vencido]);
      await page.goto(`${BASE}/`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(2000);
      check(`${tag} vencido: se borra al volver a la tienda`, !(K_REC in (await almacen(page)).local));
      // Si llega directo al checkout: no autocompleta y se borra.
      await agregarAlCarrito(page);
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [K_REC, vencido]);
      await abrirCheckout(page);
      const v = await valores(page);
      check(`${tag} vencido: no autocompleta`, !v.name && !v.phone && !v.email, JSON.stringify(v));
      check(`${tag} vencido: casilla desmarcada y sin botón de borrar`, !(await casilla(page).isChecked()) && !(await page.getByRole('button', { name: /borrar mis datos/i }).count()));
      check(`${tag} vencido: borrado desde el checkout`, !(K_REC in (await almacen(page)).local));
      // Vigente: visitar no renueva el vencimiento.
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [K_REC, vigente]);
      await page.goto(`${BASE}/`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1500);
      await abrirCheckout(page);
      check(`${tag} vigente: visitar no renueva el vencimiento`, (await almacen(page)).local[K_REC] === vigente);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await cerrarImagenes();
}
const malas = results.filter((r) => !r.ok);
console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
process.exit(malas.length ? 1 : 0);
