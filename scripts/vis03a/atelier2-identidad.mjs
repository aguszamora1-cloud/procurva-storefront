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
 *     [--salida <carpeta>] [--mutante css|texto]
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
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--par') {
    const [name, urls] = argv[++i].split('=');
    const [base, cand] = urls.split(',');
    pairs.push({ name, base: base.replace(/\/$/, ''), cand: (cand || base).replace(/\/$/, '') });
  } else if (argv[i] === '--salida') outDir = resolve(argv[++i]);
  else if (argv[i] === '--mutante') mutant = argv[++i];
  else if (argv[i] === '--pantallas') only = new Set(argv[++i].split(','));
}
if (!pairs.length) {
  console.error('Uso: --par tienda=http://control,http://candidato [--par …] [--salida dir] [--mutante css|texto]');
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

const stats = { blocked: 0, thirdParty: 0 };

async function newContext(browser, vp, { isCandidate = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  await ctx.route('**/*', (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { stats.thirdParty++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { stats.blocked++; return r.abort(); }
    return r.continue();
  });
  await ctx.addInitScript(({ mutant, isCandidate }) => {
    // Píxel simulado ANTES del código de la tienda: el fragmento de Meta ve fbq y no se instala.
    const calls = [];
    Object.defineProperty(window, '__vis03aFbq', { value: calls });
    Object.defineProperty(window, 'fbq', { value: (...a) => calls.push(JSON.parse(JSON.stringify(a))), writable: false, configurable: false });
    // Sin animaciones ni transiciones; los carruseles automáticos no avanzan durante la captura.
    const style = () => {
      const s = document.createElement('style');
      // El popup del newsletter (z-[1100], el mismo en Classic y en la plantilla) se oculta en todas las corridas por igual.
      s.textContent = '.z-\\[1100\\]{display:none!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}' +(mutant === 'css' && isCandidate ? '.a2-card__n,.a2-h2,h1,h2{letter-spacing:0.08em!important}' : '');
      document.head.appendChild(s);
    };
    if (document.head) style(); else document.addEventListener('DOMContentLoaded', style);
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
  await page.evaluate(() => document.querySelectorAll('[role="dialog"]').forEach((d) => d.remove()));
}

async function snapshot(page) {
  return page.evaluate(() => {
    const root = document.getElementById('root') || document.body;
    const text = root.innerText.replace(/\s+/g, ' ').trim();
    const structure = [...root.querySelectorAll('*')].map((e) => `${e.tagName.toLowerCase()}${[...e.classList].filter((c) => /^a2/.test(c)).sort().map((c) => `.${c}`).join('')}`).join('>');
    return { text, structure, height: document.documentElement.scrollHeight };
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

async function capture(browser, url, vp, isCandidate) {
  const ctx = await newContext(browser, vp, { isCandidate });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const snap = await snapshot(page);
  const png = await page.screenshot({ fullPage: true });
  await ctx.close();
  return { ...snap, png, errors };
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
    await page.goto(`${base}${withQ(path)}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const opt = await page.evaluate(() => {
      const free = (sel) => [...document.querySelectorAll(sel)].filter((b) => !b.disabled && !/sin stock/.test(b.getAttribute('aria-label') || ''));
      const colors = free('.a2-pdp button[aria-pressed]:not([aria-label^="Talle"])');
      const color = colors[0]?.getAttribute('aria-label') ?? null;
      return { color, hasTier: !!document.querySelector('.a2-pdp [class*="tier"]') };
    });
    if (opt.hasTier) continue; // los escalones se comparan aparte (C4 estático)
    if (opt.color) await page.click(`.a2-pdp button[aria-label="${opt.color.replace(/"/g, '\\"')}"]`);
    const size = await page.evaluate(() => {
      const b = [...document.querySelectorAll('.a2-pdp button[aria-label^="Talle "]')].find((x) => !x.disabled && !/sin stock/.test(x.getAttribute('aria-label')));
      return b ? b.getAttribute('aria-label').replace(/^Talle /, '') : null;
    });
    const anySize = await page.$('.a2-pdp button[aria-label^="Talle "]');
    if (anySize && !size) continue;
    pick = { path, color: opt.color, size };
    break;
  }
  await ctx.close();
  return { category, product: pick };
}

/** Agrega desde la ficha y devuelve la línea del carrito y las llamadas al píxel. */
async function addFrom(browser, base, prod, kind) {
  const ctx = await newContext(browser, VIEWPORTS[0]);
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
const browser = await chromium.launch();
try {
  for (const pair of pairs) {
    const data = await discover(browser, pair.base);
    const pages = [['inicio', '/'], ['catalogo', '/productos']];
    if (data.category) pages.push(['categoria', data.category]);
    if (data.product) pages.push(['ficha', data.product.path]);
    pages.push(['carrito', '/carrito']);
    console.log(`\n${pair.name}: control ${pair.base} · candidato ${pair.cand} · producto ${data.product ? `${data.product.path} (${data.product.color ?? 'sin color'} / ${data.product.size ?? 'sin talle'})` : 'NINGUNO'}`);
    for (const vp of VIEWPORTS) {
      for (const [id, path] of pages.filter(([pid]) => !only || only.has(pid))) {
        let a, b, px;
        const tries = [];
        for (let attempt = 0; attempt < PIXEL_ATTEMPTS; attempt++) {
          a = await capture(browser, `${pair.base}${withQ(path)}`, vp, false);
          b = await capture(browser, `${pair.cand}${withQ(path)}`, vp, true);
          px = await pixelDiff(browser, a.png, b.png);
          tries.push(px.distintos);
          if (px.distintos === 0 || a.text !== b.text || a.structure !== b.structure) break;
        }
        const row = { tienda: pair.name, pantalla: id, ancho: vp.id, texto: a.text === b.text ? 'igual' : 'DISTINTO', estructura: a.structure === b.structure ? 'igual' : 'DISTINTA', pixeles: px.distintos === -1 ? `tamaño ${px.tam}` : px.distintos, intentos: tries.join('/'), errores: [...a.errors, ...b.errors].length };
        results.push(row);
        const tag = `${pair.name}-${id}-${vp.id}`;
        writeFileSync(resolve(outDir, `${tag}-control.png`), a.png);
        writeFileSync(resolve(outDir, `${tag}-candidato.png`), b.png);
        // Diagnóstico: con texto o estructura distintos se guardan los dos lados (un elemento por línea).
        if (a.text !== b.text || a.structure !== b.structure) {
          for (const [side, c] of [['control', a], ['candidato', b]]) {
            writeFileSync(resolve(outDir, `${tag}-${side}-estructura.txt`), c.structure.split('>').join('\n'));
            writeFileSync(resolve(outDir, `${tag}-${side}-texto.txt`), c.text);
          }
        }
        if (row.texto !== 'igual' || row.estructura !== 'igual' || px.distintos !== 0) fail.push(`${tag}: texto ${row.texto}, estructura ${row.estructura}, píxeles ${row.pixeles}`);
        if (row.errores) fail.push(`${tag}: ${row.errores} error(es) de página: ${[...a.errors, ...b.errors].join(' | ')}`);
        console.log(`  ${id.padEnd(10)} ${vp.id.padEnd(10)} texto ${row.texto} · estructura ${row.estructura} · píxeles ${row.pixeles}${tries.length > 1 ? ` (intentos ${row.intentos})` : ''}${row.errores ? ` · ${row.errores} errores` : ''}`);
      }
    }
    if (data.product && (!only || only.has('ficha'))) {
      const tpl = await addFrom(browser, pair.cand, data.product, 'atelier2');
      const classic = await addFrom(browser, pair.cand, data.product, 'classic');
      const sameCart = JSON.stringify(tpl.cart) === JSON.stringify(classic.cart) && tpl.cart.length === 1;
      const sameEvents = JSON.stringify(tpl.events) === JSON.stringify(classic.events) && tpl.events.length === 2;
      console.log(`  carrito    Classic vs Atelier 2: ${sameCart ? 'MISMA línea' : 'DISTINTA'} (unit_price ${tpl.cart[0]?.unit_price ?? '—'} / ${classic.cart[0]?.unit_price ?? '—'})`);
      console.log(`  eventos    Classic vs Atelier 2: ${sameEvents ? 'iguales' : 'DISTINTOS'} (${tpl.events.map((e) => e.evento).join(', ') || 'ninguno'})`);
      writeFileSync(resolve(outDir, `${pair.name}-carrito-eventos.json`), JSON.stringify({ atelier2: tpl, classic }, null, 2));
      if (!sameCart) fail.push(`${pair.name}: la línea del carrito difiere entre Classic y Atelier 2`);
      if (!sameEvents) fail.push(`${pair.name}: los eventos del píxel difieren entre Classic y Atelier 2`);
      results.push({ tienda: pair.name, pantalla: 'carrito+eventos', ancho: 'escritorio', texto: sameCart ? 'igual' : 'DISTINTO', estructura: sameEvents ? 'igual' : 'DISTINTA', pixeles: '', errores: 0 });
    } else if (!data.product) fail.push(`${pair.name}: no encontré un producto con stock para comparar el carrito`);
  }
} finally {
  await browser.close();
}
writeFileSync(resolve(outDir, 'resultado.json'), JSON.stringify({ mutante: mutant, results, fail, red: stats }, null, 2));
console.log(`\nRed: ${stats.blocked} escrituras/funciones cortadas, ${stats.thirdParty} pedidos a terceros cortados.`);
console.log(fail.length ? `\nDIFERENCIAS (${fail.length}):\n  ${fail.join('\n  ')}` : '\nSIN DIFERENCIAS');
process.exit(fail.length ? 1 : 0);
