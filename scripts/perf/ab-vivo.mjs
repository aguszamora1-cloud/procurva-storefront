// STOREFRONT-PERF-01 · A/B en vivo contra las tiendas reales.
//
// Tres brazos, cada corrida en un Chrome nuevo y con la MISMA red y CPU emuladas:
//   A  build local de main, servido en el dominio real de la tienda;
//   B  build local de la rama, servido igual;
//   P  producción tal cual (control: A debe parecerse a P).
// En A y B el dominio de la tienda se resuelve (--host-resolver-rules) a un servidor HTTPS local
// con HTTP/2 y brotli, como Vercel. Todo lo demás (Supabase, imágenes, fuentes) va a producción
// de verdad. Así la única diferencia entre A y B es el build.
//
// SIN MEDICIÓN NI ESCRITURAS: corta píxeles (Meta, Google, TikTok), Clarity, todas las Edge
// Functions (track-event, storefront-track, pedidos, pagos), storefront_events y las RPC de
// escritura. Al final falla si alguna de esas peticiones llegó a salir o si salió una escritura.
//
// Uso:
//   PLAYWRIGHT_DIR=<carpeta con node_modules/playwright> node scripts/perf/ab-vivo.mjs \
//     --dist-a <dist main> --dist-b <dist rama> --tls <carpeta con local-perf.crt/.key> \
//     --corridas 5 --perfiles celular,escritorio --salida <dir> <url> [<url>...]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import http2 from 'node:http2';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const CORRIDAS = Number(opt('--corridas', '5'));
const SALIDA = opt('--salida', 'perf-vivo');
const PERFILES_ELEGIDOS = opt('--perfiles', 'celular,escritorio').split(',');
const BRAZOS = opt('--brazos', 'A,B,P').split(',');
const DIST = { A: opt('--dist-a', ''), B: opt('--dist-b', '') };
const TLS = opt('--tls', '');
const SIN_FILM = args.includes('--sin-film') ? (args.splice(args.indexOf('--sin-film'), 1), true) : false;
const urls = args;
if (!urls.length) { console.error('Faltan URLs'); process.exit(2); }

const req = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), 'package.json'));
const { chromium } = req('playwright');

// Celular: perfil "4G lenta" de Lighthouse (150 ms, 1,6 Mbps, CPU 4x). Escritorio: el de
// Lighthouse escritorio (40 ms, 10 Mbps, sin freno de CPU).
const PERFILES = {
  celular: {
    red: { latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8 }, cpu: 4,
    ctx: {
      viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 ProCurvaPerf',
    },
  },
  escritorio: {
    red: { latency: 40, down: (10 * 1024 * 1024) / 8, up: (10 * 1024 * 1024) / 8 }, cpu: 1,
    ctx: {
      viewport: { width: 1350, height: 940 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 ProCurvaPerf',
    },
  },
};

const BLOQUEO = [
  /\/functions\/v1\//,
  /\/rest\/v1\/rpc\/(create_catalog_order|leg_preferencia_registrar|leg_solicitud_crear|leg_baja_aplicar)/,
  /\/rest\/v1\/storefront_events/,
  /facebook\.(net|com)/, /googletagmanager\.com/, /google-analytics\.com/, /doubleclick\.net/,
  /googleadservices/, /clarity\.ms/, /tiktok\.com/,
  /maps\.googleapis\.com\/\$rpc\//, // telemetría interna del mapa embebido de sucursales
  /\/api\/(track|storefront-track|events?)\b/,
];

// ---------- servidor local (A y B) ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
const COMPRIMIBLE = /\.(html|js|css|json|svg|txt|webmanifest)$/;
function cargarDist(dir) {
  const archivos = new Map();
  const recorrer = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { recorrer(p); continue; }
      const rel = '/' + path.relative(dir, p).split(path.sep).join('/');
      const buf = fs.readFileSync(p);
      const ext = path.extname(p).toLowerCase();
      archivos.set(rel, {
        buf, tipo: TIPOS[ext] || 'application/octet-stream',
        br: COMPRIMIBLE.test(p) ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : null,
      });
    }
  };
  recorrer(dir);
  return archivos;
}
function servidor(dist, ip) {
  const archivos = cargarDist(dist);
  const s = http2.createSecureServer({ key: fs.readFileSync(path.join(TLS, 'local-perf.key')), cert: fs.readFileSync(path.join(TLS, 'local-perf.crt')), allowHTTP1: true }, async (rq, rs) => {
    const host = rq.headers[':authority'] || rq.headers.host;
    const ruta = decodeURIComponent((rq.url || '/').split('?')[0]);
    try {
      // Funciones de Vercel (favicon, robots, etc.): sólo lectura, se piden a producción.
      if (ruta.startsWith('/api/') || ruta === '/favicon.ico') {
        if (rq.method !== 'GET') { rs.writeHead(405); rs.end(); return; }
        const r = await fetch(`https://${host}${rq.url}`, { redirect: 'manual' });
        const cuerpo = Buffer.from(await r.arrayBuffer());
        rs.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': r.headers.get('cache-control') || 'no-cache' });
        rs.end(cuerpo);
        return;
      }
      let f = archivos.get(ruta);
      if (!f && !path.extname(ruta)) f = archivos.get('/index.html');
      if (!f) { rs.writeHead(404); rs.end(); return; }
      const h = {
        'content-type': f.tipo,
        'cache-control': ruta.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
        vary: 'Accept-Encoding',
      };
      if (f.br && /\bbr\b/.test(rq.headers['accept-encoding'] || '')) { h['content-encoding'] = 'br'; rs.writeHead(200, h); rs.end(f.br); return; }
      rs.writeHead(200, h);
      rs.end(f.buf);
    } catch (e) {
      rs.writeHead(502); rs.end(String(e));
    }
  });
  return new Promise((ok, mal) => { s.once('error', mal); s.listen(443, ip, () => ok(s)); });
}

