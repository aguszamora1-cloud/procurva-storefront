#!/usr/bin/env node
/**
 * CLASSIC-FIX-01 · Bloque A en navegador: medios de pago y cuotas.
 *
 *   # vite local con Supabase simulado (desde la raíz del repo):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5231 --strictPort
 *   # pruebas (Playwright de cualquier instalación: PW_DIR=<carpeta con node_modules/playwright>)
 *   BASE=http://127.0.0.1:5231 OUT=<carpeta de capturas> node e2e/classic-fix-01/pagos.mjs
 *
 * Por cada escenario (Classic, Momentum y Atelier 2) y en escritorio, tablet y
 * celular comprueba que:
 *  - el pie muestra EXACTAMENTE los medios esperados, o no pinta la fila;
 *  - cada medio del pie existe en el checkout (nada se anuncia sin cobrarse);
 *  - las cuotas de la ficha, de la franja de Momentum y del checkout coinciden.
 * Con BASE apuntando al código de main, los mismos escenarios muestran el
 * «antes» (EXPECT_FAIL=1: informa sin cortar).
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

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const ENVIO_CORREO = { id: 'correo', name: 'Correo a todo el país', type: 'domicilio', coversAllPostalCodes: true, cost: 6000, isActive: true };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const CADETE = { id: 'cadete', name: 'Cadete en la ciudad', type: 'domicilio', cost: 2500, allowsCash: true, isActive: true };

const imagenes = {
  'prenda.jpg': await imagen(800, 1000, 'Prenda'),
};
const producto = {
  id: '11111111-1111-4111-8111-111111111111',
  company_id: COMPANY,
  name: 'Remera de prueba',
  description: 'Producto sintético para pruebas.',
  status: 'Activo',
  retail_price: 30000,
  retail_price_transfer: null,
  retail_price_card: 33000,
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

/** Escenarios: settings de la tienda, entregas y lo que se espera. */
const ESCENARIOS = [
  { id: 'a01-sin-medios', s: {}, pie: [], checkout: [], cuotasFicha: false },
  { id: 'a02-solo-transferencia', s: { transfer_enabled: true, transfer_account: ACCOUNT }, pie: ['Transferencia'], checkout: ['transferencia'], cuotasFicha: false },
  { id: 'a03-mercado-pago', s: { mercadopago_enabled: true }, pie: ['Transferencia', 'Mercado Pago', 'Tarjeta'], checkout: ['transferencia', 'mp_cuenta', 'tarjeta'], cuotasFicha: false, tarjeta: 'Pago con tarjeta' },
  { id: 'a04-gocuotas', s: { gocuotas_enabled: true }, pie: ['GoCuotas'], checkout: ['gocuotas'], cuotasFicha: false },
  { id: 'a05-efectivo-solo-retiro', s: { whatsapp: '5493415550000' }, envios: [ENVIO_CORREO, RETIRO], pie: ['Transferencia', 'Efectivo al retirar'], checkout: ['transferencia', 'efectivo'] },
  { id: 'a06-efectivo-segun-entrega', s: { whatsapp: '5493415550000' }, envios: [ENVIO_CORREO, CADETE], pie: ['Transferencia', 'Efectivo según la entrega'], checkout: ['transferencia', 'efectivo'] },
  { id: 'a07-efectivo-en-todas', s: { whatsapp: '5493415550000' }, envios: [CADETE, RETIRO], pie: ['Transferencia', 'Efectivo'], checkout: ['transferencia', 'efectivo'] },
  { id: 'a08-efectivo-en-ninguna', s: { whatsapp: '5493415550000' }, envios: [ENVIO_CORREO], pie: ['Transferencia'], checkout: ['transferencia'] },
  {
    id: 'a09-combinados',
    s: { whatsapp: '5493415550000', mercadopago_enabled: true, gocuotas_enabled: true, transfer_enabled: true, transfer_account: ACCOUNT },
    envios: [CADETE, RETIRO],
    pie: ['Transferencia', 'Efectivo', 'Mercado Pago', 'Tarjeta', 'GoCuotas'],
    checkout: ['transferencia', 'efectivo', 'mp_cuenta', 'tarjeta', 'gocuotas'],
  },
  {
    id: 'a10-casillas-contradictorias',
    s: { transfer_enabled: true, transfer_account: ACCOUNT, payment_methods_icons: ['visa', 'mastercard', 'mercadopago', 'efectivo'] },
    pie: ['Transferencia'],
    checkout: ['transferencia'],
  },
  {
    id: 'a11-marcas-con-mp',
    s: { mercadopago_enabled: true, payment_methods_icons: ['visa', 'mastercard', 'mercadopago'] },
    pie: ['Mercado Pago', 'Visa', 'Mastercard'],
    checkout: ['transferencia', 'mp_cuenta', 'tarjeta'],
  },
  { id: 'a12-cuotas-guardadas', s: { mercadopago_enabled: true, card_installments: 6 }, pie: ['Transferencia', 'Mercado Pago', 'Tarjeta'], checkout: ['transferencia', 'mp_cuenta', 'tarjeta'], cuotasFicha: '6 cuotas sin interés de', tarjeta: 'Hasta 6 cuotas sin interés' },
  { id: 'a13-cuotas-sin-tarjeta', s: { whatsapp: '5493415550000', card_installments: 6 }, envios: [CADETE], pie: ['Transferencia', 'Efectivo'], checkout: ['transferencia', 'efectivo'], cuotasFicha: false },
  { id: 'a14-cuotas-en-cero', s: { mercadopago_enabled: true, card_installments: 0, card_payment_text: 'Hasta 12 cuotas' }, pie: ['Transferencia', 'Mercado Pago', 'Tarjeta'], checkout: ['transferencia', 'mp_cuenta', 'tarjeta'], cuotasFicha: false, tarjeta: 'Pago con tarjeta' },
  // Configuración vieja típica: casillas tildadas hace tiempo, MP activo, sin card_installments.
  { id: 'a15-cliente-viejo', s: { payment_methods_icons: ['mercadopago', 'visa', 'mastercard', 'transferencia', 'efectivo'], whatsapp: '5493415550000', mercadopago_enabled: true }, envios: [ENVIO_CORREO, RETIRO], pie: ['Transferencia', 'Efectivo al retirar', 'Mercado Pago', 'Visa', 'Mastercard'], checkout: ['transferencia', 'efectivo', 'mp_cuenta', 'tarjeta'], cuotasFicha: false, tarjeta: 'Pago con tarjeta' },
  // Plantillas: Momentum (pie propio + franja de beneficios) y Atelier 2 (pie de Classic).
  { id: 'm01-momentum-sin-config', tpl: 'momentum', s: {}, pie: [], checkout: [], franjaCuotas: false },
  { id: 'm02-momentum-cuotas', tpl: 'momentum', s: { mercadopago_enabled: true, card_installments: 6 }, pie: ['Transferencia', 'Mercado Pago', 'Tarjeta'], checkout: ['transferencia', 'mp_cuenta', 'tarjeta'], franjaCuotas: '6 cuotas sin interés' },
  { id: 'm03-momentum-efectivo', tpl: 'momentum', s: { whatsapp: '5493415550000' }, envios: [ENVIO_CORREO, RETIRO], pie: ['Transferencia', 'Efectivo al retirar'], checkout: ['transferencia', 'efectivo'], franjaCuotas: false },
  // Atelier 2 tiene pie propio SIN fila de medios de pago (Chrome.tsx): sólo se
  // comprueban la ficha y el checkout.
  { id: 'b01-atelier2-sin-medios', tpl: 'atelier2', s: {}, pie: [], checkout: [], cuotasFicha: false },
  { id: 'b02-atelier2-mp', tpl: 'atelier2', s: { mercadopago_enabled: true, card_installments: 3 }, pie: [], checkout: ['transferencia', 'mp_cuenta', 'tarjeta'], cuotasFicha: '3 cuotas sin interés de', tarjeta: 'Hasta 3 cuotas sin interés' },
  { id: 'b03-atelier2-cuotas-sin-tarjeta', tpl: 'atelier2', s: { whatsapp: '5493415550000', card_installments: 6 }, envios: [CADETE], pie: [], checkout: ['transferencia', 'efectivo'], cuotasFicha: false },
];

