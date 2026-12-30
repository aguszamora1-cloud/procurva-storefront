#!/usr/bin/env node
/**
 * VOLANTA CON MOVIMIENTO del Producto destacado. Supabase simulado, sin red real.
 * Mismo servidor y variables que compra.mjs (PW_DIR, BASE, OUT).
 *
 *  E1 sin efecto: el texto de siempre · E2 cada efecto se mueve de verdad
 *  E3 no desplaza el título ni desborda · E4 contraste ≥ 4,5 con cualquier color
 *  E7 «Texto de color» legible, sin caja · E8 etiqueta arriba del nombre en las tarjetas
 *  E5 el lector de pantalla lee el texto una sola vez · E6 con «menos movimiento» queda quieta y entera
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { cerrarImagenes, imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.join(process.env.PW_DIR || path.resolve(HERE, '../..'), 'package.json'))('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5271';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/destacado'));
fs.mkdirSync(OUT, { recursive: true });
const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const ID = '11111111-1111-4111-8111-111111111111';
const foto = `${MOCK_URL}/img/negra.jpg`;
const imagenes = { 'negra.jpg': await imagen(800, 1000, 'Negra', 0) };
const datos = (extra, label) => ({
  tienda: {
    company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail', slug: 'prueba',
    requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
    settings: { color_primary: '#111111', color_accent: '#e60000', newsletter_popup_enabled: false, whatsapp: '5493415550000' },
  },
  tablas: {
    products: [{
      company_id: COMPANY, id: ID, name: 'Remera básica', description: '', status: 'Activo', compare_at_price: null, product_media: [], catalog_visible: true,
      created_at: '2026-11-20T12:00:00-03:00', is_featured: false, is_new_arrival: false, track_stock: true, categories: ['Remeras'],
      retail_price: 35715, retail_price_transfer: 25000, retail_price_card: 35715, image_url: foto, images: [foto],
      product_variants: [{ id: '44444444-4444-4444-8001-000000000001', company_id: COMPANY, color: 'Negro', size: 'M', stock: 3, price: null, sku: null, image_url: foto }],
    }],
    catalog_custom_sections: [{
      id: '00000000-0000-4000-8000-0000000000fd', company_id: COMPANY, catalog_type: 'retail', store_key: 'retail', section_type: 'featured_product', label: 'Destacado',
      content: { items: [{ product_id: ID, label }], image_side: 'left', ...extra }, is_visible: true, page_context: 'home', position: 1,
    }],
  },
  envios: [], imagenes, rpc: {},
});
let fallas = 0;
const check = (n, ok, d = '') => { if (!ok) fallas++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${n}${d ? ` — ${d}` : ''}`); };
const browser = await chromium.launch();

async function caso(nombre, extra, { ancho = 1280, label = 'Imperdible', quieto = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2, reducedMotion: quieto ? 'reduce' : 'no-preference' });
  await installMock(ctx, datos(extra, label), { base: BASE });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const sec = page.locator('[data-seccion="producto-destacado"]');
  await sec.locator('[data-destacado-compra]').waitFor({ timeout: 45000 });
  await sec.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const et = sec.locator('h2').locator('xpath=preceding-sibling::p');
  if (!extra.label_effect) {
    check(`E1 ${nombre}`, (await et.innerHTML()) === label && (await et.getAttribute('data-efecto')) === null);
  } else if (extra.label_effect === 'texto') {
    const d = await et.evaluate((p) => ({ t: p.textContent, c: getComputedStyle(p).color, b: getComputedStyle(p).backgroundColor }));
    check(`E7 ${nombre}`, d.t === label && d.b === 'rgba(0, 0, 0, 0)', d.c);
    await page.waitForTimeout(900);
    const caja = await et.boundingBox();
    await page.screenshot({ path: path.join(OUT, `etiqueta-${nombre}.png`), clip: { x: Math.max(0, caja.x - 12), y: caja.y - 10, width: 380, height: caja.height + 66 } });
  } else {
    // Se fija el reloj de las animaciones: misma captura siempre, sin esperar.
    const cuadro = (t) => page.evaluate((ms) => {
      const p = document.querySelector('[data-efecto]');
      const as = p.getAnimations({ subtree: true });
      as.forEach((a) => { a.pause(); a.currentTime = ms; });
      const y = document.querySelector('[data-seccion="producto-destacado"] h2').getBoundingClientRect().top - p.getBoundingClientRect().top;
      return { n: as.length, y, r: p.getBoundingClientRect().toJSON(), estilos: [...p.querySelectorAll('*')].map((e) => { const s = getComputedStyle(e); return s.transform + s.clipPath; }).join() };
    }, t);
    await page.waitForTimeout(900); // que termine de entrar la sección
    const tomas = [];
    for (const t of [0, 500, 1500, 2900, 3100]) {
      tomas.push(await cuadro(t));
      const caja = tomas.at(-1).r;
      await page.screenshot({ path: path.join(OUT, `etiqueta-${nombre}-${t}.png`), clip: { x: Math.max(0, caja.x - 12), y: caja.y - 10, width: Math.min(ancho, 380), height: caja.height + 66 } });
    }
    const distintos = new Set(tomas.map((t) => t.estilos)).size;
    check(`${quieto ? 'E6' : 'E2'} ${nombre}`, quieto ? tomas[0].n === 0 && distintos === 1 : distintos > 1, `${tomas[0].n} animaciones`);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`E3 ${nombre}`, new Set(tomas.map((t) => t.y)).size === 1 && sobra <= 0 && tomas[0].r.right <= ancho, `${Math.round(tomas[0].r.width)}×${Math.round(tomas[0].r.height)}`);
    const { texto, ratio } = await et.evaluate((p) => {
      const copia = p.cloneNode(true);
      copia.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
      const s = getComputedStyle(p.classList.contains('fl-bloque') ? p : p.querySelector('.fl-bloque'));
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x);
      return { texto: copia.textContent.trim(), ratio: (a + 0.05) / (b + 0.05) };
    });
    check(`E4 ${nombre}`, ratio >= 4.5, ratio.toFixed(2));
    check(`E5 ${nombre}`, texto === label, texto);
  }
  check(`sin errores ${nombre}`, errores.length === 0, errores.join('|'));
  await ctx.close();
}
/** Tarjetas del catálogo con la etiqueta arriba del nombre. */
async function tarjetas(position, ancho) {
  const d = datos({}, 'Imperdible');
  d.tienda.settings.badges = { position, custom: { color: '#d43f21' }, low_stock: { enabled: false } };
  const [base] = d.tablas.products;
  d.tablas.products = [
    { ...base, name: 'Remera más vendida', catalog_badge_visible: true, catalog_badge_text: 'Más vendido' },
    { ...base, id: '11111111-1111-4111-8111-333333333333', name: 'Remera sin etiqueta' },
    { ...base, id: '11111111-1111-4111-8111-444444444444', name: 'Remera agotada', product_variants: base.product_variants.map((v) => ({ ...v, id: '44444444-4444-4444-8001-000000000009', stock: 0 })) },
  ];
  d.tablas.catalog_custom_sections = [];
  const ctx = await browser.newContext({ viewport: { width: ancho, height: 1000 }, deviceScaleFactor: 2 });
  await installMock(ctx, d, { base: BASE });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/productos`, { waitUntil: 'domcontentloaded' });
  const card = page.locator('article', { hasText: 'Remera más vendida' }).first();
  await card.waitFor({ timeout: 45000 });
  await page.waitForTimeout(1200);
  const n = `${position} ${ancho}`;
  const enNombre = page.locator('[data-etiqueta-nombre]');
  const foto1 = (await card.locator('div').first().innerText()).trim();
  if (position === 'above-name') {
    check(`E8 ${n}: texto arriba del nombre y no sobre la foto`, (await card.locator('[data-etiqueta-nombre]').innerText()) === 'Más vendido' && foto1 === '', foto1);
    const [a, b] = await Promise.all(['Remera más vendida', 'Remera sin etiqueta'].map((t) => page.locator('article', { hasText: t }).first().evaluate((e) => e.querySelector('h3').getBoundingClientRect().top - e.getBoundingClientRect().top)));
    check(`E8 ${n}: nombres a la misma altura`, Math.abs(a - b) < 1, `${a} / ${b}`);
    const agotada = page.locator('article', { hasText: 'Remera agotada' }).first();
    if (await agotada.count()) check(`E8 ${n}: «Sin stock» sigue sobre la foto`, /sin stock/i.test(await agotada.locator('div').first().innerText()));
    await page.screenshot({ path: path.join(OUT, `tarjetas-${ancho}.png`) });
  } else {
    check(`E8 ${n}: como siempre, sobre la foto`, foto1 === 'Más vendido' && (await enNombre.count()) === 0, foto1);
  }
  await ctx.close();
}
const largo = 'Edición limitada hasta agotar el stock';
const casos = [
  ['sin-efecto', {}],
  ['texto', { label_effect: 'texto', label_color: '#d43f21' }],
  ['texto-fondo-oscuro', { label_effect: 'texto', label_color: '#7a1500', background_color: '#111111', text_color: '#ffffff' }],
  ...['cinta', 'letras', 'barrido'].flatMap((e) => [
    [e, { label_effect: e }],
    [`${e}-celular-largo`, { label_effect: e, label_color: '#f5c400' }, { ancho: 360, label: largo }],
    [`${e}-fondo-oscuro`, { label_effect: e, label_color: '#ffffff', background_color: '#111111', text_color: '#ffffff' }],
    [`${e}-quieta`, { label_effect: e }, { quieto: true }],
  ]),
];
try {
  await caso(...casos[0]); // calienta el servidor
  for (let i = 1; i < casos.length; i += 4) {
    await Promise.all(casos.slice(i, i + 4).map((c) => caso(...c).catch((e) => check(c[0], false, e.message.split('\n')[0]))));
  }
  await Promise.all([['above-name', 1280], ['above-name', 390], ['top-left', 1280]].map((a) => tarjetas(...a).catch((e) => check(`tarjetas ${a}`, false, e.message.split('\n')[0]))));
} finally {
  await browser.close();
  await cerrarImagenes();
}
console.log(fallas ? `${fallas} FALLA(S)` : 'TODO OK');
process.exit(fallas ? 1 : 0);
