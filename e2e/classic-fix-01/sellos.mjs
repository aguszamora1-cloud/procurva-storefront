#!/usr/bin/env node
/**
 * CLASSIC-FIX-01 · Bloque C en navegador: sellos con respaldo (H7) y precio con
 * tarjeta sólo si la tarjeta se puede pagar (H8).
 *
 *   BASE=http://127.0.0.1:5231 OUT=<capturas> node e2e/classic-fix-01/sellos.mjs
 *   (mismo vite con Supabase simulado que pagos.mjs; EXPECT_FAIL=1 contra main)
 *
 * Por escenario, en escritorio y celular:
 *  - inicio de Classic: qué sellos aparecen (o ninguno), sin saltos (CLS);
 *  - ficha de Classic, Momentum y Atelier: «con tarjeta» sólo con Mercado Pago;
 *  - carrito de Classic: el renglón «con tarjeta» sigue la misma regla.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from './mock.mjs';
import { cerrarImagenes, imagen } from './imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5231';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/classic-fix-01'));
const EXPECT_FAIL = process.env.EXPECT_FAIL === '1';
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null;
fs.mkdirSync(OUT, { recursive: true });

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const imagenes = { 'prenda.jpg': await imagen(800, 1000, 'Prenda', 260), 'horizontal.jpg': await imagen(1600, 900, 'Portada', 200) };
const producto = {
  id: '11111111-1111-4111-8111-111111111111',
  company_id: COMPANY,
  name: 'Remera de prueba',
  description: 'Producto sintético para pruebas.',
  status: 'Activo',
  retail_price: 30000,
  retail_price_transfer: 27000,
  retail_price_card: 33000,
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
const CORREO = { id: 'correo', name: 'Correo', type: 'domicilio', coversAllPostalCodes: true, cost: 6000, isActive: true };
const RETIRO = { id: 'retiro', name: 'Retiro', isPickup: true, cost: 0, isActive: true };
const CADETE = { id: 'cadete', name: 'Cadete', type: 'domicilio', cost: 2500, allowsCash: true, isActive: true };
const WA = '5493415550000';

const ESCENARIOS = [
  { id: 'c01-sin-config', s: {}, sellos: [], tarjeta: false },
  { id: 'c02-mercado-pago', s: { mercadopago_enabled: true }, sellos: ['Pagás como quieras', 'Compra protegida'], tarjeta: true },
  { id: 'c03-efectivo-en-todas', s: { whatsapp: WA }, envios: [CADETE, RETIRO], sellos: ['Abonás al recibir'], tarjeta: false },
  { id: 'c04-efectivo-solo-retiro', s: { whatsapp: WA }, envios: [CORREO, RETIRO], sellos: [], tarjeta: false },
  { id: 'c05-promesa-guardada', s: { shipping_promise_title: 'Llega en 24 h', mercadopago_enabled: true }, sellos: ['Llega en 24 h', 'Pagás como quieras', 'Compra protegida'], tarjeta: true },
  {
    id: 'c06-sellos-propios-sin-mp',
    s: { whatsapp: WA, trust_badges: [{ icon: 'truck', text: 'Envíos a todo el país' }, { icon: 'card', text: '6 cuotas sin interés' }, { icon: 'card', text: 'Visa y Mastercard' }, { icon: 'shield', text: 'Cambios sin cargo' }] },
    envios: [CADETE],
    sellos: ['Envíos a todo el país', 'Cambios sin cargo'],
    tarjeta: false,
  },
  {
    id: 'c07-sellos-propios-con-mp',
    s: { mercadopago_enabled: true, card_installments: 6, trust_badges: ['Envíos a todo el país', '6 cuotas sin interés', 'Visa y Mastercard', 'Cambios sin cargo'] },
    sellos: ['Envíos a todo el país', '6 cuotas sin interés', 'Visa y Mastercard', 'Cambios sin cargo'],
    tarjeta: true,
  },
  // «Solo tarjeta» sin Mercado Pago mostraba $33.000 y el checkout cobra $27.000.
  { id: 'c08-solo-tarjeta-sin-mp', s: { price_display: 'card' }, sellos: [], tarjeta: false },
  { id: 'c10-solo-tarjeta-con-mp', s: { price_display: 'card', mercadopago_enabled: true }, sellos: ['Pagás como quieras', 'Compra protegida'], tarjeta: true },
  { id: 'c09-mp-primero-tarjeta', s: { mercadopago_enabled: true, price_emphasis: 'card' }, sellos: ['Pagás como quieras', 'Compra protegida'], tarjeta: true },
];

function datos(e) {
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail', slug: 'prueba',
      requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
      settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, hero_image_url: `${MOCK_URL}/img/horizontal.jpg`, ...e.s },
    },
    tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
    rpc: { get_home_section_pins: [{ section: 'featured', product_id: producto.id }] },
    envios: e.envios ?? [],
    imagenes,
  };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

async function cargar(page, url) {
  await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

const browser = await chromium.launch();
try {
  for (const e of ESCENARIOS) {
    if (SOLO && !SOLO.test(e.id)) continue;
    for (const [vista, opts] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos(e), { base: BASE });
      await ctx.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((l) => {
          for (const x of l.getEntries()) if (!x.hadRecentInput) window.__cls += x.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (err) => errores.push(err.message));
      const tag = `[${e.id} · ${vista}]`;

      // Inicio de Classic: sellos.
      await cargar(page, `${BASE}/`);
      const sellos = await page.evaluate(() => {
        const g = document.querySelector('[data-trust-badges]') ??
          // main (antes de CLASSIC-FIX-01): la grilla de 4 celdas fijas.
          [...document.querySelectorAll('main div.grid')].find((d) => d.querySelectorAll(':scope > div > span.mb-2 svg').length >= 1);
        if (!g) return [];
        return [...g.children].filter((c) => getComputedStyle(c).visibility !== 'hidden').map((c) => c.innerText.trim()).filter(Boolean);
      });
      check(`${tag} sellos: ${e.sellos.length ? e.sellos.join(' · ') : 'ninguno'}`, JSON.stringify(sellos) === JSON.stringify(e.sellos), `ve: ${sellos.join(' · ') || '(ninguno)'}`);
      const cls = await page.evaluate(() => window.__cls);
      check(`${tag} inicio sin saltos (CLS < 0,05)`, cls < 0.05, `CLS ${cls.toFixed(4)}`);
      if (vista === 'escritorio' || e.id === 'c06-sellos-propios-sin-mp') await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-inicio.png`) });

      // Carrito de Classic, ANTES de las vistas previas de plantilla (la vista
      // previa queda guardada en la pestaña). Precio con tarjeta = $33.000.
      await cargar(page, `${BASE}/producto/${producto.id}`);
      const agregar = page.getByRole('button', { name: /agregar al carrito/i }).first();
      if (await agregar.count()) await agregar.click().catch(() => {});
      await page.waitForTimeout(500);
      await cargar(page, `${BASE}/carrito`);
      const carrito = await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText);
      check(`${tag} carrito: ${e.tarjeta ? 'muestra' : 'no muestra'} el precio con tarjeta ($33.000)`, /\$\s?33\.000/.test(carrito) === e.tarjeta, (carrito.match(/[^\n]*tarjeta[^\n]*/i) ?? ['(sin tarjeta)'])[0]);

      // Fichas: Classic, Momentum y Atelier. Con tarjeta = $33.000, contado =
      // $27.000. El texto fijo de los pasos de compra de Classic («Pagás con
      // tarjeta, transferencia o efectivo») es H9 y no se cuenta acá.
      for (const [plantilla, q] of [['Classic', ''], ['Momentum', '?pc_dev_tpl=momentum'], ['Atelier', '?pc_dev_tpl=atelier']]) {
        await cargar(page, `${BASE}/producto/${producto.id}${q}`);
        const texto = await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText);
        const ve = /\$\s?33\.000/.test(texto);
        check(`${tag} ficha ${plantilla}: ${e.tarjeta ? 'muestra' : 'no muestra'} precio con tarjeta ($33.000)`, ve === e.tarjeta, (texto.match(/[^\n]*\$\s?3[03]\.000[^\n]*/g) ?? ['(sin precio)']).join(' | '));
        if (!e.tarjeta) check(`${tag} ficha ${plantilla}: el precio grande es el de contado ($27.000)`, /\$\s?27\.000/.test(texto), '');
        if (plantilla === 'Classic' && vista === 'celular') await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-ficha.png`) });
      }

      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 160));
      check(`${tag} sin escrituras`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await cerrarImagenes();
}
const malas = results.filter((r) => !r.ok);
console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
process.exit(malas.length && !EXPECT_FAIL ? 1 : 0);
