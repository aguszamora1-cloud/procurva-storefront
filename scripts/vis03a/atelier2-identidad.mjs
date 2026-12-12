/**
 * VIS-03.A · C10 + parte de navegador de C4 y C5 · Comparador de Atelier 2.
 *
 * Sirve para que cada etapa de la migración (A.2 en adelante) demuestre que
 * Atelier 2 se comporta y se ve IGUAL que antes, y que su carrito y sus eventos
 * son los de Classic. Compara SIEMPRE dos servidores corriendo al mismo tiempo
 * contra los mismos datos (control = código base, candidato = rama), así los
 * cambios de stock o de precios de la tienda real no generan falsos positivos.
 *
 *   node scripts/vis03a/atelier2-identidad.mjs \
 *     --par rosario=http://localhost:5491,http://localhost:5491 \
 *     --par desdeabajo=http://localhost:5492,http://localhost:5492 \
 *     [--salida <carpeta>] [--mutante css|texto|precio|estructura|eventos|tardio|foco|orden|tanda|volver|lista]
 *
 * Por cada tienda y en 1440×900 y 390×844 (táctil):
 *  1. identidad control/candidato de inicio, catálogo, una categoría, una ficha y
 *     la bolsa: texto visible, estructura (etiquetas + clases a2-*) y captura de
 *     pantalla completa (diferencia de píxeles medida en el navegador);
 *  2. carrito: la misma selección (color y talle) agregada desde la ficha de
 *     Atelier 2 y desde la de Classic deja la MISMA línea en el carrito;
 *  3. eventos: ViewContent y AddToCart del píxel (fbq simulado) con los mismos
 *     parámetros en Classic y en Atelier 2.
 * `--mutante` inyecta un cambio SÓLO en el navegador del candidato (un estilo o
 * un texto), para probar que el comparador lo detecta. No toca el código.
 *
 * Sólo lectura: toda escritura y toda llamada a funciones se corta en la red, y
 * no sale nada a terceros (píxel, Clarity, Google). El carrito vive en el
 * localStorage del navegador de prueba. Playwright: PLAYWRIGHT_MODULE o el del
 * repo exterior (ProCurva/node_modules/playwright).
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { repoRoot } from './lib.mjs';

const argv = process.argv.slice(2);
const pairs = [];
let outDir = resolve(repoRoot, 'node_modules/.cache/vis03a/identidad');
let mutant = null;
/** --pantallas inicio,ficha,…: sólo esas (más carrito+eventos si está «ficha»). Por defecto, todas. */
let only = null;
const extraProducts = {};
const colorPromos = {};
/** Promo por color de la tienda que se está comparando (el recorrido es secuencial). */
let currentPromo = null;
/**
 * A.6c · portada: orden de secciones y visibilidad SINTÉTICOS, sólo en la lectura del navegador
 * (la respuesta de get_storefront_by_slug se modifica en memoria; no se escribe nada), idénticos
 * en control y candidato. null = la configuración real de la tienda.
 */
let currentHome = null;
/**
 * D-H2 · R16-c: get_top_selling_products no desempata y «Destacados» puede cambiar de orden entre
 * cargas. El comparador guarda la PRIMERA respuesta real (por cuerpo del pedido) y la sirve igual a
 * todos los contextos de la corrida. No cambia la RPC ni los datos: sólo esta prueba.
 */
const frozenTop = new Map();
const topErrors = [];
const homeInjections = { aplicadas: 0, sinConfig: 0 };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--par') {
    const [name, urls] = argv[++i].split('=');
    // Tercera dirección, opcional: dónde abrir Classic (A.7b: el servidor de recetas no lo sirve).
    const [base, cand, classic] = urls.split(',');
    pairs.push({ name, base: base.replace(/\/$/, ''), cand: (cand || base).replace(/\/$/, ''), classic: (classic || cand || base).replace(/\/$/, '') });
  } else if (argv[i] === '--salida') outDir = resolve(argv[++i]);
  else if (argv[i] === '--mutante') mutant = argv[++i];
  else if (argv[i] === '--pantallas') only = new Set(argv[++i].split(','));
  // --producto tienda=/producto/<id>[:Color]: productos extra (escalones, promo por color) con ficha, carrito y eventos.
  else if (argv[i] === '--producto') {
    const [name, spec] = argv[++i].split('=');
    const [path, color] = spec.split(':');
    (extraProducts[name] ||= []).push({ path, color: color ?? null });
  }
  // --promo-color tienda=<productId>|<Color>|<pct>: promo por color SINTÉTICA, sólo en la lectura del
  // navegador (no escribe nada), idéntica en control, candidato y Classic. Para probar la promo por
  // color cuando la tienda real no tiene ninguna.
  else if (argv[i] === '--promo-color') {
    const [name, spec] = argv[++i].split('=');
    const [productId, color, pct] = spec.split('|');
    colorPromos[name] = { productId, color, pct: Number(pct) };
  }
}
if (!pairs.length) {
  console.error('Uso: --par tienda=http://control,http://candidato [--par …] [--producto tienda=/producto/id[:Color]] [--promo-color tienda=id|Color|pct] [--salida dir] [--mutante css|texto|precio|estructura|eventos|tardio|foco|orden|tanda|volver|lista]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/node_modules/playwright');

const Q = 'pc_dev_tpl=atelier&pc_dev_atelier=2';
const withQ = (path, extra = '') => `${path}${path.includes('?') ? '&' : '?'}${Q}${extra}`;
const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart)/;
const VIEWPORTS = [
  { id: 'escritorio', width: 1440, height: 900, mobile: false },
  { id: 'celular', width: 390, height: 844, mobile: true },
];
/**
 * Identidad de píxeles: una diferencia de hasta 2 niveles por canal no cuenta (redondeo al
 * decodificar JPEG/WebP). Si una pantalla da distinta, se vuelve a capturar (hasta
 * PIXEL_ATTEMPTS veces): pasa sólo si algún intento da EXACTAMENTE 0 píxeles distintos. Un cambio
 * real persiste en todos los intentos; el ruido de tiempos de pintado, no.
 */
const PIXEL_DELTA = 2;
const PIXEL_ATTEMPTS = 3;
/**
 * R16 (VIS-03.A.3): bloques que aparecen tarde por un temporizador (el popup del newsletter,
 * con `delaySeconds` configurable por tienda) entraban a veces antes y a veces después de la
 * captura, de un lado o del otro. El reloj de la página es controlado (Playwright clock, mismo
 * en control y candidato) y, antes de capturar, se ADELANTA esta ventana: todo temporizador que
 * venza dentro de ella se dispara una vez en los dos lados. Así el bloque tardío aparece siempre
 * antes de la captura y se compara (no se oculta). Un temporizador más largo que la ventana
 * queda fuera de la comparación: límite documentado. `--mutante tardio` lo prueba.
 */
const LATE_MS = 120_000;

const stats = { blocked: 0, thirdParty: 0 };

