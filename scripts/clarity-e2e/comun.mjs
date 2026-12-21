// CLARITY-1A · piezas comunes de las pruebas en navegador.
//
// Sin red hacia Supabase: las lecturas del catálogo se reproducen desde HAR
// grabados en una visita pública (sin encabezados). Analítica propia y CAPI se
// interceptan y se responden 200 sin salir (se registran para comparar), Google
// y Meta se cortan, y Clarity se reemplaza por un DOBLE que, en el peor caso,
// manda la URL, el título y TODO el texto visible en cada cambio de historial
// y cada 1,5 s. Nunca se envía un pedido.
import { createRequire } from 'node:module';
import { esSintetica, tiendaSintetica } from './tienda-sintetica.mjs';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

const require = createRequire(process.env.PLAYWRIGHT_DIR || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/package.json');
export const { chromium, devices } = require('playwright');

export const RSW = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71';
export const HOSTS = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app', 'mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app'];

// ── Servidor estático HTTPS con fallback de SPA a /app.html ─────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
// Modos de caché:
//   'nostore'   todo sin caché (lo que usaba CLARITY-1A; peor que producción)
//   'vercel'    igual que producción hoy: max-age=0, must-revalidate + ETag (304)
//   'inmutable' /assets/* (nombres con hash) inmutables 1 año; el HTML como 'vercel'
export function servir(dist, port, cert, modo = 'vercel', extra = null) {
  const srv = https.createServer({ key: fs.readFileSync(cert.key), cert: fs.readFileSync(cert.crt) }, (req, res) => {
    if (extra && extra(req, res)) return; // rutas propias del laboratorio
    const u = new URL(req.url, 'https://x');
    let f = path.join(dist, decodeURIComponent(u.pathname));
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'app.html');
    const st = fs.statSync(f);
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const esAsset = u.pathname.startsWith('/assets/');
    const cc = modo === 'nostore' ? 'no-store'
      : modo === 'inmutable' && esAsset ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate';
    const h = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': cc };
    if (modo !== 'nostore') h.etag = etag;
    if (modo !== 'nostore' && req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, h);
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, process.env.LAB_HOST_BIND || '127.0.0.1', () => r(srv)));
}

// ── Reproducción de Supabase desde HAR ──────────────────────────────────────
export function cargarHars(dir) {
  if (esSintetica(dir)) return tiendaSintetica();
  const mapa = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.har'))) {
    for (const e of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).log.entries) {
      const clave = `${e.request.method} ${e.request.url} ${e.request.postData?.text ?? ''}`;
      if (!mapa.has(clave)) mapa.set(clave, e.response);
    }
  }
  return mapa;
}

// Doble de Clarity: peor caso (sin enmascarar nada).
const DOBLE_CLARITY = `(function(){
  var cola=(window.clarity&&window.clarity.q)||[];var calls=[];
  function send(k){try{fetch('https://z.clarity.ms/collect',{method:'POST',keepalive:true,body:JSON.stringify({k:k,url:location.href,title:document.title,ref:document.referrer,text:document.body?document.body.innerText.slice(0,30000):''})}).catch(function(){})}catch(e){}}
  window.clarity=function(){calls.push([].slice.call(arguments))};cola.forEach(function(a){calls.push(a)});
  window.__dobleClarity={calls:calls};
  var p=history.pushState;history.pushState=function(){var r=p.apply(this,arguments);send('push');return r};
  var rp=history.replaceState;history.replaceState=function(){var r=rp.apply(this,arguments);send('replace');return r};
  addEventListener('popstate',function(){send('pop')});setInterval(function(){send('tick')},1500);send('load');
})();`;

/**
 * Llave de la tienda (apagado de emergencia, CLARITY-1C.4). Las grabaciones son
 * anteriores a la llave: el laboratorio la agrega al payload para que Clarity
 * pueda cargar. `undefined` = 'activo'; `null` = sin el campo.
 */
export function conLlave(json, valor) {
  if (!json || typeof json !== 'object' || !json.settings || typeof json.settings !== 'object') return json;
  const settings = { ...json.settings };
  const v = valor === undefined ? 'activo' : valor;
  if (v === null) delete settings.clarity;
  else settings.clarity = v;
  return { ...json, settings };
}

/**
 * Contexto aislado con todo el ruteo de laboratorio.
 * opts.clarity: 'doble' | 'error500' | 'colgado' | 'excepcion'
 * opts.payload: (json, url) => json   (variantes de plantilla)
 * opts.llave: settings.clarity del payload ('activo' por defecto; null lo quita;
 *   puede ser una función para cambiarlo en medio de la prueba)
 * opts.rpcTiendaFalla: () => boolean   (la RPC de la tienda responde 500)
 */
