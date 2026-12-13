#!/usr/bin/env node
/**
 * CLASSIC-FIX-01 · Bloque D en navegador: pasos de compra (H9), sin «Más
 * elegido» (H10) y «Compra protegida» sólo si todo se cobra por Mercado Pago.
 *
 *   BASE=http://127.0.0.1:5231 OUT=<capturas> node e2e/classic-fix-01/cierre.mjs
 *   (mismo vite con Supabase simulado que pagos.mjs; EXPECT_FAIL=1 contra main)
 *
 * Por escenario, en escritorio y celular:
 *  - ficha de Classic, Momentum, Atelier y Distrito: «Así funciona tu compra»
 *    sólo con pasos del comercio y sin promesas de fábrica; escalones sin «Más
 *    elegido», con el mismo precio y el ahorro real;
 *  - inicio de Classic: los sellos; inicio de Momentum y Atelier con el título
 *    de los destacados borrado por el comercio: el de fábrica es neutro.
 * Cada plantilla se abre en una pestaña nueva (la vista previa queda guardada
 * en la pestaña).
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
// Escalón «Lleva 2» con 15 % y la estrella del comercio (is_featured).
const ESCALONES = [{ company_id: COMPANY, category_name: 'Remeras', is_active: true, variant_per_unit: true, tiers: [{ min_quantity: 2, discount_pct: 15, is_featured: true }] }];
const PRECIO_LLEVA_2_TOTAL = /\$\s?45\.900/; // 27.000 × 0,85 = 22.950 por unidad, × 2
const CADETE = { id: 'cadete', name: 'Cadete', type: 'domicilio', cost: 2500, allowsCash: true, isActive: true };
const WA = '5493415550000';
const FABRICA = [
  { name: 'Comprás online', detail: 'Pagás con tarjeta, transferencia o efectivo', state: 'done' },
  { name: 'Preparamos tu pedido', detail: 'En 24hs hábiles', state: 'done' },
  { name: 'Te lo enviamos', detail: 'Envío gratis · 2-5 días al interior', state: 'current' },
  { name: 'Recibís en tu casa', detail: 'Con seguimiento en tiempo real', state: 'pending' },
];
const PROMESAS = /24\s?hs|env[ií]o gratis|seguimiento en tiempo real|tarjeta, transferencia o efectivo/i;

const ESCENARIOS = [
  { id: 'd01-sin-pasos', s: {}, pasos: null, sellos: [] },
  { id: 'd02-pasos-de-fabrica-guardados', s: { purchase_flow_steps: FABRICA.map((p) => ({ ...p })) }, pasos: null, sellos: [] },
  {
    id: 'd03-pasos-propios-y-de-fabrica',
    s: {
      purchase_flow_steps: [
        { ...FABRICA[0], detail: 'Pagás con transferencia' },
        FABRICA[1],
        { name: 'Retirás en el local', detail: 'Lunes a viernes de 10 a 18', state: 'pending' },
      ],
    },
    pasos: ['Pagás con transferencia', 'Preparamos tu pedido', 'Retirás en el local', 'Lunes a viernes de 10 a 18'],
    sellos: [],
  },
  { id: 'd04-mp-solo', s: { mercadopago_enabled: true }, pasos: null, sellos: ['Pagás como quieras', 'Compra protegida'] },
  { id: 'd05-mp-y-efectivo', s: { mercadopago_enabled: true, whatsapp: WA }, envios: [CADETE], pasos: null, sellos: ['Abonás al recibir', 'Pagás como quieras'] },
  {
    id: 'd06-mp-y-cuenta-bancaria',
    s: { mercadopago_enabled: true, transfer_enabled: true, transfer_account: { alias: 'tienda.prueba', holder: 'Tienda de Prueba' } },
    pasos: null,
    sellos: ['Pagás como quieras'],
  },
  // El comercio borró el título de los destacados: las plantillas usan el suyo de fábrica.
  { id: 'd07-titulo-destacados-borrado', s: { section_titles: { featured: { title: '' } } }, pasos: null, sellos: [], titulos: true },
];

function datos(e) {
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail', slug: 'prueba',
      requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
      settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, hero_image_url: `${MOCK_URL}/img/horizontal.jpg`, quantityTiersShowSavings: true, ...e.s },
    },
    tablas: { products: [producto], category_volume_tiers: ESCALONES, catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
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

async function abrir(ctx, url, errores) {
  const page = await ctx.newPage();
  page.on('pageerror', (err) => errores.push(err.message));
  await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  return page;
}
const textoDe = (page) => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText);

const browser = await chromium.launch();
try {
  for (const e of ESCENARIOS) {
    if (SOLO && !SOLO.test(e.id)) continue;
    for (const [vista, opts] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos(e), { base: BASE });
      const errores = [];
      const tag = `[${e.id} · ${vista}]`;

      // Fichas: Classic primero y cada plantilla en su pestaña.
      for (const [plantilla, q] of [['Classic', ''], ['Momentum', '?pc_dev_tpl=momentum'], ['Atelier', '?pc_dev_tpl=atelier'], ['Distrito', '?pc_dev_tpl=distrito']]) {
        const page = await abrir(ctx, `${BASE}/producto/${producto.id}${q}`, errores);
        const texto = await textoDe(page);
        const seccion = /As[ií] funciona tu compra/i.test(texto);
        if (e.pasos) {
          check(`${tag} ficha ${plantilla}: «Así funciona tu compra» con los pasos del comercio`, seccion && e.pasos.every((p) => texto.includes(p)), seccion ? '' : '(sin sección)');
        } else {
          check(`${tag} ficha ${plantilla}: sin «Así funciona tu compra»`, !seccion, '');
        }
        check(`${tag} ficha ${plantilla}: ninguna promesa de fábrica (24 hs, envío gratis, seguimiento, medios)`, !PROMESAS.test(texto), (texto.match(PROMESAS) ?? [''])[0]);
        // Escalones: sin «Más elegido», con el mismo precio y el ahorro real.
        check(`${tag} ficha ${plantilla}: escalones sin «Más elegido»`, !/m[aá]s elegido/i.test(texto), (texto.match(/[^\n]*m[aá]s elegido[^\n]*/i) ?? [''])[0]);
        // «Elegí cómo comprar» muestra el total de cada opción: 2 × $22.950 = $45.900.
        check(`${tag} ficha ${plantilla}: «2 remeras» al mismo precio del escalón ($22.950 c/u = $45.900)`, /2 remeras/i.test(texto) && PRECIO_LLEVA_2_TOTAL.test(texto), '');
        check(`${tag} ficha ${plantilla}: ahorro real («Ahorrás $8.100»)`, /Ahorr[aá]s \$\s?8\.100/i.test(texto), (texto.match(/[^\n]*Ahorr[aá]s[^\n]*/i) ?? ['(sin ahorro)'])[0]);
        if (plantilla === 'Classic' && vista === 'celular') await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-ficha.png`), fullPage: true });
        await page.close();
      }

      // Inicio de Classic: sellos.
      {
        const page = await abrir(ctx, `${BASE}/`, errores);
        const sellos = await page.evaluate(() => {
          const g = document.querySelector('[data-trust-badges]') ?? [...document.querySelectorAll('main div.grid')].find((d) => d.querySelectorAll(':scope > div > span.mb-2 svg').length >= 1);
          if (!g) return [];
          return [...g.children].filter((c) => getComputedStyle(c).visibility !== 'hidden').map((c) => c.innerText.trim()).filter(Boolean);
        });
        check(`${tag} sellos: ${e.sellos.length ? e.sellos.join(' · ') : 'ninguno'}`, JSON.stringify(sellos.map((s) => s.toLowerCase())) === JSON.stringify(e.sellos.map((s) => s.toLowerCase())), `ve: ${sellos.join(' · ') || '(ninguno)'}`);
        if (vista === 'escritorio' && /^d0[456]/.test(e.id)) await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-inicio.png`) });
        await page.close();
      }

      // Inicio de Momentum y Atelier: el título de fábrica de los destacados.
      if (e.titulos) {
        for (const [plantilla, q] of [['Momentum', '?pc_dev_tpl=momentum'], ['Atelier', '?pc_dev_tpl=atelier']]) {
          const page = await abrir(ctx, `${BASE}/${q}`, errores);
          const texto = await textoDe(page);
          check(`${tag} inicio ${plantilla}: destacados como «Destacados», sin afirmar popularidad`, /destacados/i.test(texto) && !/m[aá]s vendidos|lo m[aá]s elegido/i.test(texto), (texto.match(/[^\n]*(m[aá]s vendidos|m[aá]s elegido)[^\n]*/i) ?? [''])[0]);
          if (vista === 'escritorio') await page.screenshot({ path: path.join(OUT, `${e.id}-${vista}-inicio-${plantilla.toLowerCase()}.png`) });
          await page.close();
        }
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