async function newContext(browser, vp, { isCandidate = false, seedCart = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  // R16: reloj controlado (corre a velocidad real; settle lo adelanta LATE_MS antes de capturar).
  await ctx.clock.install();
  if (seedCart) {
    // El MISMO carrito en el control y en el candidato, cargado una sola vez antes del código de la tienda.
    await ctx.addInitScript((cart) => {
      if (sessionStorage.getItem('__vis03aSeeded')) return;
      sessionStorage.setItem('__vis03aSeeded', '1');
      localStorage.setItem('procurva_storefront_cart_v1', JSON.stringify(cart));
    }, seedCart);
  }
  await ctx.route('**/*', (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { stats.thirdParty++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { stats.blocked++; return r.abort(); }
    if (supabase && currentPromo && q.method() === 'GET' && u.pathname.endsWith('/rest/v1/ecommerce_promotions')) return injectPromo(r, isCandidate);
    if (supabase && u.pathname.endsWith('/rest/v1/rpc/get_top_selling_products')) return freezeTop(r);
    if (supabase && currentHome && /\/rest\/v1\/rpc\/get_storefront_by_(slug|custom_domain)$/.test(u.pathname)) return injectHome(r);
    return r.continue();
  });
  await ctx.addInitScript(({ mutant, isCandidate }) => {
    // Píxel simulado ANTES del código de la tienda: el fragmento de Meta ve fbq y no se instala.
    const calls = [];
    Object.defineProperty(window, '__vis03aFbq', { value: calls });
    // --mutante eventos: el candidato registra un AddToCart con otro valor (tiene que verse como eventos distintos).
    const record = (a) => {
      const c = JSON.parse(JSON.stringify(a));
      if (mutant === 'eventos' && isCandidate && c[0] === 'track' && c[1] === 'AddToCart' && c[2] && typeof c[2].value === 'number') c[2].value += 1;
      return c;
    };
    Object.defineProperty(window, 'fbq', { value: (...a) => calls.push(record(a)), writable: false, configurable: false });
    // --mutante estructura: un elemento vacío más en Atelier 2 (sin texto ni tamaño: sólo cambia la estructura).
    // --mutante tardio: un bloque con texto que aparece a los 30 s, SÓLO en el candidato (R16: la sincronización
    // tiene que hacerlo visible en la comparación, no taparlo).
    if (isCandidate && mutant === 'estructura') {
      new MutationObserver(() => {
        const host = document.querySelector('.a2-hd');
        if (host && !host.querySelector('.a2-vis03a')) { const s = document.createElement('span'); s.className = 'a2-vis03a'; host.appendChild(s); }
      }).observe(document, { childList: true, subtree: true });
    }
    if (isCandidate && mutant === 'tardio') {
      setTimeout(() => {
        const d = document.createElement('div');
        d.textContent = 'VIS03A bloque tardío';
        (document.getElementById('root') || document.body).appendChild(d);
      }, 30_000);
    }
    // --mutante foco (A.4): al enfocar un botón de un selector de la ficha, el candidato enfoca el ÚLTIMO
    // botón habilitado de ese selector (simula un destino de compra equivocado).
    if (isCandidate && mutant === 'foco') {
      const focus = HTMLElement.prototype.focus;
      HTMLElement.prototype.focus = function (opts) {
        const fs = this.closest?.('.a2-pdp fieldset');
        const all = fs ? [...fs.querySelectorAll('button:not([disabled])')] : [];
        return focus.call(all.length > 1 && all[0] === this ? all[all.length - 1] : this, opts);
      };
    }
    // --mutante orden (A.4): el candidato invierte los dos primeros bloques de la columna de compra.
    if (isCandidate && mutant === 'orden') {
      new MutationObserver(() => {
        const col = document.querySelector('.a2-buy');
        if (col && !col.dataset.vis03a && col.children.length > 2) { col.dataset.vis03a = '1'; col.insertBefore(col.children[1], col.children[0]); }
      }).observe(document, { childList: true, subtree: true });
    }
    // --mutante tanda (A.5a): «Mostrar más» del candidato suma dos tandas en vez de una.
    if (isCandidate && mutant === 'tanda') {
      document.addEventListener('click', (e) => {
        if (!e.target.closest?.('.a2-more button') || window.__vis03aTanda) return;
        window.__vis03aTanda = 1;
        setTimeout(() => { document.querySelector('.a2-more button')?.click(); window.__vis03aTanda = 0; }, 50);
      }, true);
    }
    // --mutante volver (A.5a): el candidato no guarda dónde estaba el catálogo (no hay restauración).
    if (isCandidate && mutant === 'volver') {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { return String(k).startsWith('a2-catalogo:') ? undefined : set.call(this, k, v); };
    }
    // --mutante lista (A.5a): el candidato invierte las dos primeras tarjetas del catálogo.
    if (isCandidate && mutant === 'lista') {
      new MutationObserver(() => {
        const g = document.querySelector('.a2-grid--cat');
        if (g && !g.dataset.vis03a && g.children.length > 2) { g.dataset.vis03a = '1'; g.insertBefore(g.children[1], g.children[0]); }
      }).observe(document, { childList: true, subtree: true });
    }
    // Sin animaciones ni transiciones; los carruseles automáticos no avanzan durante la captura.
    const style = () => {
      const s = document.createElement('style');
      // El popup del newsletter (z-[1100], el mismo en Classic y en la plantilla) se oculta en todas las corridas por igual.
      s.textContent = '.z-\\[1100\\]{display:none!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}' +(mutant === 'css' && isCandidate ? '.a2-card__n,.a2-h2,h1,h2{letter-spacing:0.08em!important}' : '');
      document.head.appendChild(s);
    };
    if (document.head) style(); else document.addEventListener('DOMContentLoaded', style);
    // H0.4 (autorizado por Agus el 12/12): el desplazamiento suave pedido por JS
    // (scrollIntoView/scrollTo con behavior 'smooth') no lo frena `scroll-behavior:auto` del
    // estilo de arriba. Se vuelve instantáneo, igual en los dos lados: mismo destino y misma
    // alineación, sin carrera con la compactación del encabezado a mitad del recorrido. No
    // cambia a dónde se lleva la página: eso se sigue comparando.
    const instant = (o) => (o && typeof o === 'object' && o.behavior === 'smooth' ? { ...o, behavior: 'auto' } : o);
    const siv = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (o) { return siv.call(this, instant(o)); };
    for (const [obj, name] of [[window, 'scrollTo'], [window, 'scrollBy'], [Element.prototype, 'scrollTo'], [Element.prototype, 'scrollBy']]) {
      const f = obj[name];
      obj[name] = function (a, ...rest) { return f.call(this, instant(a), ...rest); };
    }
    const si = window.setInterval;
    window.setInterval = (fn, ms, ...rest) => (ms >= 3000 ? 0 : si(fn, ms, ...rest));
    if (mutant === 'texto' && isCandidate) {
      new MutationObserver(() => {
        const el = document.querySelector('.a2-card__n, h1');
        if (el && !el.dataset.vis03a) { el.dataset.vis03a = '1'; el.textContent = `${el.textContent} ·`; }
      }).observe(document, { childList: true, subtree: true });
    }
  }, { mutant, isCandidate });
  return ctx;
}

/** Agrega la promo por color sintética a la lectura real de promociones (sólo en el navegador). */
async function injectPromo(route, isCandidate) {
  const res = await route.fetch();
  let list = [];
  try { list = await res.json(); } catch { list = []; }
  if (!Array.isArray(list)) return route.fulfill({ response: res });
  const p = currentPromo;
  // --mutante precio: el candidato recibe 5 puntos más de descuento (tiene que verse en precio y carrito).
  const pct = mutant === 'precio' && isCandidate ? p.pct + 5 : p.pct;
  list.push({
    id: 'vis03a-promo-color', company_id: list[0]?.company_id ?? null, name: 'VIS03A color', description: null,
    promo_type: 'automatic', discount_type: 'percentage', discount_value_minorista: pct, discount_value_mayorista: pct,
    channel: 'both', scope: 'products', starts_at: null, ends_at: null, stackable_with_coupons: true,
    min_purchase_amount: null, max_discount_amount: null, badge_text: null, badge_color: null, show_countdown: null,
    banner_image_url: null, is_active: true, min_quantity: null, quantity_message: null,
    ecommerce_promotion_items: [{ item_type: 'product_color', item_id: `${p.productId}|${p.color}` }],
  });
  return route.fulfill({ response: res, json: list });
}

/** D-H2: la primera respuesta real de los más vendidos, idéntica para todos los contextos. */
async function freezeTop(route) {
  const key = route.request().postData() ?? '';
  // Una sola consulta real por clave, aunque control y candidato pidan a la vez.
  if (!frozenTop.has(key)) {
    frozenTop.set(key, route.fetch().then(async (res) => {
      const body = await res.text();
      const n = (() => { try { const j = JSON.parse(body); return Array.isArray(j) ? j.length : -1; } catch { return -1; } })();
      return { status: res.status(), body, n };
    }));
  }
  const fz = await frozenTop.get(key);
  // Sólo se congela una respuesta válida; si no, la clave se descarta y la pantalla falla a la vista.
  if (fz.status !== 200 || fz.n < 0) { frozenTop.delete(key); topErrors.push(`${fz.status} ${fz.body.slice(0, 80)}`); }
  // Sin los encabezados originales: content-encoding/length de la respuesta comprimida no valen
  // para el cuerpo ya descomprimido.
  return route.fulfill({ status: fz.status, contentType: 'application/json; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: fz.body });
}

/** A.6c: aplica currentHome (orden y visibilidad) al objeto de ajustes de la respuesta de la tienda. */
async function injectHome(route) {
  const res = await route.fetch();
  let json;
  try { json = await res.json(); } catch { homeInjections.sinConfig++; return route.fulfill({ response: res }); }
  // Los ajustes son el objeto que tiene sections_order o claves section_*: se busca sin suponer la forma.
  const seen = new Set();
  const find = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return null;
    seen.add(o);
    if (!Array.isArray(o) && Object.keys(o).some((k) => k === 'sections_order' || k.startsWith('section_'))) return o;
    for (const v of Object.values(o)) { const f = find(v); if (f) return f; }
    return null;
  };
  const s = find(json);
  if (!s) { homeInjections.sinConfig++; return route.fulfill({ response: res }); }
  if (currentHome.order) s.sections_order = currentHome.order;
  Object.assign(s, currentHome.flags ?? {});
  homeInjections.aplicadas++;
  return route.fulfill({ response: res, json });
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  // Recorrer la página para cargar las fotos diferidas y volver arriba.
  await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const h = () => document.documentElement.scrollHeight;
    for (let y = 0; y < h(); y += Math.max(400, window.innerHeight * 0.8)) { window.scrollTo(0, y); await wait(80); }
    // Fotos diferidas: llevar cada una pendiente a la vista y esperar a que cargue y se decodifique.
    const pending = () => [...document.images].filter((i) => i.getAttribute('src') && !(i.complete && i.naturalWidth > 0) && !i.dataset.vis03aFail);
    for (let round = 0; round < 6 && pending().length; round++) {
      for (const img of pending()) {
        img.scrollIntoView({ block: 'center' });
        await new Promise((r) => { if (img.complete) return r(); const t = setTimeout(r, 5000); img.addEventListener('load', () => { clearTimeout(t); r(); }, { once: true }); img.addEventListener('error', () => { img.dataset.vis03aFail = '1'; clearTimeout(t); r(); }, { once: true }); });
      }
    }
    await Promise.all([...document.images].map((i) => (i.complete && i.naturalWidth > 0 && i.decode ? i.decode().catch(() => {}) : null)));
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  // Carruseles horizontales (reseñas, rieles): al principio, para que su posición no dependa del tiempo.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      if (el.scrollWidth > el.clientWidth + 1 && el.scrollLeft !== 0) el.scrollLeft = 0;
    }
  });
  await page.waitForTimeout(150);
  // R16: los temporizadores que vencen dentro de LATE_MS se disparan ahora, igual en los dos lados.
  await page.clock.fastForward(LATE_MS);
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll('[role="dialog"]').forEach((d) => d.remove()));
}

