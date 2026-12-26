/**
 * VIS-03.A · Prueba real de «Producto destacado» dentro de una plantilla (preparada en A.8, para antes de A.9).
 *
 * La sección propia «Producto destacado» (PR #50 a #55 de la tienda) deja comprar desde el inicio. En
 * las plantillas la pinta el componente de Classic (shared/StoreContent → customSectionNode). Esta prueba
 * abre el inicio en Classic y en la plantilla con la MISMA sección y compara lo que ve el comprador.
 *
 *   node scripts/vis03a/producto-destacado.mjs --classic http://localhost:5491 --plantilla http://localhost:5497 [--salida carpeta]
 *
 *   --classic     servidor de la tienda (Classic en `/`);
 *   --plantilla   servidor con la plantilla en `/` (el de recetas: npm run dev:recipe). Para probar el
 *                 montaje viejo (TemplateApp), el de la tienda con `?pc_dev_tpl=atelier&pc_dev_atelier=2`.
 *
 * Sólo lectura: corta escrituras, funciones y terceros. La sección es sintética: se agrega EN EL NAVEGADOR
 * a la respuesta real de `catalog_custom_sections` (nada se guarda), con dos productos reales de la tienda
 * (los dos primeros del catálogo), así que también prueba el carrusel.
 *
 * Qué comprueba, en 1440 y 390 px:
 *   1. La sección aparece en los dos lados, una sola vez.
 *   2. Mismo texto (volanta, nombre, texto, precio, botón), mismos enlaces y misma foto que en Classic.
 *   3. Carrusel: flechas (escritorio) y puntos pasan al segundo producto; mismo nombre y precio que en Classic.
 *   4. «Ver más detalles» lleva a la ficha de ESE producto, con la plantilla todavía montada.
 *   5. No agrega nada al carrito ni dispara eventos de compra desde el inicio por mirar la sección (la compra ahí mismo: e2e/destacado/compra.mjs).
 *   6. Sin desborde horizontal.
 *   7. Contraste de cada texto de la sección contra su fondo (4,5:1; 3:1 en texto grande), con la opacidad aplicada.
 *   8. Tamaño de los controles táctiles (44 px) en celular: se informa como AVISO (el componente es de Classic).
 *   9. Sin errores de la página.
 *  10. Compra encadenada: en esa ficha, primer color y talle libres y agregar; misma línea de carrito y mismos
 *      eventos del píxel (ViewContent, AddToCart) que Classic. Sólo toca el carrito del navegador de la prueba.
 * Sale con código 1 si hay alguna FALLA.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const CLASSIC = arg('--classic');
const PLANTILLA = arg('--plantilla');
const OUT = arg('--salida') ? resolve(arg('--salida')) : null;
if (!CLASSIC || !PLANTILLA) {
  console.error('Uso: node scripts/vis03a/producto-destacado.mjs --classic URL --plantilla URL [--salida carpeta]');
  process.exit(2);
}
if (OUT) mkdirSync(OUT, { recursive: true });

const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart)/;
const VIEWPORTS = [
  { id: 'escritorio', width: 1440, height: 900, mobile: false },
  { id: 'celular', width: 390, height: 844, mobile: true },
];
const SECTION_ID = '00000000-0000-4000-8000-0000000000fd';
const SEL = '[data-seccion="producto-destacado"]';
const stats = { blocked: 0, thirdParty: 0, injected: 0 };
const rows = [];
const add = (donde, paso, estado, detalle = '') => {
  rows.push({ donde, paso, estado, detalle });
  const mark = estado === 'OK' ? '✔' : estado === 'FALLA' ? '✖' : '·';
  console.log(`${mark} [${donde}] ${paso}: ${estado}${detalle ? ` — ${detalle}` : ''}`);
};

/** Fila sintética de catalog_custom_sections, con la forma que pide useCustomSections. */
function syntheticSection(products, url) {
  const eq = (k) => (url.searchParams.get(k) || '').replace(/^eq\./, '');
  return {
    id: SECTION_ID,
    company_id: eq('company_id'),
    catalog_type: eq('catalog_type') || 'retail',
    section_type: 'featured_product',
    label: 'Producto destacado (prueba)',
    content: {
      items: [
        { product_id: products[0], label: 'Recién llegado', body: 'Texto corto de prueba del producto destacado.' },
        { product_id: products[1], label: 'Lo más pedido', body: 'Segundo producto del carrusel.' },
      ],
      image_side: 'left',
    },
    is_visible: true,
    page_context: 'home',
    position: 9999,
  };
}