export async function contexto(browser, opts = {}) {
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true, serviceWorkers: 'block', locale: 'es-AR',
    ...(opts.device || { viewport: { width: 1366, height: 900 } }),
  });
  const registro = { tag: [], collect: [], track: [], faltantes: [], erroresPagina: [], externos: [] };
  // El popup de newsletter de la tienda tapa la pantalla a los pocos segundos e
  // intercepta los clics: en las pruebas se marca como ya cerrado (no es lo que se prueba).
  if (!opts.conNewsletter) {
    await ctx.addInitScript(() => {
      try {
        for (const id of ['71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'e5f81ec4-57ef-4158-8813-96a58811d102']) localStorage.setItem(`procurva_nl_popup:${id}`, 'subscribed');
      } catch {}
    });
  }
  if (!opts.webdriverReal) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  if (opts.consentimiento) {
    await ctx.addInitScript((e) => {
      try {
        if (!localStorage.getItem('pc_consent')) localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, aviso: 3, ts: Date.now() } } }));
      } catch {}
    }, opts.consentimiento);
  }
  const hars = opts.hars;
  // Orden: lo último registrado corre primero.
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    const h = new URL(u).hostname;
    if (!HOSTS.includes(h) && !/supabase\.co$/.test(h)) registro.externos.push(h);
    if (opts.origenLocal && new URL(u).origin !== opts.origenLocal) return r.abort();
    return r.continue();
  });
  await ctx.route(/supabase\.co\/(rest|functions)\//, async (r) => {
    const q = r.request();
    const clave = `${q.method()} ${q.url()} ${q.postData() ?? ''}`;
    const resp = hars.get(clave);
    if (!resp) {
      registro.faltantes.push(`${q.method()} ${q.url().split('supabase.co')[1].slice(0, 120)}`);
      return r.abort();
    }
    // Latencia de ida y vuelta a Supabase (las respuestas grabadas son instantáneas).
    if (opts.latenciaSupabase) await new Promise((ok) => setTimeout(ok, opts.latenciaSupabase));
    registro.supabase = registro.supabase || [];
    registro.supabase.push({ t: Date.now(), url: q.url().split('supabase.co')[1].split('?')[0] });
    let body = resp.content?.text ?? '';
    if (resp.content?.encoding === 'base64') body = Buffer.from(body, 'base64').toString('utf8');
    if (/rpc\/get_storefront_by_/.test(q.url())) {
      if (opts.rpcTiendaFalla?.()) return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"caída simulada"}' });
      let j = JSON.parse(body);
      if (opts.payload) j = opts.payload(j, q.url());
      body = JSON.stringify(conLlave(j, typeof opts.llave === 'function' ? opts.llave() : opts.llave));
    }
    return r.fulfill({ status: resp.status, contentType: resp.content?.mimeType || 'application/json', body });
  });
  await ctx.route(/functions\/v1\/(storefront-track|track-event)/, (r) => {
    registro.track.push({ fn: r.request().url().includes('storefront-track') ? 'storefront-track' : 'track-event', body: r.request().postData() || '' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  // CLARITY V1: la única fuente de activación es clarity_config_tienda(host). Este doble
  // hace lo que la base: {p} SÓLO para los hosts minoristas de RSW y con la llave del
  // laboratorio "activa"; NULL para todo lo demás (VR, la mayorista, llave apagada).
  // Se registra DESPUÉS de los HAR para que gane (lo último registrado corre primero).
  registro.clarityRpc = [];
  await ctx.route(/supabase\.co\/rest\/v1\/rpc\/clarity_config_tienda/, async (r) => {
    let host = null;
    try { host = JSON.parse(r.request().postData() || '{}').p_host ?? null; } catch {}
    registro.clarityRpc.push({ t: Date.now(), host });
    if (opts.latenciaSupabase) await new Promise((ok) => setTimeout(ok, opts.latenciaSupabase));
    if (opts.rpcClarityFalla?.()) return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"caída simulada"}' });
    const llave = typeof opts.llave === 'function' ? opts.llave() : opts.llave;
    const activa = llave === undefined || llave === 'activo';
    const hosts = opts.hostsClarity || ['www.rosariosportwear.com', 'rosariosportwear.procurva.app'];
    const p = opts.proyecto || process.env.CLARITY_E2E_PROYECTO || 'labprueba01';
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activa && hosts.includes(host) ? { p } : null) });
  });
  await ctx.route(/googletagmanager|google-analytics|googleadservices|doubleclick|facebook\.(com|net)|analytics\.tiktok/, (r) => r.abort());
  await ctx.route(/c\.bing\.com|[a-z]\.clarity\.ms\/collect/, (r) => {
    registro.collect.push(r.request().postData() || '');
    return r.fulfill({ status: 204, body: '' });
  });
  await ctx.route(/www\.clarity\.ms\/tag\//, async (r) => {
    registro.tag.push(r.request().url());
    const modo = opts.clarity || 'doble';
    if (modo === 'error500') return r.fulfill({ status: 500, body: 'error' });
    if (modo === 'colgado') {
      await new Promise((ok) => setTimeout(ok, 20000));
      return r.abort().catch(() => {});
    }
    if (modo === 'excepcion') return r.fulfill({ status: 200, contentType: 'text/javascript', body: 'throw new Error("clarity roto");' });
    return r.fulfill({ status: 200, contentType: 'text/javascript', body: DOBLE_CLARITY });
  });
  ctx.on('page', (p) => p.on('pageerror', (e) => registro.erroresPagina.push(String(e.message || e))));
  return { ctx, registro };
}

export async function abrir(page, url) {
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !!document.querySelector('header, footer'), null, { timeout: 30000 }).catch(() => {});
}

/** Espera más que la carga diferida (load + ocio con tope de 3 s). */
export const esperarCarga = (page) => page.waitForTimeout(4500);

export const diag = (page) => page.evaluate(() => window.__pcClarityDiag ?? null).catch(() => null);
export const tieneTag = (page) => page.evaluate(() => !!document.getElementById('pc-clarity-tag')).catch(() => false);
export const idDocumento = (page) => page.evaluate(() => performance.timeOrigin);

export async function agregarAlCarrito(page) {
  // El botón dice "Elegí color y talle" hasta que hay talle: esperar a que la ficha pinte.
  await page.locator('label:has(input[type=radio])').first().waitFor({ timeout: 20000 });
  const talle = page.locator('label:has(input[type=radio]:not([disabled]))').filter({ hasText: /^\s*(M|L|S|XL|U|ÚNICO|\d{2})\s*$/i }).first();
  if (await talle.count()) await talle.click().catch(() => {});
  const boton = page.locator('button').filter({ hasText: /agregar|añadir|sumar al carrito/i }).first();
  await boton.click({ timeout: 10000 });
}