/**
 * H0.4 (autorizado por Agus el 12/12): espera a que la pantalla quede quieta después de una
 * interacción, igual en los dos lados. Hasta `ms` (un vencimiento no falla: se compara lo que haya):
 *  - animaciones del documento (Web Animations y CSS que hayan quedado) terminadas;
 *  - fotos dentro de `sel` (o de toda la página) cargadas y decodificadas, como `settle`;
 *  - posición y tamaño de `sel`, el scroll y el alto del documento iguales en 4 cuadros seguidos.
 * No oculta nada ni cambia tolerancias: sólo elige el momento de la captura.
 */
async function quiet(page, sel = null, ms = 5000) {
  await page.evaluate(async ([sel, ms]) => {
    const t0 = performance.now();
    const left = () => Math.max(0, ms - (performance.now() - t0));
    const within = (p) => Promise.race([p, new Promise((r) => setTimeout(r, left()))]);
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    const scope = (sel && document.querySelector(sel)) || document;
    const anims = document.getAnimations ? document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity) : [];
    await within(Promise.all(anims.map((a) => a.finished.catch(() => {}))));
    const imgs = [...scope.querySelectorAll('img')].filter((i) => i.getAttribute('src'));
    await within(Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); })))));
    await within(Promise.all(imgs.map((i) => (i.complete && i.naturalWidth > 0 && i.decode ? i.decode().catch(() => {}) : null))));
    const key = () => {
      const el = sel && document.querySelector(sel);
      const r = el ? el.getBoundingClientRect() : null;
      return `${Math.round(window.scrollY)}|${document.documentElement.scrollHeight}|${r ? [r.x, r.y, r.width, r.height].map(Math.round).join(',') : '-'}`;
    };
    let last = key();
    // Tope también por cuadros: con el reloj de Playwright fijo (recorridos), el tiempo puede no avanzar.
    for (let same = 0, n = 0; same < 4 && n < 300 && left() > 0; n++) { await frame(); const k = key(); same = k === last ? same + 1 : 0; last = k; }
  }, [sel, ms]);
}

