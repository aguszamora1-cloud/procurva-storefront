#!/usr/bin/env node
/**
 * LEG-6 · Cumplimiento comercial en la tienda (Classic real, Supabase simulado).
 *
 *   # tres vite locales (desde la raíz del repo; el primero sobre una copia limpia de main):
 *   git archive origin/main | tar -x -C .base-main
 *   (cd .base-main && VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba npx vite --host 127.0.0.1 --port 5351 --strictPort)
 *   VITE_SUPABASE_URL=… npx vite --host 127.0.0.1 --port 5352 --strictPort                       # rama, bandera apagada
 *   VITE_LEG_COMERCIAL=1 VITE_SUPABASE_URL=… npx vite --host 127.0.0.1 --port 5353 --strictPort   # rama, bandera encendida
 *   PW_DIR=<carpeta con node_modules/playwright> OUT=<capturas> node e2e/leg-6/comercial.mjs
 *
 * En escritorio y celular:
 *  P  Paridad: inicio, ficha, carrito y checkout tienen el MISMO marcado en main, en la rama con
 *     la bandera apagada y en la rama encendida cuando el servidor responde «nada» (lo normal).
 *     Apagada no hay ni un pedido al servidor de LEG-6.
 *  C  Completo: leyenda del precio en tarjeta, ficha, carrito y checkout; CFT y TEA junto a las
 *     cuotas; «sin interés» fuera; casilla aparte y desmarcada.
 *  K  Compra: sin marcar no se registra nada; marcada se registran email y WhatsApp DESPUÉS del
 *     pedido, y el pedido no lleva nada de LEG-6.
 *  S  Declaró «sin interés»: el texto de cuotas queda igual y no hay tasas.
 *  N  Novedades (popup): la casilla es obligatoria para suscribirse y queda el registro.
 *  F  Falla del servidor: la tienda queda como siempre, sin errores.
 * Sin red real: todo lo externo cortado. Los textos son de prueba, no textos legales.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
const MAIN = process.env.BASE_MAIN || 'http://127.0.0.1:5351';
const OFF = process.env.BASE_OFF || 'http://127.0.0.1:5352';
const ON = process.env.BASE_ON || 'http://127.0.0.1:5353';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/leg-6'));
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  telefono: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const ORDER_ID = '99999999-9999-4999-8999-999999999999';
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const imagenes = { 'prenda.jpg': await imagen(800, 1000, 'Prenda') };
const producto = {
  id: '11111111-1111-4111-8111-111111111111', company_id: COMPANY, name: 'Remera de prueba',
  description: 'Producto sintético para pruebas.', status: 'Activo',
  retail_price: 36300, retail_price_transfer: null, retail_price_card: 36300, compare_at_price: null,
  image_url: `${MOCK_URL}/img/prenda.jpg`, images: [`${MOCK_URL}/img/prenda.jpg`], product_media: [],
  categories: ['Remeras'], catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00',
  is_featured: true, is_new_arrival: true, track_stock: false,
  product_variants: [{ id: '22222222-2222-4222-8222-222222222222', size: 'Único', color: 'Negro', stock: 0, image_url: null }],
};
const datosCon = (extra = {}) => ({
  tienda: {
    company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
    slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
    settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false, transfer_enabled: true, transfer_account: ACCOUNT, mercadopago_enabled: true, card_installments: 3, ...extra },
  },
  tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
  envios: [RETIRO],
  imagenes,
  rpc: { create_catalog_order_dedup: ORDER_ID },
});

// Textos DE PRUEBA (no son textos legales: los reales los carga ProCurva con revisión jurídica).
const LEYENDA = 'TEXTO DE PRUEBA · importe sin impuestos: {importe}';
const CASILLA = 'TEXTO DE PRUEBA · casilla para recibir novedades de la tienda';
const VERSION = 'v-0123456789ab';
const COMPLETO = {
  impuestos: { alicuota_pct: 21, leyenda: LEYENDA },
  financiacion: { cft_pct: 85.5, tea_pct: 62, sin_interes: false },
  marketing: { texto: CASILLA, version: VERSION },
};
const COMPRADOR = { name: 'Ana Prueba', phone: '3415550000', email: 'ana@example.com' };

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};

/** Suma al Supabase simulado lo de LEG-6. `respuesta` = lo que devuelve leg_comercial_tienda ('error' = 500). */
async function instalarLeg(ctx, respuesta) {
  const leg = { lecturas: 0, registros: [], orden: [] };
  await ctx.route(`${MOCK_URL}/rest/v1/rpc/leg_comercial_tienda`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    leg.lecturas += 1;
    leg.host = route.request().postDataJSON()?.p_host;
    if (respuesta === 'error') return route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: '{"message":"mock"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(respuesta) });
  });
  await ctx.route(`${MOCK_URL}/rest/v1/rpc/leg_preferencia_registrar`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    leg.registros.push(route.request().postDataJSON());
    leg.orden.push('registro');
    return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{"estado":"ok"}' });
  });
  await ctx.route(`${MOCK_URL}/functions/v1/newsletter-welcome`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    leg.orden.push('newsletter');
    return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{"ok":true}' });
  });
  ctx.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/rpc/create_catalog_order_dedup')) { leg.orden.push('pedido'); leg.pedido = req.postDataJSON(); }
  });
  return leg;
}

