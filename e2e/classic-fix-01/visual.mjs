#!/usr/bin/env node
/**
 * CLASSIC-FIX-01 · Bloque B en navegador: portada, links, esquinas y volanta.
 *
 *   BASE=http://127.0.0.1:5231 OUT=<capturas> node e2e/classic-fix-01/visual.mjs
 *   (mismo vite con Supabase simulado que pagos.mjs; EXPECT_FAIL=1 contra main)
 *
 * H5 · Portada de Classic, a sangre y con el botón entero en la primera pantalla:
 *   foto horizontal y vertical × encuadre cover y contain × encabezado Classic,
 *   Inline y Stacked × con y sin barra comercial, en 6 pantallas (de 1280×720 a
 *   1920×1080, tablet vertical y apaisada) y celular. Mide también los saltos
 *   de diseño (CLS) durante la carga.
 * H3 · Links del diseñador y de la portada: los de la tienda navegan en la misma
 *   pestaña (también una URL completa de la propia tienda); los de afuera abren
 *   otra pestaña con noopener.
 * H4 · Banners con esquinas rectas: radio 0; redondeadas: radio > 0.
 * H2 · Destacados sin «Lo más buscado»; la volanta propia del comercio sí sale.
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
const imagenes = {
  'horizontal.jpg': await imagen(1600, 900, 'Portada horizontal', 200),
  'vertical.jpg': await imagen(1200, 1500, 'Portada vertical', 20),
  'prenda.jpg': await imagen(800, 1000, 'Prenda', 260),
  'banner1.jpg': await imagen(1200, 800, 'Banner 1', 120),
  'banner2.jpg': await imagen(1200, 800, 'Banner 2', 160),
  'banner3.jpg': await imagen(1200, 800, 'Banner 3', 300),
};
const img = (n) => `${MOCK_URL}/img/${n}`;
const producto = (i) => ({
  id: `11111111-1111-4111-8111-11111111111${i}`,
  company_id: COMPANY,
  name: `Prenda ${i}`,
  description: 'Producto sintético para pruebas.',
  status: 'Activo',
  retail_price: 30000 + i * 1000,
  image_url: img('prenda.jpg'),
  images: [img('prenda.jpg')],
  product_media: [],
  categories: ['Remeras'],
  catalog_visible: true,
  created_at: '2026-11-20T12:00:00-03:00',
  is_featured: true,
  is_new_arrival: true,
  track_stock: false,
  product_variants: [{ id: `22222222-2222-4222-8222-22222222222${i}`, size: 'Único', color: 'Negro', stock: 0, image_url: null }],
});
const productos = [1, 2, 3, 4].map(producto);

function tienda(settings, extra = {}) {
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
      settings: { color_primary: '#111111', color_accent: '#111111', color_background: '#ffffff', newsletter_popup_enabled: false, ...settings },
    },
    tablas: { products: productos, catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [], ...extra.tablas },
    rpc: { get_home_section_pins: productos.map((p) => ({ section: 'featured', product_id: p.id })) },
    envios: [],
    imagenes,
  };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function abrir(browser, datos, viewport, q = '', opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const log = await installMock(ctx, datos, { base: BASE });
  await ctx.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (err) => errores.push(err.message));
  await page.goto(`${BASE}/${q}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  return { ctx, page, log, errores };
}

// ── H5 · portada ─────────────────────────────────────────────────────────────
const PANTALLAS = {
  '1280x720': { width: 1280, height: 720 },
  '1366x768': { width: 1366, height: 768 },
  '1440x900': { width: 1440, height: 900 },
  '1920x1080': { width: 1920, height: 1080 },
  'tablet-820x1180': { width: 820, height: 1180 },
  'tablet-1180x820': { width: 1180, height: 820 },
  'celular-390x844': { width: 390, height: 844 },
};
const HERO_BASE = {
  hero_title: 'Welcome to the club',
  hero_subtitle: 'Nueva temporada',
  hero_cta_text: 'Ver la colección',
  hero_cta_link: '/productos',
  hero_cta_style: { shape: 'square', size: 'lg', variant: 'light' },
};
const BARRA = { storefront_announcement: 'Envíos a todo el país\nWelcome to the club', top_bar_animated: true };

const portadas = [];
for (const foto of ['horizontal', 'vertical'])
  for (const fit of ['cover', 'contain'])
    for (const header of ['classic', 'inline', 'stacked'])
      for (const barra of [true, false]) portadas.push({ foto, fit, header, barra });

async function portada(browser) {
  for (const p of portadas) {
    const id = `h5-${p.foto}-${p.fit}-${p.header}-${p.barra ? 'barra' : 'sinbarra'}`;
    if (SOLO && !SOLO.test(id)) continue;
    const datos = tienda({ ...HERO_BASE, ...(p.barra ? BARRA : {}), hero_image_url: img(`${p.foto}.jpg`), hero_fit: p.fit });
    const q = p.header === 'classic' ? '' : `?pc_dev_header=${p.header}`;
    // Todas las pantallas con cover; contain sólo en las de escritorio más comunes.
    const pantallas = p.fit === 'cover' ? Object.keys(PANTALLAS) : ['1366x768', '1440x900', 'celular-390x844'];
    for (const pn of pantallas) {
      const vp = PANTALLAS[pn];
      const movil = vp.width < 768;
      const { ctx, page, errores } = await abrir(browser, datos, vp, q, movil ? { isMobile: true, hasTouch: true } : {});
      const m = await page.evaluate(() => {
        const h1 = [...document.querySelectorAll('section h1')].find((h) => /welcome/i.test(h.textContent));
        const sec = h1?.closest('section');
        const cta = sec && [...sec.querySelectorAll('a')].find((a) => /ver la colección/i.test(a.textContent));
        const box = sec?.querySelector('div.relative');
        const r = (el) => el?.getBoundingClientRect();
        return {
          vh: innerHeight,
          vw: innerWidth,
          sec: r(sec) && { top: r(sec).top, bottom: r(sec).bottom, left: r(sec).left, width: r(sec).width },
          box: r(box) && { bottom: r(box).bottom, height: r(box).height },
          h1Top: r(h1)?.top,
          cta: r(cta) && { top: r(cta).top, bottom: r(cta).bottom },
          cls: window.__cls,
        };
      });
      const tag = `[${id} · ${pn}]`;
      const visible = m.cta && m.cta.bottom <= m.vh + 0.5 && m.cta.top >= (m.sec?.top ?? 0) - 0.5;
      check(`${tag} botón entero en la primera pantalla`, visible, m.cta ? `botón ${Math.round(m.cta.top)}–${Math.round(m.cta.bottom)} de ${m.vh}` : 'sin botón');
      check(`${tag} título visible`, m.h1Top != null && m.h1Top >= 0 && m.h1Top < m.vh, `título en ${Math.round(m.h1Top ?? -1)}`);
      check(`${tag} portada a sangre`, m.sec && Math.abs(m.sec.left) < 0.5 && Math.abs(m.sec.width - m.vw) < 1.5, m.sec ? `x=${m.sec.left} ancho ${m.sec.width}/${m.vw}` : '');
      if (!movil && p.fit === 'cover') {
        check(`${tag} llena el alto visible sin pasarse`, m.box && Math.abs(m.box.bottom - m.vh) <= 1.5, m.box ? `termina en ${Math.round(m.box.bottom)} de ${m.vh}` : '');
      }
      check(`${tag} sin saltos de diseño (CLS < 0,05)`, m.cls < 0.05, `CLS ${m.cls.toFixed(4)}`);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 160));
      if (['1440x900', 'celular-390x844', '1366x768', 'tablet-820x1180'].includes(pn) && p.barra && p.header !== 'inline')
        await page.screenshot({ path: path.join(OUT, `${id}-${pn}.png`) });
      await ctx.close();
    }
  }
}

// ── H3 · links, H4 · esquinas, H2 · volanta ─────────────────────────────────
const SEC = (id, content) => ({
  id,
  company_id: COMPANY,
  catalog_type: 'retail',
  section_type: 'banner',
  label: `Banner ${id}`,
  content,
  is_visible: true,
  page_context: 'home',
  position: 0,
  created_at: '2026-11-20T12:00:00-03:00',
});
const ID_UNO = 'aaaaaaaa-0000-4000-8000-000000000001';
const ID_SCROLL = 'aaaaaaaa-0000-4000-8000-000000000002';
const ID_CARRUSEL = 'aaaaaaaa-0000-4000-8000-000000000003';

function datosLinks(corners, featuredLabel) {
  return tienda(
    {
      ...HERO_BASE,
      corners,
      sections_order: ['hero', `custom:${ID_UNO}`, `custom:${ID_SCROLL}`, `custom:${ID_CARRUSEL}`, 'featured'],
      ...(featuredLabel !== undefined ? { section_titles: { featured: { title: 'Destacados', subtitle: featuredLabel } } } : {}),
    },
    {
      tablas: {
        catalog_banners: [{ id: 'bbbbbbbb-0000-4000-8000-000000000001', company_id: COMPANY, image_url: img('horizontal.jpg'), image_url_mobile: null, link_url: '/categoria/Remeras', sort_order: 0, active: true, store_key: '' }],
        catalog_custom_sections: [
          SEC(ID_UNO, { images: [{ image_url: img('banner1.jpg'), link_url: '/productos', alt_text: 'Banner interno' }] }),
          SEC(ID_SCROLL, {
            display_mode: 'scroll',
            images: [
              { image_url: img('banner1.jpg'), link_url: '/categoria/Remeras', alt_text: 'Scroll interno' },
              { image_url: img('banner2.jpg'), link_url: 'https://example.org/lookbook', alt_text: 'Scroll externo' },
              { image_url: img('banner3.jpg'), link_url: `${BASE}/productos`, alt_text: 'Scroll misma tienda' },
            ],
          }),
          SEC(ID_CARRUSEL, {
            display_mode: 'carousel',
            autoplay: false,
            images: [
              { image_url: img('banner2.jpg'), link_url: 'instagram.com/tienda', alt_text: 'Carrusel externo' },
              { image_url: img('banner3.jpg'), link_url: '/productos', alt_text: 'Carrusel interno' },
            ],
          }),
        ],
      },
    },
  );
}

async function links(browser) {
  for (const [vn, vp] of [['escritorio', { width: 1440, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    const tag = `[links · ${vn}]`;
    if (SOLO && !SOLO.test('links')) continue;
    const { ctx, page, errores } = await abrir(browser, datosLinks('square'), vp, '', vp.width < 768 ? { isMobile: true, hasTouch: true } : {});
    const attrs = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('a[aria-label]')].map((a) => [a.getAttribute('aria-label'), { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') }]),
      ),
    );
    const interno = (k, ruta) =>
      check(`${tag} «${k}» navega en la misma pestaña a ${ruta}`, attrs[k] && attrs[k].target !== '_blank' && attrs[k].href === ruta, JSON.stringify(attrs[k] ?? null));
    const externo = (k, url) =>
      check(`${tag} «${k}» abre afuera, en otra pestaña y con noopener`, attrs[k] && attrs[k].target === '_blank' && /noopener/.test(attrs[k].rel ?? '') && attrs[k].href === url, JSON.stringify(attrs[k] ?? null));
    interno('Banner interno', '/productos');
    interno('Scroll interno', '/categoria/Remeras');
    interno('Scroll misma tienda', '/productos');
    interno('Carrusel interno', '/productos');
    externo('Scroll externo', 'https://example.org/lookbook');
    externo('Carrusel externo', 'https://instagram.com/tienda');
    // Portada (banner de catalog_banners con link interno).
    const portadaLink = await page.evaluate(() => {
      const a = document.querySelector('section a[href="/categoria/Remeras"]:not([aria-label])');
      return a ? { target: a.getAttribute('target') } : null;
    });
    check(`${tag} portada con link interno: misma pestaña`, portadaLink && portadaLink.target !== '_blank', JSON.stringify(portadaLink));

    // Click real: una sola pestaña, la URL cambia sin recargar la tienda.
    const antes = ctx.pages().length;
    await page.evaluate(() => (window.__sinRecarga = true));
    await page.locator('a[aria-label="Banner interno"]').click();
    await page.waitForURL('**/productos');
    const sigue = await page.evaluate(() => window.__sinRecarga === true);
    check(`${tag} click en banner interno: misma pestaña, sin recargar`, ctx.pages().length === antes && sigue, `pestañas ${ctx.pages().length}, sin recarga ${sigue}`);
    check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 160));
    if (vn === 'escritorio') {
      await page.goto(`${BASE}/`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.locator('a[aria-label="Scroll interno"]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(OUT, `h3-h4-banners-rectos-${vn}.png`) });
    }
    await ctx.close();
  }
}