const LABEL_METHOD = (l) =>
  l === 'Transferencia' ? 'transferencia' : l.startsWith('Efectivo') ? 'efectivo' : l === 'Mercado Pago' ? 'mp_cuenta' : l === 'GoCuotas' ? 'gocuotas' : 'tarjeta';

function datos(e) {
  return {
    tienda: {
      company_id: COMPANY,
      name: 'Tienda de Prueba',
      plan: 'PROFESIONAL',
      store_type: 'retail',
      mode: 'retail',
      store_key: 'retail',
      slug: 'prueba',
      requires_password: false,
      active: true,
      message: null,
      shipping_message: null,
      logo_url: null,
      product_filter: null,
      settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, ...e.s },
    },
    tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
    envios: e.envios ?? [],
    imagenes,
  };
}

const QUERY = { momentum: '?pc_dev_tpl=momentum', atelier2: '?pc_dev_tpl=atelier&pc_dev_atelier=2' };

async function leerPie(page, tpl) {
  return page.evaluate((tpl) => {
    if (tpl === 'momentum') {
      const p = document.querySelector('.mo-footer__pay');
      if (!p) return [];
      return p.textContent.replace(/^\s*Medios de pago:\s*/, '').split(' · ').map((x) => x.trim()).filter(Boolean);
    }
    const t = [...document.querySelectorAll('footer p')].find((p) => p.textContent.trim().toLowerCase() === 'aceptamos');
    if (!t) return [];
    return [...(t.nextElementSibling?.children ?? [])].map((c) => c.textContent.trim());
  }, tpl ?? null);
}