const quieto = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1500); };
// Reveal (components/Reveal.tsx) muestra cada bloque cuando entra en pantalla: si la foto del marcado cae justo
// en ese instante, main y la rama difieren en 2 caracteres sin que cambie el contenido. Se compara ya revelado.
const REVELADO = (h) => h.split('translate-y-6 opacity-0').join('translate-y-0 opacity-100');
const marcado = (page, base) => page.evaluate(() => document.getElementById('root')?.innerHTML ?? '').then((h) => REVELADO(h.split(base).join('BASE')));
const legs = (page) => page.locator('[data-leg]').count();

async function irFicha(page, base) { await page.goto(`${base}/producto/${producto.id}`); await quieto(page); }
async function agregar(page) { await page.getByRole('button', { name: /agregar/i }).first().click(); await page.waitForTimeout(700); }
async function irCheckout(page, base) {
  await page.goto(`${base}/checkout`);
  await page.locator('[data-recordar-datos]').waitFor({ timeout: 10000 });
  await quieto(page);
}
async function comprar(page) {
  await page.fill('input[name="name"]', COMPRADOR.name);
  await page.fill('input[name="tel"]', COMPRADOR.phone);
  await page.fill('input[name="email"]', COMPRADOR.email);
  const opcionRetiro = page.getByText('Retiro en el local').first();
  if (await opcionRetiro.count()) await opcionRetiro.click().catch(() => {});
  const transf = page.locator('input[name="metodo-pago"][value="transferencia"]');
  if (await transf.count()) await transf.check({ force: true }).catch(() => {});
  await page.getByRole('button', { name: /confirmar pedido/i }).last().click();
  await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(900);
}

/** Recorre inicio, ficha, carrito y checkout y devuelve el marcado de cada vista. */
async function recorrido(browser, opts, base, respuesta) {
  const ctx = await browser.newContext(opts);
  const log = await installMock(ctx, datosCon(), { base });
  const leg = await instalarLeg(ctx, respuesta);
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  const v = {};
  await page.goto(`${base}/`); await quieto(page);
  v.inicio = await marcado(page, base);
  await irFicha(page, base);
  v.ficha = await marcado(page, base);
  await agregar(page);
  v.carrito = await marcado(page, base);
  await irCheckout(page, base);
  v.checkout = await marcado(page, base);
  const n = await legs(page);
  await ctx.close();
  return { v, leg, errores, log, n };
}