async function snapshot(page) {
  return page.evaluate(() => {
    const root = document.getElementById('root') || document.body;
    const text = root.innerText.replace(/\s+/g, ' ').trim();
    const structure = [...root.querySelectorAll('*')].map((e) => `${e.tagName.toLowerCase()}${[...e.classList].filter((c) => /^a2/.test(c)).sort().map((c) => `.${c}`).join('')}`).join('>');
    // A.6c: destinos de los enlaces de la portada («Ver todo», categorías, tarjetas), en orden.
    const hrefs = [...document.querySelectorAll('.a2-home a[href]')].map((a) => a.getAttribute('href')).join(' ');
    // Orden de los bloques propios en pantalla (para ver que la portada sintética se aplicó).
    // Pintado: algún hijo que no sea la ranura del comercio; se marca con * los que no se pintan.
    const natives = [...document.querySelectorAll('.a2-home .a2-native')].map((n) => `${n.getAttribute('data-native')}${[...n.children].some((c) => !/(^|s)tpl-store/.test(c.className)) ? '' : '*'}`).join(',');
    return { text, structure, hrefs, natives, height: document.documentElement.scrollHeight };
  });
}

/** Píxeles distintos entre dos PNG, medidos con canvas en una página en blanco. */
async function pixelDiff(browser, a, b) {
  const p = await browser.newPage();
  const r = await p.evaluate(async ([a, b, delta]) => {
    const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${s}`; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { distintos: -1, tam: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
    const c = document.createElement('canvas');
    c.width = ia.width; c.height = ia.height;
    const x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k] - db[k]) > delta || Math.abs(da[k + 1] - db[k + 1]) > delta || Math.abs(da[k + 2] - db[k + 2]) > delta) n++;
    return { distintos: n, tam: `${c.width}x${c.height}` };
  }, [a.toString('base64'), b.toString('base64'), PIXEL_DELTA]);
  await p.close();
  return r;
}

/**
 * Captura de una pantalla. `seed`: carrito precargado (idéntico en los dos lados).
 * `action`: 'bolsa' abre la bolsa lateral; 'mas' toca «+» en la primera fila editable
 * de la bolsa (cambio de cantidad). Devuelve además el carrito guardado al final.
 */
async function capture(browser, url, vp, isCandidate, { seed = null, action = null } = {}) {
  const ctx = await newContext(browser, vp, { isCandidate, seedCart: seed });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await settle(page);
  if (action === 'bolsa' || action === 'mas') {
    await page.locator('.a2-hd__bag').first().click();
    await page.waitForSelector('.a2-bag', { timeout: 10000 }).catch(() => errors.push('no abrió la bolsa'));
    await page.waitForTimeout(500);
    if (action === 'mas') {
      const plus = page.locator('.a2-bag button[aria-label^="Sumar"], .a2-bag button[aria-label*="más" i]').first();
      if (await plus.count()) { await plus.click(); await page.waitForTimeout(600); } else errors.push('sin botón «+» en la bolsa');
    }
  }
  // H0.4: con la bolsa abierta, esperar a que quede quieta (animaciones, fotos de las líneas, posición).
  if (action) await quiet(page, '.a2-bag');
  const snap = await snapshot(page);
  const png = await page.screenshot({ fullPage: !action });
  const cart = await page.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1'));
  await ctx.close();
  return { ...snap, png, errors, cart };
}

/** Datos de prueba de la tienda, tomados del control: una categoría y un producto con stock. */
async function discover(browser, base) {
  const ctx = await newContext(browser, VIEWPORTS[0]);
  const page = await ctx.newPage();
  await page.goto(`${base}${withQ('/productos')}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const products = await page.$$eval('a[href*="/producto/"]', (as) => [...new Set(as.map((a) => new URL(a.href).pathname))]);
  await page.goto(`${base}${withQ('/')}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const category = await page.$$eval('a[href*="/categoria/"]', (as) => (as[0] ? new URL(as[0].href).pathname : null));
  // Primer producto con un talle disponible en la ficha de Atelier 2.
  let pick = null;
  for (const path of products.slice(0, 12)) {
    const opt = await pickFor(page, base, path);
    if (!opt || opt.hasTier) continue; // los escalones van como producto extra (--producto)
    pick = opt;
    break;
  }
  await ctx.close();
  return { category, product: pick };
}

/**
 * En la ficha de Atelier 2: un color (el pedido, o el primero disponible) y un talle con
 * stock. null si no hay talle disponible para ese color.
 */
async function pickFor(page, base, path, wantColor = null) {
  await page.goto(`${base}${withQ(path)}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const opt = await page.evaluate((want) => {
    const free = (sel) => [...document.querySelectorAll(sel)].filter((b) => !b.disabled && !/sin stock/.test(b.getAttribute('aria-label') || ''));
    const colors = free('.a2-pdp button[aria-pressed]:not([aria-label^="Talle"])').map((b) => b.getAttribute('aria-label'));
    return { color: want && colors.includes(want) ? want : colors[0] ?? null, hasTier: !!document.querySelector('.a2-pdp [class*="tier"]') };
  }, wantColor);
  if (wantColor && opt.color !== wantColor) return null;
  if (opt.color) await page.click(`.a2-pdp button[aria-label="${opt.color.replace(/"/g, '\\"')}"]`);
  const size = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.a2-pdp button[aria-label^="Talle "]')].find((x) => !x.disabled && !/sin stock/.test(x.getAttribute('aria-label')));
    return b ? b.getAttribute('aria-label').replace(/^Talle /, '') : null;
  });
  const anySize = await page.$('.a2-pdp button[aria-label^="Talle "]');
  if (anySize && !size) return null;
  return { path, color: opt.color, size, hasTier: opt.hasTier };
}

/**
 * Carrito de prueba para la bolsa: la línea real que agregó Atelier 2 más un escalón,
 * una curva y un pack del mismo producto (mismas formas que agrupa Classic). Es la
 * MISMA entrada en el control y en el candidato.
 */
function seedCartFrom(line) {
  if (!line) return null;
  const g = { ...line, qty: 1, promo_id: undefined };
  const tier = (v, n) => ({ ...g, variant_id: `${line.variant_id}-t${n}`, unit_price: Math.round(line.unit_price * 0.85), unit_price_original: line.unit_price, source: 'tier', tierGroupId: 'vis03a-g', tierLabel: 'Lleva 2 — 15% OFF', size: v });
  return [
    { ...line, qty: 2 },
    tier(line.size ?? 'M', 1), tier(line.size ?? 'L', 2),
    ...['S', 'M', 'L'].map((s, i) => ({ ...g, variant_id: `${line.variant_id}-c${i}`, size: s, source: 'curva', curves: 1 })),
    ...['S', 'M'].map((s, i) => ({ ...g, variant_id: `${line.variant_id}-p${i}`, size: s, qty: 3, source: 'pack', packId: 'vis03a-pk', packLabel: 'Pack x6', packs: 1 })),
  ];
}

/** Agrega desde la ficha y devuelve la línea del carrito y las llamadas al píxel. */
async function addFrom(browser, base, prod, kind, isCandidate = false) {
  const ctx = await newContext(browser, VIEWPORTS[0], { isCandidate });
  const page = await ctx.newPage();
  const colorQ = prod.color ? `?color=${encodeURIComponent(prod.color)}` : '';
  const url = kind === 'atelier2' ? `${base}${withQ(prod.path + colorQ)}` : `${base}${prod.path}${colorQ}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await settle(page);
  if (kind === 'atelier2') {
    if (prod.size) await page.click(`.a2-pdp button[aria-label="Talle ${prod.size}"]`);
    await page.getByRole('button', { name: 'Agregar a la bolsa' }).first().click();
  } else {
    if (prod.size) await page.locator(`[role="radiogroup"][aria-label="Talle"] label[title="${prod.size}"]`).first().click();
    await page.getByRole('button', { name: 'AGREGAR AL CARRITO' }).first().click();
  }
  await page.waitForTimeout(500);
  const out = await page.evaluate(() => ({ cart: JSON.parse(localStorage.getItem('procurva_storefront_cart_v1') || '[]'), fbq: window.__vis03aFbq }));
  await ctx.close();
  const events = out.fbq.filter((c) => c[0] === 'track' && ['ViewContent', 'AddToCart'].includes(c[1])).map((c) => ({ evento: c[1], params: c[2] }));
  return { cart: out.cart, events };
}

const results = [];
const fail = [];

/** Una pantalla en el control y en el candidato: texto, estructura, píxeles (con reintentos) y, si hay carrito precargado, el carrito final. */
async function compareScreen(pair, id, path, vp, opts = {}) {
  let a, b, px;
  const tries = [];
  for (let attempt = 0; attempt < PIXEL_ATTEMPTS; attempt++) {
    a = await capture(browser, `${pair.base}${withQ(path)}`, vp, false, opts);
    b = await capture(browser, `${pair.cand}${withQ(path)}`, vp, true, opts);
    px = await pixelDiff(browser, a.png, b.png);
    tries.push(px.distintos);
    if (px.distintos === 0 || a.text !== b.text || a.structure !== b.structure) break;
  }
  const sameCart = !opts.seed || a.cart === b.cart;
  const row = { tienda: pair.name, pantalla: id, ancho: vp.id, texto: a.text === b.text ? 'igual' : 'DISTINTO', estructura: a.structure === b.structure ? 'igual' : 'DISTINTA', pixeles: px.distintos === -1 ? `tamaño ${px.tam}` : px.distintos, carrito: opts.seed ? (sameCart ? 'igual' : 'DISTINTO') : '', intentos: tries.join('/'), errores: [...a.errors, ...b.errors].length };
  results.push(row);
  const tag = `${pair.name}-${id}-${vp.id}`;
  writeFileSync(resolve(outDir, `${tag}-control.png`), a.png);
  writeFileSync(resolve(outDir, `${tag}-candidato.png`), b.png);
  // Diagnóstico: con texto, estructura o carrito distintos se guardan los dos lados.
  if (a.text !== b.text || a.structure !== b.structure || !sameCart) {
    for (const [side, c] of [['control', a], ['candidato', b]]) {
      writeFileSync(resolve(outDir, `${tag}-${side}-estructura.txt`), c.structure.split('>').join('\n'));
      writeFileSync(resolve(outDir, `${tag}-${side}-texto.txt`), c.text);
      if (opts.seed) writeFileSync(resolve(outDir, `${tag}-${side}-carrito.json`), c.cart ?? 'null');
    }
  }
  // A.6c: los destinos de los enlaces de la portada también tienen que ser los mismos.
  if (a.hrefs !== b.hrefs) {
    row.enlaces = 'DISTINTOS';
    fail.push(`${tag}: enlaces de la portada distintos`);
    writeFileSync(resolve(outDir, `${tag}-enlaces.json`), JSON.stringify({ control: a.hrefs.split(' '), candidato: b.hrefs.split(' ') }, null, 2));
  }
  if (row.texto !== 'igual' || row.estructura !== 'igual' || px.distintos !== 0 || !sameCart) fail.push(`${tag}: texto ${row.texto}, estructura ${row.estructura}, píxeles ${row.pixeles}${opts.seed ? `, carrito ${row.carrito}` : ''}`);
  if (row.errores) fail.push(`${tag}: ${row.errores} error(es) de página: ${[...a.errors, ...b.errors].join(' | ')}`);
  if (a.natives !== b.natives && !fail.some((f) => f.startsWith(tag))) fail.push(`${tag}: bloques propios en otro orden (${a.natives} ≠ ${b.natives})`);
  row.bloques = a.natives;
  console.log(`  ${id.padEnd(14)} ${vp.id.padEnd(10)} texto ${row.texto} · estructura ${row.estructura} · píxeles ${row.pixeles}${opts.seed ? ` · carrito ${row.carrito}` : ''}${a.hrefs ? ` · enlaces ${a.hrefs === b.hrefs ? 'iguales' : 'DISTINTOS'}` : ''}${a.natives ? ` · bloques ${a.natives}${a.natives.includes('*') ? ' (* sin pintar)' : ''}` : ''}${tries.length > 1 ? ` (intentos ${row.intentos})` : ''}${row.errores ? ` · ${row.errores} errores` : ''}`);
}

/**
 * Línea del carrito y eventos: Atelier 2 en el CONTROL, Atelier 2 en el CANDIDATO y Classic
 * tienen que dar exactamente lo mismo. Devuelve la línea (para la bolsa precargada).
 */
async function cartParity(pair, prod, label) {
  const tplBase = await addFrom(browser, pair.base, prod, 'atelier2');
  const tplCand = await addFrom(browser, pair.cand, prod, 'atelier2', true);
  const classic = await addFrom(browser, pair.classic, prod, 'classic', true);
  const j = (x) => JSON.stringify(x);
  const sameCart = j(tplCand.cart) === j(classic.cart) && j(tplCand.cart) === j(tplBase.cart) && tplCand.cart.length === 1;
  const sameEvents = j(tplCand.events) === j(classic.events) && j(tplCand.events) === j(tplBase.events) && tplCand.events.length === 2;
  const prices = [tplBase, tplCand, classic].map((x) => x.cart[0]?.unit_price ?? '—').join(' / ');
  console.log(`  ${label.padEnd(14)} carrito control A2 / candidato A2 / Classic: ${sameCart ? 'MISMA línea' : 'DISTINTA'} (unit_price ${prices})`);
  console.log(`  ${''.padEnd(14)} eventos: ${sameEvents ? 'iguales' : 'DISTINTOS'} (${tplCand.events.map((e) => e.evento).join(', ') || 'ninguno'})`);
  writeFileSync(resolve(outDir, `${pair.name}-${label}-carrito-eventos.json`), JSON.stringify({ atelier2Control: tplBase, atelier2Candidato: tplCand, classic }, null, 2));
  if (!sameCart) fail.push(`${pair.name} ${label}: la línea del carrito difiere (control A2 / candidato A2 / Classic)`);
  if (!sameEvents) fail.push(`${pair.name} ${label}: los eventos del píxel difieren (control A2 / candidato A2 / Classic)`);
  results.push({ tienda: pair.name, pantalla: `${label} carrito+eventos`, ancho: 'escritorio', texto: sameCart ? 'igual' : 'DISTINTO', estructura: sameEvents ? 'igual' : 'DISTINTA', pixeles: '', errores: 0 });
  return tplBase.cart[0] ?? null;
}

// ── A.4 · Recorridos de compra desde la ficha (control contra candidato) ──────────────
// Cada recorrido abre la ficha, hace la misma interacción en los dos lados y compara lo que
// queda: elemento con foco (y su selector/unidad), posición del scroll ya quieta, URL, carrito
// y eventos del píxel. (f) compara el orden de los bloques de la columna y de debajo del producto.
//
// Hora fija durante la interacción (la MISMA en los dos lados): el carrito guarda datos con la
// hora del clic (p. ej. tierGroupId = tier-<producto>-<unidades>-<Date.now()>). Con la hora fija
// esos datos salen iguales si el código es el mismo; no se ignora ningún campo. Los temporizadores
// siguen corriendo (Playwright clock.setFixedTime).
const JOURNEY_TIME = Date.now();

/** Espera a que el scroll (suave) deje de moverse. */
async function scrollStill(page) {
  let last = -1;
  for (let i = 0, still = 0; i < 40 && still < 3; i++) {
    const y = await page.evaluate(() => window.scrollY);
    still = y === last ? still + 1 : 0;
    last = y;
    await page.waitForTimeout(100);
  }
}

async function observe(page) {
  return page.evaluate(() => {
    const e = document.activeElement;
    const where = (x) => {
      const fs = x.closest('fieldset');
      const unit = x.closest('[data-unit]');
      return `${fs ? (fs.querySelector('legend')?.textContent?.trim() || fs.className) : 'fuera de selectores'}${unit ? ` · unidad ${unit.dataset.unit}` : ''}${x.closest('.a2-bar') ? ' · barra fija' : ''}`;
    };
    const foco = !e || e === document.body ? 'body' : `${e.tagName.toLowerCase()}[${e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 40) ?? ''}] en ${where(e)}`;
    const order = (sel) => [...document.querySelectorAll(sel)].map((x) => x.className.split(' ')[0] || x.tagName.toLowerCase());
    return {
      foco,
      scrollY: Math.round(window.scrollY),
      url: location.pathname + location.search,
      carrito: JSON.parse(localStorage.getItem('procurva_storefront_cart_v1') || '[]'),
      eventos: (window.__vis03aFbq || []).filter((c) => c[0] === 'track').map((c) => [c[1], c[2] ?? null]),
      orden: { columna: order('.a2-buy > *'), debajo: order('.a2-below > *') },
      barra: !!document.querySelector('.a2-bar[data-on]'),
    };
  });
}

const S = {
  comprar: async (page) => { await page.locator('.a2-btn--buy').first().click(); },
  talle: (size) => async (page) => { if (size) await page.click(`.a2-pdp button[aria-label="Talle ${size}"]`); },
  barra: async (page) => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(700);
    await page.locator('.a2-bar button').first().click();
  },
  /** Elige el primer escalón de 2 o más unidades. */
  escalon: async (page) => {
    const i = await page.evaluate(() => [...document.querySelectorAll('.a2-tier')].findIndex((l) => Number(/\d+/.exec(l.querySelector('[class*="__units"]')?.textContent ?? '')?.[0]) >= 2));
    if (i < 0) throw new Error('la ficha no tiene un escalón de 2 o más unidades');
    await page.locator('.a2-tier').nth(i).click();
    await page.waitForTimeout(300);
  },
  /** Completa cada unidad con el primer color y el primer talle disponibles. */
  unidades: async (page) => {
    const n = await page.locator('.a2-unit').count();
    for (let u = 0; u < n; u++) {
      const unit = page.locator(`.a2-unit[data-unit="${u}"]`);
      const color = unit.locator('button[aria-pressed]:not([disabled]):not([aria-label^="Talle"])').first();
      if (await color.count()) { await color.click(); await page.waitForTimeout(150); }
      const size = unit.locator('button[aria-label^="Talle "]:not([disabled])').filter({ hasNotText: /sin stock/i }).first();
      if (await size.count()) { await size.click(); await page.waitForTimeout(150); }
    }
  },
};

async function journey(base, prod, vp, isCandidate, steps) {
  const ctx = await newContext(browser, vp, { isCandidate });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  const colorQ = prod.color ? `?color=${encodeURIComponent(prod.color)}` : '';
  await page.goto(`${base}${withQ(prod.path + colorQ)}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  await page.clock.setFixedTime(JOURNEY_TIME);
  const before = await observe(page);
  try {
    for (const step of steps) await step(page);
  } catch (e) {
    errors.push(`recorrido: ${e.message.split('\n')[0]}`);
  }
  await page.waitForTimeout(600);
  await scrollStill(page);
  await quiet(page);
  const after = await observe(page);
  await ctx.close();
  return { ...after, agrego: after.carrito.length - before.carrito.length, errors };
}