async function newContext(browser, vp, products) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  await ctx.route('**/*', async (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { stats.thirdParty++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { stats.blocked++; if (process.env.VIS03A_DEBUG) console.error(`cortado ${q.method()} ${u.pathname}`); return r.abort(); }
    if (supabase && products && q.method() === 'GET' && u.pathname.endsWith('/rest/v1/catalog_custom_sections') && u.searchParams.get('page_context') === 'eq.home') {
      const res = await r.fetch();
      let json;
      try { json = await res.json(); } catch { return r.fulfill({ response: res }); }
      if (!Array.isArray(json)) return r.fulfill({ response: res });
      stats.injected++;
      return r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([...json, syntheticSection(products, u)]) });
    }
    return r.continue();
  });
  await ctx.addInitScript(() => {
    const calls = [];
    Object.defineProperty(window, '__pdFbq', { value: calls });
    Object.defineProperty(window, 'fbq', { value: (...a) => calls.push(JSON.parse(JSON.stringify(a))), writable: false, configurable: false });
    const style = () => {
      const s = document.createElement('style');
      s.textContent = '.z-\\[1100\\]{display:none!important}*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}';
      document.head.appendChild(s);
    };
    if (document.head) style(); else document.addEventListener('DOMContentLoaded', style);
  });
  return ctx;
}