// ---------- observador inyectado antes de cualquier script de la página ----------
const OBSERVADOR = () => {
  const m = (window.__perf = { lcp: 0, lcpEl: '', cls: 0, clsDespues: 0, destapado: 0, recubierto: 0, alDestapar: null, imgsListas: 0, tbt: 0 });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) { m.lcp = e.startTime; m.lcpEl = (e.element?.tagName || '') + (e.url ? ' ' + e.url.split('?')[0].slice(-50) : ''); }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) if (!e.hadRecentInput) { m.cls += e.value; if (m.destapado && e.startTime > m.destapado) m.clsDespues += e.value; }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) m.tbt += Math.max(0, e.duration - 50); })
    .observe({ type: 'longtask', buffered: true });
  const enVista = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const lista = (i) => i.complete && i.naturalWidth > 0;
  const foto = () => {
    const imgs = [...document.images].filter(enVista);
    const hero = document.querySelector('img[fetchpriority="high"]');
    return {
      imgsEnVista: imgs.length,
      imgsIncompletas: imgs.filter((i) => !lista(i)).length,
      hero: hero ? { enVista: enVista(hero), completa: lista(hero) } : null,
      esqueletos: [...document.querySelectorAll('.animate-pulse')].filter(enVista).length,
      altoPagina: document.documentElement.scrollHeight,
    };
  };
  const cargando = () => {
    const root = document.getElementById('root');
    if (!root || !root.firstElementChild) return true;
    // Firma de <LoadingScreen> (Gate de la tienda y cover del primer paint).
    return !!root.querySelector('div.min-h-screen.bg-white > div.h-14.border-b.border-neutral-200');
  };
  const vigilarImgs = () => {
    const t = performance.now();
    if (t - m.destapado > 8000) return;
    const imgs = [...document.images].filter(enVista);
    if (imgs.every(lista)) { m.imgsListas = t; return; }
    requestAnimationFrame(vigilarImgs);
  };
  const chequear = () => {
    if (!m.destapado) {
      if (cargando()) return;
      m.destapado = performance.now();
      m.alDestapar = foto();
      requestAnimationFrame(vigilarImgs);
      return;
    }
    // Parpadeo: la pantalla de carga vuelve a aparecer después de destapar.
    if (cargando()) m.recubierto++;
  };
  new MutationObserver(chequear).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
};

const navegadores = {};
function argsBrazo(brazo) {
  const base = ['--disable-quic', '--ignore-certificate-errors'];
  if (brazo === 'P') return base;
  const ip = brazo === 'A' ? '127.0.0.2' : '127.0.0.3';
  const hosts = [...new Set(urls.map((u) => new URL(u).hostname))];
  return [...base, `--host-resolver-rules=${hosts.map((h) => `MAP ${h} ${ip}`).join(', ')}`];
}