async function purchaseJourneys(pair, prod, tierProd) {
  const list = [];
  if (prod) {
    list.push(['compra-a sin talle', prod, [S.comprar], VIEWPORTS]);
    list.push(['compra-b con talle', prod, [S.talle(prod.size), S.comprar], VIEWPORTS]);
    list.push(['compra-e barra sin talle', prod, [S.barra], VIEWPORTS.filter((v) => v.mobile)]);
    list.push(['compra-e barra con talle', prod, [S.talle(prod.size), S.barra], VIEWPORTS.filter((v) => v.mobile)]);
    list.push(['compra-f orden', prod, [], VIEWPORTS]);
  }
  if (tierProd) {
    list.push(['compra-c escalón incompleto', tierProd, [S.escalon, S.comprar], VIEWPORTS]);
    list.push(['compra-d escalón completo', tierProd, [S.escalon, S.unidades, S.comprar], VIEWPORTS]);
    list.push(['compra-f orden (escalones)', tierProd, [], VIEWPORTS]);
  } else {
    // Sin producto con escalones declarado (--producto): c y d NO se corren en esta tienda. Queda a la
    // vista en el informe como «no aplica» (no cuenta como pasado). Si se pidió un producto extra con
    // escalones y no se lo encontró, eso sí es una falla (ver el aviso de productos extra).
    console.log(`  compra-c/d escalones          no aplica: sin producto con escalones declarado para ${pair.name}`);
    results.push({ tienda: pair.name, pantalla: 'compra-c/d escalones', ancho: '-', texto: 'no aplica', estructura: 'no aplica', pixeles: '', errores: 0 });
  }
  for (const [id, p, steps, vps] of list) {
    for (const vp of vps) {
      const a = await journey(pair.base, p, vp, false, steps);
      const b = await journey(pair.cand, p, vp, true, steps);
      const keys = ['foco', 'scrollY', 'url', 'carrito', 'eventos', 'orden', 'barra'];
      const distintos = keys.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      const tag = `${pair.name}-${id.replace(/\W+/g, '-')}-${vp.id}`;
      writeFileSync(resolve(outDir, `${tag}-recorrido.json`), JSON.stringify({ control: a, candidato: b }, null, 2));
      const resumen = id.startsWith('compra-f') ? `${a.orden.columna.length} bloques en la columna, ${a.orden.debajo.length} debajo` : `foco ${a.foco} · scroll ${a.scrollY} · ${a.agrego ? `agregó ${a.agrego} línea(s)` : 'carrito sin cambios'} · ${a.eventos.length} eventos${a.barra ? ' · barra visible' : ''}`;
      console.log(`  ${id.padEnd(28)} ${vp.id.padEnd(10)} ${distintos.length ? `DISTINTO (${distintos.join(', ')})` : 'igual'} · ${resumen}`);
      results.push({ tienda: pair.name, pantalla: id, ancho: vp.id, texto: distintos.length ? 'DISTINTO' : 'igual', estructura: distintos.join(',') || 'igual', pixeles: '', errores: a.errors.length + b.errors.length });
      if (distintos.length) fail.push(`${tag}: ${distintos.join(', ')} distinto(s) entre control y candidato`);
      if (a.errors.length || b.errors.length) fail.push(`${tag}: ${[...a.errors, ...b.errors].join(' | ')}`);
    }
  }
}

