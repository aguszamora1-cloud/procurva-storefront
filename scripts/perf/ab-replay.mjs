// STOREFRONT-PERF-01 · banco A/B determinista (grabar en prod, reproducir builds locales).
//
// Por qué: comparar dos builds de la tienda contra la red real mezcla el cambio con el ruido de
// la red y de Supabase. Acá se GRABA una vez la tienda real (respuestas de Supabase, fotos y
// fuentes; sin encabezados de pedido, o sea sin llaves) y después se REPRODUCE cada build local
// en el MISMO host de la tienda, con la misma red de celular simulada para todo:
//   demora = RTT + espera del servidor grabada + bytes / ancho de banda (enlace compartido).
// Ningún pedido sale a la red en la reproducción: lo que no está grabado se corta y se informa.
//
// SIN MEDICIÓN NI ESCRITURAS al grabar: corta píxeles, Clarity, Edge Functions y RPC de escritura.
//
// Uso:
//   PLAYWRIGHT_DIR=... node scripts/perf/ab-replay.mjs grabar <dir-grabacion> <url> [<url>...]
//   PLAYWRIGHT_DIR=... node scripts/perf/ab-replay.mjs medir <dir-grabacion> <dist-A> <dist-B> --corridas 7 --salida <dir> <url> [<url>...]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const modo = args.shift();
const req = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), 'package.json'));
const { chromium } = req('playwright');

const RED = { rtt: 150, bps: (1.6 * 1024 * 1024) / 8, cpu: 4, servidorCdn: 30 };
const BLOQUEO = [
  /\/functions\/v1\//,
  /\/rest\/v1\/rpc\/(create_catalog_order|leg_preferencia_registrar|leg_solicitud_crear|leg_baja_aplicar)/,
  /\/rest\/v1\/storefront_events/,
  /facebook\.(net|com)/, /googletagmanager\.com/, /google-analytics\.com/, /doubleclick\.net/,
  /googleadservices/, /clarity\.ms/, /tiktok\.com/,
  /maps\.googleapis\.com\/\$rpc\//, // telemetría interna del mapa embebido de sucursales
];
const ENCABEZADOS_RESPUESTA = ['content-type', 'content-range', 'cache-control', 'access-control-allow-origin', 'access-control-expose-headers', 'content-profile', 'preference-applied'];
const clave = (metodo, url, cuerpo) => crypto.createHash('sha1').update(`${metodo} ${url} ${cuerpo || ''}`).digest('hex');
const claveSuelta = (metodo, url) => { const u = new URL(url); return `${metodo} ${u.origin}${u.pathname}`; };

const UA = 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 ProCurvaPerf';
const nuevoContexto = (browser) => browser.newContext({
  viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true, userAgent: UA, serviceWorkers: 'block',
});

// ---------------------------------------------------------------- grabar
async function grabar(dir, urls) {
  fs.mkdirSync(path.join(dir, 'cuerpos'), { recursive: true });
  const indicePath = path.join(dir, 'indice.json');
  const indice = fs.existsSync(indicePath) ? JSON.parse(fs.readFileSync(indicePath, 'utf8')) : {};
  const browser = await chromium.launch({ headless: true });
  let fugas = 0;
  for (const url of urls) {
    const ctx = await nuevoContexto(browser);
    const origen = new URL(url).origin;
    await ctx.route('**/*', (route) => (BLOQUEO.some((re) => re.test(route.request().url())) ? route.abort('blockedbyclient') : route.continue()));
    const page = await ctx.newPage();
    const pendientes = [];
    page.on('requestfinished', (r) => pendientes.push((async () => {
      const u = r.url();
      if (BLOQUEO.some((re) => re.test(u))) { fugas++; console.error('FUGA', u); return; }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method()) && !/supabase\.co\/rest\/v1\/rpc\//.test(u)) { fugas++; console.error('FUGA', r.method(), u); return; }
      if (u.startsWith(origen + '/') && !/\/api\//.test(u)) return; // lo propio de la tienda lo pone cada build
      if (r.method() === 'OPTIONS') return;
      const resp = await r.response();
      if (!resp) return;
      let cuerpo;
      try { cuerpo = await resp.body(); } catch { return; }
      const t = r.timing();
      const k = clave(r.method(), u, r.postData());
      const h = await resp.allHeaders();
      fs.writeFileSync(path.join(dir, 'cuerpos', k), cuerpo);
      indice[k] = {
        metodo: r.method(), url: u, cuerpo: r.postData() || null, estado: resp.status(),
        encabezados: Object.fromEntries(ENCABEZADOS_RESPUESTA.filter((n) => h[n]).map((n) => [n, h[n]])),
        espera: Math.max(0, Math.round(t.responseStart - t.requestStart)), bytes: cuerpo.length,
      };
    })()));
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    // Scroll hasta abajo para grabar también lo que se carga por scroll (no se mide, pero evita cortes).
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(350); }
    await page.waitForTimeout(3000);
    await Promise.all(pendientes);
    await ctx.close();
    console.log('grabada', url, Object.keys(indice).length, 'respuestas en total');
  }
  await browser.close();
  fs.writeFileSync(indicePath, JSON.stringify(indice, null, 1));
  if (fugas) { console.error(`FALLA: ${fugas} peticiones de medición/escritura salieron.`); process.exit(1); }
}

