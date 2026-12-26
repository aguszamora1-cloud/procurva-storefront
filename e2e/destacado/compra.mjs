#!/usr/bin/env node
/**
 * PRODUCTO DESTACADO del inicio (minorista): se compra ahí mismo. Supabase
 * simulado, sin red real; escritorio y celular.
 *
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5271 --strictPort
 *   PW_DIR=<carpeta con node_modules/playwright> BASE=http://127.0.0.1:5271 node e2e/destacado/compra.mjs
 *
 *  D1 color y talle en la sección; el talle sin stock queda deshabilitado
 *  D2 el botón dice qué falta y se habilita con todo elegido
 *  D3 elegir color cambia la foto; elegir talle actualiza el precio
 *  D4 la línea del carrito es IDÉNTICA a la que agrega la ficha
 *  D5 «Comprar ahora» lleva al checkout con el producto
 *  D6 sección con fondo oscuro: los selectores se leen (contraste ≥ 4,5)
 *  D7 producto agotado: botón «SIN STOCK» deshabilitado · D8 sin desborde ni errores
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
const BASE = process.env.BASE || 'http://127.0.0.1:5271';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/destacado'));
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const REMERA = '11111111-1111-4111-8111-111111111111';
const AGOTADA = '11111111-1111-4111-8111-222222222222';
const K_CART = 'procurva_storefront_cart_v1';
const vid = (p, n) => `44444444-4444-4444-8${String(p).padStart(3, '0')}-${String(n).padStart(12, '0')}`;
const img = (n) => `${MOCK_URL}/img/${n}.jpg`;
const imagenes = { 'negra.jpg': await imagen(800, 1000, 'Negra', 0), 'blanca.jpg': await imagen(800, 1000, 'Blanca', 200) };
const variante = (id, color, size, stock, foto) => ({ id, company_id: COMPANY, color, size, stock, price: null, sku: null, image_url: foto });
const base = {
  company_id: COMPANY, description: 'Producto sintético.', status: 'Activo', compare_at_price: null, product_media: [], catalog_visible: true,
  created_at: '2026-11-20T12:00:00-03:00', is_featured: false, is_new_arrival: false, track_stock: true, categories: ['Remeras'],
  retail_price: 35715, retail_price_transfer: 25000, retail_price_card: 35715,
};
const products = [
  {
    ...base, id: REMERA, name: 'Remera básica', image_url: img('negra'), images: [img('negra'), img('blanca')],
    size_price_adjustments: { XL: { type: 'amount', value: 5000 } },
    product_variants: [
      variante(vid(1, 1), 'Negro', 'M', 3, img('negra')), variante(vid(1, 2), 'Negro', 'L', 0, img('negra')), variante(vid(1, 3), 'Negro', 'XL', 2, img('negra')),
      variante(vid(1, 4), 'Blanco', 'M', 4, img('blanca')), variante(vid(1, 5), 'Blanco', 'L', 2, img('blanca')), variante(vid(1, 6), 'Blanco', 'XL', 1, img('blanca')),
    ],
  },
  { ...base, id: AGOTADA, name: 'Remera agotada', image_url: img('negra'), images: [img('negra')], product_variants: [variante(vid(2, 1), 'Negro', 'M', 0, img('negra'))] },
];
const datos = (productId, colores = {}) => ({
  tienda: {
    company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail', slug: 'prueba',
    requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
    settings: { color_primary: '#e60000', color_accent: '#e60000', newsletter_popup_enabled: false, whatsapp: '5493415550000' },
  },
  tablas: {
    products,
    catalog_custom_sections: [{
      id: '00000000-0000-4000-8000-0000000000fd', company_id: COMPANY, catalog_type: 'retail', store_key: 'retail', section_type: 'featured_product', label: 'Destacado',
      content: { items: [{ product_id: productId, label: 'Imperdible', body: '' }], image_side: 'left', ...colores }, is_visible: true, page_context: 'home', position: 1,
    }],
  },
  envios: [], imagenes, rpc: {},
});

let fallas = 0;
const check = (n, ok, d = '') => { if (!ok) fallas++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${d ? ` — ${d}` : ''}`); };
const SEC = '[data-seccion="producto-destacado"]';
const chip = (root, grupo, t) => root.locator(`[role="radiogroup"][aria-label="${grupo}"] label[title="${t}"]`);
const carrito = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), K_CART);

const browser = await chromium.launch();
async function abrir(vp, data, ruta = '/') {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  const log = await installMock(ctx, data, { base: BASE });
  const page = await ctx.newPage();
  page.errores = [];
  page.on('pageerror', (e) => page.errores.push(e.message));
  await page.goto(BASE + ruta, { waitUntil: 'domcontentloaded' });
  return { ctx, page, log };
}
async function seccion(page) {
  const sec = page.locator(SEC);
  await sec.locator('[data-destacado-compra]').waitFor({ timeout: 45000 });
  await sec.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle').catch(() => {});
  return sec;
}

/** Todos los recorridos comparten el servidor; los dos tamaños corren a la vez. */
async function correr(vp) {
  {
    const { ctx, page } = await abrir(vp, datos(REMERA));
    const sec = await seccion(page);
    const cta = sec.locator('[data-destacado-compra] button').nth(-2);
    check(`${vp} D1 viene elegido el color de la foto`, await chip(sec, 'Color', 'Negro').locator('input').isChecked());
    check(`${vp} D1 talle sin stock deshabilitado`, await chip(sec, 'Talle', 'L').locator('input').isDisabled());
    check(`${vp} D2 pide el talle`, (await cta.innerText()).trim() === 'ELEGÍ UN TALLE' && (await cta.isDisabled()), await cta.innerText());
    await sec.screenshot({ path: path.join(OUT, `${vp}-1-sin-talle.png`) });
    await chip(sec, 'Color', 'Blanco').click();
    await page.waitForTimeout(200);
    check(`${vp} D3 la foto pasa al color elegido`, (await sec.locator('img').first().getAttribute('src')).includes('blanca'));
    await chip(sec, 'Talle', 'M').click();
    await page.waitForTimeout(200);
    const antes = await sec.innerText();
    await chip(sec, 'Talle', 'XL').click();
    await page.waitForTimeout(200);
    check(`${vp} D3 el precio sigue al talle`, antes.includes('25.000') && !(await sec.innerText()).includes('25.000'));
    check(`${vp} D2 listo para agregar`, (await cta.innerText()).trim() === 'AGREGAR AL CARRITO' && !(await cta.isDisabled()));
    await sec.screenshot({ path: path.join(OUT, `${vp}-2-elegido.png`) });
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await cta.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `${vp}-3-carrito.png`) });
    const desdeInicio = await carrito(page);
    check(`${vp} D8 sin desborde ni errores`, desborde <= 0 && page.errores.length === 0, `${desborde}px ${page.errores.join('|')}`);
    await ctx.close();

    const f = await abrir(vp, datos(REMERA), `/producto/${REMERA}`);
    const main = f.page.locator('body');
    await chip(main, 'Color', 'Blanco').first().click();
    await chip(main, 'Talle', 'XL').first().click();
    await f.page.getByRole('button', { name: 'AGREGAR AL CARRITO' }).locator('visible=true').first().click();
    await f.page.waitForTimeout(500);
    const desdeFicha = await carrito(f.page);
    check(`${vp} D4 misma línea de carrito que la ficha`, desdeInicio.length === 1 && JSON.stringify(desdeInicio) === JSON.stringify(desdeFicha),
      `${desdeInicio[0]?.color} ${desdeInicio[0]?.size} $${desdeInicio[0]?.unit_price} / contado $${desdeInicio[0]?.unit_price_cash}`);
    await f.ctx.close();
  }
  {
    const { ctx, page } = await abrir(vp, datos(REMERA, { background_color: '#111111', text_color: '#ffffff' }));
    const sec = await seccion(page);
    await chip(sec, 'Talle', 'M').click();
    await page.waitForTimeout(300);
    await sec.screenshot({ path: path.join(OUT, `${vp}-4-fondo-oscuro.png`) });
    const peor = await sec.locator('[data-destacado-compra]').evaluate((root) => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const sobre = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
      const fondo = (el) => { const capas = []; for (let n = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) capas.push(c); if (c[3] > 0.99) break; } return capas.reverse().reduce((b, c) => sobre(c, b), [255, 255, 255]); };
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...root.querySelectorAll('p, p span, label')].filter((e) => e.textContent.trim()).map((e) => {
        const bg = fondo(e); const [a, b] = [lum(sobre(rgba(getComputedStyle(e).color), bg)), lum(bg)].sort((x, y) => y - x);
        return { t: e.textContent.trim(), r: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
      }).sort((x, y) => x.r - y.r)[0];
    });
    check(`${vp} D6 fondo oscuro legible`, peor.r >= 4.5, `mínimo ${peor.r} en «${peor.t}»`);
    await sec.getByRole('button', { name: 'Comprar ahora' }).click();
    await page.waitForURL(/\/checkout/, { timeout: 15000 }).catch(() => {});
    check(`${vp} D5 «Comprar ahora» va al checkout`, page.url().includes('/checkout') && (await carrito(page)).length === 1, page.url());
    await ctx.close();
  }
  {
    const { ctx, page } = await abrir(vp, datos(AGOTADA));
    const sec = await seccion(page);
    const cta = sec.locator('[data-destacado-compra] button').nth(-2);
    check(`${vp} D7 agotado`, (await cta.innerText()).trim() === 'SIN STOCK' && (await cta.isDisabled()), await cta.innerText());
    await ctx.close();
  }
}
try {
  await Promise.all(Object.keys(VIEWPORTS).map((vp) => correr(vp).catch((e) => check(`${vp} recorrido completo`, false, e.message.split('\n')[0]))));
} finally {
  await browser.close();
  await cerrarImagenes();
}
console.log(fallas ? `${fallas} FALLA(S)` : 'TODO OK');
process.exit(fallas ? 1 : 0);