const browser = await chromium.launch();
try {
  for (const [vista, opts] of Object.entries(VIEWPORTS)) {
    // ── P · Paridad con todo apagado ─────────────────────────────────────────
    {
      const tag = `[P · ${vista}]`;
      const main = await recorrido(browser, opts, MAIN, null);
      const off = await recorrido(browser, opts, OFF, COMPLETO); // aunque el servidor tuviera datos, sin bandera no se piden
      const nada = await recorrido(browser, opts, ON, null);
      for (const k of ['inicio', 'ficha', 'carrito', 'checkout']) {
        check(`${tag} ${k}: rama con bandera apagada = main`, off.v[k] === main.v[k] && main.v[k].length > 500, `${main.v[k].length} / ${off.v[k].length} caracteres`);
        check(`${tag} ${k}: rama encendida sin datos del servidor = main`, nada.v[k] === main.v[k], `${main.v[k].length} / ${nada.v[k].length} caracteres`);
      }
      check(`${tag} bandera apagada: ningún pedido al servidor de LEG-6`, off.leg.lecturas === 0 && off.leg.registros.length === 0, `${off.leg.lecturas} lecturas`);
      check(`${tag} main: ningún pedido al servidor de LEG-6`, main.leg.lecturas === 0);
      check(`${tag} encendida: una lectura por carga de página, con el host`, nada.leg.lecturas === 3 && nada.leg.host === new URL(ON).host, `${nada.leg.lecturas} lecturas en 3 cargas (inicio, ficha, checkout) · host ${nada.leg.host}`);
      check(`${tag} sin nodos de LEG-6 en ninguna de las tres`, main.n + off.n + nada.n === 0);
      check(`${tag} sin errores de página`, main.errores.length + off.errores.length + nada.errores.length === 0, [...main.errores, ...off.errores, ...nada.errores].join(' | ').slice(0, 200));
    }

    // ── C + K · Completo y compra con la casilla marcada ──────────────────────
    {
      const tag = `[C · ${vista}]`;
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datosCon(), { base: ON });
      const leg = await instalarLeg(ctx, COMPLETO);
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));

      await page.goto(`${ON}/`); await quieto(page);
      const tarjeta = page.locator('[data-leg="impuestos"]').first();
      check(`${tag} inicio: la tarjeta del producto lleva la leyenda`, (await tarjeta.count()) > 0 && /importe sin impuestos: \$\s?30\.000/.test(await tarjeta.innerText()), (await tarjeta.count()) ? await tarjeta.innerText() : 'sin leyenda');
      if (await tarjeta.count()) await tarjeta.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `tienda-10-listado-${vista}.png`) });

      await irFicha(page, ON);
      const texto = await page.locator('main').first().innerText();
      check(`${tag} ficha: leyenda con el importe calculado (36.300 / 1,21 = 30.000)`, /TEXTO DE PRUEBA · importe sin impuestos: \$\s?30\.000/.test(texto));
      check(`${tag} ficha: CFT y TEA junto a las cuotas`, (await page.locator('[data-leg="tasas"]').first().innerText().catch(() => '')) === 'CFT 85,5 % · TEA 62 %');
      check(`${tag} ficha: las cuotas ya no dicen «sin interés»`, /3 cuotas de/.test(texto) && !/sin inter[eé]s/i.test(texto), (texto.match(/[^\n]*cuotas[^\n]*/g) ?? []).join(' | '));
      await page.locator('[data-leg="impuestos"]').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `tienda-11-ficha-${vista}.png`) });

      await agregar(page);
      const cajon = page.locator('[aria-label="Carrito"]');
      check(`${tag} carrito: leyenda bajo el subtotal`, /importe sin impuestos: \$\s?30\.000/.test(await cajon.locator('[data-leg="impuestos"]').innerText().catch(() => '')));
      await page.screenshot({ path: path.join(OUT, `tienda-12-carrito-${vista}.png`) });

      await irCheckout(page, ON);
      const casilla = page.locator('[data-leg="novedades"] input[type="checkbox"]');
      check(`${tag} checkout: casilla aparte, visible y desmarcada`, (await casilla.isVisible()) && !(await casilla.isChecked()) && !(await casilla.getAttribute('required') !== null));
      check(`${tag} checkout: la casilla muestra el texto del servidor`, (await page.locator('[data-leg="novedades"]').innerText()).trim() === CASILLA);
      check(`${tag} checkout: «Recordar mis datos» sigue aparte y desmarcada`, !(await page.locator('[data-recordar-datos] input[type="checkbox"]').isChecked()));
      const resumen = await page.locator('[data-leg="impuestos"]').last().innerText().catch(() => '');
      check(`${tag} checkout: leyenda bajo el total`, /importe sin impuestos: \$\s?30\.000/.test(resumen), resumen);
      const pagoTarjeta = await page.evaluate(() => [...document.querySelectorAll('label')].map((l) => l.innerText).find((t) => /cuotas/i.test(t)) ?? '');
      check(`${tag} checkout: el medio de pago con cuotas no dice «sin interés»`, !/sin inter[eé]s/i.test(await page.locator('body').innerText()), pagoTarjeta.replace(/\s+/g, ' ').slice(0, 120));
      check(`${tag} checkout: la tarjeta muestra las cuotas con CFT y TEA`, /Hasta 3 cuotas · CFT 85,5 % · TEA 62 %/.test(pagoTarjeta.replace(/\s+/g, ' ')), pagoTarjeta.replace(/\s+/g, ' ').slice(0, 120));
      await page.locator('[data-leg="novedades"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `tienda-13-checkout-${vista}.png`), fullPage: vista === 'escritorio' });
      await page.locator('[data-leg="novedades"]').screenshot({ path: path.join(OUT, `tienda-14-casilla-${vista}.png`) });

      await casilla.check();
      await comprar(page);
      const k = `[K · ${vista}]`;
      check(`${k} marcada: pedido creado y página de éxito`, page.url().includes('/checkout/success'), page.url());
      check(`${k} marcada: dos registros (email y WhatsApp), después del pedido`, leg.registros.length === 2 && leg.orden.join(',') === 'pedido,registro,registro', leg.orden.join(','));
      const [r1, r2] = leg.registros;
      check(`${k} registro de email: canal, contacto, origen y versión del texto`, r1?.p_canal === 'email' && r1?.p_contacto === COMPRADOR.email && r1?.p_origen === 'checkout' && r1?.p_version === VERSION && r1?.p_host === new URL(ON).host, JSON.stringify(r1));
      check(`${k} registro de WhatsApp: canal, contacto, origen y versión`, r2?.p_canal === 'whatsapp' && r2?.p_contacto === COMPRADOR.phone && r2?.p_origen === 'checkout' && r2?.p_version === VERSION, JSON.stringify(r2));
      const cuerpo = JSON.stringify(leg.pedido ?? {});
      check(`${k} el pedido no lleva nada de LEG-6`, cuerpo.length > 50 && !/leg|novedad|marketing|v-0123456789ab|TEXTO DE PRUEBA/i.test(cuerpo));
      check(`${k} el total del pedido es el de siempre (36.300)`, /36300/.test(cuerpo));
      check(`${k} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      check(`${k} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }

    // ── K · Compra SIN marcar: no se registra nada ────────────────────────────
    {
      const tag = `[K · ${vista}]`;
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datosCon(), { base: ON });
      const leg = await instalarLeg(ctx, COMPLETO);
      const page = await ctx.newPage();
      await irFicha(page, ON); await agregar(page); await irCheckout(page, ON);
      await comprar(page);
      check(`${tag} sin marcar: el pedido sale igual`, page.url().includes('/checkout/success') && leg.orden.join(',') === 'pedido', leg.orden.join(','));
      check(`${tag} sin marcar: ningún registro de aceptación`, leg.registros.length === 0);
      await ctx.close();
    }

    // ── S · El comercio declaró «sin interés» ─────────────────────────────────
    {
      const tag = `[S · ${vista}]`;
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datosCon(), { base: ON });
      await instalarLeg(ctx, { impuestos: null, financiacion: { cft_pct: null, tea_pct: null, sin_interes: true }, marketing: null });
      const page = await ctx.newPage();
      await irFicha(page, ON);
      const texto = await page.locator('main').first().innerText();
      check(`${tag} ficha: «3 cuotas sin interés» queda como está`, /3 cuotas sin interés/.test(texto), (texto.match(/[^\n]*cuotas[^\n]*/g) ?? []).join(' | '));
      check(`${tag} ficha: sin tasas, sin leyenda y sin casilla`, (await legs(page)) === 0);
      await agregar(page); await irCheckout(page, ON);
      check(`${tag} checkout: sin casilla ni leyenda`, (await legs(page)) === 0);
      await ctx.close();
    }

    // ── N · Novedades (popup): la casilla es el permiso ───────────────────────
    {
      const tag = `[N · ${vista}]`;
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datosCon({ newsletter_popup: { enabled: true, delay_seconds: 0, ask_name: false } }), { base: ON });
      const leg = await instalarLeg(ctx, COMPLETO);
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      await page.goto(`${ON}/`); await quieto(page);
      const casilla = page.locator('#leg-novedades-popup');
      await casilla.waitFor({ timeout: 8000 }).catch(() => {});
      check(`${tag} popup: casilla visible, desmarcada y obligatoria`, (await casilla.isVisible().catch(() => false)) && !(await casilla.isChecked()) && (await casilla.getAttribute('required')) !== null);
      const form = casilla.locator('xpath=ancestor::form');
      await form.locator('input[type="email"]').fill(COMPRADOR.email);
      await form.locator('button[type="submit"]').click();
      await page.waitForTimeout(600);
      check(`${tag} popup: sin marcar no se suscribe ni se registra`, leg.orden.length === 0, leg.orden.join(','));
      await page.screenshot({ path: path.join(OUT, `tienda-15-novedades-${vista}.png`) });
      await casilla.check();
      await form.locator('button[type="submit"]').click();
      await page.waitForTimeout(1200);
      check(`${tag} popup: marcada se suscribe y después queda el registro`, leg.orden.join(',') === 'newsletter,registro', leg.orden.join(','));
      const r = leg.registros[0];
      check(`${tag} popup: registro de email con origen newsletter y versión`, r?.p_canal === 'email' && r?.p_contacto === COMPRADOR.email && r?.p_origen === 'newsletter' && r?.p_version === VERSION, JSON.stringify(r));
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── F · El servidor falla o responde algo raro ────────────────────────────
    for (const [nombre, respuesta] of [['error 500', 'error'], ['respuesta rara', { impuestos: { alicuota_pct: 'x', leyenda: 3 }, marketing: { texto: 'a' } }]]) {
      const tag = `[F · ${vista} · ${nombre}]`;
      const ctx = await browser.newContext(opts);
      await installMock(ctx, datosCon(), { base: ON });
      const leg = await instalarLeg(ctx, respuesta);
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      await irFicha(page, ON);
      const texto = await page.locator('main').first().innerText();
      check(`${tag} la ficha queda como siempre`, leg.lecturas === 1 && (await legs(page)) === 0 && /3 cuotas sin interés/.test(texto));
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

const fallas = results.filter((r) => !r.ok);
console.log(`\n${results.length - fallas.length}/${results.length} comprobaciones OK`);
if (fallas.length) { console.log(fallas.map((f) => ` - ${f.name}`).join('\n')); process.exit(1); }