// ---------------------------------------------------------------- reproducir y medir
const OBSERVADOR = () => {
  const m = (window.__perf = { lcp: 0, lcpEl: '', cls: 0, destapado: 0, tbt: 0 });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { m.lcp = e.startTime; m.lcpEl = (e.element?.tagName || '') + (e.url ? ' ' + e.url.slice(-50) : ''); } })
    .observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) m.cls += e.value; })
    .observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) m.tbt += Math.max(0, e.duration - 50); })
    .observe({ type: 'longtask', buffered: true });
  // "Destapado": no queda la pantalla de carga (<LoadingScreen>) ni contenido retenido invisible.
  const chequear = () => {
    if (m.destapado) return;
    const root = document.getElementById('root');
    if (!root || !root.firstElementChild) return;
    // El cover del primer paint ES un <LoadingScreen>: desaparece justo cuando se destapa.
    if (root.querySelector('div.min-h-screen.bg-white > div.h-14.border-b.border-neutral-200')) return;
    m.destapado = performance.now();
  };
  new MutationObserver(chequear).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
};

const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' };

async function medirUna(browser, url, dist, grab, indice) {
  const ctx = await nuevoContexto(browser);
  const origen = new URL(url).origin;
  const porClave = new Map(Object.entries(indice));
  const porSuelta = new Map();
  for (const [k, v] of porClave) { const s = claveSuelta(v.metodo, v.url); if (!porSuelta.has(s)) porSuelta.set(s, k); }
  // Enlace compartido como HTTP/2 en Chrome: las transferencias activas se reparten el ancho de
  // banda por peso (datos, JS, CSS y fuentes pesan 4; imágenes 1, como la prioridad baja de Chrome).
  // Antes de entrar al enlace, cada respuesta espera RTT + la espera del servidor grabada; la
  // primera de cada conexión (host + con/sin CORS) suma DNS + TCP/TLS (2 RTT más). Los preconnect
  // del HTML NO se modelan: el banco es conservador con ellos.
  const conexiones = new Set();
  const faltantes = [];
  const activas = new Set();
  const PASO = 10;
  const reloj = setInterval(() => {
    if (!activas.size) return;
    const pesoTotal = [...activas].reduce((s, a) => s + a.peso, 0);
    const bytesPaso = (RED.bps * PASO) / 1000;
    for (const a of [...activas]) {
      a.restante -= (bytesPaso * a.peso) / pesoTotal;
      if (a.restante <= 0) { activas.delete(a); a.listo(); }
    }
  }, PASO);
  let cerrando = false;
  const demorar = async (conexion, espera, bytes, peso) => {
    if (cerrando) return;
    let rtt = RED.rtt;
    if (!conexiones.has(conexion)) { conexiones.add(conexion); rtt += RED.rtt * 2; }
    await new Promise((r) => setTimeout(r, rtt + espera));
    if (bytes > 0) await new Promise((listo) => activas.add({ restante: bytes, peso, listo }));
  };
  const pesoDe = (tipo) => (tipo === 'image' || tipo === 'media' ? 1 : 4);
  const conexionDe = (u, tipo) => `${new URL(u).host}|${tipo === 'image' || tipo === 'media' ? 'sin-cors' : 'cors'}`;
  await ctx.route('**/*', async (route) => {
    const r = route.request();
    const u = r.url();
    const tipo = r.resourceType();
    const conexion = conexionDe(u, tipo);
    if (BLOQUEO.some((re) => re.test(u))) return route.abort('blockedbyclient');
    if (u.startsWith(origen + '/')) {
      const p = new URL(u).pathname;
      let archivo = p.startsWith('/assets/') || /\.[a-z0-9]+$/i.test(p) ? path.join(dist, p) : path.join(dist, 'app.html');
      if (!fs.existsSync(archivo)) { faltantes.push(u); return route.fulfill({ status: 404, body: '' }); }
      const cuerpo = fs.readFileSync(archivo);
      // js/css/html viajan comprimidos (~30 %): se cobra el tamaño comprimido real.
      const bytes = /\.(js|css|html)$/.test(archivo) ? zlib.gzipSync(cuerpo).length : cuerpo.length;
      await demorar(conexion, RED.servidorCdn, bytes, pesoDe(tipo));
      return route.fulfill({ status: 200, body: cuerpo, headers: { 'content-type': MIME[path.extname(archivo)] || 'application/octet-stream', 'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' } });
    }
    if (r.method() === 'OPTIONS') {
      await demorar(conexion, 20, 0, 4);
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' });
    }
    let k = clave(r.method(), u, r.postData());
    if (!porClave.has(k)) k = porSuelta.get(claveSuelta(r.method(), u));
    const g = k && porClave.get(k);
    if (!g) { faltantes.push(`${r.method()} ${u}`); return route.abort('internetdisconnected'); }
    const cuerpo = fs.readFileSync(path.join(grab, 'cuerpos', k));
    // La grabación guarda el cuerpo ya descomprimido: JSON, CSS y texto viajan con gzip/br por
    // la red, así que se cobra el tamaño comprimido (las fotos y fuentes ya vienen comprimidas).
    const tipoContenido = g.encabezados['content-type'] || '';
    const bytes = /json|text|css|javascript/.test(tipoContenido) ? zlib.gzipSync(cuerpo).length : cuerpo.length;
    await demorar(conexion, g.espera, bytes, pesoDe(tipo));
    return route.fulfill({ status: g.estado, body: cuerpo, headers: { 'access-control-allow-origin': '*', ...g.encabezados } });
  });
  const page = await ctx.newPage();
  await page.addInitScript(OBSERVADOR);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RED.cpu });
  // No se espera el `load` (con fotos de varios MB a 4G tarda minutos y no cambia lo medido):
  // destapado + 3 s para que lleguen el hero y el LCP, con tope de 30 s.
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.__perf?.destapado > 0, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(3000);
  const m = await page.evaluate(() => {
    const res = performance.getEntriesByType('resource');
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    const tienda = res.find((x) => /get_storefront_by_(slug|custom_domain)/.test(x.name));
    const des = window.__perf.destapado || 1e9;
    const fin = (pred) => Math.round(Math.max(0, ...res.filter(pred).map((x) => x.responseEnd)));
    const hero = document.querySelector('img[fetchpriority="high"]')?.currentSrc;
    return {
      heroFin: hero ? fin((x) => x.name === hero) : -1,
      productosFin: fin((x) => /\/rest\/v1\/products\?select=id/.test(x.name)),
      bannersFin: fin((x) => /\/rest\/v1\/catalog_banners/.test(x.name)),
      fcp: Math.round(fcp), tiendaFin: Math.round(tienda?.responseEnd ?? 0), destapado: Math.round(window.__perf.destapado),
      lcp: Math.round(window.__perf.lcp), lcpEl: window.__perf.lcpEl, cls: +window.__perf.cls.toFixed(3), tbt: Math.round(window.__perf.tbt),
      pedidosAntes: res.filter((x) => x.startTime < des).length,
      supabaseAntes: res.filter((x) => x.startTime < des && /supabase\.co\/rest/.test(x.name)).length,
    };
  });
  // Lo que sigue en tránsito se suelta ya: si no, cada handler queda colgado y el cierre espera.
  cerrando = true;
  clearInterval(reloj);
  for (const a of activas) a.listo();
  activas.clear();
  await ctx.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
  await ctx.close();
  return { ...m, faltantes: faltantes.length, faltantesEj: faltantes.slice(0, 3) };
}