async function medir(brazo, perfil, url, film) {
  const P = PERFILES[perfil];
  const browser = await chromium.launch({ headless: true, args: argsBrazo(brazo) });
  const ctx = await browser.newContext({ ...P.ctx, serviceWorkers: 'block', ignoreHTTPSErrors: true });
  const salieron = [];
  const r = { pedidos: 0, bloqueados: 0, fallidos: [], http4xx5xx: [], errores: [], porOrigen: {} };
  const host = new URL(url).hostname;
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    const metodo = route.request().method();
    if (BLOQUEO.some((re) => re.test(u))) { r.bloqueados++; return route.abort('blockedbyclient'); }
    // Toda escritura que no sea una RPC de lectura de Supabase se corta antes de salir.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(metodo) && !/supabase\.co\/rest\/v1\/rpc\//.test(u)) { r.bloqueados++; return route.abort('blockedbyclient'); }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('request', (q) => {
    const u = q.url();
    if (BLOQUEO.some((re) => re.test(u)) || u.startsWith('data:')) return;
    r.pedidos++;
    const h = new URL(u).hostname;
    const clase = h === host ? 'tienda' : /supabase\.co$/.test(h) ? (/\/storage\//.test(u) ? 'imagenes-supabase' : 'datos-supabase') : /fonts\.(googleapis|gstatic)/.test(h) ? 'fuentes' : 'otros';
    r.porOrigen[clase] = (r.porOrigen[clase] || 0) + 1;
  });
  page.on('requestfinished', (q) => {
    const u = q.url();
    if (BLOQUEO.some((re) => re.test(u))) salieron.push(u);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !/supabase\.co\/rest\/v1\/rpc\//.test(u)) salieron.push(`${q.method()} ${u}`);
  });
  page.on('requestfailed', (q) => {
    const t = q.failure()?.errorText || '';
    if (/BLOCKED_BY_CLIENT/.test(t)) return;
    // Al cerrar se cortan descargas en curso: no son errores de la tienda.
    r.fallidos.push(`${t} ${q.url().split('?')[0].slice(-90)}`);
  });
  page.on('response', (s) => { if (s.status() >= 400) r.http4xx5xx.push(`${s.status()} ${s.url().split('?')[0].slice(-90)}`); });
  page.on('console', (c) => {
    if (c.type() !== 'error') return;
    const t = c.text();
    if (/ERR_BLOCKED_BY_CLIENT/.test(t)) return;
    r.errores.push(t.slice(0, 200));
  });
  page.on('pageerror', (e) => r.errores.push(`pageerror: ${String(e.message).slice(0, 200)}`));
  await page.addInitScript(OBSERVADOR);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: P.red.latency, downloadThroughput: P.red.down, uploadThroughput: P.red.up });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });

  const cuadros = [];
  if (film) {
    cdp.on('Page.screencastFrame', (f) => {
      cuadros.push({ ts: f.metadata.timestamp, data: f.data });
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: P.ctx.viewport.width, maxHeight: P.ctx.viewport.height, everyNthFrame: 1 });
  }

  let m = null;
  let fallo = null;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__perf?.destapado > 0, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(4000);
    m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const tienda = res.find((x) => /get_storefront_by_(slug|custom_domain)/.test(x.name));
      const p = window.__perf;
      return {
        timeOrigin: performance.timeOrigin,
        ttfb: Math.round(nav.responseStart), fcp: Math.round(fcp),
        tiendaFin: Math.round(tienda?.responseEnd ?? 0),
        destapado: Math.round(p.destapado), lcp: Math.round(p.lcp), lcpEl: p.lcpEl,
        cls: +p.cls.toFixed(4), clsDespues: +p.clsDespues.toFixed(4), tbt: Math.round(p.tbt),
        recubierto: p.recubierto, alDestapar: p.alDestapar,
        imgsListas: p.imgsListas ? Math.round(p.imgsListas) : -1,
        kbTotal: Math.round((res.reduce((s, x) => s + (x.transferSize || 0), 0) + (nav.transferSize || 0)) / 1024),
      };
    });
  } catch (e) {
    fallo = String(e.message || e).slice(0, 200);
  }
  if (film && m) {
    await cdp.send('Page.stopScreencast').catch(() => {});
    const dir = path.join(SALIDA, 'film', perfil, url.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 60), brazo);
    fs.mkdirSync(dir, { recursive: true });
    const lista = cuadros.map((c) => {
      const t = Math.round(c.ts * 1000 - m.timeOrigin);
      const archivo = `${String(Math.max(0, t)).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(dir, archivo), Buffer.from(c.data, 'base64'));
      return { t, archivo };
    });
    fs.writeFileSync(path.join(dir, 'cuadros.json'), JSON.stringify({ destapado: m.destapado, lcp: m.lcp, cuadros: lista }, null, 1));
    // Captura final, para comparar A contra B píxel a píxel.
    await page.screenshot({ path: path.join(dir, 'final.png') }).catch(() => {});
  }
  await ctx.close().catch(() => {});
  await browser.close().catch(() => {});
  if (m) delete m.timeOrigin;
  return { fila: { brazo, perfil, url, ...(m || { fallo }), pedidos: r.pedidos, bloqueados: r.bloqueados, porOrigen: r.porOrigen, fallidos: r.fallidos, http4xx5xx: r.http4xx5xx, errores: r.errores }, salieron };
}

fs.mkdirSync(SALIDA, { recursive: true });
const servidores = [];
if (BRAZOS.includes('A')) servidores.push(await servidor(DIST.A, '127.0.0.2'));
if (BRAZOS.includes('B')) servidores.push(await servidor(DIST.B, '127.0.0.3'));
const todo = [];
let fugas = 0;
const archivoFilas = path.join(SALIDA, 'filas.jsonl');
fs.writeFileSync(archivoFilas, '');
try {
  for (const perfil of PERFILES_ELEGIDOS) {
    for (const url of urls) {
      // Corrida 0: con filmación (no entra en las medianas, la filmación consume CPU).
      for (let i = SIN_FILM ? 1 : 0; i <= CORRIDAS; i++) {
        // El orden de los brazos rota en cada corrida: ninguno corre siempre primero.
        const orden = BRAZOS.map((_, k) => BRAZOS[(k + i) % BRAZOS.length]);
        for (const brazo of orden) {
          const { fila, salieron } = await medir(brazo, perfil, url, i === 0);
          fugas += salieron.length;
          if (salieron.length) console.error('FUGA DE MEDICIÓN/ESCRITURA:', salieron);
          fila.corrida = i;
          fs.appendFileSync(archivoFilas, JSON.stringify(fila) + '\n');
          if (i > 0) todo.push(fila);
          console.log(`${perfil} ${brazo} #${i} ${url.slice(8, 60)} destapado=${fila.destapado} lcp=${fila.lcp} cls=${fila.cls} pedidos=${fila.pedidos} err=${fila.errores?.length}${fila.fallo ? ' FALLO ' + fila.fallo : ''}`);
        }
      }
    }
  }
} finally {
  for (const s of servidores) s.close();
}