async function asentar(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 700) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(500);
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch();
try {
  for (const e of ESCENARIOS) {
    if (SOLO && !SOLO.test(e.id)) continue;
    for (const [vista, opts] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos(e), { base: BASE });
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (err) => errores.push(err.message));
      const q = QUERY[e.tpl] ?? '';
      const tag = `[${e.id} · ${vista}]`;

      await page.goto(`${BASE}/${q}`);
      await asentar(page);
      const pie = await leerPie(page, e.tpl);
      check(`${tag} pie: ${e.pie.length ? e.pie.join(' · ') : 'sin fila de medios'}`, JSON.stringify(pie) === JSON.stringify(e.pie), `ve: ${pie.length ? pie.join(' · ') : '(sin fila)'}`);
      const footer = page.locator(e.tpl === 'momentum' ? '.mo-footer' : 'footer').last();
      if (vista !== 'tablet') await footer.screenshot({ path: path.join(OUT, `${e.id}-${vista}-pie.png`) }).catch(() => {});
      if (e.franjaCuotas !== undefined) {
        const franja = await page.evaluate(() => document.querySelector('.mo-util')?.textContent ?? '');
        check(`${tag} franja de Momentum: ${e.franjaCuotas || 'sin cuotas'}`, e.franjaCuotas ? franja.includes(e.franjaCuotas) : !/cuotas/i.test(franja), `ve: «${franja.trim()}»`);
      }

      await page.goto(`${BASE}/producto/${producto.id}${q}`);
      await asentar(page);
      const ficha = await page.evaluate(() => document.querySelector('main')?.innerText ?? document.body.innerText);
      if (e.cuotasFicha !== undefined) {
        check(`${tag} ficha: ${e.cuotasFicha || 'sin cuotas'}`, e.cuotasFicha ? ficha.includes(e.cuotasFicha) : !/cuotas sin interés/i.test(ficha), (ficha.match(/[^\n]*cuotas[^\n]*/i) ?? ['(nada)'])[0]);
      }
      const agregar = page.getByRole('button', { name: /agregar al carrito|agregar a la bolsa|agregar/i }).first();
      if (await agregar.count()) await agregar.click().catch(() => {});
      await page.waitForTimeout(600);

      await page.goto(`${BASE}/checkout${q}`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(800);
      const metodos = await page.evaluate(() => [...document.querySelectorAll('input[name="metodo-pago"]')].map((i) => i.value));
      check(`${tag} checkout: ${e.checkout.join(', ') || 'sin medios'}`, JSON.stringify(metodos) === JSON.stringify(e.checkout), `ve: ${metodos.join(', ') || '(ninguno)'}`);
      const sinRespaldo = pie.filter((l) => !metodos.includes(LABEL_METHOD(l)));
      check(`${tag} todo lo del pie se cobra en el checkout`, sinRespaldo.length === 0, sinRespaldo.join(', '));
      if (e.tarjeta) {
        const sub = await page.evaluate(() => document.querySelector('input[name="metodo-pago"][value="tarjeta"]')?.closest('label')?.innerText ?? '');
        check(`${tag} checkout, tarjeta: «${e.tarjeta}»`, sub.includes(e.tarjeta), `ve: «${sub.replace(/\s+/g, ' ').trim()}»`);
      }
      if (vista === 'celular' || vista === 'escritorio') await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-checkout.png`), fullPage: true }).catch(() => {});

      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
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