async function esquinas(browser) {
  if (SOLO && !SOLO.test('esquinas')) return;
  for (const corners of ['square', 'soft', 'rounded']) {
    const { ctx, page } = await abrir(browser, datosLinks(corners), { width: 1440, height: 900 });
    await page.locator('a[aria-label="Scroll interno"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({
      scroll: getComputedStyle(document.querySelector('a[aria-label="Scroll interno"] img')).borderTopLeftRadius,
      tarjeta: getComputedStyle(document.querySelector('a[href*="/producto/"] img') ?? document.body).borderTopLeftRadius,
    }));
    const px = parseFloat(r.scroll);
    check(
      `[esquinas ${corners}] banner en scroll ${corners === 'square' ? 'recto (0 px)' : 'redondeado (> 0 px)'}`,
      corners === 'square' ? px === 0 : px > 0,
      `banner ${r.scroll}, tarjeta ${r.tarjeta}`,
    );
    await ctx.close();
  }
}

async function volanta(browser) {
  if (SOLO && !SOLO.test('volanta')) return;
  for (const [caso, label, espera] of [
    ['de fábrica', undefined, null],
    ['propia del comercio', 'Elegidos por nosotras', 'Elegidos por nosotras'],
  ]) {
    const { ctx, page } = await abrir(browser, datosLinks('square', label), { width: 1440, height: 900 });
    for (let y = 0; y < 6000; y += 600) {
      await page.evaluate((v) => scrollTo(0, v), y);
      await page.waitForTimeout(60);
    }
    const texto = await page.evaluate(() => document.querySelector('main').innerText);
    check(`[volanta ${caso}] Destacados ${espera ? `con «${espera}»` : 'sin «Lo más buscado»'}`, espera ? texto.toLocaleLowerCase('es').includes(espera.toLocaleLowerCase('es')) : !/lo más buscado/i.test(texto) && /destacados/i.test(texto));
    await ctx.close();
  }
}

const browser = await chromium.launch();
try {
  await portada(browser);
  await links(browser);
  await esquinas(browser);
  await volanta(browser);
} finally {
  await browser.close();
  await cerrarImagenes();
}
const malas = results.filter((r) => !r.ok);
console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
process.exit(malas.length && !EXPECT_FAIL ? 1 : 0);