// Resumen: medianas por perfil, página y brazo.
const med = (xs) => { const s = xs.filter((x) => typeof x === 'number' && x >= 0).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const grupos = {};
for (const f of todo) (grupos[`${f.perfil}|${f.url}|${f.brazo}`] ??= []).push(f);
const resumen = Object.entries(grupos).map(([k, fs_]) => {
  const [perfil, url, brazo] = k.split('|');
  const ok = fs_.filter((f) => !f.fallo);
  return {
    perfil, pagina: url.replace(/^https:\/\//, '').slice(0, 48), brazo, n: ok.length, fallos: fs_.length - ok.length,
    ...Object.fromEntries(['ttfb', 'fcp', 'tiendaFin', 'destapado', 'lcp', 'imgsListas', 'tbt', 'pedidos', 'kbTotal'].map((c) => [c, med(ok.map((x) => x[c]))])),
    cls: med(ok.map((x) => x.cls)), clsMax: Math.max(0, ...ok.map((x) => x.cls)),
    clsDespuesMax: Math.max(0, ...ok.map((x) => x.clsDespues)),
    recubierto: ok.reduce((s, x) => s + (x.recubierto || 0), 0),
    heroCompletoAlDestapar: `${ok.filter((x) => x.alDestapar?.hero?.completa).length}/${ok.filter((x) => x.alDestapar?.hero).length}`,
    imgsIncompletasAlDestapar: med(ok.map((x) => x.alDestapar?.imgsIncompletas ?? -1)),
    esqueletosAlDestapar: med(ok.map((x) => x.alDestapar?.esqueletos ?? -1)),
    errores: ok.reduce((s, x) => s + x.errores.length, 0),
    http4xx5xx: ok.reduce((s, x) => s + x.http4xx5xx.length, 0),
    fallidos: ok.reduce((s, x) => s + x.fallidos.length, 0),
  };
});
console.table(resumen.map(({ pagina, perfil, brazo, n, destapado, lcp, cls, pedidos, errores, heroCompletoAlDestapar }) => ({ perfil, pagina, brazo, n, destapado, lcp, cls, pedidos, errores, heroCompletoAlDestapar })));
fs.writeFileSync(path.join(SALIDA, 'resumen.json'), JSON.stringify(resumen, null, 2));
if (fugas) { console.error(`FALLA: ${fugas} peticiones de medición/escritura salieron.`); process.exit(1); }
