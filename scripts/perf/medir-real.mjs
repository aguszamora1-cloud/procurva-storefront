// STOREFRONT-PERF-01 · medición en navegador real con red y CPU de celular aplicadas (no simuladas).
//
// Mide lo que ve el cliente: cuándo se destapa la tienda (gate de pintado), LCP, CLS,
// cuándo termina la resolución de la tienda y cuántas idas al servidor hubo antes.
//
// SIN MEDICIÓN NI ESCRITURAS: corta píxeles (Meta, Google, TikTok), Clarity, todas las
// Edge Functions (track-event, storefront-track, pedidos, pagos) y las RPC de escritura.
// Al final falla si alguna de esas peticiones llegó a salir.
//
// Uso:
//   PLAYWRIGHT_DIR=<carpeta con node_modules/playwright> node scripts/perf/medir-real.mjs \
//     --corridas 5 --salida <dir> [--perfil 4g|wifi] [--repetida] <url> [<url>...]
//   --repetida: además de la visita en frío, mide una segunda visita con caché HTTP caliente.
//   --base-local <origen>: reemplaza el origen de cada URL por éste (para medir un build local
//     servido con proxy), manteniendo el Host original en la resolución de la tienda.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const CORRIDAS = Number(opt('--corridas', '5'));
const SALIDA = opt('--salida', 'perf-salida');
const PERFIL = opt('--perfil', '4g');
const REPETIDA = flag('--repetida');
const urls = args;
if (!urls.length) { console.error('Faltan URLs'); process.exit(2); }

const req = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), 'package.json'));
const { chromium } = req('playwright');

// Perfil "4G lenta" de Lighthouse (celular): 150 ms RTT, 1,6 Mbps bajada, 750 kbps subida, CPU 4x.
const PERFILES = {
  '4g': { latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8, cpu: 4 },
  wifi: { latency: 28, down: (10 * 1024 * 1024) / 8, up: (5 * 1024 * 1024) / 8, cpu: 2 },
};
const P = PERFILES[PERFIL];

const BLOQUEO = [
  /\/functions\/v1\//,
  /\/rest\/v1\/rpc\/(create_catalog_order|leg_preferencia_registrar|leg_solicitud_crear|leg_baja_aplicar)/,
  /\/rest\/v1\/storefront_events/,
  /facebook\.(net|com)/, /googletagmanager\.com/, /google-analytics\.com/, /doubleclick\.net/,
  /googleadservices/, /clarity\.ms/, /tiktok\.com/,
  /maps\.googleapis\.com\/\$rpc\//, // telemetría interna del mapa embebido de sucursales
];

// Observador inyectado antes de cualquier script de la página.
const OBSERVADOR = () => {
  const m = (window.__perf = { lcp: 0, lcpEl: '', cls: 0, destapado: 0, longTasks: 0, tbt: 0 });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) { m.lcp = e.startTime; m.lcpEl = (e.element?.tagName || '') + (e.url ? ' ' + e.url.slice(-60) : ''); }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) m.cls += e.value; })
    .observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { m.longTasks++; m.tbt += Math.max(0, e.duration - 50); } })
    .observe({ type: 'longtask', buffered: true });
  // "Destapado": la tienda deja de estar cubierta por la pantalla de carga y hay contenido
  // visible (el cover fijo del gate desaparece y #root tiene algo pintado).
  const chequear = () => {
    if (m.destapado) return;
    const root = document.getElementById('root');
    if (!root || !root.firstElementChild) return;
    // Firma de <LoadingScreen>: div.min-h-screen.bg-white > div.h-14.border-b (lo usan el Gate
    // y el cover del primer paint). El contenido retenido lleva .invisible.opacity-0.
    const cargando = root.querySelector('div.min-h-screen.bg-white > div.h-14.border-b.border-neutral-200');
    if (!cargando) m.destapado = performance.now();
  };
  new MutationObserver(chequear).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
};