// ── A.5a · Recorridos del catálogo (control contra candidato, --pantallas listado) ─────
// Cada recorrido abre el catálogo, hace la misma secuencia en los dos lados y, después de cada
// paso, compara: URL, tarjetas visibles y su orden, conteo, título, «Mostrar más», orden elegido,
// chip de categoría y de talle, mensaje sin resultados, foco, scroll ya quieto, lo guardado en la
// sessionStorage para volver, carrito y eventos.
async function observeCat(page) {
  return page.evaluate(() => {
    const e = document.activeElement;
    const hrefs = [...document.querySelectorAll('.a2-grid--cat a[href*="/producto/"]')].map((a) => a.getAttribute('href'));
    const tarjetas = hrefs.filter((h, i) => hrefs.indexOf(h) === i);
    const t = (sel) => document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    return {
      url: location.pathname + location.search,
      tarjetas,
      conteo: t('.a2-cat__h .a2-muted'),
      titulo: t('.a2-cat__h h1'),
      mas: !!document.querySelector('.a2-more button'),
      orden: document.querySelector('.a2-tools__s select')?.value ?? null,
      categoria: t('.a2-catchips [aria-current]'),
      talle: t('.a2-chip--x'),
      filtro: !!document.querySelector('.a2-tools__f'),
      vacio: t('.a2-empty p'),
      foco: !e || e === document.body ? 'body' : `${e.tagName.toLowerCase()}[${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}]`,
      scrollY: Math.round(window.scrollY),
      guardado: Object.keys(sessionStorage).filter((k) => k.startsWith('a2-catalogo:')).sort().map((k) => [k, sessionStorage.getItem(k)]),
      carrito: JSON.parse(localStorage.getItem('procurva_storefront_cart_v1') || '[]'),
      eventos: (window.__vis03aFbq || []).filter((c) => c[0] === 'track').map((c) => [c[1], c[2] ?? null]),
    };
  });
}