/** Los dos primeros productos del catálogo de la tienda (ids reales, sin leer la base por otro camino). */
async function pickProducts(browser) {
  const ctx = await newContext(browser, VIEWPORTS[0], null);
  const page = await ctx.newPage();
  await page.goto(`${CLASSIC}/productos`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('a[href^="/producto/"]', { timeout: 30000 });
  const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/producto/"]')].map((a) => a.getAttribute('href').split('/')[2].split('?')[0]))].slice(0, 2));
  await ctx.close();
  if (ids.length < 2) throw new Error('la tienda no tiene dos productos en el catálogo');
  return ids;
}

/** Lo que ve el comprador en la sección (el producto visible del carrusel). */
const snapshot = () => {
  const sec = document.querySelector('[data-seccion="producto-destacado"]');
  if (!sec) return null;
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const slide = [...sec.querySelectorAll('h2')].map((h) => h.closest('div.animate-fade-in, div.hidden') || h.parentElement).find((d) => d && visible(d)) || sec;
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a >= 0.99) return c.rgb; }
    return [255, 255, 255];
  };
  const opacityOf = (el) => { let o = 1; for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
  const texts = [];
  const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim();
    const el = n.parentElement;
    if (!t || !el || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    if (!fg) continue;
    const own = parse(cs.backgroundColor);
    const bg = own && own.a >= 0.99 ? own.rgb : bgOf(el);
    const a = fg.a * opacityOf(el);
    const mixed = fg.rgb.map((v, i) => v * a + bg[i] * (1 - a));
    const [l1, l2] = [lum(mixed), lum(bg)].sort((x, y) => y - x);
    const px = parseFloat(cs.fontSize);
    const bold = Number(cs.fontWeight) >= 700;
    const strike = cs.textDecorationLine.includes('line-through');
    texts.push({ t: t.slice(0, 40), ratio: Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100, px, grande: px >= 24 || (px >= 18.66 && bold), tachado: strike });
  }
  const img = slide.querySelector('img');
  const controls = [...sec.querySelectorAll('button, a')].filter(visible).map((el) => { const r = el.getBoundingClientRect(); return { n: (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }; });
  return {
    count: document.querySelectorAll('[data-seccion="producto-destacado"]').length,
    text: slide.innerText.replace(/\s+/g, ' ').trim(),
    name: slide.querySelector('h2')?.innerText.trim() ?? '',
    hrefs: [...slide.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
    img: img ? { src: (img.currentSrc || img.src).replace(/^https?:\/\/[^/]+/, ''), ok: img.complete && img.naturalWidth > 0 } : null,
    dots: sec.querySelectorAll('button[aria-label^="Ver producto"]').length,
    arrows: [...sec.querySelectorAll('button[aria-label="Producto siguiente"], button[aria-label="Producto anterior"]')].filter(visible).length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    secOverflow: sec.scrollWidth - sec.clientWidth,
    texts,
    controls,
    cart: localStorage.getItem('procurva_storefront_cart_v1') || '',
    events: (window.__pdFbq || []).filter((c) => c[0] === 'track' && ['AddToCart', 'InitiateCheckout', 'Purchase'].includes(c[1])).length,
  };
};

async function openHome(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(SEL, { timeout: 45000 });
  await page.locator(SEL).scrollIntoViewIfNeeded();
  await page.waitForFunction((sel) => { const s = document.querySelector(sel); return s && s.querySelector('h2') && !s.querySelector('[aria-busy="true"]:not(.hidden)'); }, SEL, { timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForFunction((sel) => { const i = document.querySelector(`${sel} img`); return !i || (i.complete && i.naturalWidth > 0); }, SEL, { timeout: 15000 }).catch(() => {});
}

const browser = await chromium.launch();
let products;
try {
  products = await pickProducts(browser);
  console.log(`Productos de la prueba: ${products.join(', ')}`);
  for (const vp of VIEWPORTS) {
    const lados = {};
    for (const [lado, base] of [['classic', CLASSIC], ['plantilla', PLANTILLA]]) {
      const donde = `${lado} ${vp.id}`;
      const ctx = await newContext(browser, vp, products);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
      if (process.env.VIS03A_DEBUG) {
        const t0 = Date.now();
        const log = (s) => console.error(`  dbg [${donde}] ${String(Date.now() - t0).padStart(6)} ms ${s}`);
        const corto = (u) => { const x = new URL(u); return `${x.hostname === 'localhost' ? '' : x.hostname}${x.pathname}${x.search.slice(0, 80)}`; };
        const interesa = (u) => /supabase\.co/.test(u) || /\/producto\//.test(u);
        page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log(`consola ${m.type()}: ${m.text().slice(0, 240)}`); });
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) log(`navegación → ${corto(f.url())}`); });
        page.on('request', (q) => { if (interesa(q.url())) log(`pide ${q.method()} ${corto(q.url())}`); });
        page.on('requestfinished', async (q) => { if (interesa(q.url())) log(`llegó ${(await q.response())?.status()} ${corto(q.url())}`); });
        page.on('requestfailed', (q) => { if (!/\.(png|jpe?g|webp|avif|woff2?)(\?|$)/.test(q.url())) log(`FALLÓ ${q.method()} ${corto(q.url())} ${q.failure()?.errorText}`); });
      }
      try {
        await openHome(page, base);
      } catch (e) {
        add(donde, '1 la sección aparece', 'FALLA', String(e.message).split('\n')[0]);
        await ctx.close();
        continue;
      }
      const first = await page.evaluate(snapshot);
      if (OUT) await page.locator(SEL).screenshot({ path: resolve(OUT, `${lado}-${vp.id}-1.png`) }).catch(() => {});
      add(donde, '1 la sección aparece una vez', first.count === 1 ? 'OK' : 'FALLA', `${first.count} · «${first.name}»`);
      // 3. Carrusel: al segundo producto.
      let second = null;
      const next = vp.mobile ? page.locator(`${SEL} button[aria-label="Ver producto 2 de 2"]`) : page.locator(`${SEL} button[aria-label="Producto siguiente"]`);
      if (await next.count()) {
        await next.first().click();
        await page.waitForFunction(({ sel, prev }) => { const s = document.querySelector(sel); const h = [...s.querySelectorAll('h2')].find((x) => x.getBoundingClientRect().height > 0); return h && h.innerText.trim() && h.innerText.trim() !== prev && !s.querySelector('[aria-busy="true"]:not(.hidden)'); }, { sel: SEL, prev: first.name }, { timeout: 20000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        second = await page.evaluate(snapshot);
        if (OUT) await page.locator(SEL).screenshot({ path: resolve(OUT, `${lado}-${vp.id}-2.png`) }).catch(() => {});
      }
      // 4. «Ver más detalles» lleva a la ficha de ese producto.
      const buy = page.locator(`${SEL} a:has-text("Ver más detalles")`).locator('visible=true').first();
      const expected = second ? second.hrefs.at(-1) : first.hrefs.at(-1);
      let nav = { ok: false, url: '' };
      if (await buy.count()) {
        const tClick = Date.now();
        await buy.click();
        await page.waitForURL(/\/producto\//, { timeout: 15000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
        const url = new URL(page.url());
        // El título de la ficha no es el mismo elemento en cada diseño: se busca el NOMBRE del producto en un encabezado.
        const wanted = (second ? second.name : first.name) || '';
        // La ficha se monta OCULTA hasta que abre la compuerta de pintado de Classic (RouteGate, `invisible`): el título
        // cuenta cuando se ve, no cuando está en el DOM. Leerlo apenas cambia la URL daba una ficha «en blanco» (H0.3).
        const titulo = page.locator('h1, h2').filter({ hasText: wanted }).first();
        await titulo.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        const msVisible = Date.now() - tClick;
        const h1 = (await titulo.isVisible().catch(() => false)) ? await titulo.innerText().catch(() => '') : '';
        const tpl = await page.evaluate(() => document.documentElement.dataset.tplPreview || '');
        const visto = h1 ? '' : await page.evaluate(() => [...document.querySelectorAll('h1,h2')].slice(0, 4).map((h) => h.tagName + ':' + h.innerText.trim().slice(0, 40)).join(' | ') + ' · ' + document.body.innerText.split(/\s+/).join(' ').slice(0, 200));
        if (!h1 && process.env.VIS03A_DEBUG) {
          // Qué oculta el título: de cada ancestro, lo que lo saca de la vista.
          const cadena = await page.evaluate((w) => {
            const h = [...document.querySelectorAll('h1, h2')].find((x) => (x.textContent || '').includes(w));
            if (!h) return `no hay ningún h1/h2 con «${w}» en el DOM`;
            const out = [];
            for (let n = h; n && n !== document.documentElement; n = n.parentElement) {
              const cs = getComputedStyle(n);
              const r = n.getBoundingClientRect();
              out.push(`${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.className).split(' ').slice(0, 3).join('.')} display=${cs.display} visibility=${cs.visibility} opacity=${cs.opacity} ${Math.round(r.width)}×${Math.round(r.height)}${n.hasAttribute('hidden') ? ' [hidden]' : ''}${n.getAttribute('aria-hidden') ? ' [aria-hidden]' : ''}`);
            }
            return out.join('\n      ');
          }, wanted);
          console.error(`  dbg [${donde}] título oculto:\n      ${cadena}`);
        }
        if (!h1 && OUT) await page.screenshot({ path: resolve(OUT, `${lado}-${vp.id}-ficha-sin-titulo.png`) }).catch(() => {});
        nav = { ok: url.pathname === expected, url: url.pathname, ms: msVisible, h1: h1.trim(), visto, tpl, cart: await page.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1') || '') };
      }
      // 10. Compra encadenada (H0.3): en la ficha a la que llevó «Comprar», primer color libre, primer talle libre y agregar.
      //     La misma regla en los dos lados; se compara lo que queda en el carrito y lo que recibió el píxel.
      let compra = null;
      if (nav.h1) {
        try {
          const tpl = lado === 'plantilla';
          const libre = (sel) => page.locator(sel).filter({ hasNot: page.locator('input:disabled') });
          const color = tpl ? page.locator('.a2-pdp button[aria-pressed]:not([aria-label^="Talle"]):not([disabled]):not([aria-label*="sin stock"])').first() : libre('[role="radiogroup"][aria-label="Color"] label').first();
          const elegido = { color: null, talle: null };
          if (await color.count()) { elegido.color = tpl ? await color.getAttribute('aria-label') : await color.getAttribute('title'); await color.click(); await page.waitForTimeout(200); }
          const talle = tpl ? page.locator('.a2-pdp button[aria-label^="Talle "]:not([disabled]):not([aria-label*="sin stock"])').first() : libre('[role="radiogroup"][aria-label="Talle"] label').first();
          if (await talle.count()) { elegido.talle = tpl ? (await talle.getAttribute('aria-label')).replace(/^Talle /, '') : await talle.getAttribute('title'); await talle.click(); await page.waitForTimeout(200); }
          await page.getByRole('button', { name: tpl ? 'Agregar a la bolsa' : 'AGREGAR AL CARRITO' }).locator('visible=true').first().click({ timeout: 10000 });
          await page.waitForTimeout(700);
          const out = await page.evaluate(() => ({ cart: JSON.parse(localStorage.getItem('procurva_storefront_cart_v1') || '[]'), fbq: window.__pdFbq || [] }));
          compra = { elegido, cart: out.cart, events: out.fbq.filter((c) => c[0] === 'track' && ['ViewContent', 'AddToCart'].includes(c[1])).map((c) => ({ evento: c[1], params: c[2] })) };
        } catch (e) {
          compra = { error: String(e.message).split('\n')[0].slice(0, 200) };
        }
      }
      lados[lado] = { first, second, nav, compra, errors };
      await ctx.close();
    }
    const c = lados.classic;
    const p = lados.plantilla;
    if (!c || !p) continue;
    const donde = `plantilla ${vp.id}`;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    add(donde, '2 mismo texto que Classic', p.first.text === c.first.text ? 'OK' : 'FALLA', p.first.text === c.first.text ? p.first.text.slice(0, 90) : `Classic «${c.first.text.slice(0, 120)}» / plantilla «${p.first.text.slice(0, 120)}»`);
    add(donde, '2 mismos enlaces que Classic', same(p.first.hrefs, c.first.hrefs) ? 'OK' : 'FALLA', p.first.hrefs.join(' '));
    add(donde, '2 misma foto, cargada', p.first.img && c.first.img && p.first.img.src === c.first.img.src && p.first.img.ok ? 'OK' : 'FALLA', p.first.img ? `${p.first.img.ok ? 'cargada' : 'SIN cargar'} ${p.first.img.src.slice(0, 70)}` : 'sin foto');
    add(donde, '3 carrusel: controles', p.first.dots === c.first.dots && p.first.arrows === c.first.arrows && p.first.dots === 2 ? 'OK' : 'FALLA', `puntos ${p.first.dots}/${c.first.dots}, flechas visibles ${p.first.arrows}/${c.first.arrows}`);
    if (c.second && p.second) {
      add(donde, '3 carrusel: segundo producto igual que Classic', p.second.text === c.second.text && p.second.name !== p.first.name ? 'OK' : 'FALLA', `«${p.first.name}» → «${p.second.name}»${p.second.text === c.second.text ? '' : ` (Classic «${c.second.text.slice(0, 80)}»)`}`);
    } else add(donde, '3 carrusel: segundo producto', 'FALLA', 'no se pudo pasar al segundo producto');
    add(donde, '4 «Ver más detalles» lleva a la ficha del producto, con la plantilla montada', p.nav.ok && p.nav.url === c.nav.url && p.nav.h1 && p.nav.h1 === c.nav.h1 && p.nav.tpl ? 'OK' : 'FALLA', `${p.nav.url} · título «${p.nav.h1}» (Classic «${c.nav.h1}») · plantilla «${p.nav.tpl}» · visible a los ${p.nav.ms} ms (Classic ${c.nav.ms} ms)${p.nav.visto ? ` · en pantalla: ${p.nav.visto}` : ''}`);
    // La compuerta de pintado retiene la ficha hasta 1,5 s en una navegación interna: más que eso, sobre lo que tarda Classic, se avisa.
    add(donde, '4 la ficha se ve sin demora de más', p.nav.ms <= c.nav.ms + 2000 ? 'OK' : 'AVISO', `${p.nav.ms} ms contra ${c.nav.ms} ms de Classic`);
    const last = p.second || p.first;
    add(donde, '5 no toca el carrito ni dispara eventos de compra', last.cart === p.first.cart && p.nav.cart === p.first.cart && last.events === 0 ? 'OK' : 'FALLA', `carrito ${p.first.cart.length} B → ${String(p.nav.cart ?? '').length} B, eventos ${last.events}`);
    {
      const j = (x) => JSON.stringify(x);
      const pc = p.compra;
      const cc = c.compra;
      if (!pc || !cc || pc.error || cc.error) add(donde, '10 compra encadenada desde la ficha', 'FALLA', `plantilla: ${pc?.error || (pc ? 'ok' : 'sin ficha')} · Classic: ${cc?.error || (cc ? 'ok' : 'sin ficha')}`);
      else {
        const linea = pc.cart[0] || {};
        const mismaLinea = pc.cart.length === 1 && j(pc.cart) === j(cc.cart);
        add(donde, '10 compra encadenada: misma línea de carrito que Classic', mismaLinea ? 'OK' : 'FALLA', mismaLinea ? `${linea.name || ''} · ${linea.color || 'sin color'} · ${linea.size || 'sin talle'} · $${linea.unit_price} × ${linea.qty}` : `plantilla ${j(pc.elegido)} ${j(pc.cart).slice(0, 300)} / Classic ${j(cc.elegido)} ${j(cc.cart).slice(0, 300)}`);
        const mismosEventos = pc.events.length >= 2 && j(pc.events) === j(cc.events);
        add(donde, '10 compra encadenada: mismos eventos del píxel que Classic', mismosEventos ? 'OK' : 'FALLA', mismosEventos ? pc.events.map((e) => e.evento).join(', ') : `plantilla ${j(pc.events).slice(0, 300)} / Classic ${j(cc.events).slice(0, 300)}`);
      }
    }
    add(donde, '6 sin desborde horizontal', p.first.overflow <= 0 && p.first.secOverflow <= 0 && last.overflow <= 0 ? 'OK' : 'FALLA', `página ${p.first.overflow}px, sección ${p.first.secOverflow}px`);
    const low = (snap) => snap.texts.filter((t) => !t.tachado && t.ratio < (t.grande ? 3 : 4.5));
    const lowP = [...low(p.first), ...(p.second ? low(p.second) : [])];
    const lowC = [...low(c.first), ...(c.second ? low(c.second) : [])];
    const min = (snap) => Math.min(...snap.texts.filter((t) => !t.tachado).map((t) => t.ratio));
    add(donde, '7 contraste de los textos', lowP.length === 0 ? 'OK' : 'FALLA', lowP.length ? `${lowP.map((t) => `«${t.t}» ${t.ratio}`).join(' · ')} (en Classic: ${lowC.length ? lowC.map((t) => `«${t.t}» ${t.ratio}`).join(' · ') : 'todos cumplen'})` : `mínimo ${min(p.first)} (Classic ${min(c.first)})`);
    if (vp.mobile) {
      const small = p.first.controls.filter((k) => k.w < 44 || k.h < 44);
      add(donde, '8 controles táctiles de 44 px', small.length ? 'AVISO' : 'OK', small.length ? `${small.map((k) => `«${k.n}» ${k.w}×${k.h}`).join(' · ')} (componente de Classic)` : `${p.first.controls.length} controles`);
    }
    add(donde, '9 errores de la página', p.errors.length === 0 ? 'OK' : 'FALLA', p.errors.join(' | '));
    if (c.errors.length) add(`classic ${vp.id}`, '9 errores de la página', 'AVISO', c.errors.join(' | '));
  }
} finally {
  await browser.close();
}

const n = (e) => rows.filter((r) => r.estado === e).length;
console.log(`\nSección sintética: ${stats.injected} respuesta(s) modificadas en el navegador. Escrituras/funciones cortadas: ${stats.blocked}; terceros cortados: ${stats.thirdParty}`);
if (stats.injected === 0) { console.log('✖ La sección sintética no se inyectó: la prueba no probó nada.'); rows.push({ estado: 'FALLA' }); }
console.log(`${n('OK')} OK · ${n('AVISO')} AVISO · ${n('FALLA')} FALLA`);
if (OUT) writeFileSync(resolve(OUT, 'producto-destacado.json'), JSON.stringify({ products, rows, stats }, null, 2));
process.exit(n('FALLA') ? 1 : 0);