async function medir(browser, url, frio) {
  const ctx = await browser.newContext({
    viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 ProCurvaPerf',
    serviceWorkers: 'block',
  });
  const salieron = [];
  const reqs = [];
  await ctx.route('**/*', (route) => {
    const r = route.request();
    const u = r.url();
    if (BLOQUEO.some((re) => re.test(u))) return route.abort('blockedbyclient');
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('requestfinished', async (r) => {
    const t = r.timing();
    const u = r.url();
    // Red de seguridad: lo bloqueado NUNCA termina; si alguna de éstas terminó, salió.
    if (BLOQUEO.some((re) => re.test(u))) salieron.push(u);
    // Toda escritura que no sea una RPC de lectura de Supabase también cuenta como fuga.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method()) && !/supabase\.co\/rest\/v1\/rpc\//.test(u)) salieron.push(`${r.method()} ${u}`);
    reqs.push({ url: r.url(), tipo: r.resourceType(), inicio: t.startTime, fin: t.responseEnd, metodo: r.method() });
  });
  await page.addInitScript(OBSERVADOR);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: P.latency, downloadThroughput: P.down, uploadThroughput: P.up });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });

  const correr = async () => {
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__perf?.destapado > 0, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      const fin = (re) => Math.max(0, ...res.filter((x) => re.test(x.name)).map((x) => x.responseEnd));
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const tienda = res.find((x) => /get_storefront_by_(slug|custom_domain)/.test(x.name));
      const antes = res.filter((x) => x.startTime < (window.__perf.destapado || 1e9));
      return {
        ttfb: Math.round(nav.responseStart), fcp: Math.round(fcp),
        jsListo: Math.round(fin(/\/assets\/.*\.js/)),
        tiendaInicio: Math.round(tienda?.startTime ?? 0), tiendaFin: Math.round(tienda?.responseEnd ?? 0),
        destapado: Math.round(window.__perf.destapado), lcp: Math.round(window.__perf.lcp), lcpEl: window.__perf.lcpEl,
        cls: +window.__perf.cls.toFixed(3), tbt: Math.round(window.__perf.tbt),
        pedidosAntes: antes.length,
        supabaseAntes: antes.filter((x) => /supabase\.co\/rest/.test(x.name)).length,
        kbTotal: Math.round(res.reduce((s, x) => s + (x.transferSize || 0), 0) / 1024 + (nav.transferSize || 0) / 1024),
        kbJs: Math.round(res.filter((x) => /\.js(\?|$)/.test(x.name)).reduce((s, x) => s + (x.transferSize || 0), 0) / 1024),
        kbImg: Math.round(res.filter((x) => x.initiatorType === 'img' || /\.(png|jpe?g|webp|avif|gif)(\?|$)/i.test(x.name)).reduce((s, x) => s + (x.transferSize || 0), 0) / 1024),
      };
    });
    m.ms = Date.now() - t0;
    return m;
  };
  const filas = [];
  filas.push({ visita: 'fria', ...(await correr()) });
  if (REPETIDA && !frio) {
    reqs.length = 0;
    filas.push({ visita: 'repetida', ...(await correr()) });
  }
  const cascada = reqs.slice().sort((a, b) => a.inicio - b.inicio);
  await ctx.close();
  return { filas, salieron, cascada };
}

fs.mkdirSync(SALIDA, { recursive: true });
const browser = await chromium.launch({ headless: true });
const todo = [];
let fugas = 0;
try {
  for (const url of urls) {
    for (let i = 1; i <= CORRIDAS; i++) {
      const { filas, salieron, cascada } = await medir(browser, url, false);
      fugas += salieron.length;
      for (const f of filas) {
        const fila = { url, corrida: i, ...f };
        todo.push(fila);
        console.log(JSON.stringify(fila));
      }
      if (i === 1) fs.writeFileSync(path.join(SALIDA, `cascada_${url.replace(/[^a-z0-9]+/gi, '_').slice(0, 90)}.json`), JSON.stringify(cascada, null, 1));
      if (salieron.length) console.error('FUGA DE MEDICIÓN/ESCRITURA:', salieron);
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(SALIDA, 'filas.json'), JSON.stringify(todo, null, 2));

// Resumen por URL y visita: mediana.
const med = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const grupos = {};
for (const f of todo) (grupos[`${f.url} [${f.visita}]`] ??= []).push(f);
const resumen = Object.entries(grupos).map(([k, fs_]) => ({
  pagina: k,
  ...Object.fromEntries(['ttfb', 'fcp', 'jsListo', 'tiendaFin', 'destapado', 'lcp', 'tbt', 'pedidosAntes', 'supabaseAntes', 'kbTotal', 'kbJs', 'kbImg'].map((c) => [c, med(fs_.map((x) => x[c]))])),
  cls: med(fs_.map((x) => x.cls)),
}));
console.table(resumen);
fs.writeFileSync(path.join(SALIDA, 'resumen.json'), JSON.stringify(resumen, null, 2));
if (fugas) { console.error(`FALLA: ${fugas} peticiones de medición/escritura salieron.`); process.exit(1); }