async function medir(grab, distA, distB, urls, corridas, salida) {
  const indice = JSON.parse(fs.readFileSync(path.join(grab, 'indice.json'), 'utf8'));
  fs.mkdirSync(salida, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const filas = [];
  for (const url of urls) {
    for (let i = 1; i <= corridas; i++) {
      // Alternar A/B para repartir el ruido de la máquina por igual.
      for (const [build, dist] of i % 2 ? [['A', distA], ['B', distB]] : [['B', distB], ['A', distA]]) {
        const f = { url, build, corrida: i, ...(await medirUna(browser, url, dist, grab, indice)) };
        filas.push(f);
        console.log(JSON.stringify(f));
      }
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(salida, 'filas.json'), JSON.stringify(filas, null, 2));
  const med = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
  const resumen = [];
  for (const url of urls) {
    const fila = { pagina: url.replace(/^https?:\/\//, '').slice(0, 60) };
    for (const c of ['fcp', 'tiendaFin', 'bannersFin', 'productosFin', 'heroFin', 'destapado', 'lcp', 'tbt']) {
      const a = med(filas.filter((f) => f.url === url && f.build === 'A').map((f) => f[c]));
      const b = med(filas.filter((f) => f.url === url && f.build === 'B').map((f) => f[c]));
      fila[`${c} A`] = a; fila[`${c} B`] = b;
    }
    fila['cls A'] = med(filas.filter((f) => f.url === url && f.build === 'A').map((f) => f.cls));
    fila['cls B'] = med(filas.filter((f) => f.url === url && f.build === 'B').map((f) => f.cls));
    fila.faltantes = Math.max(...filas.filter((f) => f.url === url).map((f) => f.faltantes));
    resumen.push(fila);
  }
  console.table(resumen);
  fs.writeFileSync(path.join(salida, 'resumen.json'), JSON.stringify(resumen, null, 2));
}

if (modo === 'grabar') await grabar(args.shift(), args);
else if (modo === 'medir') {
  const corridas = Number(opt('--corridas', '7'));
  const salida = opt('--salida', 'ab-salida');
  const [grab, a, b, ...urls] = args;
  await medir(grab, a, b, urls, corridas, salida);
} else { console.error('modo: grabar | medir'); process.exit(2); }
