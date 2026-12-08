/**
 * VIS-03.A.6c · línea base de carga de la portada de Atelier 2: LCP, CLS y pedidos de red.
 *
 *   node scripts/vis03a/atelier2-portada-medicion.mjs --lado base=http://localhost:5493 --lado rama=http://localhost:5491 [--n 5] [--cpu 1,4] [--salida carpeta]
 *
 * SÓLO REGISTRA (no aprueba ni rechaza nada): Atelier 2 existe sólo en vite DEV, así que se
 * mide el servidor de desarrollo (módulos sin empaquetar). Sirve para comparar lados en las
 * mismas condiciones y para tener un punto de partida, no como número de producción.
 * Sólo lectura y SIN interceptar (con ctx.route Chromium no emite FCP/LCP): la portada sólo
 * lee; funciones y analítica bloqueadas por patrón (CDP) y cualquier escritura o tercero hace
 * fallar la medición. Más vendidos con datos reales (D-H2 queda en el comparador, donde importa
 * para la identidad). Cada medición en un contexto nuevo (sin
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
/** Escrituras o terceros vistos (tiene que quedar vacío). */
const unexpected = [];

let runNo = 0;
async function measure(browser, side, vp, cpu) {
  runNo++;
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  const reqs = { total: 0, local: 0, supabase: 0, imagenes: 0, fuentes: 0, cortados: 0 };
  const page = await ctx.newPage();
  // Sin interceptar (con ctx.route Chromium no emite FCP/LCP: medido 0/3 contra 3/3). La portada
  // sólo lee (GET, RPC get_*, storage y fuentes; la analítica no se monta en la vista previa de
  // desarrollo, C5): cualquier escritura o tercero se cuenta y hace fallar la medición.
  let inflight = 0;
  page.on('requestfinished', () => inflight--);
  page.on('requestfailed', () => inflight--);
  page.on('request', (q) => {
    inflight++;
    const u = new URL(q.url());
    reqs.total++;
    const supa = u.hostname.endsWith('.supabase.co');
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (supa && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) unexpected.push(`${q.method()} ${u.pathname}`);
    if (!local && !supa && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) unexpected.push(`${q.method()} ${u.hostname}`);
    if (u.hostname === 'localhost') reqs.local++;
    if (u.hostname.endsWith('.supabase.co')) reqs.supabase++;
    if (q.resourceType() === 'image') reqs.imagenes++;
    if (q.resourceType() === 'font') reqs.fuentes++;
  });
  const cdp = await ctx.newCDPSession(page);
  // Red de seguridad sin intercepción: funciones y servicios de analítica bloqueados por patrón.
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['*.supabase.co/functions/v1/*', '*facebook*', '*clarity.ms*', '*google-analytics*', '*googletagmanager*', '*doubleclick*', '*tiktok*'] });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const t0 = Date.now();
  await page.goto(`${side.url}/?${Q}`, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(() => document.querySelectorAll('.a2-home .a2-native').length > 0, null, { timeout: 60_000 });
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  // El primer pintado de Atelier 2 se retiene hasta que las secciones están (los bloques ya
  // existen en el DOM antes): se espera el FCP y 3 s más. LCP y CLS se leen al final del búfer
  // del navegador con un observador nuevo (buffered): uno instalado al inicio perdía muestras.
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, null, { timeout: 20_000, polling: 250 }).catch(() => {});
  // Portada completa: sin esqueletos, sin pedidos en vuelo y con el alto, los nodos y las
  // imágenes pendientes quietos 2 s (a CPU 4× los productos llegan después del primer pintado
  // y traen candidatos a LCP). Tope 60 s.
  {
    let last = '', since = Date.now();
    const end = Date.now() + 60_000;
    while (Date.now() < end) {
      const sig = await page.evaluate(() => `${!!document.querySelector('.a2-home [aria-busy="true"]')}|${document.documentElement.scrollHeight}|${document.querySelectorAll('.a2-home *').length}|${[...document.images].filter((i) => !i.complete).length}`);
      const key = `${sig}|${inflight > 0}`;
      if (key !== last) { last = key; since = Date.now(); }
      else if (inflight <= 0 && !sig.startsWith('true') && Date.now() - since > 2000) break;
      await page.waitForTimeout(250);
    }
  }
  const perf = await page.evaluate(() => new Promise((done) => {
    const out = { lcp: 0, lcpEl: '', cls: 0 };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) { out.lcp = e.startTime; out.lcpEl = e.element ? `${e.element.tagName.toLowerCase()}.${[...(e.element.classList ?? [])].slice(0, 2).join('.')}` : '(fuera del DOM)'; }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) out.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    setTimeout(() => {
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      done({ ...out, fcp: fcp ? fcp.startTime : 0, eager: [...document.querySelectorAll('.a2-home img')].filter((i) => i.loading !== 'lazy').length, imgs: document.querySelectorAll('.a2-home img').length });
    }, 500);
  }));
  if (!perf.fcp) perf.sinFcp = await page.evaluate(() => ({ fonts: document.fonts.status, fontRes: performance.getEntriesByType('resource').filter((e) => /fonts/.test(e.name)).map((e) => Math.round(e.duration)), op: [...document.querySelectorAll('#root, #root > *, .a2-home')].map((e) => getComputedStyle(e).opacity + '/' + getComputedStyle(e).visibility + '/' + getComputedStyle(e).contentVisibility).join(' '), paint: performance.getEntriesByType('paint').map((e) => e.name), vis: document.visibilityState, focus: document.hasFocus(), txt: document.body.innerText.length, t: Math.round(performance.now()) }));
  await ctx.close();
  if (perf.sinFcp) console.log(`  · sin FCP (corrida ${runNo}): ${side.id} cpu×${cpu} ${vp.id} ${JSON.stringify(perf.sinFcp)}`);
  return { ...perf, ms: Date.now() - t0, reqs };
}

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
// Sin estos, Chromium sin ventana puede no registrar pintados (FCP/LCP en 0) en páginas que
// considera en segundo plano.
const browser = await chromium.launch({ args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
const rows = [];
for (const cpu of cpus) for (const vp of VIEWPORTS) {
  const runs = Object.fromEntries(sides.map((s) => [s.id, []]));
  // Calentamiento: el primer pedido de vite transforma los módulos; no se cuenta.
  for (const s of sides) await measure(browser, s, vp, 1);
  // Chromium sin ventana con la CPU frenada por CDP a veces no emite FCP/LCP aunque la página
  // está pintada (texto en el DOM, visible, fuentes cargadas; pasa en los dos lados al azar).
  // Esa corrida se descarta y se repite (hasta 3 intentos); los descartes se informan por lado.
  const discarded = Object.fromEntries(sides.map((s) => [s.id, 0]));
  for (let i = 0; i < N; i++) for (const s of (i % 2 ? [...sides].reverse() : sides)) {
    let m;
    for (let k = 0; k < 3; k++) { m = await measure(browser, s, vp, cpu); if (m.fcp > 0 && m.lcp > 0) break; discarded[s.id]++; }
    runs[s.id].push(m);
  }
  for (const s of sides) {
    const r = runs[s.id];
    const row = {
      lado: s.id, cpu, ancho: vp.id, n: r.length, descartadas: discarded[s.id],
      // Un 0 es «no registrado», no un valor: la mediana va sobre las muestras válidas y se informa cuántas.
      lcp: Math.round(med(r.map((x) => x.lcp).filter((v) => v > 0))), lcpN: r.filter((x) => x.lcp > 0).length,
      fcp: Math.round(med(r.map((x) => x.fcp).filter((v) => v > 0))), fcpN: r.filter((x) => x.fcp > 0).length, local: med(r.map((x) => x.reqs.local)), cls: Number(med(r.map((x) => x.cls)).toFixed(4)),
      clsMax: Number(Math.max(...r.map((x) => x.cls)).toFixed(4)), lcpEl: [...new Set(r.map((x) => x.lcpEl))].join(' | '),
      pedidos: med(r.map((x) => x.reqs.total)), supabase: med(r.map((x) => x.reqs.supabase)), imagenes: med(r.map((x) => x.reqs.imagenes)),
      fuentes: med(r.map((x) => x.reqs.fuentes)), cortados: med(r.map((x) => x.reqs.cortados)), imgsEager: med(r.map((x) => x.eager)), imgs: med(r.map((x) => x.imgs)),
    };
    rows.push(row);
    console.log(`${s.id.padEnd(6)} cpu×${cpu} ${vp.id.padEnd(10)} n=${row.n} (descartadas ${row.descartadas}) · LCP ${row.lcp} ms [${row.lcpN}/${row.n}] (${row.lcpEl}) · FCP ${row.fcp} ms [${row.fcpN}/${row.n}] · CLS ${row.cls} (máx ${row.clsMax}) · pedidos ${row.pedidos} (módulos de vite ${row.local}, supabase ${row.supabase}, imágenes ${row.imagenes}, fuentes ${row.fuentes}) · img ${row.imgs} (${row.imgsEager} sin lazy)`);
  }
}
await browser.close();
console.log(`
Escrituras o terceros: ${unexpected.length ? [...new Set(unexpected)].join(', ') : 'ninguno'}. Más vendidos: datos reales, iguales para los dos lados (D-H2 se aplica en el comparador; acá la intercepción rompería la medición).`);
if (unexpected.length) process.exitCode = 1;
if (outDir) { mkdirSync(outDir, { recursive: true }); writeFileSync(resolve(outDir, 'portada-medicion.json'), JSON.stringify(rows, null, 2)); }
