/**
 * VIS-03.A.6c · línea base de carga de la portada de Atelier 2: LCP, CLS y pedidos de red.
 *
 *   node scripts/vis03a/atelier2-portada-medicion.mjs --lado base=http://localhost:5493 --lado rama=http://localhost:5491 [--n 5] [--cpu 1,4] [--salida carpeta]
 *
 * SÓLO REGISTRA (no aprueba ni rechaza nada): Atelier 2 existe sólo en vite DEV, así que se
 * mide el servidor de desarrollo (módulos sin empaquetar). Sirve para comparar lados en las
 * mismas condiciones y para tener un punto de partida, no como número de producción.
 * Sólo lectura: escrituras, funciones y terceros cortados; los más vendidos con la respuesta
 * fija de la corrida (D-H2), igual en los dos lados. Cada medición en un contexto nuevo (sin
 * caché), alternando lados para repartir el ruido.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/node_modules/playwright');

const args = process.argv.slice(2);
const sides = [];
let N = 5, cpus = [1, 4], outDir = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--lado') { const [id, url] = args[++i].split('='); sides.push({ id, url: url.replace(/\/$/, '') }); }
  else if (args[i] === '--n') N = Number(args[++i]);
  else if (args[i] === '--cpu') cpus = args[++i].split(',').map(Number);
  else if (args[i] === '--salida') outDir = args[++i];
}
if (!sides.length) { console.error('Falta --lado id=URL'); process.exit(2); }

const Q = 'pc_dev_tpl=atelier&pc_dev_atelier=2';
const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart)/;
const VIEWPORTS = [
  { id: 'escritorio', width: 1440, height: 900, mobile: false },
  { id: 'celular', width: 390, height: 844, mobile: true },
];
/** D-H2: la primera respuesta real de los más vendidos, servida igual a todos (por cuerpo del pedido). */
const frozen = new Map();

async function measure(browser, side, vp, cpu) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  const reqs = { total: 0, local: 0, supabase: 0, imagenes: 0, fuentes: 0, cortados: 0 };
  await ctx.route('**/*', async (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { reqs.cortados++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { reqs.cortados++; return r.abort(); }
    if (supabase && u.pathname.endsWith('/rest/v1/rpc/get_top_selling_products')) {
      const key = q.postData() ?? '';
      if (!frozen.has(key)) { const res = await r.fetch(); frozen.set(key, { status: res.status(), headers: res.headers(), body: await res.body() }); }
      return r.fulfill(frozen.get(key));
    }
    return r.continue();
  });
  const page = await ctx.newPage();
  page.on('request', (q) => {
    const u = new URL(q.url());
    reqs.total++;
    if (u.hostname === 'localhost') reqs.local++;
    if (u.hostname.endsWith('.supabase.co')) reqs.supabase++;
    if (q.resourceType() === 'image') reqs.imagenes++;
    if (q.resourceType() === 'font') reqs.fuentes++;
  });
  await page.addInitScript(() => {
    window.__perf = { lcp: 0, lcpEl: '', cls: 0 };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) { window.__perf.lcp = e.startTime; window.__perf.lcpEl = e.element ? `${e.element.tagName.toLowerCase()}.${[...(e.element.classList ?? [])].slice(0, 2).join('.')}` : ''; }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  const cdp = await ctx.newCDPSession(page);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const t0 = Date.now();
  await page.goto(`${side.url}/?${Q}`, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(() => document.querySelectorAll('.a2-home .a2-native').length > 0, null, { timeout: 60_000 });
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const perf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { ...window.__perf, fcp: fcp ? fcp.startTime : 0, dcl: nav ? nav.domContentLoadedEventEnd : 0, eager: [...document.querySelectorAll('.a2-home img')].filter((i) => i.loading !== 'lazy').length, imgs: document.querySelectorAll('.a2-home img').length };
  });
  await ctx.close();
  return { ...perf, ms: Date.now() - t0, reqs };
}

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const browser = await chromium.launch();
const rows = [];
for (const cpu of cpus) for (const vp of VIEWPORTS) {
  const runs = Object.fromEntries(sides.map((s) => [s.id, []]));
  // Calentamiento: el primer pedido de vite transforma los módulos; no se cuenta.
  for (const s of sides) await measure(browser, s, vp, 1);
  for (let i = 0; i < N; i++) for (const s of (i % 2 ? [...sides].reverse() : sides)) runs[s.id].push(await measure(browser, s, vp, cpu));
  for (const s of sides) {
    const r = runs[s.id];
    const row = {
      lado: s.id, cpu, ancho: vp.id, n: r.length,
      lcp: Math.round(med(r.map((x) => x.lcp))), fcp: Math.round(med(r.map((x) => x.fcp))), cls: Number(med(r.map((x) => x.cls)).toFixed(4)),
      clsMax: Number(Math.max(...r.map((x) => x.cls)).toFixed(4)), lcpEl: [...new Set(r.map((x) => x.lcpEl))].join(' | '),
      pedidos: med(r.map((x) => x.reqs.total)), supabase: med(r.map((x) => x.reqs.supabase)), imagenes: med(r.map((x) => x.reqs.imagenes)),
      fuentes: med(r.map((x) => x.reqs.fuentes)), cortados: med(r.map((x) => x.reqs.cortados)), imgsEager: med(r.map((x) => x.eager)), imgs: med(r.map((x) => x.imgs)),
    };
    rows.push(row);
    console.log(`${s.id.padEnd(6)} cpu×${cpu} ${vp.id.padEnd(10)} n=${row.n} · LCP ${row.lcp} ms (${row.lcpEl}) · FCP ${row.fcp} ms · CLS ${row.cls} (máx ${row.clsMax}) · pedidos ${row.pedidos} (supabase ${row.supabase}, imágenes ${row.imagenes}, fuentes ${row.fuentes}, cortados ${row.cortados}) · img ${row.imgs} (${row.imgsEager} sin lazy)`);
  }
}
await browser.close();
console.log(`\nMás vendidos con respuesta fija (D-H2): ${frozen.size} respuesta(s) guardada(s) en memoria.`);
if (outDir) { mkdirSync(outDir, { recursive: true }); writeFileSync(resolve(outDir, 'portada-medicion.json'), JSON.stringify(rows, null, 2)); }