const L = {
  categoria: async (page) => { await page.locator('.a2-catchips a:not([aria-current])').first().click(); },
  talle: async (page) => {
    if (!(await page.locator('.a2-tools__f').count())) throw new Error('la vista no ofrece filtro de talle');
    await page.click('.a2-tools__f');
    await page.locator('.a2-flt .a2-opt').first().click();
    await page.locator('.a2-sheet__f .a2-btn:not(.a2-btn--line)').click();
  },
  quitarTalle: async (page) => { await page.click('.a2-chip--x'); },
  orden: (k) => async (page) => { await page.selectOption('.a2-tools__s select', k); },
  mas: async (page) => { await page.click('.a2-more button'); },
  /** Abre la tarjeta 31 (segunda tanda) por su nombre (la foto la tapa la segunda imagen) y vuelve con «atrás». */
  abrirYVolver: async (page) => {
    const card = page.locator('.a2-grid--cat > *').nth(30).locator('a.a2-card__n');
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await card.click();
    await page.waitForSelector('.a2-pdp', { timeout: 20000 });
    await page.waitForTimeout(800);
    await page.goBack();
    await page.waitForSelector('.a2-grid--cat', { timeout: 20000 });
    await page.waitForTimeout(800);
  },
};

async function catJourney(base, start, vp, isCandidate, steps) {
  const ctx = await newContext(browser, vp, { isCandidate });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(`${base}${withQ(start)}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const snaps = [await observeCat(page)];
  for (const step of steps) {
    try {
      await step(page);
    } catch (e) {
      errors.push(`recorrido: ${e.message.split('\n')[0]}`);
      break;
    }
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
    await scrollStill(page);
    await quiet(page);
    snaps.push(await observeCat(page));
  }
  await ctx.close();
  return { snaps, errors };
}

async function catalogJourneys(pair, data) {
  // Término de búsqueda: la primera palabra (4+ letras) del primer producto del catálogo del control.
  const ctx = await newContext(browser, VIEWPORTS[0]);
  const page = await ctx.newPage();
  await page.goto(`${pair.base}${withQ('/productos')}`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const term = await page.evaluate(() => (document.querySelector('.a2-card__n')?.textContent ?? '').split(/\s+/).find((w) => w.length >= 4)?.toLowerCase() ?? 'remera');
  await ctx.close();
  const list = [
    ['listado-a buscar', `/productos?q=${encodeURIComponent(term)}`, []],
    ['listado-b categoría', '/productos', [L.categoria]],
    ['listado-c talle', data.category ?? '/productos', [L.talle, L.quitarTalle]],
    ['listado-d orden', '/productos', [L.orden('nuevos'), L.orden('menor'), L.orden('mayor'), L.orden('relevancia')]],
    ['listado-e mostrar más', '/productos', [L.mas, L.mas]],
    ['listado-f volver', '/productos', [L.mas, L.abrirYVolver]],
    ['listado-g cambio de vista', '/productos', [L.mas, L.orden('menor')]],
    ['listado-h sin resultados', '/productos?q=zzvis03a', []],
  ];
  for (const [id, start, steps] of list) {
    for (const vp of VIEWPORTS) {
      const a = await catJourney(pair.base, start, vp, false, steps);
      const b = await catJourney(pair.cand, start, vp, true, steps);
      const keys = Object.keys(a.snaps[0] ?? {});
      const distintos = [...new Set(a.snaps.flatMap((x, i) => keys.filter((k) => JSON.stringify(x[k]) !== JSON.stringify(b.snaps[i]?.[k]))))];
      if (a.snaps.length !== b.snaps.length) distintos.push('pasos');
      const tag = `${pair.name}-${id.replace(/\W+/g, '-')}-${vp.id}`;
      writeFileSync(resolve(outDir, `${tag}-recorrido.json`), JSON.stringify({ control: a, candidato: b }, null, 2));
      const last = a.snaps[a.snaps.length - 1] ?? {};
      const resumen = `${a.snaps.length - 1} pasos · ${last.tarjetas?.length ?? 0} tarjetas · ${last.conteo ?? ''} · scroll ${last.scrollY}${last.guardado?.length ? ' · guardado' : ''}`;
      console.log(`  ${id.padEnd(28)} ${vp.id.padEnd(10)} ${distintos.length ? `DISTINTO (${distintos.join(', ')})` : 'igual'} · ${resumen}`);
      results.push({ tienda: pair.name, pantalla: id, ancho: vp.id, texto: distintos.length ? 'DISTINTO' : 'igual', estructura: distintos.join(',') || 'igual', pixeles: '', errores: a.errors.length + b.errors.length });
      if (distintos.length) fail.push(`${tag}: ${distintos.join(', ')} distinto(s) entre control y candidato`);
      if (a.errors.length || b.errors.length) fail.push(`${tag}: ${[...a.errors, ...b.errors].join(' | ')}`);
    }
  }
}

const want = (id) => !only || only.has(id) || (id.startsWith('ficha') && only.has('ficha')) || (id.startsWith('bolsa') && only.has('bolsa'));
const browser = await chromium.launch();
try {
  for (const pair of pairs) {
    currentPromo = colorPromos[pair.name] ?? null;
    if (currentPromo) console.log(`\n${pair.name}: promo por color SINTÉTICA (sólo lectura del navegador) ${currentPromo.pct}% en ${currentPromo.productId} · ${currentPromo.color}`);
    const data = await discover(browser, pair.base);
    // Productos extra (escalones, promo por color): color y talle elegidos en el control.
    const extras = [];
    if (extraProducts[pair.name]?.length) {
      const ctx = await newContext(browser, VIEWPORTS[0]);
      const page = await ctx.newPage();
      for (const [n, spec] of extraProducts[pair.name].entries()) {
        const opt = await pickFor(page, pair.base, spec.path, spec.color);
        if (opt) extras.push({ ...opt, label: `ficha-extra${n + 1}` });
        else fail.push(`${pair.name}: el producto extra ${spec.path}${spec.color ? ` (${spec.color})` : ''} no tiene un talle disponible`);
      }
      await ctx.close();
    }
    console.log(`\n${pair.name}: control ${pair.base} · candidato ${pair.cand} · producto ${data.product ? `${data.product.path} (${data.product.color ?? 'sin color'} / ${data.product.size ?? 'sin talle'})` : 'NINGUNO'}`);
    for (const x of extras) console.log(`  extra ${x.label}: ${x.path} (${x.color ?? 'sin color'} / ${x.size ?? 'sin talle'}${x.hasTier ? ', con escalones' : ''})`);

    // 1) Carrito y eventos: primero, porque la línea real arma la bolsa precargada.
    let line = null;
    if (data.product && want('ficha')) line = await cartParity(pair, data.product, 'ficha');
    else if (!data.product) fail.push(`${pair.name}: no encontré un producto con stock para comparar el carrito`);
    for (const x of extras) if (want(x.label)) await cartParity(pair, x, x.label);
    const seed = seedCartFrom(line);

    // 1b) A.4: recorridos de compra desde la ficha (--pantallas compra).
    if (want('compra')) await purchaseJourneys(pair, data.product, extras.find((x) => x.hasTier) ?? null);

    // 1c) A.5a: recorridos del catálogo (--pantallas listado).
    if (want('listado')) await catalogJourneys(pair, data);

    // 2) Pantallas.
    const pages = [['inicio', '/'], ['catalogo', '/productos']];
    if (data.category) pages.push(['categoria', data.category]);
    if (data.product) pages.push(['ficha', data.product.path]);
    for (const x of extras) pages.push([x.label, x.color ? `${x.path}?color=${encodeURIComponent(x.color)}` : x.path]);
    pages.push(['carrito', '/carrito']);
    if (seed) pages.push(['bolsa', '/carrito', { seed }], ['bolsa-lateral', '/', { seed, action: 'bolsa' }], ['bolsa-mas', '/', { seed, action: 'mas' }]);
    for (const vp of VIEWPORTS) {
      for (const [id, path, opts] of pages.filter(([pid]) => want(pid))) await compareScreen(pair, id, path, vp, opts);
    }

    // 3) A.6c: portada con otros órdenes y visibilidades (sintéticos, en memoria; --pantallas portada).
    if (want('portada')) {
      const HOME_CONFIGS = [
        ['portada-orden-inverso', { order: ['offers', 'new_arrivals', 'featured', 'categories', 'hero'] }],
        ['portada-ofertas-arriba', { order: ['offers', 'hero', 'newsletter', 'featured'] }],
        ['portada-sin-propios', { order: ['newsletter', 'social_proof'] }],
        ['portada-ocultas', { flags: { section_featured: false, section_new_arrivals: false } }],
        ['portada-solo-portada', { flags: { section_categories: false, section_featured: false, section_new_arrivals: false, section_offers: false } }],
      ];
      for (const [id, cfg] of HOME_CONFIGS) {
        currentHome = cfg;
        for (const vp of VIEWPORTS) await compareScreen(pair, id, '/', vp);
        currentHome = null;
      }
    }
  }
} finally {
  await browser.close();
}
const frozenList = await Promise.all([...frozenTop.values()]);
console.log(`
Más vendidos: respuesta fija de la corrida (D-H2), ${frozenTop.size} respuesta(s) en memoria (${frozenList.map((x) => `${x.status}/${x.n} filas`).join(', ')})${topErrors.length ? `; respuestas no válidas: ${topErrors.join(' | ')}` : ''}.`);
if (topErrors.length) process.exitCode = 1;
if (homeInjections.aplicadas || homeInjections.sinConfig) console.log(`Portada sintética: ${homeInjections.aplicadas} respuestas modificadas, ${homeInjections.sinConfig} sin ajustes encontrados.`);
if (homeInjections.sinConfig) fail.push(`portada: ${homeInjections.sinConfig} respuesta(s) de la tienda sin ajustes para modificar (la prueba no habría probado nada)`);
writeFileSync(resolve(outDir, 'resultado.json'), JSON.stringify({ mutante: mutant, results, fail, red: stats }, null, 2));
console.log(`\nRed: ${stats.blocked} escrituras/funciones cortadas, ${stats.thirdParty} pedidos a terceros cortados.`);
console.log(fail.length ? `\nDIFERENCIAS (${fail.length}):\n  ${fail.join('\n  ')}` : '\nSIN DIFERENCIAS');
process.exit(fail.length ? 1 : 0);
